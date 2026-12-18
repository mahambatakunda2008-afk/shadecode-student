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

function Get-MsiRows([object]$Db, [string]$Sql) {
    $script:stage = "open and execute MSI SQL view: $Sql"
    $view = $Db.OpenView($Sql)
    if ($null -eq $view) { throw "Windows Installer returned no view for SQL: $Sql" }
    try {
        $view.Execute()
        while ($true) {
            $script:stage = "fetch MSI SQL rows: $Sql"
            $record = $view.Fetch()
            if ($null -eq $record) { break }
            $fieldValues = [System.Collections.Generic.List[string]]::new()
            for ($i = 1; $i -le $record.FieldCount; $i++) {
                $fieldValues.Add([string]$record.StringData($i))
            }
            [pscustomobject]@{ Fields = $fieldValues.ToArray() }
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
    $shortcutRows = @(Get-MsiRows $database 'SELECT `Shortcut`, `Name` FROM `Shortcut`')
    $shortcutMatches = @($shortcutRows | Where-Object { $_.Fields.Count -ge 2 -and $_.Fields[1] -match '^Shadecode Student(?:\|.*)?
    $stage = 'check for MsiShortcutProperty table'
    $tableRows = @(Get-MsiRows $database "SELECT `Name` FROM `_Tables` WHERE `Name`='MsiShortcutProperty'")
    if ($tableRows.Count -eq 0) {
        $create = 'CREATE TABLE `MsiShortcutProperty` (`MsiShortcutProperty` CHAR(72) NOT NULL, `Shortcut_` CHAR(72) NOT NULL, `PropertyKey` CHAR(72) NOT NULL, `PropVariantValue` CHAR(255) NOT NULL, PRIMARY KEY `MsiShortcutProperty`)'
        Invoke-MsiNonQuery $database $create
    }

    $stage = 'remove any existing AppUserModelID row'
    Invoke-MsiNonQuery $database "DELETE FROM `MsiShortcutProperty` WHERE `Shortcut_`='$shortcutKey' AND `PropertyKey`='System.AppUserModel.ID'"

    $stage = 'insert AppUserModelID row'
    Invoke-MsiNonQuery $database "INSERT INTO `MsiShortcutProperty` (`MsiShortcutProperty`, `Shortcut_`, `PropertyKey`, `PropVariantValue`) VALUES ('ShadecodeStudentAppUserModelId', '$shortcutKey', 'System.AppUserModel.ID', 'com.shadecode.student.desktop')"

    $stage = 'commit MSI database transaction'
    $database.Commit()
    Write-Host "Registered com.shadecode.student.desktop on MSI shortcut '$shortcutKey'."
} catch {
    $details = $_.Exception.Message
    if ($_.ScriptStackTrace) { $details += "`n$($_.ScriptStackTrace)" }
    throw "MSI AppUserModelID registration failed during stage '$stage'. $details"
} finally {
    $database = $null
    $installer = $null
    [GC]::Collect()
    [GC]::WaitForPendingFinalizers()
}
 })
    if ($shortcutMatches.Count -ne 1) {
        $names = ($shortcutRows | ForEach-Object { if ($_.Fields.Count -ge 2) { $_.Fields[1] } else { '<row without two fields>' } }) -join ', '
        throw "Expected exactly one 'Shadecode Student' Start Menu shortcut; found $($shortcutMatches.Count). MSI shortcut names: $names"
    }

    $shortcutKey = $shortcutMatches[0].Fields[0]
    $stage = 'check for MsiShortcutProperty table'
    $tableRows = @(Get-MsiRows $database "SELECT `Name` FROM `_Tables` WHERE `Name`='MsiShortcutProperty'")
    if ($tableRows.Count -eq 0) {
        $create = 'CREATE TABLE `MsiShortcutProperty` (`MsiShortcutProperty` CHAR(72) NOT NULL, `Shortcut_` CHAR(72) NOT NULL, `PropertyKey` CHAR(72) NOT NULL, `PropVariantValue` CHAR(255) NOT NULL, PRIMARY KEY `MsiShortcutProperty`)'
        Invoke-MsiNonQuery $database $create
    }

    $stage = 'remove any existing AppUserModelID row'
    Invoke-MsiNonQuery $database "DELETE FROM `MsiShortcutProperty` WHERE `Shortcut_`='$shortcutKey' AND `PropertyKey`='System.AppUserModel.ID'"

    $stage = 'insert AppUserModelID row'
    Invoke-MsiNonQuery $database "INSERT INTO `MsiShortcutProperty` (`MsiShortcutProperty`, `Shortcut_`, `PropertyKey`, `PropVariantValue`) VALUES ('ShadecodeStudentAppUserModelId', '$shortcutKey', 'System.AppUserModel.ID', 'com.shadecode.student.desktop')"

    $stage = 'commit MSI database transaction'
    $database.Commit()
    Write-Host "Registered com.shadecode.student.desktop on MSI shortcut '$shortcutKey'."
} catch {
    $details = $_.Exception.Message
    if ($_.ScriptStackTrace) { $details += "`n$($_.ScriptStackTrace)" }
    throw "MSI AppUserModelID registration failed during stage '$stage'. $details"
} finally {
    $database = $null
    $installer = $null
    [GC]::Collect()
    [GC]::WaitForPendingFinalizers()
}
