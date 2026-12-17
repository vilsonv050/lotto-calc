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
$name = 'stoloto-gzhl.txt'
$resource = 'Seed.' + $name
$work = Join-Path ([IO.Path]::GetTempPath()) ('fc-stolotohome-' + [Guid]::NewGuid().ToString('N'))
if (Test-Path -LiteralPath $work) { throw 'Duplicate test workspace.' }
$exe = Join-Path $work 'ArchiveTests.exe'
$seed = Join-Path $work $name
[void][IO.Directory]::CreateDirectory($work)
try {
    if ($LiveSeedDirectory) {
        $folder = [IO.Path]::GetFullPath($LiveSeedDirectory).TrimEnd('\','/')
        $data = $null
        foreach ($candidate in @($name, 'home.txt', 'archive.txt')) {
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
        [IO.File]::WriteAllText($seed, '1|2012-12-01 08:45:00|5,55,73,23,89,76,88,61,54,36,28,49,53,47,64,45,7,90,77,83,62,82,41,56,3,40,58,74,35,57,34,67,4,79,30,48,59,29,78,60,87,22,8,71,32,24,51,26,11,37,33,81,18,46,10,50,85,25,42,39,65,75,68,38,9,72,66,27,12,69,1,15,31,17,52,19,20,13,84,16,44,6,21,2,14,80|50|300000,212500,2250000,10000,1000,50|6,49,61,70,78,86|43,63,70,86' + [Environment]::NewLine, [Text.UTF8Encoding]::new($false))
    }
    & $compiler /nologo /target:exe /langversion:5 /codepage:65001 /warnaserror /r:System.Net.Http.dll /r:System.Web.Extensions.dll ("/resource:$seed,$resource") ("/out:" + $exe) (Join-Path $AppDir 'LotteryCalculatorArchive.cs') $module (Join-Path $PSScriptRoot 'StolotoHomeArchiveTests.cs')
    if ($LASTEXITCODE -ne 0) { throw 'Test compilation failed.' }
    if ($LiveSeedDirectory) { & $exe $work } else { & $exe }
    if ($LASTEXITCODE -ne 0) { throw 'Home archive tests failed.' }
} finally {
    foreach ($created in @($exe, $seed)) {
        if ([IO.File]::Exists($created)) { [IO.File]::Delete($created) }
    }
    [IO.Directory]::Delete($work, $false)
}
