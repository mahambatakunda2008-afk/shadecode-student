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
# Windows SDK versions are direct children of bin. Probe only the x64
# executable path instead of recursively scanning the entire SDK tree.
$signTool = Get-ChildItem -Path $windowsKit -Directory -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending |
    ForEach-Object { Join-Path $_.FullName "x64\signtool.exe" } |
    Where-Object { Test-Path -LiteralPath $_ -PathType Leaf } |
    Select-Object -First 1
if (-not $signTool) { throw "Windows SDK x64 signtool.exe was not found." }

$cert = $null
$certFile = Join-Path $env:RUNNER_TEMP "shadecode-msix-ci.cer"
$pfxFile = Join-Path $env:RUNNER_TEMP "shadecode-msix-ci.pfx"
$pfxPasswordText = [Guid]::NewGuid().ToString("N")
$pfxPassword = ConvertTo-SecureString $pfxPasswordText -AsPlainText -Force
$installedPackage = $null
$process = $null
# MSIX test-signing certificates belong in Trusted People. Do not add a
# leaf code-signing certificate to Trusted Root Certification Authorities.
$peopleStore = "Cert:\LocalMachine\TrustedPeople"

try {
    Write-Host "CI MSIX test: creating ephemeral signing certificate."
    $cert = New-SelfSignedCertificate -Type Custom -Subject $Publisher -FriendlyName "Shadecode Student ephemeral CI package signer" -CertStoreLocation "Cert:\CurrentUser\My" -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 -KeyUsage DigitalSignature -TextExtension @("2.5.29.37={text}1.3.6.1.5.5.7.3.3")

    Write-Host "CI MSIX test: exporting and trusting temporary certificate."
    Write-Host "CI MSIX test: exporting public certificate."
    Export-Certificate -Cert $cert -FilePath $certFile -Force | Out-Null
    Write-Host "CI MSIX test: exporting temporary signing key."
    Export-PfxCertificate -Cert $cert -FilePath $pfxFile -Password $pfxPassword -Force | Out-Null
    # Microsoft recommends trusting a self-signed MSIX package signer in the
    # LocalMachine Trusted People store. A leaf signing certificate must not be
    # promoted into Trusted Root Certification Authorities.
    $publicCert = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($certFile)
    Write-Host "CI MSIX test: trusting temporary certificate in $peopleStore."
    $store = [System.Security.Cryptography.X509Certificates.X509Store]::new(
        [System.Security.Cryptography.X509Certificates.StoreName]::TrustedPeople,
        [System.Security.Cryptography.X509Certificates.StoreLocation]::LocalMachine
    )
    try {
        $store.Open([System.Security.Cryptography.X509Certificates.OpenFlags]::ReadWrite)
        $store.Add($publicCert)
    }
    finally {
        $store.Close()
    }

    Write-Host "CI MSIX test: signing package."
    & $signTool sign /fd SHA256 /f $pfxFile /p $pfxPasswordText $package
    if ($LASTEXITCODE -ne 0) {
        throw "Signing the CI-only MSIX failed with exit code $LASTEXITCODE."
    }

    Write-Host "CI MSIX test: verifying package signature."
    & $signTool verify /pa /v $package
    if ($LASTEXITCODE -ne 0) {
        throw "Authenticode verification of the CI-only MSIX failed with exit code $LASTEXITCODE."
    }

    Write-Host "CI MSIX test: installing package (Windows AppX deployment may take several minutes for the bundled runtime)."
    Add-AppxPackage -Path $package -ErrorAction Stop
    Write-Host "CI MSIX test: package installation command returned."
    Write-Host "CI MSIX test: resolving installed package registration."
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
    Write-Host "CI MSIX test: launching installed package entry: $appEntry"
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

    Write-Host "CI MSIX test: activating the hidden notification bridge with package identity."
    $bridgeResultPath = Join-Path $env:RUNNER_TEMP "shadecode-notification-bridge-smoke.json"
    Remove-Item -LiteralPath $bridgeResultPath -Force -ErrorAction SilentlyContinue
    $activationSource = @"
using System;
using System.Runtime.InteropServices;

[ComImport]
[Guid("2e941141-7f97-4756-ba1d-9decde894a3d")]
[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IApplicationActivationManager
{
    [PreserveSig]
    int ActivateApplication(
        [MarshalAs(UnmanagedType.LPWStr)] string appUserModelId,
        [MarshalAs(UnmanagedType.LPWStr)] string arguments,
        uint options,
        out uint processId);
}

[ComImport]
[Guid("45BA127D-10A8-46EA-8AB7-56EA9078943C")]
public class ApplicationActivationManager
{
}
"@
public static class ShadecodePackageActivation
{
    public static int Activate(string appUserModelId, string arguments, out uint processId)
    {
        var manager = (IApplicationActivationManager)new ApplicationActivationManager();
        return manager.ActivateApplication(appUserModelId, arguments, 0, out processId);
    }
}
"@
    Add-Type -TypeDefinition $activationSource
    $bridgeAumid = "$($installedPackage.PackageFamilyName)!ShadecodeNotificationsBridge"
    $bridgeArguments = 'package-smoke "' + $bridgeResultPath + '"'
    [uint32]$bridgeProcessId = 0
    $activationHresult = [ShadecodePackageActivation]::Activate(
        $bridgeAumid,
        $bridgeArguments,
        [ref]$bridgeProcessId
    )
    if ($activationHresult -ne 0) {
        throw "Activating the packaged notification bridge failed (HRESULT $activationHresult)."
    }

    $bridgeDeadline = (Get-Date).AddSeconds(30)
    do {
        Start-Sleep -Seconds 1
    } while (-not (Test-Path -LiteralPath $bridgeResultPath -PathType Leaf) -and (Get-Date) -lt $bridgeDeadline)
    if (-not (Test-Path -LiteralPath $bridgeResultPath -PathType Leaf)) {
        throw "The packaged notification bridge did not write its package-identity smoke-test result."
    }
    $bridgeResult = Get-Content -Raw -LiteralPath $bridgeResultPath | ConvertFrom-Json
    if (-not $bridgeResult.ok -or -not $bridgeResult.scheduleRegistered -or -not $bridgeResult.cancellationConfirmed) {
        throw "The packaged notification bridge failed scheduling/cancellation validation: $($bridgeResult | ConvertTo-Json -Compress)"
    }
    Remove-Item -LiteralPath $bridgeResultPath -Force
    Write-Host "PASS: packaged notification bridge obtained package identity, scheduled a toast, and confirmed cancellation."

    Write-Host "PASS: MSIX signed, signature verified, installed, and application process observed (PID $($process.Id))."

    # Prove removal succeeds on the success path instead of silently relying on finally cleanup.
    Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue
    Wait-Process -Id $process.Id -Timeout 10 -ErrorAction SilentlyContinue
    $process = $null
    Write-Host "CI MSIX test: removing installed package."
    Remove-AppxPackage -Package $installedPackage.PackageFullName -ErrorAction Stop

    Write-Host "CI MSIX test: verifying package deregistration."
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
        Remove-Item -LiteralPath "$peopleStore\$($cert.Thumbprint)" -Force -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath "Cert:\CurrentUser\My\$($cert.Thumbprint)" -Force -ErrorAction SilentlyContinue
    }
    Remove-Item -LiteralPath $certFile, $pfxFile -Force -ErrorAction SilentlyContinue
}
