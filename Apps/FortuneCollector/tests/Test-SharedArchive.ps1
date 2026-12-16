$ErrorActionPreference = 'Stop'
$app = Split-Path -Parent $PSScriptRoot
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$exe = Join-Path ([IO.Path]::GetTempPath()) ('fc-shared-' + [Guid]::NewGuid().ToString('N') + '.exe')
try {
    & $compiler /nologo /target:exe /langversion:5 /codepage:65001 /warnaserror /r:System.Net.Http.dll /r:System.Web.Extensions.dll ("/out:" + $exe) (Join-Path $app 'GitHubArchive.cs') (Join-Path $app 'LotteryCalculatorArchive.cs') (Join-Path $app 'LotterySharedArchive.cs') (Join-Path $PSScriptRoot 'LotterySharedArchiveTests.cs')
    if ($LASTEXITCODE -ne 0) { throw 'Test compilation failed.' }
    & $exe
    if ($LASTEXITCODE -ne 0) { throw 'Archive synchronization failed.' }
} finally {
    if (Test-Path -LiteralPath $exe) { Remove-Item -LiteralPath $exe }
}
