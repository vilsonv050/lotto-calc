[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:GITHUB_REPOSITORY -ne 'vilsonv050/lotto-calc') {
    throw 'This script publishes only from GitHub Actions in vilsonv050/lotto-calc.'
}

$root = (Get-Location).Path
$version = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'VERSION')).Trim()
if ($version -notmatch '^(0|[1-9]\d{0,3})(\.(0|[1-9]\d{0,3})){2}$') { throw 'Invalid VERSION.' }
$tag = "fortune-collector-v$version"
$fromTag = $env:GITHUB_REF_TYPE -eq 'tag' -and $env:GITHUB_REF_NAME -ceq $tag
$fromMain = $env:GITHUB_REF_TYPE -eq 'branch' -and $env:GITHUB_REF_NAME -ceq 'main'
if (-not $fromTag -and -not $fromMain) { throw "Run $tag or the main branch." }

$calculator = Join-Path (Join-Path $root 'Scripts') '! Центр Сумма Фортуны !.html'
$seed = Join-Path $root 'Scripts\DrawArchives\fortune\archive.txt'
$lotteryAssets = @('top.html', 'trilogy.html', 'ui.mjs', 'math.mjs', 'help.mjs', 'generator.mjs', 'styles.css',
    'stoloto3.html', 'stoloto3.mjs', 'stoloto3-math.mjs', 'stoloto3-tickets.mjs', 'stoloto.css',
    'stoloto-logo.svg', 'stoloto3-logo.svg', 'stoloto-common.mjs',
    'stolotoall.html', 'stolotoall.mjs', 'stolotoall-math.mjs', 'stolotoall-logo.svg', 'stolotoall.css',
    'stolotorapido.html', 'stolotorapido.mjs', 'stolotorapido-math.mjs', 'stolotorapido-logo.png', 'stolotorapido.css',
    'stolotodrive.html', 'stolotodrive.mjs', 'stolotodrive-math.mjs', 'stolotodrive-logo.png', 'stolotodrive.css',
    'eights.html', 'eights.mjs', 'eights-math.mjs', 'eights.css')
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
$lotterySourcePaths = @(($lotteryAssets + $bundledAssets) | ForEach-Object { "Apps/LotteryCalculators/$_" })
$lotterySeeds = [ordered]@{
    'Seed\stoloto-all.txt' = 'Scripts/DrawArchives/stoloto-all/archive.txt'
    'Seed\stoloto-rapido-start.txt' = 'Scripts/DrawArchives/stoloto-rapido-start/archive.txt'
    'Seed\stoloto-rapido-drive.txt' = 'Scripts/DrawArchives/stoloto-rapido-drive/archive.txt'
    'Seed\stoloto-rapido-ultra.txt' = 'Scripts/DrawArchives/stoloto-rapido-ultra/archive.txt'
    'Seed\stoloto-rapido-pro.txt' = 'Scripts/DrawArchives/stoloto-rapido-pro/archive.txt'
    'Seed\stoloto-6x45.txt' = 'Scripts/DrawArchives/stoloto-6x45/archive.txt'
    'Seed\stoloto-4x20.txt' = 'Scripts/DrawArchives/stoloto-4x20/archive.txt'
    'Seed\stoloto-4x20mini.txt' = 'Scripts/DrawArchives/stoloto-4x20mini/archive.txt'
    'Seed\stoloto-7x49new.txt' = 'Scripts/DrawArchives/stoloto-7x49new/archive.txt'
    'Seed\stoloto-top3.txt' = 'Scripts/DrawArchives/stoloto-top3/archive.txt'
    'Seed\top.txt' = 'Scripts/DrawArchives/top12/archive.txt'
    'Seed\trilogy.txt' = 'Scripts/DrawArchives/trilogy/archive.txt'
    'Seed\super8.txt' = 'Scripts/DrawArchives/super8/archive.txt'
    'Seed\great8.txt' = 'Scripts/DrawArchives/great8/archive.txt'
    'Seed\big8.txt' = 'Scripts/DrawArchives/big8/archive.txt'
    'Seed\bank8.txt' = 'Scripts/DrawArchives/bank8/archive.txt'
}
$embeddedSeeds = [ordered]@{
    'Seed.stoloto-lovi_moment.txt' = 'Scripts/DrawArchives/stoloto-lovi_moment/archive.txt'
    'Seed.stoloto-4x20alfa.txt' = 'Scripts/DrawArchives/stoloto-4x20alfa/archive.txt'
    'Seed.stoloto-5x36lite.txt' = 'Scripts/DrawArchives/stoloto-5x36lite/archive.txt'
    'Seed.stoloto-fzp.txt' = 'Scripts/DrawArchives/stoloto-fzp/archive.txt'
    'Seed.stoloto-spec.txt' = 'Scripts/DrawArchives/stoloto-spec/archive.txt'
    'Seed.stoloto-goldenring.txt' = 'Scripts/DrawArchives/stoloto-goldenring/archive.txt'
    'Seed.stoloto-ruslotto.txt' = 'Scripts/DrawArchives/stoloto-ruslotto/archive.txt'
    'Seed.stoloto-gzhl.txt' = 'Scripts/DrawArchives/stoloto-gzhl/archive.txt'
    'Seed.stoloto-ostatki-sladki.txt' = 'Scripts/DrawArchives/stoloto-ostatki-sladki/archive.txt'
    'Seed.stoloto-udachanasdachu.txt' = 'Scripts/DrawArchives/stoloto-udachanasdachu/archive.txt'
    'Seed.stoloto-rocketbingo.txt' = 'Scripts/DrawArchives/stoloto-rocketbingo/archive.txt'
    'Seed.stoloto-oxota.txt' = 'Scripts/DrawArchives/stoloto-oxota/archive.txt'
    'Seed.stoloto-oxota-vyzov.txt' = 'Scripts/DrawArchives/stoloto-oxota-vyzov/archive.txt'
    'Seed.stoloto-keno2.txt' = 'Scripts/DrawArchives/stoloto-keno2/archive.txt'
    'Seed.stoloto-6x45plus.txt' = 'Scripts/DrawArchives/stoloto-6x45plus/archive.txt'
    'Seed.stoloto-5x36plus.txt' = 'Scripts/DrawArchives/stoloto-5x36plus/archive.txt'
    'Seed.stoloto-5x2.txt' = 'Scripts/DrawArchives/stoloto-5x2/archive.txt'
}
$lotterySeedSourcePaths = @($lotterySeeds.Values) + @($embeddedSeeds.Values)
$artifacts = Join-Path $env:RUNNER_TEMP ('fortune-collector-' + [guid]::NewGuid().ToString('N'))
[void] [IO.Directory]::CreateDirectory($artifacts)
$setup = Join-Path $artifacts 'Setup.exe'
$update = Join-Path $artifacts 'FortuneCollector-update.zip'
$utf8 = [Text.UTF8Encoding]::new($false,$true)
$lf = [string][char]10

