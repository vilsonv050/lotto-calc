[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string] $SeedFile,

    [Parameter(Mandatory = $true)]
    [string] $CalculatorFile,

    [string] $OutputFile,

    [string] $UpdatePackage,

    [string] $WebViewPackage
)

$ErrorActionPreference = 'Stop'
$OutputFile = if ($OutputFile) { $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($OutputFile) }
    else { Join-Path $PSScriptRoot 'dist\Setup.exe' }
if (-not $UpdatePackage) { $UpdatePackage = Join-Path ([IO.Path]::GetDirectoryName($OutputFile)) 'FortuneCollector-update.zip' }
$version = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'VERSION')).Trim()
if ($version -notmatch '^(0|[1-9]\d{0,3})(\.(0|[1-9]\d{0,3})){2}$') { throw 'Invalid VERSION.' }
$icon = Join-Path $PSScriptRoot 'FortuneCollector.ico'
$seed = (Resolve-Path -LiteralPath $SeedFile).ProviderPath
$calculator = (Resolve-Path -LiteralPath $CalculatorFile).ProviderPath
$compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not [IO.File]::Exists($compiler)) {
    throw '.NET Framework 4.8 Framework64 csc.exe was not found.'
}
# Use the same tests for local builds and tagged releases. Never ship test files.
$lotterySource = Join-Path (Split-Path -Parent $PSScriptRoot) 'LotteryCalculators'
$checks = @(Get-ChildItem -LiteralPath $lotterySource -File -Filter 'stoloto*.test.mjs' |
    Sort-Object Name | Select-Object -ExpandProperty FullName)
