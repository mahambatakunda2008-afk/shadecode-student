[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$IdentityName,
    [Parameter(Mandatory = $true)][string]$Publisher,
    [Parameter(Mandatory = $true)][string]$PublisherDisplayName,
    [Parameter(Mandatory = $true)][string]$Version,
    [ValidateSet("x64")][string]$Architecture = "x64"
)

$ErrorActionPreference = "Stop"

if ($IdentityName -notmatch '^[A-Za-z0-9.-]{3,50}$') {
    throw "IdentityName must be a reserved Partner Center package identity name."
}
if ($Publisher -notmatch '^CN=.+$') {
    throw "Publisher must be the exact Publisher distinguished name supplied by Partner Center (CN=...)."
}
if ($PublisherDisplayName -notmatch '\S') {
    throw "PublisherDisplayName cannot be blank."
}
if ($Version -notmatch '^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$') {
    throw "Version must contain four numeric components, each from 0 to 65535."
}
if (($Version.Split('.') | ForEach-Object { [int]$_ } | Where-Object { $_ -gt 65535 }).Count -gt 0) {
    throw "Each version component must be no greater than 65535."
}

$platformRoot = Split-Path -Parent $PSScriptRoot
$distributableRoot = Join-Path $platformRoot "desktopApp\build\compose\binaries\main\app"
if (-not (Test-Path $distributableRoot)) {
    throw "Compose distributable not found at $distributableRoot. Run :desktopApp:createDistributable first."
}

