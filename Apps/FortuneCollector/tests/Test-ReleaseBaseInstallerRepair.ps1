param(
    [string] $PackagePath,
    [string] $ExpectedVersion
)

$ErrorActionPreference = 'Stop'
if ([bool]$PackagePath -ne [bool]$ExpectedVersion) {
    throw 'PackagePath and ExpectedVersion must be supplied together.'
}

$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$compiler = Join-Path $framework 'csc.exe'
if (-not (Test-Path -LiteralPath $compiler -PathType Leaf)) {
    throw 'The .NET Framework C# compiler was not found.'
}
$source = Join-Path (Split-Path -Parent $PSScriptRoot) 'Setup.cs'
$tests = Join-Path $PSScriptRoot 'ReleaseBaseInstallerRepairTests.cs'
$tempParent = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\', '/')
$temp = Join-Path $tempParent ('FortuneCollector-InstallerTests-' + [guid]::NewGuid().ToString('N'))
if (Test-Path -LiteralPath $temp) { throw 'The temporary test directory already exists.' }
[void][IO.Directory]::CreateDirectory($temp)
try {
    $runner = Join-Path $temp 'InstallerRepairTests.exe'
    & $compiler '/nologo' '/langversion:5' '/target:exe' '/main:InstallerRepairTests' "/out:$runner" `
        "/reference:$(Join-Path $framework 'System.IO.Compression.dll')" `
        "/reference:$(Join-Path $framework 'System.Drawing.dll')" `
        "/reference:$(Join-Path $framework 'System.Windows.Forms.dll')" `
        "/reference:$(Join-Path $framework 'System.Security.dll')" $source $tests
    if ($LASTEXITCODE -ne 0) { throw "Test compilation failed ($LASTEXITCODE)." }
    if ($PackagePath) {
        $resolvedPackage = (Resolve-Path -LiteralPath $PackagePath).ProviderPath
        & $runner $temp $resolvedPackage $ExpectedVersion
    } else {
        & $runner $temp
    }
    if ($LASTEXITCODE -ne 0) { throw "Installer repair tests failed ($LASTEXITCODE)." }
} finally {
    $resolved = [IO.Path]::GetFullPath($temp)
    $parent = [IO.Path]::GetDirectoryName($resolved).TrimEnd('\', '/')
    $name = [IO.Path]::GetFileName($resolved)
    if ($parent -eq $tempParent -and $name -match '^FortuneCollector-InstallerTests-[0-9a-f]{32}$' `
        -and ([IO.File]::GetAttributes($resolved) -band [IO.FileAttributes]::ReparsePoint) -eq 0) {
        [IO.Directory]::Delete($resolved, $true)
    } else {
        throw "Unexpected temporary directory path: $resolved"
    }
}
