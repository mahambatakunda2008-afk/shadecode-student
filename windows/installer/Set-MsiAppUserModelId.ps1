[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$MsiPath
)

$ErrorActionPreference = 'Stop'
$resolvedMsi = (Resolve-Path -LiteralPath $MsiPath).Path
$installer = New-Object -ComObject WindowsInstaller.Installer
$database = $installer.OpenDatabase($resolvedMsi, 1) # msiOpenDatabaseModeTransact

function Invoke-MsiSql([object]$Db, [string]$Sql) {
    $view = $Db.OpenView($Sql)
    try {
        $view.Execute()
        return $view
    } catch {
        $view.Close()
        throw
    }
}

function Get-MsiRows([object]$Db, [string]$Sql) {
    $view = Invoke-MsiSql $Db $Sql
    try {
        while ($record = $view.Fetch()) {
            $values = @()
            for ($i = 1; $i -le $record.FieldCount; $i++) {
                $values += $record.StringData($i)
            }
            ,$values
        }
    } finally {
        $view.Close()
    }
}

try {
    $shortcutRows = @(Get-MsiRows $database 'SELECT \`Shortcut\`, \`Name\` FROM \`Shortcut\`')
    $matches = @($shortcutRows | Where-Object { $_[1] -match '^Shadecode Student(?:\|.*)?$' })
    if ($matches.Count -ne 1) {
        $names = ($shortcutRows | ForEach-Object { $_[1] }) -join ', '
        throw "Expected exactly one 'Shadecode Student' Start Menu shortcut; found $($matches.Count). MSI shortcut names: $names"
    }

    $shortcutKey = $matches[0][0]
    $tableRows = @(Get-MsiRows $database "SELECT \`Name\` FROM \`_Tables\` WHERE \`Name\`='MsiShortcutProperty'")
    if ($tableRows.Count -eq 0) {
        $create = 'CREATE TABLE \`MsiShortcutProperty\` (\`MsiShortcutProperty\` CHAR(72) NOT NULL, \`Shortcut_\` CHAR(72) NOT NULL, \`PropertyKey\` CHAR(72) NOT NULL, \`PropVariantValue\` CHAR(255) NOT NULL, PRIMARY KEY \`MsiShortcutProperty\`)'
        $view = Invoke-MsiSql $database $create
        $view.Close()
    }

    $delete = Invoke-MsiSql $database "DELETE FROM \`MsiShortcutProperty\` WHERE \`Shortcut_\`='$shortcutKey' AND \`PropertyKey\`='System.AppUserModel.ID'"
    $delete.Close()

    $insert = Invoke-MsiSql $database "INSERT INTO \`MsiShortcutProperty\` (\`MsiShortcutProperty\`, \`Shortcut_\`, \`PropertyKey\`, \`PropVariantValue\`) VALUES ('ShadecodeStudentAppUserModelId', '$shortcutKey', 'System.AppUserModel.ID', 'com.shadecode.student.desktop')"
    $insert.Close()
    $database.Commit()

    Write-Host "Registered com.shadecode.student.desktop on MSI shortcut '$shortcutKey'."
} finally {
    $database = $null
    $installer = $null
    [GC]::Collect()
    [GC]::WaitForPendingFinalizers()
}