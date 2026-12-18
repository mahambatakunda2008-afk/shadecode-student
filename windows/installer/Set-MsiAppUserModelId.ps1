[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$MsiPath
)

$ErrorActionPreference = 'Stop'
$stage = 'resolve MSI path'
$resolvedMsi = (Resolve-Path -LiteralPath $MsiPath).Path
$stage = 'create Windows Installer automation object'
$installer = New-Object -ComObject WindowsInstaller.Installer
if ($null -eq $installer) { throw 'Windows Installer automation object was not created.' }

$stage = 'open MSI database in transaction mode'
$database = $installer.OpenDatabase($resolvedMsi, 1)
if ($null -eq $database) { throw "Windows Installer did not open MSI database: $resolvedMsi" }
$tick = [string][char]96
$script:tempDirectory = Join-Path ([IO.Path]::GetTempPath()) ("ShadecodeMsi-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $script:tempDirectory | Out-Null

function Export-MsiTableRows([string]$TableName) {
    $script:stage = "export MSI table '$TableName'"
    $fileName = "$TableName.idt"
    $script:database.Export($TableName, $script:tempDirectory, $fileName)
    $filePath = Join-Path $tempDirectory $fileName
    if (-not (Test-Path -LiteralPath $filePath)) {
        throw "Windows Installer did not export table '$TableName'."
    }

    $lines = [IO.File]::ReadAllLines($filePath)
    if ($lines.Count -lt 3) { throw "Exported MSI table '$TableName' has an invalid IDT structure." }
    $headers = $lines[0].Split([char]9)
    $rows = [System.Collections.Generic.List[object]]::new()
    for ($lineIndex = 3; $lineIndex -lt $lines.Count; $lineIndex++) {
        if ([string]::IsNullOrWhiteSpace($lines[$lineIndex])) { continue }
        $values = $lines[$lineIndex].Split([char]9)
        $row = [ordered]@{}
        for ($columnIndex = 0; $columnIndex -lt $headers.Count; $columnIndex++) {
            $value = if ($columnIndex -lt $values.Count) { $values[$columnIndex] } else { '' }
            $row[$headers[$columnIndex]] = $value
        }
        $rows.Add([pscustomobject]$row)
    }
    return $rows.ToArray()
}

function Invoke-MsiNonQuery([string]$Sql) {
    $script:stage = "open and execute MSI SQL statement: $Sql"
    $view = $script:database.OpenView($Sql)
    if ($null -eq $view) { throw "Windows Installer returned no view for SQL: $Sql" }
    try {
        $view.Execute()
    } finally {
        $view.Close()
    }
}

try {
    $stage = 'read MSI Shortcut table'
    $shortcutRows = @(Export-MsiTableRows 'Shortcut')
    $shortcutMatches = @($shortcutRows | Where-Object {
        $shortcutName = [string]$_.PSObject.Properties['Name'].Value
        -not [string]::IsNullOrWhiteSpace($shortcutName) -and
            ($shortcutName -eq 'Shadecode Student' -or $shortcutName.StartsWith('Shadecode Student|', [StringComparison]::OrdinalIgnoreCase))
    })
    if ($shortcutMatches.Count -ne 1) {
        $names = ($shortcutRows | ForEach-Object {
            $nameProperty = $_.PSObject.Properties['Name']
            if ($null -eq $nameProperty) { '<Name column missing>' } elseif ([string]::IsNullOrWhiteSpace([string]$nameProperty.Value)) { '<empty Name>' } else { [string]$nameProperty.Value }
        }) -join ', '
        $columns = if ($shortcutRows.Count -gt 0) { ($shortcutRows[0].PSObject.Properties.Name) -join ', ' } else { '<no rows exported>' }
        throw "Expected exactly one 'Shadecode Student' Start Menu shortcut; found $($shortcutMatches.Count). MSI shortcut names: $names. Exported columns: $columns"
    }

    $shortcutKey = $shortcutMatches[0].Shortcut
    if ([string]::IsNullOrWhiteSpace($shortcutKey)) {
        throw 'The matching MSI shortcut row has an empty Shortcut key.'
    }

    $stage = 'check for MsiShortcutProperty table'
    $tableRows = @(Export-MsiTableRows '_Tables')
    if (-not (@($tableRows | Where-Object { $_.Name -eq 'MsiShortcutProperty' }).Count)) {
        $create = "CREATE TABLE $tick" + "MsiShortcutProperty" + "$tick ($tick" + "MsiShortcutProperty" + "$tick CHAR(72) NOT NULL, $tick" + "Shortcut_" + "$tick CHAR(72) NOT NULL, $tick" + "PropertyKey" + "$tick CHAR(72) NOT NULL, $tick" + "PropVariantValue" + "$tick CHAR(255) NOT NULL, PRIMARY KEY $tick" + "MsiShortcutProperty" + "$tick)"
        Invoke-MsiNonQuery $create
    }

    $stage = 'remove any existing AppUserModelID row'
    $delete = "DELETE FROM $tick" + "MsiShortcutProperty" + "$tick WHERE $tick" + "Shortcut_" + "$tick='$shortcutKey' AND $tick" + "PropertyKey" + "$tick='System.AppUserModel.ID'"
    Invoke-MsiNonQuery $delete

    $stage = 'insert AppUserModelID row'
    $insert = "INSERT INTO $tick" + "MsiShortcutProperty" + "$tick ($tick" + "MsiShortcutProperty" + "$tick, $tick" + "Shortcut_" + "$tick, $tick" + "PropertyKey" + "$tick, $tick" + "PropVariantValue" + "$tick) VALUES ('ShadecodeStudentAppUserModelId', '$shortcutKey', 'System.AppUserModel.ID', 'com.shadecode.student.desktop')"
    Invoke-MsiNonQuery $insert

    $stage = 'commit MSI database transaction'
    $database.Commit()
    Write-Host "Registered com.shadecode.student.desktop on MSI shortcut '$shortcutKey'."
} catch {
    $details = $_.Exception.Message
    if ($_.ScriptStackTrace) { $details += [Environment]::NewLine + $_.ScriptStackTrace }
    throw "MSI AppUserModelID registration failed during stage '$stage'. $details"
} finally {
    $database = $null
    $installer = $null
    Remove-Item -LiteralPath $script:tempDirectory -Recurse -Force -ErrorAction SilentlyContinue
    [GC]::Collect()
    [GC]::WaitForPendingFinalizers()
}
