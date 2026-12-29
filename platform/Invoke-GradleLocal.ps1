[CmdletBinding(PositionalBinding = $false)]
param(
    [string]$JavaHome = $(if ($env:JAVA_HOME) { $env:JAVA_HOME } else { "E:\Java\jdk-17" }),
    [string]$GradleUserHome = $(if ($env:GRADLE_USER_HOME) { $env:GRADLE_USER_HOME } else { "E:\.gradle" }),
    [string]$TempDir = "E:\.tmp",
    [string]$GradleExecutable = "E:\Tools\gradle-8.13\bin\gradle.bat",
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$GradleArgs = @(":shared:allTests", ":desktopApp:test", ":desktopApp:compileKotlin")
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath (Join-Path $JavaHome "bin\java.exe") -PathType Leaf)) {
    throw "JDK 17 was not found at '$JavaHome'. Pass -JavaHome or set JAVA_HOME."
}
if (-not (Test-Path -LiteralPath $GradleExecutable -PathType Leaf)) {
    throw "Gradle 8.13 was not found at '$GradleExecutable'. Pass -GradleExecutable or install Gradle 8.13 on E:."
}

New-Item -ItemType Directory -Force -Path $GradleUserHome, $TempDir | Out-Null

$env:JAVA_HOME = $JavaHome
$env:GRADLE_USER_HOME = $GradleUserHome
$env:TEMP = $TempDir
$env:TMP = $TempDir
$env:PATH = "$(Join-Path $JavaHome 'bin');$env:PATH"

Push-Location $PSScriptRoot
try {
    & $GradleExecutable -g $GradleUserHome @GradleArgs --no-daemon `
        "-Djava.io.tmpdir=$TempDir" `
        "-Djavax.net.ssl.trustStoreType=Windows-ROOT" `
        "-Dorg.gradle.internal.http.connectionTimeout=60000" `
        "-Dorg.gradle.internal.http.socketTimeout=180000"
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }
}
finally {
    Pop-Location
}
