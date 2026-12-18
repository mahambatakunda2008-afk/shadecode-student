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
    $filePath = Join-Path $script:tempDirectory $fileName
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

function Insert-MsiRecord([string]$TableName, [string[]]$Values) {
    $script:stage = "open MSI table '$TableName' for record insertion"
    # MSI SQL accepts ordinary identifiers here; keep the query aligned with
    # the documented COM automation examples (SELECT * FROM TableName).
    $sql = "SELECT * FROM " + $TableName
    $view = $script:database.OpenView($sql)
    if ($null -eq $view) { throw "Windows Installer returned no view for SQL: $sql" }
    try {
        $view.Execute()
        $record = $script:installer.CreateRecord($Values.Count)
        for ($index = 0; $index -lt $Values.Count; $index++) {
            $record.StringData($index + 1) = $Values[$index]
        }
        $script:stage = "insert record into MSI table '$TableName'"
        # msiViewModifyInsert = 1. Use the Windows Installer view API rather
        # than INSERT SQL, which is rejected by the MSI SQL parser.
        $view.Modify(1, $record)
    } finally {
        $view.Close()
    }
}

function Test-MsiTableExists([string]$TableName) {
    $script:stage = "check whether MSI table '$TableName' exists"
    # The WindowsInstaller COM automation object does not expose the native
    # database IsTablePersistent method. Query the internal _Tables catalog.
    $sql = "SELECT $tick" + "Name" + "$tick FROM $tick" + "_Tables" + "$tick WHERE $tick" + "Name" + "$tick='$TableName'"
    $view = $script:database.OpenView($sql)
    if ($null -eq $view) { throw "Windows Installer returned no view for SQL: $sql" }
    try {
        $view.Execute()
        $record = $view.Fetch()
        return ($null -ne $record)
    } finally {
        $view.Close()
    }
}

try {
    $stage = 'read MSI Directory table'
    $directoryRows = @(Export-MsiTableRows 'Directory')
    $directoryParents = @{}
    foreach ($directoryRow in $directoryRows) {
        $directoryParents[[string]$directoryRow.Directory] = [string]$directoryRow.Directory_Parent
    }

    $stage = 'read MSI Shortcut table'
    $shortcutRows = @(Export-MsiTableRows 'Shortcut')
    # MSI stores long file names as "8.3 name|long name". Match the long
    # portion, then use the Directory ancestry to distinguish Start Menu
    # from Desktop shortcuts when both display the same product name.
    $namedShortcuts = @($shortcutRows | Where-Object {
        $storedName = [string]$_.Name
        if ([string]::IsNullOrWhiteSpace($storedName)) { return $false }
        $separator = $storedName.LastIndexOf('|')
        $longName = if ($separator -ge 0) { $storedName.Substring($separator + 1) } else { $storedName }
        $longName -eq 'Shadecode Student'
    })

    $startMenuMatches = @($namedShortcuts | Where-Object {
        $directoryId = [string]$_.Directory_
        $visited = @{}
        while (-not [string]::IsNullOrWhiteSpace($directoryId) -and -not $visited.ContainsKey($directoryId)) {
            if ($directoryId -eq 'ProgramMenuFolder') { return $true }
            $visited[$directoryId] = $true
            if (-not $directoryParents.ContainsKey($directoryId)) { break }
            $directoryId = $directoryParents[$directoryId]
        }
        return $false
    })

    if ($startMenuMatches.Count -ne 1) {
        $details = ($namedShortcuts | ForEach-Object {
            "Shortcut=$($_.Shortcut); Directory_=$($_.Directory_); Name=$($_.Name)"
        }) -join ' || '
        throw "Expected exactly one 'Shadecode Student' shortcut beneath ProgramMenuFolder; found $($startMenuMatches.Count). Matching MSI rows: $details"
    }

    $shortcutKey = [string]$startMenuMatches[0].Shortcut
    if ([string]::IsNullOrWhiteSpace($shortcutKey)) {
        throw 'The matching MSI Start Menu shortcut has an empty Shortcut key.'
    }

    $stage = 'check for MsiShortcutProperty table'
    # Inspect the internal _Tables catalog through the COM-supported SQL view.
    $hasShortcutPropertyTable = Test-MsiTableExists 'MsiShortcutProperty'
    if (-not $hasShortcutPropertyTable) {
        $create = "CREATE TABLE $tick" + "MsiShortcutProperty" + "$tick ($tick" + "MsiShortcutProperty" + "$tick CHAR(72) NOT NULL, $tick" + "Shortcut_" + "$tick CHAR(72) NOT NULL, $tick" + "PropertyKey" + "$tick CHAR(72) NOT NULL, $tick" + "PropVariantValue" + "$tick CHAR(255) NOT NULL, PRIMARY KEY $tick" + "MsiShortcutProperty" + "$tick)"
        Invoke-MsiNonQuery $create
    }

    # The MSI is freshly generated for this build, so the property table has no
    # prior AppUserModelID row to remove. Avoid a DELETE against the MSI table:
    # Windows Installer rejects that operation for this generated table.

    $stage = 'insert AppUserModelID row'
    # Insert through the Windows Installer view API. MSI SQL does not
    # accept INSERT statements through OpenView on this generated table.
    Insert-MsiRecord 'MsiShortcutProperty' @(
        'ShadecodeStudentAppUserModelId',
        $shortcutKey,
        'System.AppUserModel.ID',
        'com.shadecode.student.desktop'
    )

    $stage = 'verify AppUserModelID row'
    $propertyRows = @(Export-MsiTableRows 'MsiShortcutProperty')
    $registeredRow = @($propertyRows | Where-Object {
        [string]$_.MsiShortcutProperty -eq 'ShadecodeStudentAppUserModelId' -and
        [string]$_.Shortcut_ -eq $shortcutKey -and
        [string]$_.PropertyKey -eq 'System.AppUserModel.ID' -and
        [string]$_.PropVariantValue -eq 'com.shadecode.student.desktop'
    })
    if ($registeredRow.Count -ne 1) {
        throw "Expected exactly one verified AppUserModelID row for shortcut '$shortcutKey'; found $($registeredRow.Count)."
    }

    $stage = 'commit MSI database transaction'
    $database.Commit()
    Write-Host "Registered com.shadecode.student.desktop on MSI Start Menu shortcut '$shortcutKey'."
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
