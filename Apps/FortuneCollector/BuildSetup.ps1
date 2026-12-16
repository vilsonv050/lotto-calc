[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string] $PayloadDirectory,

    [Parameter(Mandatory = $true)]
    [string] $OutputFile,

    [Parameter(Mandatory = $true)]
    [string] $UpdatePackage,

    [Parameter(Mandatory = $true)]
    [string] $VersionSource,

    [Parameter(Mandatory = $true)]
    [string] $Version
)

$ErrorActionPreference = 'Stop'
$payloadPath = (Resolve-Path -LiteralPath $PayloadDirectory).ProviderPath
if (-not [IO.Directory]::Exists($payloadPath)) {
    throw "Payload directory not found: $payloadPath"
}

$requiredFiles = @(
    'FortuneCollector.exe',
    'Seed\stoloto-all.txt',
    'Seed\stoloto-rapido-start.txt',
    'Seed\stoloto-rapido-drive.txt',
    'Seed\stoloto-rapido-ultra.txt',
    'Seed\stoloto-rapido-pro.txt',
    'Seed\stoloto-6x45.txt',
    'Seed\stoloto-4x20.txt',
    'Seed\stoloto-4x20mini.txt',
    'Seed\stoloto-7x49new.txt',
    'Calculators\Lottery\stoloto-common.mjs',
    'Calculators\Lottery\stolotoall.html',
    'Calculators\Lottery\stolotorapido.html',
    'Calculators\Lottery\stolotodrive.html',
    'Calculators\Lottery\stoloto-assets.zip',
    'Calculators\Lottery\stolotoall.mjs',
    'Calculators\Lottery\stolotorapido.mjs',
    'Calculators\Lottery\stolotodrive.mjs',
    'Calculators\Lottery\stolotoall-math.mjs',
    'Calculators\Lottery\stolotorapido-math.mjs',
    'Calculators\Lottery\stolotodrive-math.mjs',
    'Calculators\Lottery\stolotoall-logo.svg',
    'Calculators\Lottery\stolotorapido-logo.png',
    'Calculators\Lottery\stolotodrive-logo.png',
    'Calculators\Lottery\stolotoall.css',
    'Calculators\Lottery\stolotorapido.css',
    'Calculators\Lottery\stolotodrive.css',
    'Seed\stoloto-top3.txt',
    'Calculators\Lottery\stoloto3.html',
    'Calculators\Lottery\stoloto3.mjs',
    'Calculators\Lottery\stoloto3-math.mjs',
    'Calculators\Lottery\stoloto3-tickets.mjs',
    'Calculators\Lottery\stoloto.css',
    'Calculators\Lottery\stoloto-logo.svg',
    'Calculators\Lottery\stoloto3-logo.svg',
    'Microsoft.Web.WebView2.Core.dll',
    'Microsoft.Web.WebView2.WinForms.dll',
    'WebView2Loader.dll',
    'profiles.json',
    'BrowserArchive.js',
    'Seed\fortune.txt',
    'Seed\top.txt',
    'Seed\super8.txt',
    'Seed\great8.txt',
    'Seed\big8.txt',
    'Seed\bank8.txt',
    'Calculators\Lottery\eights.html',
    'Calculators\Lottery\eights.mjs',
    'Calculators\Lottery\eights-math.mjs',
    'Calculators\Lottery\eights.css',
    'Seed\trilogy.txt',
    'Calculators\SF-Center.html',
    'Calculators\Lottery\top.html',
    'Calculators\Lottery\trilogy.html',
    'Calculators\Lottery\ui.mjs',
    'Calculators\Lottery\math.mjs',
    'Calculators\Lottery\help.mjs',
    'Calculators\Lottery\generator.mjs',
    'Calculators\Lottery\styles.css'
)
foreach ($file in $requiredFiles) {
    if (-not [IO.File]::Exists((Join-Path $payloadPath $file))) {
        throw "Payload is missing a required file: $file"
    }
}

$outputPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputFile)
$updatePath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($UpdatePackage)
$payloadPrefix = $payloadPath.TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
if (-not $outputPath.EndsWith('.exe', [StringComparison]::OrdinalIgnoreCase)) {
    throw 'OutputFile must be an .exe file.'
}
if (-not $updatePath.EndsWith('.zip', [StringComparison]::OrdinalIgnoreCase) -or
    $updatePath.StartsWith($payloadPrefix, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'UpdatePackage must be a .zip file outside PayloadDirectory.'
}
if ($outputPath.StartsWith($payloadPrefix, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'OutputFile must be outside PayloadDirectory.'
}

$frameworkDirectory = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$compiler = Join-Path $frameworkDirectory 'csc.exe'
if (-not [IO.File]::Exists($compiler)) {
    throw '.NET Framework 4.8 Framework64 csc.exe was not found.'
}

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$scratchDirectory = Join-Path ([IO.Path]::GetTempPath()) ('FortuneCollector-setup-build-' + [Guid]::NewGuid().ToString('N'))
[void] [IO.Directory]::CreateDirectory($scratchDirectory)
$archive = Join-Path $scratchDirectory 'Payload.zip'
$builtSetup = Join-Path $scratchDirectory 'Setup.exe'
$builtManifest = Join-Path $scratchDirectory 'setup.manifest'
$helper = Join-Path $payloadPath 'FortuneUpdater.exe'

function Copy-ReleaseArtifact($source, $destination) {
    [void] [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($destination))
    $pending = $destination + '.' + [Guid]::NewGuid().ToString('N') + '.tmp'
    try {
        [IO.File]::Copy($source, $pending)
        if ([IO.File]::Exists($destination)) { [IO.File]::Replace($pending, $destination, [System.Management.Automation.Language.NullString]::Value) }
        else { [IO.File]::Move($pending, $destination) }
    } finally {
        if ([IO.File]::Exists($pending)) { [IO.File]::Delete($pending) }
    }
}

try {
    $template = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'setup.manifest'))
    $template = $template.Replace('version="1.2.1.0"', ('version="' + $Version + '.0"'))
    [IO.File]::WriteAllText($builtManifest, $template, [Text.UTF8Encoding]::new($false))
    $compilerArguments = @(
        '/nologo',
        '/langversion:5',
        '/utf8output',
        '/target:winexe',
        '/platform:anycpu',
        '/optimize+',
        "/win32manifest:$builtManifest",
        "/win32icon:$(Join-Path $PSScriptRoot 'FortuneCollector.ico')",
        "/reference:$(Join-Path $frameworkDirectory 'System.IO.Compression.dll')",
        "/reference:$(Join-Path $frameworkDirectory 'System.Drawing.dll')",
        "/reference:$(Join-Path $frameworkDirectory 'System.Windows.Forms.dll')",
        "/reference:$(Join-Path $frameworkDirectory 'System.Security.dll')",
        $VersionSource,
        (Join-Path $PSScriptRoot 'Setup.cs')
    )
    & $compiler '/define:UPDATER' "/out:$helper" @compilerArguments
    if ($LASTEXITCODE -ne 0 -or -not [IO.File]::Exists($helper)) {
        throw "Updater compilation failed with code $LASTEXITCODE."
    }
    [IO.Compression.ZipFile]::CreateFromDirectory($payloadPath, $archive, [IO.Compression.CompressionLevel]::Optimal, $false)
    $checkZip = [IO.Compression.ZipFile]::OpenRead($archive)
    try {
        if ($checkZip.Entries.Count -gt 64) { throw 'This update exceeds the 64-file limit of existing clients.' }
    } finally { $checkZip.Dispose() }
    & $compiler "/out:$builtSetup" "/resource:$archive,FortuneCollector.Setup.Payload" @compilerArguments
    if ($LASTEXITCODE -ne 0 -or -not [IO.File]::Exists($builtSetup)) {
        throw "Setup compilation failed with code $LASTEXITCODE."
    }

    Copy-ReleaseArtifact $builtSetup $outputPath
    Copy-ReleaseArtifact $archive $updatePath
    Get-Item -LiteralPath $outputPath, $updatePath
}
finally {
    foreach ($artifact in @($archive, $builtSetup, $builtManifest)) {
        if ([IO.File]::Exists($artifact)) {
            [IO.File]::Delete($artifact)
        }
    }
    if ([IO.Directory]::Exists($scratchDirectory) -and [IO.Directory]::GetFileSystemEntries($scratchDirectory).Length -eq 0) {
        [IO.Directory]::Delete($scratchDirectory)
    }
}
