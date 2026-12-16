[CmdletBinding()]
param(
    [string] $AppDir,
    [string] $LiveSeedDirectory
)
$ErrorActionPreference = 'Stop'
if (-not $AppDir) { $AppDir = Split-Path -Parent $PSScriptRoot }
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$exe = Join-Path ([IO.Path]::GetTempPath()) ('fc-stolotorapido-' + [Guid]::NewGuid().ToString('N') + '.exe')
$module = Join-Path $PSScriptRoot 'StolotoTop3Archive.cs'
if (-not (Test-Path -LiteralPath $module)) { $module = Join-Path $AppDir 'StolotoTop3Archive.cs' }
try {
    & $compiler /nologo /target:exe /langversion:5 /codepage:65001 /warnaserror /r:System.Net.Http.dll /r:System.Web.Extensions.dll ("/out:" + $exe) (Join-Path $AppDir 'LotteryCalculatorArchive.cs') $module (Join-Path $PSScriptRoot 'StolotoRapidoArchiveTests.cs')
    if ($LASTEXITCODE -ne 0) { throw 'Test compilation failed.' }
    if ($LiveSeedDirectory) { & $exe $LiveSeedDirectory } else { & $exe }
    if ($LASTEXITCODE -ne 0) { throw 'Rapido Start archive tests failed.' }
} finally {
    if (Test-Path -LiteralPath $exe) { Remove-Item -LiteralPath $exe }
}