$launchers = @(Get-ChildItem -Path $distributableRoot -Filter "Shadecode Student.exe" -File -Recurse)
if ($launchers.Count -ne 1) {
    throw "Expected exactly one Shadecode Student.exe under $distributableRoot, found $($launchers.Count). Check the Compose distributable output layout."
}
$appImage = $launchers[0].Directory.FullName
$relativeExe = [System.IO.Path]::GetRelativePath($appImage, $launchers[0].FullName).Replace("/", "\")
$notificationBridgeSource = Join-Path $PSScriptRoot "..\windows-notifications\publish\win-x64"
$notificationBridgeTarget = Join-Path $appImage "app\windows-notifications"
$notificationBridgeExe = Join-Path $notificationBridgeSource "Shadecode.WindowsNotifications.exe"
if (-not (Test-Path -LiteralPath $notificationBridgeExe -PathType Leaf)) {
    throw "Windows notification bridge publish output is missing. Run dotnet publish for platform/windows-notifications before Store packaging."
}
if (Test-Path -LiteralPath $notificationBridgeTarget) {
    Remove-Item -LiteralPath $notificationBridgeTarget -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $notificationBridgeTarget | Out-Null
Copy-Item -Path (Join-Path $notificationBridgeSource "*") -Destination $notificationBridgeTarget -Recurse -Force
$stageRoot = Join-Path $platformRoot "desktopApp\build\store\stage"
$appRoot = Join-Path $stageRoot "App"
$assetsRoot = Join-Path $stageRoot "Assets"
$outputRoot = Join-Path $platformRoot "desktopApp\build\store"
$outputPackage = Join-Path $outputRoot "ShadecodeStudent-$Version-$Architecture.msix"

if (Test-Path $stageRoot) { Remove-Item -Recurse -Force $stageRoot }
New-Item -ItemType Directory -Force -Path $appRoot, $assetsRoot, $outputRoot | Out-Null
Copy-Item -Path (Join-Path $appImage "*") -Destination $appRoot -Recurse -Force

# Generate deterministic Store tile assets in the established navy/cyan/blue/purple brand palette.
Add-Type -AssemblyName System.Drawing
function New-StoreLogo([string]$Path, [int]$Size) {
    $bitmap = [System.Drawing.Bitmap]::new($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    try {
        $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
        $graphics.Clear([System.Drawing.Color]::FromArgb(11, 16, 32))
        $inset = [Math]::Max(1, [int]($Size * 0.04))
        $rect = [System.Drawing.Rectangle]::new($inset, $inset, ($Size - 2 * $inset), ($Size - 2 * $inset))
        $radius = [Math]::Max(2, [int]($Size * 0.19))
        $pathShape = [System.Drawing.Drawing2D.GraphicsPath]::new()
        $diameter = 2 * $radius
        $pathShape.AddArc($rect.X, $rect.Y, $diameter, $diameter, 180, 90)
        $pathShape.AddArc(($rect.Right - $diameter), $rect.Y, $diameter, $diameter, 270, 90)
        $pathShape.AddArc(($rect.Right - $diameter), ($rect.Bottom - $diameter), $diameter, $diameter, 0, 90)
        $pathShape.AddArc($rect.X, ($rect.Bottom - $diameter), $diameter, $diameter, 90, 90)
        $pathShape.CloseFigure()
        $fill = [System.Drawing.Drawing2D.LinearGradientBrush]::new($rect, [System.Drawing.Color]::FromArgb(34, 211, 238), [System.Drawing.Color]::FromArgb(139, 92, 246), 35)
        $graphics.FillPath($fill, $pathShape)
        $fontSize = [Math]::Max(12, [float]($Size * 0.68))
        $font = [System.Drawing.Font]::new("Segoe UI", $fontSize, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
        $format = [System.Drawing.StringFormat]::new()
        $format.Alignment = [System.Drawing.StringAlignment]::Center
        $format.LineAlignment = [System.Drawing.StringAlignment]::Center
        $textBrush = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(255, 11, 16, 32))
        $graphics.DrawString("S", $font, $textBrush, ([System.Drawing.RectangleF]::new(0, 0, $Size, $Size)), $format)
        $bitmap.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
        $textBrush.Dispose(); $format.Dispose(); $font.Dispose(); $fill.Dispose(); $pathShape.Dispose()
    }
    finally {
        $graphics.Dispose()
        $bitmap.Dispose()
    }
}
New-StoreLogo (Join-Path $assetsRoot "StoreLogo.png") 50
New-StoreLogo (Join-Path $assetsRoot "Square44x44Logo.png") 44
New-StoreLogo (Join-Path $assetsRoot "Square150x150Logo.png") 150

$escapedIdentity = [System.Security.SecurityElement]::Escape($IdentityName)
$escapedPublisher = [System.Security.SecurityElement]::Escape($Publisher)
$escapedPublisherDisplay = [System.Security.SecurityElement]::Escape($PublisherDisplayName)
$escapedVersion = [System.Security.SecurityElement]::Escape($Version)
$escapedExe = [System.Security.SecurityElement]::Escape(("App\" + $relativeExe))
$manifest = @"
<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
         xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
         xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
         IgnorableNamespaces="uap rescap">
  <Identity Name="$escapedIdentity" Publisher="$escapedPublisher" Version="$escapedVersion" ProcessorArchitecture="$Architecture" />
  <Properties>
    <DisplayName>Shadecode Student</DisplayName>
    <PublisherDisplayName>$escapedPublisherDisplay</PublisherDisplayName>
    <Logo>Assets\StoreLogo.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Resources><Resource Language="en-us" /></Resources>
  <Applications>
    <Application Id="ShadecodeStudent" Executable="$escapedExe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="Shadecode Student"
                          Description="Study smarter. Live sharper."
                          Square150x150Logo="Assets\Square150x150Logo.png"
                          Square44x44Logo="Assets\Square44x44Logo.png"
                          BackgroundColor="#0B1020" />
    </Application>
    <Application Id="ShadecodeNotificationsBridge" Executable="App\app\windows-notifications\Shadecode.WindowsNotifications.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements AppListEntry="none"
                          DisplayName="Shadecode Notifications Bridge"
                          Description="Internal scheduled notification component"
                          Square150x150Logo="Assets\Square150x150Logo.png"
                          Square44x44Logo="Assets\Square44x44Logo.png"
                          BackgroundColor="#0B1020" />
    </Application>
  </Applications>
  <Capabilities>
    <rescap:Capability Name="runFullTrust" />
  </Capabilities>
</Package>
"@
$manifestPath = Join-Path $stageRoot "AppxManifest.xml"
[System.IO.File]::WriteAllText($manifestPath, $manifest, [System.Text.UTF8Encoding]::new($false))

$makeAppx = Get-ChildItem -Path "${env:ProgramFiles(x86)}\Windows Kits\10\bin" -Filter "makeappx.exe" -File -Recurse |
    Where-Object { $_.FullName -match '\\x64\\makeappx\.exe$' } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
if (-not $makeAppx) { throw "Windows SDK makeappx.exe was not found on this runner." }

if (Test-Path $outputPackage) { Remove-Item -Force $outputPackage }
& $makeAppx.FullName pack /d $stageRoot /p $outputPackage /o
if ($LASTEXITCODE -ne 0) { throw "MakeAppx package creation failed with exit code $LASTEXITCODE." }
# MakeAppx pack performs semantic validation by default. Unpack the result as a
# second structural check and confirm the packaged manifest is readable.
$validationRoot = Join-Path $stageRoot "validation"
if (Test-Path $validationRoot) { Remove-Item -Recurse -Force $validationRoot }
New-Item -ItemType Directory -Force -Path $validationRoot | Out-Null
& $makeAppx.FullName unpack /p $outputPackage /d $validationRoot
if ($LASTEXITCODE -ne 0) { throw "MakeAppx package unpack check failed with exit code $LASTEXITCODE." }
$validatedManifest = Join-Path $validationRoot "AppxManifest.xml"
if (-not (Test-Path $validatedManifest -PathType Leaf)) {
    throw "The packaged AppxManifest.xml was not found after unpacking."
}
[xml]$validatedManifestXml = Get-Content -Raw -Path $validatedManifest
$identityNode = $validatedManifestXml.SelectSingleNode("/*[local-name()='Package']/*[local-name()='Identity']")
$appNode = $validatedManifestXml.SelectSingleNode("/*[local-name()='Package']/*[local-name()='Applications']/*[local-name()='Application']")
if (-not $identityNode -or
    $identityNode.GetAttribute("Name") -ne $IdentityName -or
    $identityNode.GetAttribute("Publisher") -ne $Publisher -or
    $identityNode.GetAttribute("ProcessorArchitecture") -ne $Architecture -or
    $identityNode.GetAttribute("Version") -ne $Version) {
    throw "The packaged identity does not match the requested Store package inputs."
}
if (-not $appNode) { throw "The packaged application entry point is missing." }
$bridgeNode = $validatedManifestXml.SelectSingleNode("/*[local-name()='Package']/*[local-name()='Applications']/*[local-name()='Application'][@Id='ShadecodeNotificationsBridge']")
if (-not $bridgeNode -or $bridgeNode.GetAttribute("Executable") -ne "App\app\windows-notifications\Shadecode.WindowsNotifications.exe") {
    throw "The hidden notification bridge application entry point is missing or misconfigured."
}
$packagedExe = $appNode.GetAttribute("Executable").Replace('\', [System.IO.Path]::DirectorySeparatorChar).Replace('/', [System.IO.Path]::DirectorySeparatorChar)
if (-not (Test-Path (Join-Path $validationRoot $packagedExe) -PathType Leaf)) {
    throw "The application executable referenced by the package manifest is missing."
}
$packagedNotificationBridge = Join-Path $validationRoot "App\app\windows-notifications\Shadecode.WindowsNotifications.exe"
if (-not (Test-Path -LiteralPath $packagedNotificationBridge -PathType Leaf)) {
    throw "The packaged Store app is missing its Windows scheduled notification bridge."
}

# Partner Center recommends an app package upload file. Microsoft documents that this
# is a ZIP containing one or more MSIX packages and optionally an .appxsym file.
# Keep the raw .msix as well, because Partner Center accepts both formats.
$uploadStaging = Join-Path $outputRoot "upload"
$uploadPackage = Join-Path $outputRoot "ShadecodeStudent-$Version-$Architecture.msixupload"
if (Test-Path $uploadStaging) { Remove-Item -Recurse -Force $uploadStaging }
if (Test-Path $uploadPackage) { Remove-Item -Force $uploadPackage }
New-Item -ItemType Directory -Force -Path $uploadStaging | Out-Null
Copy-Item -Path $outputPackage -Destination $uploadStaging
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory(
    $uploadStaging,
    $uploadPackage,
    [System.IO.Compression.CompressionLevel]::Optimal,
    $false
)
$uploadArchive = [System.IO.Compression.ZipFile]::OpenRead($uploadPackage)
try {
    $expectedEntry = [System.IO.Path]::GetFileName($outputPackage)
    if (-not ($uploadArchive.Entries | Where-Object { $_.FullName -eq $expectedEntry })) {
        throw "The .msixupload archive does not contain the expected MSIX package."
    }
}
finally {
    $uploadArchive.Dispose()
}
Remove-Item -Recurse -Force $uploadStaging

Write-Host "Created and structurally checked unsigned Store package: $outputPackage"
Write-Host "Created Partner Center upload archive: $uploadPackage"
Write-Host "This package is a CI artifact only. It is not signed, certified, or published."
