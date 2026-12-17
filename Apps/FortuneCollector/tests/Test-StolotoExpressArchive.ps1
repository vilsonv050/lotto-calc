[CmdletBinding()]
param(
    [string] $AppDir,
    [string] $LiveSeedDirectory
)
$ErrorActionPreference = 'Stop'
if (-not $AppDir) { $AppDir = Split-Path -Parent $PSScriptRoot }
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$module = Join-Path $PSScriptRoot 'StolotoTop3Archive.cs'
if (-not (Test-Path -LiteralPath $module)) { $module = Join-Path $AppDir 'StolotoTop3Archive.cs' }
$name = 'stoloto-rocketbingo.txt'
$resource = 'Seed.' + $name
$work = Join-Path ([IO.Path]::GetTempPath()) ('fc-stolotoexpress-' + [Guid]::NewGuid().ToString('N'))
if (Test-Path -LiteralPath $work) { throw 'Duplicate test workspace.' }
$exe = Join-Path $work 'ArchiveTests.exe'
$seed = Join-Path $work $name
[void][IO.Directory]::CreateDirectory($work)
try {
    if ($LiveSeedDirectory) {
        $folder = [IO.Path]::GetFullPath($LiveSeedDirectory).TrimEnd('\','/')
        $data = $null
        foreach ($candidate in @($name, 'express.txt', 'archive.txt')) {
            $inputFile = Join-Path $folder $candidate
            if ([IO.File]::Exists($inputFile)) {
                if ((Get-Item -LiteralPath $inputFile).Length -gt 32MB) { throw 'Seed too large.' }
                $data = [IO.File]::ReadAllBytes($inputFile)
                break
            }
        }
        if ($null -eq $data) {
            # Read the installed package as bytes. Never invoke its entry point or load it from disk by name.
            $app = Join-Path (Split-Path -Parent $folder) 'FortuneCollector.exe'
            $assembly = [Reflection.Assembly]::Load([IO.File]::ReadAllBytes($app))
            $stream = $assembly.GetManifestResourceStream($resource)
            if ($null -eq $stream) { throw "Missing $resource in $app" }
            $copy = [IO.MemoryStream]::new()
            try {
                if ($stream.Length -le 0 -or $stream.Length -gt 32MB) { throw 'Invalid embedded seed length.' }
                $stream.CopyTo($copy)
                if ($copy.Length -ne $stream.Length) { throw 'Truncated embedded seed.' }
                $data = $copy.ToArray()
            } finally { $copy.Dispose(); $stream.Dispose() }
        }
        if ($data.Length -eq 0) { throw 'Empty archive.' }
        [IO.File]::WriteAllBytes($seed, $data)
    } else {
        # The offline fixture is a single verified row. Compile it into the test assembly too.
        [IO.File]::WriteAllText($seed, '58414|2024-05-25 07:47:30|36,63,59,2,8,18,56,34,74,45,67,60,40,22,71,19,10,61,21,5,3,50,47,54,64,48,65,38,41,53,35,14,70,7,12|60|0,0,1200,120,90|30,6,15,28,35' + [Environment]::NewLine, [Text.UTF8Encoding]::new($false))
    }
    & $compiler /nologo /target:exe /langversion:5 /codepage:65001 /warnaserror /r:System.Net.Http.dll /r:System.Web.Extensions.dll ("/resource:$seed,$resource") ("/out:" + $exe) (Join-Path $AppDir 'LotteryCalculatorArchive.cs') $module (Join-Path $PSScriptRoot 'StolotoExpressArchiveTests.cs')
    if ($LASTEXITCODE -ne 0) { throw 'Test compilation failed.' }
    if ($LiveSeedDirectory) { & $exe $work } else { & $exe }
    if ($LASTEXITCODE -ne 0) { throw 'Express archive tests failed.' }
} finally {
    foreach ($created in @($exe, $seed)) {
        if ([IO.File]::Exists($created)) { [IO.File]::Delete($created) }
    }
    [IO.Directory]::Delete($work, $false)
}