if ($checks -notcontains (Join-Path $lotterySource 'stoloto-coverage.test.mjs')) {
    throw 'Missing Stoloto calculator coverage tests.'
}
& node --test @checks
if ($LASTEXITCODE -ne 0) { throw 'Stoloto tests failed. Build stopped before packaging.' }

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$scratch = Join-Path ([IO.Path]::GetTempPath()) ('FortuneCollector-build-' + [Guid]::NewGuid().ToString('N'))
$stage = Join-Path $scratch 'payload'
[void] [IO.Directory]::CreateDirectory((Join-Path $stage 'Seed'))
[void] [IO.Directory]::CreateDirectory((Join-Path $stage 'Calculators\Lottery'))
try {
    if ($WebViewPackage) {
        $sdk = (Resolve-Path -LiteralPath $WebViewPackage).ProviderPath
    } else {
        $sdk = Join-Path $scratch 'WebView2.nupkg'
        $url = 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.4370.26/microsoft.web.webview2.1.0.4370.26.nupkg'
        & curl.exe --fail --silent --show-error --location --output $sdk $url
        if ($LASTEXITCODE -ne 0) { throw 'Could not download the WebView2 SDK from NuGet.' }
    }

    $expectedHash = '1C0DACAC84B70109B3FD42F90C53A0BA942ABC3A87590D7A4E0CCD86E4A06CF4'
    if ((Get-FileHash -LiteralPath $sdk -Algorithm SHA256).Hash -ne $expectedHash) {
        throw 'Unexpected WebView2 SDK checksum. Expected Microsoft.Web.WebView2 version 1.0.4370.26.'
    }
    $sdkFiles = @{
        'lib/net462/Microsoft.Web.WebView2.Core.dll' = 'Microsoft.Web.WebView2.Core.dll'
        'lib/net462/Microsoft.Web.WebView2.WinForms.dll' = 'Microsoft.Web.WebView2.WinForms.dll'
        'runtimes/win-x64/native/WebView2Loader.dll' = 'WebView2Loader.dll'
        'LICENSE.txt' = 'WebView2-LICENSE.txt'
        'NOTICE.txt' = 'WebView2-NOTICE.txt'
    }
    $zip = [IO.Compression.ZipFile]::OpenRead($sdk)
    try {
        foreach ($name in $sdkFiles.Keys) {
            $entry = $zip.GetEntry($name)
            if ($null -eq $entry) { throw "NuGet package missing $name." }
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $stage $sdkFiles[$name]))
        }
    } finally { $zip.Dispose() }

    [IO.File]::Copy($seed, (Join-Path $stage 'Seed\fortune.txt'))
    $repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
    $drawArchives = Join-Path $repoRoot 'Scripts\DrawArchives'
    [IO.File]::Copy((Join-Path $drawArchives 'top12\archive.txt'), (Join-Path $stage 'Seed\top.txt'))
    [IO.File]::Copy((Join-Path $drawArchives 'trilogy\archive.txt'), (Join-Path $stage 'Seed\trilogy.txt'))
    foreach ($game in @('super8','great8','big8','bank8')) {
        [IO.File]::Copy((Join-Path $drawArchives "$game\archive.txt"), (Join-Path $stage "Seed\$game.txt"))
    }
    [IO.File]::Copy((Join-Path $drawArchives 'stoloto-top3\archive.txt'), (Join-Path $stage 'Seed\stoloto-top3.txt'))
    [IO.File]::Copy((Join-Path $drawArchives 'stoloto-all\archive.txt'), (Join-Path $stage 'Seed\stoloto-all.txt'))
    [IO.File]::Copy((Join-Path $drawArchives 'stoloto-rapido-start\archive.txt'), (Join-Path $stage 'Seed\stoloto-rapido-start.txt'))
    [IO.File]::Copy((Join-Path $drawArchives 'stoloto-rapido-drive\archive.txt'), (Join-Path $stage 'Seed\stoloto-rapido-drive.txt'))
    [IO.File]::Copy((Join-Path $drawArchives 'stoloto-rapido-ultra\archive.txt'), (Join-Path $stage 'Seed\stoloto-rapido-ultra.txt'))
    [IO.File]::Copy((Join-Path $drawArchives 'stoloto-rapido-pro\archive.txt'), (Join-Path $stage 'Seed\stoloto-rapido-pro.txt'))
    [IO.File]::Copy((Join-Path $drawArchives 'stoloto-6x45\archive.txt'), (Join-Path $stage 'Seed\stoloto-6x45.txt'))
    [IO.File]::Copy((Join-Path $drawArchives 'stoloto-4x20\archive.txt'), (Join-Path $stage 'Seed\stoloto-4x20.txt'))
    [IO.File]::Copy((Join-Path $drawArchives 'stoloto-4x20mini\archive.txt'), (Join-Path $stage 'Seed\stoloto-4x20mini.txt'))
    [IO.File]::Copy((Join-Path $drawArchives 'stoloto-7x49new\archive.txt'), (Join-Path $stage 'Seed\stoloto-7x49new.txt'))
    [IO.File]::Copy($calculator, (Join-Path $stage 'Calculators\SF-Center.html'))
    foreach ($asset in @('top.html', 'trilogy.html', 'ui.mjs', 'math.mjs', 'help.mjs', 'generator.mjs', 'styles.css',
    'stoloto3.html', 'stoloto3.mjs', 'stoloto3-math.mjs', 'stoloto3-tickets.mjs', 'stoloto.css',
    'stoloto-logo.svg', 'stoloto3-logo.svg', 'stoloto-common.mjs',
    'stolotoall.html', 'stolotoall.mjs', 'stolotoall-math.mjs', 'stolotoall-logo.svg', 'stolotoall.css',
    'stolotorapido.html', 'stolotorapido.mjs', 'stolotorapido-math.mjs', 'stolotorapido-logo.png', 'stolotorapido.css',
    'stolotodrive.html', 'stolotodrive.mjs', 'stolotodrive-math.mjs', 'stolotodrive-logo.png', 'stolotodrive.css',
    'eights.html', 'eights.mjs', 'eights-math.mjs', 'eights.css')) {
        [IO.File]::Copy((Join-Path $lotterySource $asset), (Join-Path $stage "Calculators\Lottery\$asset"))
    }
    # Keep the outer update within the 64-entry limit enforced by installed clients.
    $bundledAssets = @(
        'stoloto-alpha-ui.css', 'stoloto-alpha-ui.mjs',
        'stolotomoment.html', 'stolotomoment.mjs', 'stolotomoment-math.mjs', 'stolotomoment-logo.png', 'stolotomoment.css',
        'stolotoalfa.html', 'stolotoalfa.mjs', 'stolotoalfa-math.mjs', 'stolotoalfa-logo.png',
        'stolotolite.html', 'stolotolite.mjs', 'stolotolite-math.mjs', 'stolotolite-logo.png',
        'stolotoshoe.html', 'stolotoshoe.mjs', 'stolotoshoe-math.mjs', 'stolotoshoe-logo.png', 'stolotoshoe.css',
        'stolotograb.html', 'stolotograb.mjs', 'stolotograb-math.mjs', 'stolotograb-logo.png', 'stolotograb.css',
        'stolotozabava.html', 'stolotozabava.mjs', 'stolotozabava-math.mjs', 'stolotozabava-logo.png', 'stolotozabava.css',
        'stolotodriver.html', 'stolotodriver.mjs', 'stolotodriver-logo.svg', 'stolotodriver.css',
        'stolotomaniafour.html', 'stolotomaniafour.mjs', 'stolotomaniafour-logo.png',
        'stolotomaniafive.html', 'stolotomaniafive.mjs', 'stolotomaniafive-logo.png', 'stoloto-mania.css',
        'stoloto-bonus.html', 'stoloto-bonus.css',
        'stoloto-bonus-ui.mjs', 'stoloto-bonus-log.mjs',
        'stolotobonusmines.mjs', 'stolotobonusmines-logo.png',
        'stolotobonusbarrels.mjs', 'stolotobonusbarrels-logo.png',
        'stolotobonusplinko.mjs', 'stolotobonusplinko-logo.png',
        'stolotobonustreasure.mjs', 'stolotobonustreasure-logo.png',
        'stolotobonuscarnival.mjs', 'stolotobonuscarnival-logo.png',
        'stolotobonuscharge.mjs', 'stolotobonuscharge-logo.png',
        'stolotobonusvillage.mjs', 'stolotobonusvillage-logo.png',
        'stoloto-instant.html', 'stoloto-instant.css', 'stoloto-instant-ui.mjs',
        'stoloto-instant-math.mjs', 'stoloto-instant-check.mjs', 'stoloto-instant-check.css',
        'stoloto-instant-log.mjs', 'stoloto-instant-log.css', 'stolotoice.mjs',
        'stolotoice-ticket.png', 'stolotoice-rules.png', 'stolotolemons.mjs',
        'stolotolemons-ticket.png', 'stolotosymbols.mjs', 'stolotosymbols-ticket.png',
        'stolotogolf.mjs', 'stolotogolf-ticket.png', 'stolotogolf-rules.bmp',
        'stolotonewyear.mjs', 'stolotonewyear-ticket.png', 'stolotonewyear-block.mjs',
        'stolotonewyear-block.css', 'stolotosevens.mjs', 'stolotosevens-ticket.png',
        'stolotobowling.mjs', 'stolotobowling-ticket.png', 'stolotopostcard.mjs',
        'stolotopostcard-ticket.png', 'stolotopostcard-rules.bmp', 'stolotoluckday.mjs',
        'stolotoluckday-ticket.png',
        'stolototear.mjs', 'stolototear-preview.png', 'stolototear-ticket.png',
        'stolotocolors.mjs', 'stolotocolors-preview.png', 'stolotocolors-ticket.png',
        'stolotothreelemons.mjs', 'stolotothreelemons-ticket.png',
        'stolotopattern.mjs', 'stolotopattern-preview.png', 'stolotopattern-ticket.png',
        'stolotofivebyten.mjs', 'stolotofivebyten-preview.png', 'stolotofivebyten-ticket.png',
        'stolotomaynine.mjs', 'stolotomaynine-preview.png', 'stolotomaynine-ticket.png',
        'stolotogto.mjs', 'stolotogto-preview.png', 'stolotogto-ticket.png',
        'stolotogoldseekers.mjs', 'stolotogoldseekers-preview.png', 'stolotogoldseekers-ticket.png',
        'stolotospacewalk.mjs', 'stolotospacewalk-preview.png', 'stolotospacewalk-ticket.png',
        'stoloto-loto-math.mjs', 'stoloto-loto-ui.css', 'stoloto-loto-ui.mjs', 'stolotohome-logo.png',
        'stolotohome.html', 'stolotohome.mjs', 'stolotoring-logo.png', 'stolotoring-math.mjs',
        'stolotoring.css', 'stolotoring.html', 'stolotoring.mjs', 'stolotorussian-logo.png',
        'stolotorussian.html', 'stolotorussian.mjs',
        'stolotorussian-milliard-logo.svg', 'stolotorussian-milliard.mjs', 'stolotorussian-milliard.css',
        'stoloto-ticket-math.mjs', 'stoloto-ticket-ui.css', 'stoloto-ticket-ui.mjs',
        'stolotocombo-crazy-logo.png', 'stolotocombo-logo.png', 'stolotocombo-math.mjs', 'stolotocombo.html', 'stolotocombo.mjs',
        'stolotochange-logo.png', 'stolotochange-math.mjs', 'stolotochange.html', 'stolotochange.mjs',
        'stolotoexpress-logo.png', 'stolotoexpress-math.mjs', 'stolotoexpress.css', 'stolotoexpress.html', 'stolotoexpress.mjs',
        'stoloto-hunt-math.mjs', 'stoloto-hunt-ui.css', 'stoloto-hunt-ui.mjs',
        'stolotohunt-logo.png', 'stolotohunt-math.mjs', 'stolotohunt.html', 'stolotohunt.mjs',
        'stolotochallenge-logo.png', 'stolotochallenge-math.mjs', 'stolotochallenge-simple-logo.png', 'stolotochallenge.html', 'stolotochallenge.mjs',
        'stolotokeno-logo.png', 'stolotokeno-math.mjs', 'stolotokeno.css', 'stolotokeno.html', 'stolotokeno.mjs',
        'stoloto-plus-math.mjs', 'stoloto-plus-ui.css', 'stoloto-plus-ui.mjs',
        'stolotosixplus-logo.png', 'stolotosixplus-math.mjs', 'stolotosixplus.html', 'stolotosixplus.mjs',
        'stolotofiveplus-logo.png', 'stolotofiveplus-math.mjs', 'stolotofiveplus.html', 'stolotofiveplus.mjs',
        'stolotobigsport-logo.png', 'stolotobigsport-math.mjs', 'stolotobigsport.css', 'stolotobigsport.html', 'stolotobigsport.mjs',
        'stoloto-four-math.mjs', 'stoloto-four-ui.css', 'stoloto-four-ui.mjs',
        'stolotofour-logo.png', 'stolotofour-math.mjs', 'stolotofour.html', 'stolotofour.mjs',
        'stolotomini-logo.png', 'stolotomini-math.mjs', 'stolotomini.html', 'stolotomini.mjs',
        'stolotoseven-logo.png', 'stolotoseven-math.mjs', 'stolotoseven.css', 'stolotoseven.html', 'stolotoseven.mjs',
        'stoloto-rapido-ui.mjs', 'stoloto-rapido-prices.mjs',
        'stolotoultra.html', 'stolotoultra.mjs', 'stolotoultra-math.mjs', 'stolotoultra-logo.png', 'stolotoultra.css',
        'stolotopro.html', 'stolotopro.mjs', 'stolotopro-math.mjs', 'stolotopro-logo.png', 'stolotopro.css',
        'stolotosix.html', 'stolotosix.mjs', 'stolotosix-math.mjs', 'stolotosix-logo.png', 'stolotosix.css'
    )
    $bundle = [IO.Compression.ZipFile]::Open((Join-Path $stage 'Calculators\Lottery\stoloto-assets.zip'),[IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($asset in $bundledAssets) {
            [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($bundle,(Join-Path $lotterySource $asset),$asset,[IO.Compression.CompressionLevel]::Optimal)
        }
    } finally { $bundle.Dispose() }
    foreach ($asset in @('profiles.json', 'BrowserArchive.js')) {
        [IO.File]::Copy((Join-Path $PSScriptRoot $asset), (Join-Path $stage $asset))
    }
    $versionSource = Join-Path $scratch 'Version.cs'
    [IO.File]::WriteAllLines($versionSource, @(
        ('[assembly: System.Reflection.AssemblyVersion("' + $version + '.0")]'),
        ('[assembly: System.Reflection.AssemblyFileVersion("' + $version + '.0")]')
    ))
    $compileArgs = @(
        '/nologo', '/target:winexe', '/platform:x64', '/langversion:5', '/codepage:65001', '/warnaserror', '/optimize+',
        '/r:System.IO.Compression.dll', '/r:System.Drawing.dll', '/r:System.Windows.Forms.dll', '/r:System.Web.Extensions.dll', '/r:System.Net.Http.dll', '/r:System.Security.dll',
        ('/r:' + (Join-Path $stage 'Microsoft.Web.WebView2.Core.dll')),
        ('/r:' + (Join-Path $stage 'Microsoft.Web.WebView2.WinForms.dll')),
        ('/out:' + (Join-Path $stage 'FortuneCollector.exe')),
        ('/win32icon:' + $icon),
        ('/resource:' + (Join-Path $drawArchives 'stoloto-lovi_moment\archive.txt') + ',Seed.stoloto-lovi_moment.txt'),
        ('/resource:' + (Join-Path $drawArchives 'stoloto-4x20alfa\archive.txt') + ',Seed.stoloto-4x20alfa.txt'),
        ('/resource:' + (Join-Path $drawArchives 'stoloto-5x36lite\archive.txt') + ',Seed.stoloto-5x36lite.txt'),
        ('/resource:' + (Join-Path $drawArchives 'stoloto-fzp\archive.txt') + ',Seed.stoloto-fzp.txt'),
        ('/resource:' + (Join-Path $drawArchives 'stoloto-spec\archive.txt') + ',Seed.stoloto-spec.txt'),
        ('/resource:' + (Join-Path $drawArchives 'stoloto-goldenring\archive.txt') + ',Seed.stoloto-goldenring.txt'),
        ('/resource:' + (Join-Path $drawArchives 'stoloto-ruslotto\archive.txt') + ',Seed.stoloto-ruslotto.txt'),
        ('/resource:' + (Join-Path $drawArchives 'stoloto-gzhl\archive.txt') + ',Seed.stoloto-gzhl.txt'),
        ('/resource:' + (Join-Path $drawArchives 'stoloto-ostatki-sladki\archive.txt') + ',Seed.stoloto-ostatki-sladki.txt'),
        ('/resource:' + (Join-Path $drawArchives 'stoloto-udachanasdachu\archive.txt') + ',Seed.stoloto-udachanasdachu.txt'),
        ('/resource:' + (Join-Path $drawArchives 'stoloto-rocketbingo\archive.txt') + ',Seed.stoloto-rocketbingo.txt'),
        ('/resource:' + (Join-Path $drawArchives 'stoloto-oxota\archive.txt') + ',Seed.stoloto-oxota.txt'),
        ('/resource:' + (Join-Path $drawArchives 'stoloto-oxota-vyzov\archive.txt') + ',Seed.stoloto-oxota-vyzov.txt'),
        ('/resource:' + (Join-Path $drawArchives 'stoloto-keno2\archive.txt') + ',Seed.stoloto-keno2.txt'),
        # Embed these archives to stay within the 64-file limit of existing updaters.
        ('/resource:' + (Join-Path $drawArchives 'stoloto-6x45plus\archive.txt') + ',Seed.stoloto-6x45plus.txt'),
        ('/resource:' + (Join-Path $drawArchives 'stoloto-5x36plus\archive.txt') + ',Seed.stoloto-5x36plus.txt'),
        ('/resource:' + (Join-Path $drawArchives 'stoloto-5x2\archive.txt') + ',Seed.stoloto-5x2.txt'),
        $versionSource,
        (Join-Path $PSScriptRoot 'ProgramUpdates.cs'),
        (Join-Path $PSScriptRoot 'ArchiveStore.cs'),
        (Join-Path $PSScriptRoot 'ArchiveSynchronization.cs'),
        (Join-Path $PSScriptRoot 'GitHubArchive.cs'),
        (Join-Path $PSScriptRoot 'PublisherSettings.cs'),
        (Join-Path $PSScriptRoot 'CollectorBrowser.cs'),
        (Join-Path $PSScriptRoot 'LotteryCalculatorArchive.cs'),
        (Join-Path $PSScriptRoot 'LotterySharedArchive.cs'),
        (Join-Path $PSScriptRoot 'StolotoTop3Archive.cs'),
        (Join-Path $PSScriptRoot 'LotteryCalculatorWindow.cs'),
        (Join-Path $PSScriptRoot 'FortuneCollector.cs')
    )
    & $compiler @compileArgs
    if ($LASTEXITCODE -ne 0) { throw "Collector compilation failed with code $LASTEXITCODE." }
    & (Join-Path $PSScriptRoot 'BuildSetup.ps1') -PayloadDirectory $stage -OutputFile $OutputFile -UpdatePackage $UpdatePackage -VersionSource $versionSource -Version $version
}
finally {
    $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\', '/')
    $resolvedScratch = [IO.Path]::GetFullPath($scratch)
    if ([IO.Path]::GetDirectoryName($resolvedScratch) -eq $tempRoot -and
        [IO.Path]::GetFileName($resolvedScratch) -match '^FortuneCollector-build-[0-9a-f]{32}$' -and
        (Test-Path -LiteralPath $resolvedScratch)) {
        Remove-Item -LiteralPath $resolvedScratch -Recurse
    }
}