function Invoke-CheckedGit([string[]] $Arguments) {
    & git @Arguments
    if ($LASTEXITCODE -ne 0) { throw ('git failed: ' + ($Arguments -join ' ')) }
}

function Assert-ReleaseFiles {
    if ((Get-Item -LiteralPath $setup).VersionInfo.FileVersion -ne "$version.0") {
        throw 'Setup.exe has an unexpected version.'
    }
    $unpacked = Join-Path $artifacts ('setup-' + [guid]::NewGuid().ToString('N'))
    $expandedUpdate = Join-Path $artifacts ('update-' + [guid]::NewGuid().ToString('N'))
    $process = Start-Process -FilePath $setup -ArgumentList @('--extract-only',('"' + $unpacked + '"')) -WindowStyle Hidden -PassThru
    if (-not $process.WaitForExit(30000) -or $process.ExitCode -ne 0) { throw 'Setup extraction failed.' }
    [IO.Compression.ZipFile]::ExtractToDirectory($update,$expandedUpdate)
    $requiredFiles = @('FortuneCollector.exe','FortuneUpdater.exe','Calculators\SF-Center.html','Seed\fortune.txt')
    $requiredFiles += @($lotteryAssets | ForEach-Object { "Calculators\Lottery\$_" })
    $requiredFiles += @($lotterySeeds.Keys)
    $bundlePath = 'Calculators\Lottery\stoloto-assets.zip'
    $requiredFiles += $bundlePath
    $bundle = [IO.Compression.ZipFile]::OpenRead((Join-Path $unpacked $bundlePath))
    try {
        if ($bundle.Entries.Count -ne $bundledAssets.Count) { throw 'Unexpected calculator resource count.' }
        foreach ($asset in $bundledAssets) {
            $entry = $bundle.GetEntry($asset)
            if ($null -eq $entry) { throw "Missing resource $asset." }
            $stream = $entry.Open()
            try { $actual = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
            finally { $stream.Dispose() }
            if ($actual -ne (Get-FileHash -LiteralPath (Join-Path $root "Apps\LotteryCalculators\$asset")).Hash) {
                throw "Bundled calculator file differs from source: $asset."
            }
        }
    } finally { $bundle.Dispose() }
    # Load bytes without invoking the entry point or locking the extracted executable.
    $assembly = [Reflection.Assembly]::Load([IO.File]::ReadAllBytes((Join-Path $unpacked 'FortuneCollector.exe')))
    foreach ($name in $embeddedSeeds.Keys) {
        $stream = $assembly.GetManifestResourceStream($name)
        if ($null -eq $stream) { throw "Missing embedded archive $name." }
        try { $actual = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
        finally { $stream.Dispose() }
        $source = Join-Path $root $embeddedSeeds[$name]
        if ($actual -ne (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash) {
            throw "Embedded archive differs from source: $name."
        }
    }
    foreach ($relative in $requiredFiles) {
        $fullFile = Join-Path $unpacked $relative
        $updateFile = Join-Path $expandedUpdate $relative
        if ((Get-FileHash -LiteralPath $fullFile).Hash -ne (Get-FileHash -LiteralPath $updateFile).Hash) {
            throw "Setup and update do not match for $relative."
        }
        if ($relative.EndsWith('.exe') -and (Get-Item -LiteralPath $fullFile).VersionInfo.FileVersion -ne "$version.0") {
            throw "Unexpected version of $relative."
        }
    }
    if ((Get-FileHash -LiteralPath (Join-Path $unpacked 'Calculators\SF-Center.html')).Hash -ne (Get-FileHash -LiteralPath $calculator).Hash) {
        throw 'Installed calculator differs from the tagged calculator.'
    }
    if ((Get-FileHash -LiteralPath (Join-Path $unpacked 'Seed\fortune.txt')).Hash -ne (Get-FileHash -LiteralPath $seed).Hash) {
        throw 'Installed archive differs from the tagged archive.'
    }
    foreach ($asset in $lotteryAssets) {
        $sourceFile = Join-Path $root "Apps\LotteryCalculators\$asset"
        $packageFile = Join-Path $unpacked "Calculators\Lottery\$asset"
        if ((Get-FileHash -LiteralPath $packageFile).Hash -ne (Get-FileHash -LiteralPath $sourceFile).Hash) {
            throw "Installed lottery calculator asset differs from the tagged source: $asset."
        }
    }
    foreach ($relative in $lotterySeeds.Keys) {
        $sourceFile = Join-Path $root $lotterySeeds[$relative]
        $packageFile = Join-Path $unpacked $relative
        if ((Get-FileHash -LiteralPath $packageFile).Hash -ne (Get-FileHash -LiteralPath $sourceFile).Hash) {
            throw "Installed lottery seed differs from the tagged archive: $relative."
        }
    }
}

Invoke-CheckedGit @('fetch','origin','main')
Invoke-CheckedGit @('merge-base','--is-ancestor',$env:GITHUB_SHA,'origin/main')
if ($fromMain) {
    & git diff --quiet "refs/tags/$tag" HEAD -- 'Apps/FortuneCollector' ':(exclude)Apps/FortuneCollector/Publish-Release.ps1' 'Scripts/DrawArchives/fortune/archive.txt' 'Scripts/! Центр Сумма Фортуны !.html' @lotterySourcePaths @lotterySeedSourcePaths
    if ($LASTEXITCODE -ne 0) { throw "Build inputs differ from $tag. Release from the matching tag." }
}
$publishedTag = gh release list --repo $env:GITHUB_REPOSITORY --limit 100 --exclude-drafts --json tagName --jq ('.[] | select(.tagName == "' + $tag + '") | .tagName')
if ($LASTEXITCODE -ne 0) { throw 'Could not query the published releases.' }

if ($publishedTag -ceq $tag) {
    & gh release download $tag --repo $env:GITHUB_REPOSITORY --dir $artifacts --pattern 'Setup.exe' --pattern 'FortuneCollector-update.zip'
    if ($LASTEXITCODE -ne 0) { throw 'Could not retrieve the existing release artifacts.' }
    Assert-ReleaseFiles
} else {
    $desktopPowerShell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $build = @('-NoProfile','-ExecutionPolicy','Bypass','-File',(Join-Path $PSScriptRoot 'Build.ps1'),
        '-SeedFile',$seed,'-CalculatorFile',$calculator,'-OutputFile',$setup,'-UpdatePackage',$update)
    & $desktopPowerShell @build
    if ($LASTEXITCODE -ne 0) { throw 'Windows build failed.' }
    Assert-ReleaseFiles
    $release = @('release','create',$tag,$setup,$update,'--repo',$env:GITHUB_REPOSITORY,'--verify-tag','--latest=false',
        '--title',"FortuneCollector $version",'--notes','Windows x64. Setup.exe is the full installer. FortuneCollector-update.zip is used by the installed updater.')
    & gh @release
    if ($LASTEXITCODE -ne 0) { throw 'Could not publish both release assets.' }
}

$base = "https://github.com/$($env:GITHUB_REPOSITORY)/releases/download/$tag/"
$setupInfo = Get-Item -LiteralPath $setup
$updateInfo = Get-Item -LiteralPath $update
$manifest = [ordered]@{
    version = $version
    setup = [ordered]@{
        url = $base + 'Setup.exe'
        size = $setupInfo.Length
        sha256 = (Get-FileHash -LiteralPath $setup).Hash
    }
    update = [ordered]@{
        url = $base + 'FortuneCollector-update.zip'
        size = $updateInfo.Length
        sha256 = (Get-FileHash -LiteralPath $update).Hash
    }
}
foreach ($asset in @($manifest.setup,$manifest.update)) {
    $response = Invoke-WebRequest -UseBasicParsing -Uri $asset.url -TimeoutSec 60
    $downloaded = $response.RawContentStream.ToArray()
    $digest = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($downloaded))
    if ($downloaded.Length -ne $asset.size -or $digest -cne $asset.sha256) {
        throw "The public asset failed verification: $($asset.url)"
    }
}

Invoke-CheckedGit @('config','user.name','github-actions[bot]')
Invoke-CheckedGit @('config','user.email','41898282+github-actions[bot]@users.noreply.github.com')
$catalogRelative = 'Apps/catalog.json'
$manifestRelative = 'Apps/FortuneCollector/latest.json'
$setupRelative = 'Scripts/DrawArchives/fortune/Setup.exe'
for ($attempt = 1; $attempt -le 3; $attempt++) {
    Invoke-CheckedGit @('fetch','origin','main')
    Invoke-CheckedGit @('switch','--detach','origin/main')
    $manifestPath = Join-Path $root $manifestRelative
    if (Test-Path -LiteralPath $manifestPath) {
        $previous = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
        if ([version]$previous.version -gt [version]$version) { Write-Output 'A newer release is already active.'; return }
        if ([version]$previous.version -eq [version]$version -and $previous.update.sha256 -ceq $manifest.update.sha256) {
            Write-Output 'This verified release is already active.'
            return
        }
        if ([version]$previous.version -eq [version]$version) { throw 'This version already points to different assets.' }
    }

    [IO.File]::Copy($setup,(Join-Path $root $setupRelative),$true)
    [IO.File]::WriteAllText($manifestPath,(($manifest | ConvertTo-Json -Depth 4) + $lf),$utf8)
    Invoke-CheckedGit @('add','--',$setupRelative,$manifestRelative)
    Invoke-CheckedGit @('diff','--cached','--check')
    Invoke-CheckedGit @('commit','-m',"Опубликовать пакет и установщик FortuneCollector $version")
    $setupCommit = Invoke-CheckedGit @('rev-parse','HEAD')

    $catalogPath = Join-Path $root $catalogRelative
    $catalog = Get-Content -LiteralPath $catalogPath -Raw | ConvertFrom-Json
    $entries = @($catalog.apps | Where-Object { $_.name -ceq 'FortuneCollector' })
    if ($catalog.schema -ne 1 -or $entries.Count -ne 1) { throw 'Unexpected application catalog.' }
    $entry = $entries[0]
    $entry.version = $version
    $entry.commit = $setupCommit
    $entry.path = $setupRelative
    $entry.sha256 = $manifest.setup.sha256
    [IO.File]::WriteAllText($catalogPath,(($catalog | ConvertTo-Json -Depth 6) + $lf),$utf8)
    Invoke-CheckedGit @('add','--',$catalogRelative)
    Invoke-CheckedGit @('diff','--cached','--check')
    Invoke-CheckedGit @('commit','-m',"Обновить FortuneCollector $version в каталоге приложений")
    & git push origin HEAD:refs/heads/main
    if ($LASTEXITCODE -eq 0) { return }
    if ($attempt -eq 3) { throw 'Could not publish the installer pointers without overwriting main.' }
}
