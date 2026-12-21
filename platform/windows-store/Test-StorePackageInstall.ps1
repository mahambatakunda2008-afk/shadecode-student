[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$PackagePath,
    [Parameter(Mandatory = $true)][string]$IdentityName,
    [Parameter(Mandatory = $true)][string]$Publisher,
    [string]$ApplicationId = "ShadecodeStudent",
    [int]$LaunchTimeoutSeconds = 20
)

$ErrorActionPreference = "Stop"
$package = (Resolve-Path -LiteralPath $PackagePath).Path
if (-not (Test-Path -LiteralPath $package -PathType Leaf)) {
    throw "MSIX package not found: $PackagePath"
}
if ($Publisher -notmatch '^CN=.+$') {
    throw "Publisher must match the package manifest publisher."
}

$programFilesX86 = [Environment]::GetEnvironmentVariable("ProgramFiles(x86)")
$windowsKit = Join-Path $programFilesX86 "Windows Kits\10\bin"
$signTool = Get-ChildItem -Path $windowsKit -Filter "signtool.exe" -File -Recurse |
    Where-Object { $_.FullName -match '\\x64\\signtool\.exe$' } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
if (-not $signTool) { throw "Windows SDK signtool.exe was not found." }

$cert = $null
$certFile = Join-Path $env:RUNNER_TEMP "shadecode-msix-ci.cer"
$pfxFile = Join-Path $env:RUNNER_TEMP "shadecode-msix-ci.pfx"
$pfxPasswordText = [Guid]::NewGuid().ToString("N")
$pfxPassword = ConvertTo-SecureString $pfxPasswordText -AsPlainText -Force
$installedPackage = $null
$process = $null
$rootStore = "Cert:\CurrentUser\Root"
$peopleStore = "Cert:\CurrentUser\TrustedPeople"

try {
    $cert = New-SelfSignedCertificate -Type Custom -Subject $Publisher -FriendlyName "Shadecode Student ephemeral CI package signer" -CertStoreLocation "Cert:\CurrentUser\My" -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 -KeyUsage DigitalSignature -TextExtension @("2.5.29.37={text}1.3.6.1.5.5.7.3.3")

    Export-Certificate -Cert $cert -FilePath $certFile -Force | Out-Null
    Export-PfxCertificate -Cert $cert -FilePath $pfxFile -Password $pfxPassword -Force | Out-Null
    Import-Certificate -FilePath $certFile -CertStoreLocation $rootStore | Out-Null
    Import-Certificate -FilePath $certFile -CertStoreLocation $peopleStore | Out-Null

    & $signTool.FullName sign /fd SHA256 /f $pfxFile /p $pfxPasswordText $package
    if ($LASTEXITCODE -ne 0) {
        throw "Signing the CI-only MSIX failed with exit code $LASTEXITCODE."
    }

    & $signTool.FullName verify /pa /v $package
    if ($LASTEXITCODE -ne 0) {
        throw "Authenticode verification of the CI-only MSIX failed with exit code $LASTEXITCODE."
    }

    Add-AppxPackage -Path $package -ErrorAction Stop
    $installedPackage = Get-AppxPackage -Name $IdentityName |
        Where-Object { $_.Publisher -eq $Publisher } |
        Sort-Object Version -Descending |
        Select-Object -First 1
    if (-not $installedPackage) {
        throw "MSIX installation completed without a matching installed package identity."
    }

    $application = Get-AppxPackageManifest -Package $installedPackage.PackageFullName |
        Select-Xml -XPath "/*[local-name()='Package']/*[local-name()='Applications']/*[local-name()='Application']" |
        Select-Object -First 1
    if (-not $application -or $application.Node.GetAttribute("Id") -ne $ApplicationId) {
        throw "Installed package does not expose the expected application ID '$ApplicationId'."
    }

    $familyName = $installedPackage.PackageFamilyName
    $appEntry = "shell:AppsFolder\$familyName!$ApplicationId"
    Write-Host "Launching installed package entry: $appEntry"
    Start-Process -FilePath $appEntry

    $manifestExecutable = $application.Node.GetAttribute("Executable")
    $processName = [System.IO.Path]::GetFileNameWithoutExtension($manifestExecutable)
    $deadline = (Get-Date).AddSeconds($LaunchTimeoutSeconds)
    do {
        Start-Sleep -Seconds 1
        $process = Get-Process -Name $processName -ErrorAction SilentlyContinue |
            Select-Object -First 1
    } while (-not $process -and (Get-Date) -lt $deadline)

    if (-not $process) {
        throw "The packaged app did not remain running within $LaunchTimeoutSeconds seconds after activation."
    }

    Write-Host "PASS: MSIX signed, signature verified, installed, and application process observed (PID $($process.Id))."

    # Prove removal succeeds on the success path instead of silently relying on finally cleanup.
    Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
    Wait-Process -Id $process.Id -Timeout 10 -ErrorAction SilentlyContinue
    $process = $null
    Remove-AppxPackage -Package $installedPackage.PackageFullName -ErrorAction Stop

    $uninstallDeadline = (Get-Date).AddSeconds(15)
    do {
        Start-Sleep -Seconds 1
        $remainingPackage = Get-AppxPackage -Name $IdentityName -ErrorAction SilentlyContinue |
            Where-Object { $_.Publisher -eq $Publisher } |
            Sort-Object Version -Descending |
            Select-Object -First 1
    } while ($remainingPackage -and (Get-Date) -lt $uninstallDeadline)

    if ($remainingPackage) {
        throw "MSIX uninstall command returned, but the package is still registered: $($remainingPackage.PackageFullName)"
    }
    $installedPackage = $null
    Write-Host "PASS: MSIX package was removed and is no longer registered."
}
finally {
    if ($process) {
        Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
    }
    if (-not $installedPackage) {
        $installedPackage = Get-AppxPackage -Name $IdentityName -ErrorAction SilentlyContinue |
            Where-Object { $_.Publisher -eq $Publisher } |
            Sort-Object Version -Descending |
            Select-Object -First 1
    }
    if ($installedPackage) {
        Remove-AppxPackage -Package $installedPackage.PackageFullName -ErrorAction SilentlyContinue
    }
    if ($cert) {
        Remove-Item -LiteralPath "$rootStore\$($cert.Thumbprint)" -Force -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath "$peopleStore\$($cert.Thumbprint)" -Force -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath "Cert:\CurrentUser\My\$($cert.Thumbprint)" -Force -ErrorAction SilentlyContinue
    }
    Remove-Item -LiteralPath $certFile, $pfxFile -Force -ErrorAction SilentlyContinue
}
