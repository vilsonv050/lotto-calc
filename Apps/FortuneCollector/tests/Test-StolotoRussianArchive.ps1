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
$name = 'stoloto-ruslotto.txt'
$resource = 'Seed.' + $name
$work = Join-Path ([IO.Path]::GetTempPath()) ('fc-stolotorussian-' + [Guid]::NewGuid().ToString('N'))
if (Test-Path -LiteralPath $work) { throw 'Duplicate test workspace.' }
$exe = Join-Path $work 'ArchiveTests.exe'
$seed = Join-Path $work $name
[void][IO.Directory]::CreateDirectory($work)
try {
    if ($LiveSeedDirectory) {
        $folder = [IO.Path]::GetFullPath($LiveSeedDirectory).TrimEnd('\','/')
        $data = $null
        foreach ($candidate in @($name, 'russian.txt', 'archive.txt')) {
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
        [IO.File]::WriteAllText($seed, '891|2011-11-06 08:15:00|84,47,66,42,81,18,85,10,61,36,51,4,3,62,7,41,38,27,80,75,65,19,58,77,43,2,60,13,76,48,57,1,24,89,37,74,69,11,22,39,9,14,45,64,44,21,46,33,31,23,29,73,82,6,56,50,28,16,90,63,8,54,17,53,68,12,83,59,72,15,35,20,78,34,49,86,30,32,87,40,79,52,67,5,71|50|250000,500000,500000,30000,10000,5000,3000,1001,800,600,401,300,201,152,150,149,147,146,145,143,142,140|10,37,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85|25,26,55,70,88' + [Environment]::NewLine, [Text.UTF8Encoding]::new($false))
    }
    & $compiler /nologo /target:exe /langversion:5 /codepage:65001 /warnaserror /r:System.Net.Http.dll /r:System.Web.Extensions.dll ("/resource:$seed,$resource") ("/out:" + $exe) (Join-Path $AppDir 'LotteryCalculatorArchive.cs') $module (Join-Path $PSScriptRoot 'StolotoRussianArchiveTests.cs')
    if ($LASTEXITCODE -ne 0) { throw 'Test compilation failed.' }
    if ($LiveSeedDirectory) { & $exe $work } else { & $exe }
    if ($LASTEXITCODE -ne 0) { throw 'Russian archive tests failed.' }
} finally {
    foreach ($created in @($exe, $seed)) {
        if ([IO.File]::Exists($created)) { [IO.File]::Delete($created) }
    }
    [IO.Directory]::Delete($work, $false)
}
