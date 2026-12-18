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

function Get-MsiRows([object]$Db, [string]$Sql, [string[]]$ColumnNames) {
    $script:stage = "open and execute MSI SQL view: $Sql"
    $view = $Db.OpenView($Sql)
    if ($null -eq $view) { throw "Windows Installer returned no view for SQL: $Sql" }
    try {
        $view.Execute()
        while ($true) {
            $script:stage = "fetch MSI SQL rows: $Sql"
            $record = $view.Fetch()
            if ($null -eq $record) { break }
            $row = [ordered]@{}
            for ($i = 1; $i -le $record.FieldCount; $i++) {
                $column = if ($i -le $ColumnNames.Count) { $ColumnNames[$i - 1] } else { "Column$i" }
                $row[$column] = [string]$record.GetType().InvokeMember(
                    'StringData',
                    [System.Reflection.BindingFlags]::GetProperty,
                    $null,
                    $record,
                    @($i)
                )
            }
            [pscustomobject]$row
        }
    } finally {
        $view.Close()
    }
}

function Invoke-MsiNonQuery([object]$Db, [string]$Sql) {
    $script:stage = "open and execute MSI SQL statement: $Sql"
    $view = $Db.OpenView($Sql)
    if ($null -eq $view) { throw "Windows Installer returned no view for SQL: $Sql" }
    try {
        $view.Execute()
    } finally {
        $view.Close()
    }
}

try {
    $stage = 'read MSI Shortcut table'
    $shortcutSql = "SELECT $tick" + "Shortcut" + "$tick, $tick" + "Name" + "$tick FROM $tick" + "Shortcut" + "$tick"
    $shortcutRows = @(Get-MsiRows $database $shortcutSql @('Shortcut', 'Name'))
    $shortcutMatches = @($shortcutRows | Where-Object {
        $_.Name -eq 'Shadecode Student' -or $_.Name.StartsWith('Shadecode Student|')
    })
    if ($shortcutMatches.Count -ne 1) {
        $names = ($shortcutRows | ForEach-Object { $_.Name }) -join ', '
        throw "Expected exactly one 'Shadecode Student' Start Menu shortcut; found $($shortcutMatches.Count). MSI shortcut names: $names"
    }

    $shortcutKey = $shortcutMatches[0].Shortcut
    if ([string]::IsNullOrWhiteSpace($shortcutKey)) {
        throw 'The matching MSI shortcut row has an empty Shortcut key.'
    }

    $stage = 'check for MsiShortcutProperty table'
    $tableSql = "SELECT $tick" + "Name" + "$tick FROM $tick" + "_Tables" + "$tick WHERE $tick" + "Name" + "$tick='MsiShortcutProperty'"
    $tableRows = @(Get-MsiRows $database $tableSql @('Name'))
    if ($tableRows.Count -eq 0) {
        $create = "CREATE TABLE $tick" + "MsiShortcutProperty" + "$tick ($tick" + "MsiShortcutProperty" + "$tick CHAR(72) NOT NULL, $tick" + "Shortcut_" + "$tick CHAR(72) NOT NULL, $tick" + "PropertyKey" + "$tick CHAR(72) NOT NULL, $tick" + "PropVariantValue" + "$tick CHAR(255) NOT NULL, PRIMARY KEY $tick" + "MsiShortcutProperty" + "$tick)"
        Invoke-MsiNonQuery $database $create
    }

    $stage = 'remove any existing AppUserModelID row'
    $delete = "DELETE FROM $tick" + "MsiShortcutProperty" + "$tick WHERE $tick" + "Shortcut_" + "$tick='$shortcutKey' AND $tick" + "PropertyKey" + "$tick='System.AppUserModel.ID'"
    Invoke-MsiNonQuery $database $delete

    $stage = 'insert AppUserModelID row'
    $insert = "INSERT INTO $tick" + "MsiShortcutProperty" + "$tick ($tick" + "MsiShortcutProperty" + "$tick, $tick" + "Shortcut_" + "$tick, $tick" + "PropertyKey" + "$tick, $tick" + "PropVariantValue" + "$tick) VALUES ('ShadecodeStudentAppUserModelId', '$shortcutKey', 'System.AppUserModel.ID', 'com.shadecode.student.desktop')"
    Invoke-MsiNonQuery $database $insert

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
    [GC]::Collect()
    [GC]::WaitForPendingFinalizers()
}
