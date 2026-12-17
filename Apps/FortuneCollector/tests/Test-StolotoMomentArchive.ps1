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
$name = 'stoloto-lovi_moment.txt'
$resource = 'Seed.' + $name
$work = Join-Path ([IO.Path]::GetTempPath()) ('fc-stolotomoment-' + [Guid]::NewGuid().ToString('N'))
if (Test-Path -LiteralPath $work) { throw 'Duplicate test workspace.' }
$exe = Join-Path $work 'ArchiveTests.exe'
$seed = Join-Path $work $name
[void][IO.Directory]::CreateDirectory($work)
try {
    if ($LiveSeedDirectory) {
        $folder = [IO.Path]::GetFullPath($LiveSeedDirectory).TrimEnd('\','/')
        $data = $null
        foreach ($candidate in @($name, 'moment.txt', 'archive.txt')) {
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
        [IO.File]::WriteAllText($seed, '1|2026-02-07 23:45:30|16,20,4,7,9,14,10,6|1|7|0,0,0,0,0,0,30,10,0' + [Environment]::NewLine, [Text.UTF8Encoding]::new($false))
    }
    & $compiler /nologo /target:exe /langversion:5 /codepage:65001 /warnaserror /r:System.Net.Http.dll /r:System.Web.Extensions.dll ("/resource:$seed,$resource") ("/out:" + $exe) (Join-Path $AppDir 'LotteryCalculatorArchive.cs') $module (Join-Path $PSScriptRoot 'StolotoMomentArchiveTests.cs')
    if ($LASTEXITCODE -ne 0) { throw 'Test compilation failed.' }
    if ($LiveSeedDirectory) { & $exe $work } else { & $exe }
    if ($LASTEXITCODE -ne 0) { throw 'Moment archive tests failed.' }
} finally {
    foreach ($created in @($exe, $seed)) {
        if ([IO.File]::Exists($created)) { [IO.File]::Delete($created) }
    }
    [IO.Directory]::Delete($work, $false)
}
