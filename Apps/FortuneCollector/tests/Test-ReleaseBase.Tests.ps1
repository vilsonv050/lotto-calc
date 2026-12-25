#requires -Version 5.1
<#
.SYNOPSIS
    Проверяет Test-ReleaseBase.ps1 на двух новых локальных Git-репозиториях.
.DESCRIPTION
    Сеть не используется. Временный каталог удаляется после проверки.
    Пример запуска в PowerShell 5.1 и 7
    .\Test-ReleaseBase.Tests.ps1
#>
[CmdletBinding()]
param()

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
$guard = Join-Path $PSScriptRoot 'Test-ReleaseBase.ps1'
$utf8 = [Text.UTF8Encoding]::new($false)
$prefix = 'release-guard-' + [Guid]::NewGuid().ToString('N')
$temp = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot $prefix))
$server = Join-Path $temp 'origin'
$client = Join-Path $temp 'candidate'
$version = 'Apps/FortuneCollector/VERSION'
$latest = 'Apps/FortuneCollector/latest.json'
$catalog = 'Apps/catalog.json'
$catalogOk = '{"schema":1,"apps":[{"name":"Other","version":"8.8.8"},{"name":"FortuneCollector","version":"1.3.10"}]}'
$context = 'Codex GPT/PROJECT_CONTEXT.md'
$common = 'Apps/FortuneCollector/StolotoTop3Archive.cs'
$foreign = 'Apps/LotteryCalculators/stoloto3.mjs'
$own = 'Apps/LotteryCalculators/stolotorapido.mjs'
$foreignSeed = 'Scripts/DrawArchives/stoloto-all/archive.txt'
$personalSeed = 'Scripts/DrawArchives/stoloto-rapido-start/archive.txt'
$script:passed = 0

function Invoke-FixtureGit([string] $Folder, [string[]] $Arguments) {
    $out = & git -C $Folder -c user.name=ReleaseTest -c user.email=release@example.invalid -c commit.gpgSign=false -c tag.gpgSign=false @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Git $($Arguments -join ' ') завершился с ошибкой. $out" }
}

function Set-FixtureFile([string] $Folder, [string] $Name, [string] $Content) {
    $path = Join-Path $Folder $Name
    [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path))
    [IO.File]::WriteAllText($path, $Content, $utf8)
}

function Save-Fixture([string] $Folder) {
    Invoke-FixtureGit $Folder @('add','--all')
    Invoke-FixtureGit $Folder @('commit','--quiet','-m','test')
}

function Assert-Guard([string] $Name, [int] $Code, [string] $Contains = '', [string] $Game = 'rapido-start') {
    $options = @{ RepositoryRoot = $client }
    if ($Game -eq 'base') { $options.BaseOnly = $true }
    elseif ($Game) { $options.Calculator = $Game }
    $output = @(& $guard @options *>&1)
    $actual = $LASTEXITCODE
    $message = $output -join [Environment]::NewLine
    if ($actual -ne $Code -or ($Contains -and -not $message.Contains($Contains))) {
        throw "$Name. Ожидался код $Code и текст '$Contains'. Получено $actual. $message"
    }
    $script:passed++
    Write-Output "OK $Name"
}

# Изолируем тесты от родительского Git, глобальных хуков и перенаправлений URL.
$prior = @{}
$envKeys = @('GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_COMMON_DIR','GIT_OBJECT_DIRECTORY',
    'GIT_ALTERNATE_OBJECT_DIRECTORIES','GIT_CONFIG_COUNT','GIT_CONFIG_PARAMETERS','GIT_CONFIG_GLOBAL',
    'GIT_CONFIG_NOSYSTEM','GIT_ALLOW_PROTOCOL','GIT_TEMPLATE_DIR')
foreach ($key in $envKeys) { $prior[$key] = [Environment]::GetEnvironmentVariable($key) }
try {
    [void][IO.Directory]::CreateDirectory($temp)
    foreach ($key in $envKeys) { Remove-Item -LiteralPath "Env:$key" -ErrorAction SilentlyContinue }
    $env:GIT_CONFIG_GLOBAL = Join-Path $temp 'empty.config'
    $env:GIT_CONFIG_NOSYSTEM = '1'
    $env:GIT_ALLOW_PROTOCOL = 'file'
    $env:GIT_TEMPLATE_DIR = Join-Path $temp 'empty-template'
    [void][IO.Directory]::CreateDirectory($env:GIT_TEMPLATE_DIR)
    Invoke-FixtureGit $temp @('init','--quiet','--initial-branch=main',$server)
    Set-FixtureFile $server $version '1.3.10'
    Set-FixtureFile $server $latest '{"version":"1.3.10"}'
    Set-FixtureFile $server $catalog $catalogOk
    Set-FixtureFile $server $context 'log'
    Set-FixtureFile $server $common 'common'
    Set-FixtureFile $server $foreign 'top3'
    Set-FixtureFile $server $foreignSeed 'old'
    Set-FixtureFile $server 'Scripts/! Центр Сумма Фортуны !.html' 'fortune'
    Save-Fixture $server
    Invoke-FixtureGit $server @('tag','fortune-collector-v1.3.9')
    Invoke-FixtureGit $server @('tag','-a','fortune-collector-v1.3.10','-m','test')
    Invoke-FixtureGit $temp @('clone','--quiet','--no-local',$server,$client)
    Assert-Guard 'Согласованная база, числовая сортировка тегов' 0 '1.3.10' 'base'
    Assert-Guard 'Выбор игры обязателен' 2 '-Calculator' ''
    Assert-Guard 'Номер уже опубликован' 1 'fortune-collector-v1.3.10'
    Set-FixtureFile $client $version '1.3.11'
    $journalCore = 'Apps/LotteryCalculators/stoloto-common.mjs'
    $journalKeno = 'Apps/LotteryCalculators/stolotokeno.mjs'
    Assert-Guard 'Один номер версии не является исправлением журналов' 1 $journalCore 'stoloto-journal'
    Set-FixtureFile $client $journalCore 'journal'
    Assert-Guard 'В выпуске журналов нужна сводка КЕНО' 1 $journalKeno 'stoloto-journal'
    $journalChanges = @($journalCore,$journalKeno,'Apps/LotteryCalculators/stoloto-common.test.mjs',
        'Apps/LotteryCalculators/stoloto-loto-ui.mjs','Apps/LotteryCalculators/stoloto-four-ui.mjs',
        'Apps/LotteryCalculators/stolotosix.mjs','Apps/FortuneCollector/tests/StolotoTop3ArchiveTests.cs',
        'Apps/FortuneCollector/LotteryCalculatorWindow.cs')
    foreach ($f in $journalChanges) { Set-FixtureFile $client $f 'journal' }
    Assert-Guard 'Общие журналы и сводка КЕНО' 0 'для stoloto-journal пройдена' 'stoloto-journal'
    Assert-Guard 'Обычная КЕНО не получает доступ к чужому окну' 1 $journalChanges[5] 'keno2'
    foreach ($other in @('Apps/LotteryCalculators/stolotokeno-math.mjs','Apps/LotteryCalculators/stoloto-four-math.mjs',
            'Apps/LotteryCalculators/stolotokeno-draft.mjs','Apps/LotteryCalculators/stoloto-bonus-ui.mjs',
            'Apps/LotteryCalculators/stoloto-instant-ui.mjs','Apps/LotteryCalculators/eights.mjs',
            'Apps/FortuneCollector/ProgramUpdates.cs','Scripts/DrawArchives/stoloto-keno2/archive.txt')) {
        Set-FixtureFile $client $other 'foreign'
        Assert-Guard "Журналы Столото не затрагивают $other" 1 "Вне состава выпуска журналов Столото — $other" 'stoloto-journal'
        Remove-Item -LiteralPath (Join-Path $client $other)
    }
    foreach ($f in $journalChanges) { Remove-Item -LiteralPath (Join-Path $client $f) }

    $safety = @(
        'stoloto-alpha-ui','stoloto-four-ui','stoloto-hunt-ui','stoloto-loto-ui','stoloto-plus-ui',
        'stoloto-rapido-ui','stoloto-ticket-ui','stoloto3','stolotoall','stolotobigsport','stolotodrive',
        'stolotoexpress','stolotograb','stolotokeno','stolotomoment','stolotorapido','stolotoring',
        'stolotoseven','stolotoshoe','stolotosix','stoloto-common','stoloto-common.test',
        'stolotoexpress-math','stolotoexpress-math.test','stolotoring-math','stolotoring-math.test',
        'stoloto-instant-log','stoloto-instant-log.test','stoloto-bonus-log','stoloto-bonus-log.test',
        'stoloto-bonus-ui','stolotobonusvillage','stolotobonusvillage.test'
    ) | ForEach-Object { "Apps/LotteryCalculators/$_.mjs" }
    $safety += @('Apps/LotteryCalculators/stoloto-instant-log.css','Apps/FortuneCollector/README.md',
        'Apps/FortuneCollector/tests/Test-ReleaseBase.ps1','Apps/FortuneCollector/tests/Test-ReleaseBase.Tests.ps1')
    foreach ($f in $safety) { Set-FixtureFile $client $f 'safety' }
    Assert-Guard 'Полное исправление наборов, журналов и двух тарифов' 0 'для stoloto-safety пройдена' 'stoloto-safety'
    Assert-Guard 'Выпуск журналов не включает новые тарифы' 1 'Вне состава выпуска журналов Столото — Apps/LotteryCalculators/stolotoexpress-math.mjs' 'stoloto-journal'
    foreach ($name in @('stoloto-common','stoloto-four-ui','stolotokeno','stolotoexpress-math','stolotoring-math',
            'stoloto-instant-log','stoloto-bonus-log','stoloto-bonus-ui','stolotobonusvillage')) {
        $f = "Apps/LotteryCalculators/$name.mjs"
        Remove-Item -LiteralPath (Join-Path $client $f)
        Assert-Guard "Неполный выпуск без $name" 1 "Для выпуска stoloto-safety нет изменений $f." 'stoloto-safety'
        Set-FixtureFile $client $f 'safety'
    }
    Remove-Item -LiteralPath (Join-Path $client $foreign)
    Assert-Guard 'Удаление Топ-3 не считается исправлением' 1 "Выпуск stoloto-safety не должен удалять $foreign." 'stoloto-safety'
    Set-FixtureFile $client $foreign 'safety'
    foreach ($other in @('Apps/LotteryCalculators/stolotokeno-math.mjs','Apps/LotteryCalculators/stolotoexpress-math-draft.mjs',
            'Apps/LotteryCalculators/stoloto-instant-ui.mjs','Apps/LotteryCalculators/stolotobonusmines.mjs',
            'Apps/LotteryCalculators/stolotobonusmines.test.mjs','Apps/LotteryCalculators/eights.mjs',
            'Apps/FortuneCollector/LotteryCalculatorWindow.cs','Scripts/DrawArchives/stoloto-rocketbingo/archive.txt')) {
        Set-FixtureFile $client $other 'foreign'
        Assert-Guard "Защита данных не включает $other" 1 "Вне состава выпуска stoloto-safety Столото — $other" 'stoloto-safety'
        Remove-Item -LiteralPath (Join-Path $client $other)
    }
    foreach ($f in $safety) {
        if ($f -eq $foreign) { Set-FixtureFile $client $f 'top3' }
        else { Remove-Item -LiteralPath (Join-Path $client $f) }
    }

    $review = @(
        'stoloto-common','stoloto-common.test','stolotograb','stoloto-instant-log','stoloto-instant-log.test',
        'stoloto-bonus-log','stoloto-bonus-ui','stolotobonuscharge','stolotobonuscharge.test',
        'stolotobonusplinko','stolotobonusplinko.test','stolotobonusvillage','stolotobonusvillage.test'
    ) | ForEach-Object { "Apps/LotteryCalculators/$_.mjs" }
    foreach ($f in $review) { Set-FixtureFile $client $f 'review' }
    Assert-Guard 'Ревизия Столото с проверками' 0 'для stoloto-review пройдена' 'stoloto-review'
    foreach ($f in @($review[0],$review[2],$review[3],$review[7],$review[10],$review[11])) {
        Remove-Item -LiteralPath (Join-Path $client $f)
        Assert-Guard "Неполная ревизия без $f" 1 "Для выпуска stoloto-review нет изменений $f." 'stoloto-review'
        Set-FixtureFile $client $f 'review'
    }
    foreach ($other in @('Apps/LotteryCalculators/stolotokeno.mjs','Apps/LotteryCalculators/stolotobonusmines.mjs',
            'Apps/LotteryCalculators/stolotoexpress-math.mjs','Apps/LotteryCalculators/eights.mjs',
            'Apps/FortuneCollector/ProgramUpdates.cs','Scripts/DrawArchives/stoloto-keno2/archive.txt')) {
        Set-FixtureFile $client $other 'foreign'
        Assert-Guard "Ревизия не включает $other" 1 "Вне состава выпуска stoloto-review Столото — $other" 'stoloto-review'
        Remove-Item -LiteralPath (Join-Path $client $other)
    }
    foreach ($f in $review) { Remove-Item -LiteralPath (Join-Path $client $f) }

    $validation = @(
        'stoloto-common','stoloto-common.test','stoloto-coverage.test','stoloto3',
        'stoloto-loto-ui','stolotoshoe','stoloto-instant-ui','stoloto-instant-math.test',
        'stoloto-bonus-ui','stoloto-bonus-log','stoloto-bonus-log.test',
        'stolotobonusmines','stolotobonusmines.test','stolotobonustreasure','stolotobonustreasure.test',
        'stolotobonusplinko','stolotobonusplinko.test','stolotobonuscharge','stolotobonuscharge.test'
    ) | ForEach-Object { "Apps/LotteryCalculators/$_.mjs" }
    $validation += @('Apps/LotteryCalculators/stoloto-instant.html',
        'Apps/LotteryCalculators/stoloto-instant.css','Apps/FortuneCollector/Build.ps1')
    foreach ($f in $validation) { Set-FixtureFile $client $f 'validation' }
    Assert-Guard 'Ввод, проценты и автотесты Столото' 0 'для stoloto-validation пройдена' 'stoloto-validation'
    foreach ($f in @('Apps/LotteryCalculators/stoloto-coverage.test.mjs','Apps/FortuneCollector/Build.ps1',
            'Apps/LotteryCalculators/stolotobonusplinko.test.mjs','Apps/LotteryCalculators/stoloto-instant-ui.mjs',
            'Apps/LotteryCalculators/stoloto-common.mjs')) {
        Remove-Item -LiteralPath (Join-Path $client $f)
        Assert-Guard "Пропущен файл $f" 1 "Для выпуска stoloto-validation нет изменений $f." 'stoloto-validation'
        Set-FixtureFile $client $f 'validation'
    }
    foreach ($other in @('Apps/LotteryCalculators/stoloto3-math.mjs','Apps/LotteryCalculators/eights.mjs',
            'Apps/FortuneCollector/ProgramUpdates.cs','Scripts/DrawArchives/fortune/archive.txt')) {
        Set-FixtureFile $client $other 'foreign'
        Assert-Guard "Посторонний файл $other" 1 "Вне состава выпуска stoloto-validation Столото — $other" 'stoloto-validation'
        Remove-Item -LiteralPath (Join-Path $client $other)
    }
    Remove-Item -LiteralPath (Join-Path $client $foreign)
    Assert-Guard 'Проверка форм не удаляет Топ-3' 1 "Выпуск stoloto-validation не должен удалять $foreign." 'stoloto-validation'
    foreach ($f in $validation) {
        if ($f -eq $foreign) { Set-FixtureFile $client $f 'top3' }
        else { Remove-Item -LiteralPath (Join-Path $client $f) }
    }

    $inputFiles = @(
        'stoloto-alpha-ui','stoloto-four-ui','stoloto-hunt-ui','stoloto-loto-ui',
        'stoloto-plus-ui','stoloto-rapido-ui','stoloto-ticket-ui','stoloto3',
        'stolotoall','stolotobigsport','stolotodrive','stolotoexpress',
        'stolotograb','stolotokeno','stolotomoment','stolotorapido',
        'stolotoring','stolotoseven','stolotoshoe','stolotosix',
        'stoloto-common','stoloto-common.test','stolotorussian-milliard','stoloto-instant-ui',
        'stoloto-instant-check','stoloto-instant-math','stoloto-instant-math.test','stoloto-bonus-ui',
        'stolotobonusmines','stolotobonusmines.test','stolotobonustreasure','stolotobonustreasure.test',
        'stolotobonusvillage','stolotobonusvillage.test','stolotobonuscharge','stolotobonuscharge.test',
        'stolotobonusplinko','stolotobonusplinko.test'
    ) | ForEach-Object { "Apps/LotteryCalculators/$_.mjs" }
    foreach ($f in $inputFiles) { Set-FixtureFile $client $f 'input-checks' }
    Assert-Guard 'Проверка ввода и журналов во всех разделах Столото' 0 'для stoloto-input пройдена' 'stoloto-input'
    foreach ($name in @('stoloto-common','stoloto-common.test','stoloto-rapido-ui','stolotograb','stolotorussian-milliard',
            'stoloto-instant-check','stoloto-instant-math.test','stoloto-bonus-ui','stolotobonusvillage','stolotobonustreasure.test')) {
        $f = "Apps/LotteryCalculators/$name.mjs"
        Remove-Item -LiteralPath (Join-Path $client $f)
        Assert-Guard "В выпуске пропущен $name" 1 "Для выпуска stoloto-input нет изменений $f." 'stoloto-input'
        Set-FixtureFile $client $f 'input-checks'
    }
    foreach ($other in @('Apps/LotteryCalculators/stoloto3-math.mjs','Apps/LotteryCalculators/stoloto-instant-ui-old.mjs',
            'Apps/LotteryCalculators/stolotobonuscarnival.mjs','Apps/LotteryCalculators/eights.mjs',
            'Apps/FortuneCollector/ProgramUpdates.cs','Scripts/DrawArchives/fortune/archive.txt')) {
        Set-FixtureFile $client $other 'foreign'
        Assert-Guard "Вне проверки ввода — $other" 1 "Вне состава выпуска stoloto-input Столото — $other" 'stoloto-input'
        Remove-Item -LiteralPath (Join-Path $client $other)
    }
    Remove-Item -LiteralPath (Join-Path $client $foreign)
    Assert-Guard 'Нельзя включать удаление Топ-3' 1 "Выпуск stoloto-input не должен удалять $foreign." 'stoloto-input'
    foreach ($f in $inputFiles) {
        if ($f -eq $foreign) { Set-FixtureFile $client $f 'top3' }
        else { Remove-Item -LiteralPath (Join-Path $client $f) }
    }

    $fixes = @(
        'stoloto-common','stoloto-common.test','stoloto-loto-ui','stolotoexpress','stolotoring','stolotoshoe',
        'stoloto-instant-log','stoloto-instant-log.test','stoloto-instant-check','stoloto-instant-ui',
        'stolotonewyear-block','stolotospacewalk',
        'stoloto-bonus-log','stoloto-bonus-log.test','stolotobonuscharge','stolotobonuscharge.test',
        'stolotobonusplinko','stolotobonusplinko.test','stolotobonustreasure','stolotobonustreasure.test'
    ) | ForEach-Object { "Apps/LotteryCalculators/$_.mjs" }
    foreach ($f in $fixes) { Set-FixtureFile $client $f 'fixes' }
    Assert-Guard 'Шесть исправлений Столото и тесты' 0 'для stoloto-fixes пройдена' 'stoloto-fixes'
    foreach ($name in @('stoloto-common','stoloto-loto-ui','stoloto-instant-log','stolotonewyear-block',
            'stolotospacewalk','stoloto-bonus-log','stolotobonusplinko.test','stolotobonustreasure')) {
        $f = "Apps/LotteryCalculators/$name.mjs"
        Remove-Item -LiteralPath (Join-Path $client $f)
        Assert-Guard "Пропущено исправление $name" 1 "Для выпуска stoloto-fixes нет изменений $f." 'stoloto-fixes'
        Set-FixtureFile $client $f 'fixes'
    }
    foreach ($other in @('Apps/LotteryCalculators/stolotoexpress-math.mjs','Apps/LotteryCalculators/stolotobonusvillage.mjs',
            'Apps/LotteryCalculators/stoloto-instant-draft.mjs','Apps/LotteryCalculators/eights.mjs',
            'Apps/FortuneCollector/ProgramUpdates.cs','Scripts/DrawArchives/stoloto-keno2/archive.txt')) {
        Set-FixtureFile $client $other 'foreign'
        Assert-Guard "Шесть исправлений не включают $other" 1 "Вне состава выпуска stoloto-fixes Столото — $other" 'stoloto-fixes'
        Remove-Item -LiteralPath (Join-Path $client $other)
    }
    foreach ($f in $fixes) { Remove-Item -LiteralPath (Join-Path $client $f) }

    $driveFiles = @('Apps/LotteryCalculators/stolotodrive.mjs','Scripts/DrawArchives/stoloto-rapido-drive/archive.txt',
        'Apps/FortuneCollector/tests/Test-StolotoDriveArchive.ps1')
    foreach ($f in $driveFiles) { Set-FixtureFile $client $f 'drive' }
    Assert-Guard 'Драйв получает свою игровую страницу и архив' 0 $driveFiles[1] 'rapido-drive'
    Assert-Guard 'Старт не принимает файлы Драйва' 1 $driveFiles[0]
    foreach ($f in $driveFiles) { Remove-Item -LiteralPath (Join-Path $client $f) }
    $instantCommon = @('Apps/LotteryCalculators/stoloto-instant-ui.mjs','Apps/LotteryCalculators/stoloto-instant.html',
        'Apps/LotteryCalculators/stoloto-instant-math.test.mjs','Apps/LotteryCalculators/stoloto-instant-log.css')
    $instantGames = @('Apps/LotteryCalculators/stolotoice.mjs','Apps/LotteryCalculators/stolotolemons-ticket.png',
        'Apps/LotteryCalculators/stolotosymbols.mjs')
    foreach ($f in $instantCommon) { Set-FixtureFile $client $f 'instant' }
    Set-FixtureFile $client $instantGames[0] 'ice'
    Assert-Guard 'Узоры на льду принимают общие файлы без архива' 0 $instantGames[0] 'ice'
    Assert-Guard 'Базовая лотерея не включает моментальную' 1 $instantGames[0] '5x36lite'
    Set-FixtureFile $client $instantGames[1] 'lemons'
    Assert-Guard 'Для тройки требуются Символы удачи' 1 'нет изменений игры symbols' 'instant-trio'
    Set-FixtureFile $client $instantGames[2] 'symbols'
    Assert-Guard 'Выпуск трёх моментальных игр' 0 'для instant-trio пройдена' 'instant-trio'
    Assert-Guard 'У Лимонов отдельный выпуск не включает две соседние игры' 1 $instantGames[0] 'lemons'
    Assert-Guard 'Тройка брендов не принимает моментальные игры' 1 'Файл другой игры' 'brand-trio'
    foreach ($otherInstantPath in @('Apps/LotteryCalculators/stolotoalfa.mjs','Scripts/DrawArchives/stoloto-gzhl/archive.txt',
            'Scripts/DrawArchives/ice/archive.txt','Apps/LotteryCalculators/stoloto-loto-ui.mjs')) {
        Set-FixtureFile $client $otherInstantPath 'unrelated'
        Assert-Guard "Моментальные игры не меняют $otherInstantPath" 1 $otherInstantPath 'instant-trio'
        Remove-Item -LiteralPath (Join-Path $client $otherInstantPath)
    }
    Assert-Guard 'Вторая тройка не включает первую' 1 'Файл другой игры' 'instant-next'
    foreach ($f in $instantGames) { Remove-Item -LiteralPath (Join-Path $client $f) }
    $nextGames = @('Apps/LotteryCalculators/stolotosevens.mjs','Apps/LotteryCalculators/stolotogolf-rules.bmp',
        'Apps/LotteryCalculators/stolotonewyear-block.mjs')
    Set-FixtureFile $client $nextGames[0] 'sevens'
    Assert-Guard '777 принимает свой профиль' 0 $nextGames[0] 'sevens'
    Assert-Guard 'Спортлото 7 из 49 не принимает 777' 1 $nextGames[0] '7x49new'
    Set-FixtureFile $client $nextGames[1] 'golf'
    Assert-Guard 'Нельзя выпустить вторую тройку без новогоднего билета' 1 'нет изменений игры newyear' 'instant-next'
    Set-FixtureFile $client $nextGames[2] 'newyear'
    Assert-Guard 'Гольф, С Новым Годом! и 777 выпускаются вместе' 0 'для instant-next пройдена' 'instant-next'
    Assert-Guard 'Первая тройка не принимает вторую' 1 $nextGames[0] 'instant-trio'
    foreach ($other in @('Apps/LotteryCalculators/stolotoseven.mjs','Apps/LotteryCalculators/stolotoice.mjs',
            'Scripts/DrawArchives/golf/archive.txt','Scripts/DrawArchives/top12/archive.txt')) {
        Set-FixtureFile $client $other 'foreign'
        Assert-Guard "Вторая тройка не меняет $other" 1 $other 'instant-next'
        Remove-Item -LiteralPath (Join-Path $client $other)
    }
    Assert-Guard 'Третья тройка не включает вторую' 1 'Файл другой игры' 'instant-third'
    foreach ($f in $nextGames) { Remove-Item -LiteralPath (Join-Path $client $f) }
    $thirdGames = @('Apps/LotteryCalculators/stolotobowling.mjs','Apps/LotteryCalculators/stolotopostcard-rules.bmp',
        'Apps/LotteryCalculators/stolotoluckday-ticket.png')
    Set-FixtureFile $client $thirdGames[0] 'bowling'
    Assert-Guard 'Боулинг принимает свой профиль' 0 $thirdGames[0] 'bowling'
    Set-FixtureFile $client $thirdGames[1] 'postcard'
    Assert-Guard 'Третья тройка требует Удачный день' 1 'нет изменений игры luckday' 'instant-third'
    Set-FixtureFile $client $thirdGames[2] 'luckday'
    Assert-Guard 'Боулинг, Открытка и Удачный день вместе' 0 'для instant-third пройдена' 'instant-third'
    Assert-Guard 'Вторая тройка не принимает третью' 1 $thirdGames[1] 'instant-next'
    Assert-Guard 'Лимоны не принимают файлы Удачного дня' 1 $thirdGames[2] 'lemons'
    foreach ($other in @('Apps/LotteryCalculators/stolotonewyear-block.mjs','Apps/LotteryCalculators/stolotosymbols.mjs',
            'Apps/LotteryCalculators/stolotoseven.mjs','Scripts/DrawArchives/postcard/archive.txt','Scripts/DrawArchives/fortune/archive.txt')) {
        Set-FixtureFile $client $other 'foreign'
        Assert-Guard "Третья тройка не меняет $other" 1 $other 'instant-third'
        Remove-Item -LiteralPath (Join-Path $client $other)
    }
    Assert-Guard 'Четвёртая тройка не включает Открытку' 1 $thirdGames[1] 'instant-fourth'
    foreach ($f in $thirdGames) { Remove-Item -LiteralPath (Join-Path $client $f) }
    $fourthGames = @('Apps/LotteryCalculators/stolototear.mjs','Apps/LotteryCalculators/stolotocolors-preview.png',
        'Apps/LotteryCalculators/stolotothreelemons-ticket.png')
    Set-FixtureFile $client $fourthGames[0] 'tear'
    Assert-Guard 'Моментальный отрыв принимает свой профиль' 0 $fourthGames[0] 'tear'
    Set-FixtureFile $client $fourthGames[1] 'colors'
    Assert-Guard 'Четвёртой тройке нужны Три лимона' 1 'нет изменений игры threelemons' 'instant-fourth'
    Set-FixtureFile $client $fourthGames[2] 'threelemons'
    Assert-Guard 'Четвёртая тройка вместе' 0 'для instant-fourth пройдена' 'instant-fourth'
    Assert-Guard 'Третья тройка не принимает четвёртую' 1 $fourthGames[1] 'instant-third'
    Assert-Guard 'Лимоны не принимают файлы Трёх лимонов' 1 $fourthGames[2] 'lemons'
    foreach ($other in @('Apps/LotteryCalculators/stolotolemons.mjs','Apps/LotteryCalculators/stolotopostcard.mjs',
            'Apps/LotteryCalculators/stolotoseven.mjs','Scripts/DrawArchives/tear/archive.txt','Scripts/DrawArchives/fortune/archive.txt')) {
        Set-FixtureFile $client $other 'foreign'
        Assert-Guard "Четвёртая тройка не меняет $other" 1 $other 'instant-fourth'
        Remove-Item -LiteralPath (Join-Path $client $other)
    }
    Assert-Guard 'Пятая тройка не принимает четвёртую' 1 $fourthGames[0] 'instant-fifth'
    foreach ($f in $fourthGames) { Remove-Item -LiteralPath (Join-Path $client $f) }
    $fifthGames = @('Apps/LotteryCalculators/stolotogto.mjs','Apps/LotteryCalculators/stolotogoldseekers-ticket.png',
        'Apps/LotteryCalculators/stolotospacewalk-preview.png')
    Set-FixtureFile $client $fifthGames[0] 'gto'
    Assert-Guard 'ГТО принимает свой профиль' 0 $fifthGames[0] 'gto'
    Set-FixtureFile $client $fifthGames[1] 'goldseekers'
    Assert-Guard 'Пятой тройке нужна Звездная экспедиция' 1 'нет изменений игры spacewalk' 'instant-fifth'
    Set-FixtureFile $client $fifthGames[2] 'spacewalk'
    Assert-Guard 'Пятая тройка вместе' 0 'для instant-fifth пройдена' 'instant-fifth'
    Assert-Guard 'Четвёртая тройка не включает пятую' 1 $fifthGames[1] 'instant-fourth'
    Assert-Guard 'ГТО не принимает другую игру' 1 $fifthGames[2] 'gto'
    foreach ($other in @('Apps/LotteryCalculators/stolotonewyear-block.mjs','Apps/LotteryCalculators/stolotocolors.mjs',
            'Apps/LotteryCalculators/stolotogoldenring.mjs','Scripts/DrawArchives/gto/archive.txt','Scripts/DrawArchives/fortune/archive.txt')) {
        Set-FixtureFile $client $other 'foreign'
        Assert-Guard "Пятая тройка не меняет $other" 1 $other 'instant-fifth'
        Remove-Item -LiteralPath (Join-Path $client $other)
    }
    Assert-Guard 'Шестая тройка не принимает пятую' 1 $fifthGames[0] 'instant-sixth'
    foreach ($f in $fifthGames) { Remove-Item -LiteralPath (Join-Path $client $f) }
    $sixthGames = @('Apps/LotteryCalculators/stolotopattern.mjs','Apps/LotteryCalculators/stolotofivebyten-ticket.png',
        'Apps/LotteryCalculators/stolotomaynine-preview.png')
    Set-FixtureFile $client $sixthGames[0] 'pattern'
    Assert-Guard 'Узор удачи принимает свой профиль' 0 $sixthGames[0] 'pattern'
    Set-FixtureFile $client $sixthGames[1] 'fivebyten'
    Assert-Guard 'Шестой тройке нужна 9 Мая' 1 'нет изменений игры maynine' 'instant-sixth'
    Set-FixtureFile $client $sixthGames[2] 'maynine'
    Assert-Guard 'Шестая тройка вместе' 0 'для instant-sixth пройдена' 'instant-sixth'
    Assert-Guard 'Пятая тройка не включает шестую' 1 $sixthGames[1] 'instant-fifth'
    Assert-Guard 'Узор удачи не принимает файлы другой игры' 1 $sixthGames[2] 'pattern'
    foreach ($other in @('Apps/LotteryCalculators/stolotogto.mjs','Apps/LotteryCalculators/stolotocolors.mjs',
            'Apps/LotteryCalculators/stolotofiveplus.mjs','Scripts/DrawArchives/pattern/archive.txt','Scripts/DrawArchives/fortune/archive.txt')) {
        Set-FixtureFile $client $other 'foreign'
        Assert-Guard "Шестая тройка не меняет $other" 1 $other 'instant-sixth'
        Remove-Item -LiteralPath (Join-Path $client $other)
    }
    foreach ($f in ($instantCommon + $sixthGames)) { Remove-Item -LiteralPath (Join-Path $client $f) }
    $designGames = @('Apps/LotteryCalculators/stolotorussian.mjs','Apps/LotteryCalculators/stolotocombo.mjs',
        'Apps/LotteryCalculators/stolotochallenge.mjs')
    $designCommon = @('Apps/LotteryCalculators/stoloto-loto-ui.mjs','Apps/LotteryCalculators/stoloto-ticket-ui.mjs',
        'Apps/LotteryCalculators/stoloto-hunt-ui.mjs','Apps/FortuneCollector/FortuneCollector.cs')
    Set-FixtureFile $client $designGames[0] 'milliard'
    Set-FixtureFile $client $designGames[1] 'crazy'
    Assert-Guard 'Три входа требуют Проще, чем дважды два' 1 'нет изменений игры oxota-vyzov' 'design-trio'
    Set-FixtureFile $client $designGames[2] 'simple'
    foreach ($f in $designCommon) { Set-FixtureFile $client $f 'common' }
    Assert-Guard 'Три дополнительных входа с общими окнами' 0 'для design-trio пройдена' 'design-trio'
    Assert-Guard 'Моментальные игры не включают тиражные' 1 $designGames[0] 'instant-sixth'
    foreach ($other in @('Apps/LotteryCalculators/stolotopattern.mjs','Apps/LotteryCalculators/stolotohunt.mjs',
            'Apps/LotteryCalculators/stolotohome.mjs','Scripts/DrawArchives/fortune/archive.txt')) {
        Set-FixtureFile $client $other 'foreign'
        Assert-Guard "Три входа не меняют $other" 1 $other 'design-trio'
        Remove-Item -LiteralPath (Join-Path $client $other)
    }
    foreach ($f in ($designCommon + $designGames)) { Remove-Item -LiteralPath (Join-Path $client $f) }
    $bonusGames = @('Apps/LotteryCalculators/stolotobonusmines.mjs','Apps/LotteryCalculators/stolotobonusbarrels-logo.png',
        'Apps/LotteryCalculators/stolotobonusplinko.test.mjs')
    $bonusCommon = @('Apps/LotteryCalculators/stoloto-bonus.html','Apps/LotteryCalculators/stoloto-bonus.css',
        'Apps/LotteryCalculators/stoloto-bonus-ui.mjs','Apps/LotteryCalculators/stoloto-bonus-log.mjs')
    foreach ($f in $bonusCommon) { Set-FixtureFile $client $f 'shared' }
    Set-FixtureFile $client $bonusGames[0] 'mines'
    Assert-Guard 'Сапёр и общие файлы бонусных игр' 0 $bonusGames[0] 'mines'
    Set-FixtureFile $client $bonusGames[1] 'barrels'
    Assert-Guard 'Сапёр не включает бочонки' 1 $bonusGames[1] 'mines'
    Assert-Guard 'Бонусной тройке нужен Плинко' 1 'нет изменений игры plinko' 'bonus-trio'
    Set-FixtureFile $client $bonusGames[2] 'plinko'
    Assert-Guard 'Три бонусных игры' 0 'для bonus-trio пройдена' 'bonus-trio'
    Assert-Guard 'Моментальные игры не включают бонусные' 1 $bonusGames[1] 'instant-sixth'
    foreach ($other in @('Apps/LotteryCalculators/stoloto-instant-ui.mjs','Apps/LotteryCalculators/stolotorussian.mjs',
            'Apps/LotteryCalculators/stolotogto.mjs','Scripts/DrawArchives/fortune/archive.txt')) {
        Set-FixtureFile $client $other 'foreign'
        Assert-Guard "Бонусные игры не меняют $other" 1 $other 'bonus-trio'
        Remove-Item -LiteralPath (Join-Path $client $other)
    }
    foreach ($f in ($bonusCommon + $bonusGames)) { Remove-Item -LiteralPath (Join-Path $client $f) }
    $moreBonus = @('Apps/LotteryCalculators/stolotobonustreasure.mjs','Apps/LotteryCalculators/stolotobonuscarnival-logo.png',
        'Apps/LotteryCalculators/stolotobonuscharge.test.mjs','Apps/LotteryCalculators/stoloto-bonus-ui.mjs')
    Set-FixtureFile $client $moreBonus[0] 'treasure'
    Set-FixtureFile $client $moreBonus[3] 'bonus-ui'
    Assert-Guard 'Поиск сокровищ и регистрация' 0 $moreBonus[0] 'treasure'
    Set-FixtureFile $client $moreBonus[1] 'carnival'
    Assert-Guard 'Поиск сокровищ выпускается отдельно' 1 $moreBonus[1] 'treasure'
    Assert-Guard 'Нужен Заряд удачи' 1 'нет изменений игры charge' 'bonus-next'
    Set-FixtureFile $client $moreBonus[2] 'charge'
    Assert-Guard 'Вторая тройка бонусных игр' 0 'для bonus-next пройдена' 'bonus-next'
    Assert-Guard 'Первая тройка не включает вторую' 1 $moreBonus[0] 'bonus-trio'
    foreach ($other in ($bonusGames + @('Apps/LotteryCalculators/stoloto-instant-ui.mjs','Apps/LotteryCalculators/stolotorussian.mjs',
            'Scripts/DrawArchives/fortune/archive.txt'))) {
        Set-FixtureFile $client $other 'foreign'
        Assert-Guard "Вторая тройка не меняет $other" 1 $other 'bonus-next'
        Remove-Item -LiteralPath (Join-Path $client $other)
    }
    foreach ($f in $moreBonus) { Remove-Item -LiteralPath (Join-Path $client $f) }
    $village = @('Apps/LotteryCalculators/stolotobonusvillage.mjs','Apps/LotteryCalculators/stolotobonusvillage-logo.png',
        'Apps/LotteryCalculators/stolotobonusvillage.test.mjs','Apps/LotteryCalculators/stoloto-bonus-ui.mjs')
    foreach ($f in $village) { Set-FixtureFile $client $f 'village' }
    Assert-Guard 'Новогодняя деревня и её регистрация' 0 'для village пройдена' 'village'
    foreach ($group in @('bonus-trio','bonus-next','charge')) {
        Assert-Guard "Новогодняя деревня не входит в $group" 1 'stolotobonusvillage' $group
    }
    foreach ($other in @($moreBonus[0],$bonusGames[0],'Apps/LotteryCalculators/stoloto-instant-ui.mjs',
            'Scripts/DrawArchives/fortune/archive.txt')) {
        Set-FixtureFile $client $other 'foreign'
        Assert-Guard "Новогодняя деревня не меняет $other" 1 $other 'village'
        Remove-Item -LiteralPath (Join-Path $client $other)
    }
    foreach ($f in $village) { Remove-Item -LiteralPath (Join-Path $client $f) }
    $driverBrand = @('Apps/LotteryCalculators/stolotodriver.mjs','Apps/LotteryCalculators/stoloto-loto-ui.mjs')
    $maniaFour = @('Apps/LotteryCalculators/stolotomaniafour-logo.png','Apps/LotteryCalculators/stoloto-alpha-ui.mjs','Apps/LotteryCalculators/stoloto-mania.css')
    $maniaFive = 'Apps/LotteryCalculators/stolotomaniafive.html'
    foreach ($f in $driverBrand) { Set-FixtureFile $client $f 'driver' }
    Assert-Guard 'Драйвер удачи использует представление лото' 0 $driverBrand[0] 'draiver-udachi'
    Assert-Guard 'Рапидо Драйв не принимает Драйвер удачи' 1 $driverBrand[0] 'rapido-drive'
    foreach ($f in $maniaFour) { Set-FixtureFile $client $f 'mania' }
    Assert-Guard 'Для тройки брендов нужна Альфа-Мания 5×36' 1 'нет изменений игры 5x36lite2' 'brand-trio'
    Set-FixtureFile $client $maniaFive 'mania'
    Assert-Guard 'Драйвер удачи и обе Альфа-Мании' 0 'для brand-trio пройдена' 'brand-trio'
    Assert-Guard 'Предыдущий выпуск не включает тройку брендов' 1 'Файл другой игры' 'special-trio'
    foreach ($otherBrandPath in @('Apps/LotteryCalculators/stolotodrive.mjs','Apps/LotteryCalculators/stoloto-loto-math.mjs',
            'Apps/LotteryCalculators/stolotolite-math.mjs','Scripts/DrawArchives/stoloto-gzhl/archive.txt')) {
        Set-FixtureFile $client $otherBrandPath 'unrelated'
        Assert-Guard "Тройка брендов не включает $otherBrandPath" 1 $otherBrandPath 'brand-trio'
        Remove-Item -LiteralPath (Join-Path $client $otherBrandPath)
    }
    foreach ($f in $driverBrand) { Remove-Item -LiteralPath (Join-Path $client $f) }
    Remove-Item -LiteralPath (Join-Path $client $maniaFive)
    Assert-Guard 'Альфа-Мания 4×20 и общее оформление' 0 $maniaFour[0] '4x20alfa2'
    Assert-Guard 'Базовая Альфа не включает новое оформление' 1 $maniaFour[0] '4x20alfa'
    foreach ($f in $maniaFour) { Remove-Item -LiteralPath (Join-Path $client $f) }
    $shoe = @('Apps/LotteryCalculators/stolotoshoe.mjs','Scripts/DrawArchives/stoloto-fzp/archive.txt','Apps/FortuneCollector/tests/Test-StolotoShoeArchive.ps1')
    $grab = @('Apps/LotteryCalculators/stolotograb.html','Scripts/DrawArchives/stoloto-spec/archive.txt','Apps/FortuneCollector/tests/StolotoGrabArchiveTests.cs')
    $zabava = @('Apps/LotteryCalculators/stolotozabava-math.mjs','Apps/LotteryCalculators/stoloto-ticket-ui.mjs')
    foreach ($f in $zabava) { Set-FixtureFile $client $f 'zabava' }
    Assert-Guard 'Забава и общий интерфейс билетов' 0 $zabava[0] 'zabavaloto'
    Set-FixtureFile $client 'Apps/LotteryCalculators/stoloto-ticket-math.mjs' 'unrelated'
    Assert-Guard 'Забава не меняет чужую математику' 1 'stoloto-ticket-math.mjs' 'zabavaloto'
    Remove-Item -LiteralPath (Join-Path $client 'Apps/LotteryCalculators/stoloto-ticket-math.mjs')
    foreach ($f in $shoe) { Set-FixtureFile $client $f 'shoe' }
    Assert-Guard 'Для тройки требуется ХочуСхвачу' 1 'нет изменений игры spec' 'special-trio'
    foreach ($f in $grab) { Set-FixtureFile $client $f 'grab' }
    Assert-Guard 'Выпуск Подковы, ХочуСхвачу и Забавы' 0 'для special-trio пройдена' 'special-trio'
    Assert-Guard 'Предыдущая тройка не включает новые игры' 1 'Файл другой игры' 'bingo-trio'
    Set-FixtureFile $client 'Apps/LotteryCalculators/stolotoall.mjs' 'unrelated'
    Assert-Guard 'Забава не включает изменения Всё или ничего' 1 'stolotoall.mjs' 'special-trio'
    Remove-Item -LiteralPath (Join-Path $client 'Apps/LotteryCalculators/stolotoall.mjs')
    foreach ($f in ($shoe + $grab + $zabava)) { Remove-Item -LiteralPath (Join-Path $client $f) }
    $lotoFiles = @('Apps/LotteryCalculators/stolotorussian.mjs','Scripts/DrawArchives/stoloto-ruslotto/archive.txt',
        'Apps/FortuneCollector/tests/Test-StolotoRussianArchive.ps1','Apps/LotteryCalculators/stoloto-loto-ui.mjs')
    foreach ($f in $lotoFiles) { Set-FixtureFile $client $f 'russian' }
    Assert-Guard 'Русское лото со своим архивом и модулем двух игр' 0 $lotoFiles[1] 'ruslotto'
    Assert-Guard 'Экспресс не принимает файлы Русского лото' 1 $lotoFiles[0] 'rocketbingo'
    Assert-Guard 'Золотое кольцо обязательно для полной тройки' 1 'нет изменений игры goldenring' 'bingo-trio'
    $moreLoto = @('Apps/LotteryCalculators/stolotohome-logo.png','Scripts/DrawArchives/stoloto-gzhl/archive.txt',
        'Apps/FortuneCollector/tests/Test-StolotoHomeArchive.ps1','Apps/LotteryCalculators/stolotoring.html',
        'Scripts/DrawArchives/stoloto-goldenring/archive.txt','Apps/FortuneCollector/tests/StolotoRingArchiveTests.cs')
    foreach ($f in $moreLoto) { Set-FixtureFile $client $f 'ring' }
    Assert-Guard 'Выпуск Золотого кольца, Русского лото и Жилищной' 0 'для bingo-trio пройдена' 'bingo-trio'
    Assert-Guard 'Кольцо не принимает общий модуль лото на 90 чисел' 1 $lotoFiles[3] 'goldenring'
    Set-FixtureFile $client 'Apps/LotteryCalculators/stolotoexpress.html' 'unrelated'
    Assert-Guard 'Тройка лото не включает страницу Экспресса' 1 'stolotoexpress.html' 'bingo-trio'
    Remove-Item -LiteralPath (Join-Path $client 'Apps/LotteryCalculators/stolotoexpress.html')
    foreach ($f in ($lotoFiles + $moreLoto)) { Remove-Item -LiteralPath (Join-Path $client $f) }
    $alphaFiles = @('Apps/LotteryCalculators/stolotoalfa.mjs','Scripts/DrawArchives/stoloto-4x20alfa/archive.txt',
        'Apps/FortuneCollector/tests/Test-StolotoAlfaArchive.ps1','Apps/LotteryCalculators/stoloto-alpha-ui.mjs')
    foreach ($f in $alphaFiles) { Set-FixtureFile $client $f 'alfa' }
    Assert-Guard 'Альфа со своим архивом и модулем двух игр' 0 $alphaFiles[1] '4x20alfa'
    Assert-Guard 'Обычная 4 из 20 не принимает Альфу' 1 $alphaFiles[0] '4x20'
    Assert-Guard 'В группе нужны все три игры, включая Лови момент' 1 'нет изменений игры lovi_moment' 'alpha-trio'
    $moreAlpha = @('Apps/LotteryCalculators/stolotolite-logo.png','Scripts/DrawArchives/stoloto-5x36lite/archive.txt',
        'Apps/FortuneCollector/tests/Test-StolotoLiteArchive.ps1','Apps/LotteryCalculators/stolotomoment.html',
        'Scripts/DrawArchives/stoloto-lovi_moment/archive.txt','Apps/FortuneCollector/tests/StolotoMomentArchiveTests.cs')
    foreach ($f in $moreAlpha) { Set-FixtureFile $client $f 'moment' }
    Assert-Guard 'Выпуск Лови момент, Альфа и 5×36' 0 'для alpha-trio пройдена' 'alpha-trio'
    Assert-Guard 'Лови момент не принимает общий модуль Альфы и 5×36' 1 $alphaFiles[3] 'lovi_moment'
    Set-FixtureFile $client 'Apps/LotteryCalculators/stolotofiveplus.html' 'unrelated'
    Assert-Guard '5×36 не включает Спортлото с бонусом' 1 'stolotofiveplus.html' 'alpha-trio'
    Remove-Item -LiteralPath (Join-Path $client 'Apps/LotteryCalculators/stolotofiveplus.html')
    foreach ($f in ($alphaFiles + $moreAlpha)) { Remove-Item -LiteralPath (Join-Path $client $f) }
    $ticketFiles = @('Apps/LotteryCalculators/stolotocombo.mjs','Scripts/DrawArchives/stoloto-ostatki-sladki/archive.txt',
        'Apps/FortuneCollector/tests/Test-StolotoComboArchive.ps1','Apps/LotteryCalculators/stoloto-ticket-ui.mjs')
    foreach ($f in $ticketFiles) { Set-FixtureFile $client $f 'combo' }
    Assert-Guard 'Остатки со своим архивом и общим модулем' 0 $ticketFiles[1] 'ostatki-sladki'
    Assert-Guard 'Удача не принимает Остатки' 1 $ticketFiles[0] 'udachanasdachu'
    Assert-Guard 'билеты и Экспресс не выпускаются неполной группой' 1 'нет изменений игры udachanasdachu' 'ticket-trio'
    $moreTickets = @('Apps/LotteryCalculators/stolotochange-logo.png','Scripts/DrawArchives/stoloto-udachanasdachu/archive.txt',
        'Apps/FortuneCollector/tests/Test-StolotoChangeArchive.ps1','Apps/LotteryCalculators/stolotoexpress.html',
        'Scripts/DrawArchives/stoloto-rocketbingo/archive.txt','Apps/FortuneCollector/tests/StolotoExpressArchiveTests.cs')
    foreach ($f in $moreTickets) { Set-FixtureFile $client $f 'express' }
    Assert-Guard 'Согласованная тройка билеты и Экспресс' 0 'для ticket-trio пройдена' 'ticket-trio'
    Assert-Guard 'Экспресс не принимает общий модуль билетов' 1 $ticketFiles[3] 'rocketbingo'
    Set-FixtureFile $client 'Apps/LotteryCalculators/stolotofour.html' 'unrelated'
    Assert-Guard 'Тройка билетов не включает 4 из 20' 1 'stolotofour.html' 'ticket-trio'
    Remove-Item -LiteralPath (Join-Path $client 'Apps/LotteryCalculators/stolotofour.html')
    foreach ($f in ($ticketFiles + $moreTickets)) { Remove-Item -LiteralPath (Join-Path $client $f) }
    $huntFiles = @('Apps/LotteryCalculators/stolotohunt.mjs','Scripts/DrawArchives/stoloto-oxota/archive.txt',
        'Apps/FortuneCollector/tests/Test-StolotoHuntArchive.ps1','Apps/LotteryCalculators/stoloto-hunt-ui.mjs')
    foreach ($f in $huntFiles) { Set-FixtureFile $client $f 'hunt' }
    Assert-Guard 'Охота со своим архивом и общим модулем' 0 $huntFiles[1] 'oxota'
    Assert-Guard 'Вызов не принимает соседнюю Охоту' 1 $huntFiles[0] 'oxota-vyzov'
    Assert-Guard 'Охота и КЕНО не выпускаются неполной группой' 1 'нет изменений игры oxota-vyzov' 'hunt-trio'
    $moreHunt = @('Apps/LotteryCalculators/stolotochallenge-simple-logo.png','Scripts/DrawArchives/stoloto-oxota-vyzov/archive.txt',
        'Apps/FortuneCollector/tests/Test-StolotoChallengeArchive.ps1','Apps/LotteryCalculators/stolotokeno.html',
        'Scripts/DrawArchives/stoloto-keno2/archive.txt','Apps/FortuneCollector/tests/StolotoKenoArchiveTests.cs')
    foreach ($f in $moreHunt) { Set-FixtureFile $client $f 'keno' }
    Assert-Guard 'Согласованная тройка Охота и КЕНО' 0 'для hunt-trio пройдена' 'hunt-trio'
    Assert-Guard 'КЕНО не принимает общий модуль Охоты' 1 $huntFiles[3] 'keno2'
    Set-FixtureFile $client 'Apps/LotteryCalculators/stolotofour.html' 'unrelated'
    Assert-Guard 'Охота не включает 4 из 20' 1 'stolotofour.html' 'hunt-trio'
    Remove-Item -LiteralPath (Join-Path $client 'Apps/LotteryCalculators/stolotofour.html')
    foreach ($f in ($huntFiles + $moreHunt)) { Remove-Item -LiteralPath (Join-Path $client $f) }
    $sixPlus = @('Apps/LotteryCalculators/stolotosixplus.mjs','Scripts/DrawArchives/stoloto-6x45plus/archive.txt',
        'Apps/FortuneCollector/tests/Test-StolotoSixPlusArchive.ps1','Apps/LotteryCalculators/stoloto-plus-ui.mjs')
    foreach ($f in $sixPlus) { Set-FixtureFile $client $f 'sixplus' }
    Assert-Guard '6 из 45 Плюс с общим модулем' 0 $sixPlus[1] '6x45plus'
    Assert-Guard '6 из 45 не принимает Плюс' 1 $sixPlus[0] '6x45'
    Assert-Guard '6 из 45 не принимает тесты Плюс' 1 $sixPlus[2] '6x45'
    Assert-Guard 'Плюс не выпускается неполной группой' 1 'нет изменений игры 5x36plus' 'plus-trio'
    $morePlus = @('Apps/LotteryCalculators/stolotofiveplus.html','Scripts/DrawArchives/stoloto-5x36plus/archive.txt',
        'Apps/FortuneCollector/tests/Test-StolotoFivePlusArchive.ps1','Apps/LotteryCalculators/stolotobigsport-logo.png',
        'Scripts/DrawArchives/stoloto-5x2/archive.txt','Apps/FortuneCollector/tests/StolotoBigSportArchiveTests.cs')
    foreach ($f in $morePlus) { Set-FixtureFile $client $f 'plus' }
    Assert-Guard 'Согласованная тройка Плюс' 0 'для plus-trio пройдена' 'plus-trio'
    Assert-Guard 'Большое Спортлото не принимает общий модуль Плюс' 1 $sixPlus[3] '5x2'
    Set-FixtureFile $client 'Apps/LotteryCalculators/stolotosix.html' 'unrelated'
    Assert-Guard 'Плюс не включает обычную 6 из 45' 1 'stolotosix.html' 'plus-trio'
    Remove-Item -LiteralPath (Join-Path $client 'Apps/LotteryCalculators/stolotosix.html')
    foreach ($f in ($sixPlus + $morePlus)) { Remove-Item -LiteralPath (Join-Path $client $f) }
    $sportFiles = @('Apps/LotteryCalculators/stolotofour.mjs','Scripts/DrawArchives/stoloto-4x20/archive.txt',
        'Apps/FortuneCollector/tests/Test-StolotoFourArchive.ps1','Apps/LotteryCalculators/stoloto-four-ui.mjs')
    foreach ($f in $sportFiles) { Set-FixtureFile $client $f 'four' }
    Assert-Guard 'Основной выпуск 4 из 20 с общим модулем' 0 $sportFiles[1] '4x20'
    Assert-Guard 'Мини не принимает основную игру' 1 $sportFiles[0] '4x20mini'
    Assert-Guard 'Выпуск Спортлото требует все три игры' 1 'нет изменений игры 4x20mini' 'sport-trio'
    $moreSport = @('Apps/LotteryCalculators/stolotomini.html','Scripts/DrawArchives/stoloto-4x20mini/archive.txt',
        'Apps/FortuneCollector/tests/Test-StolotoMiniArchive.ps1','Apps/LotteryCalculators/stolotoseven-logo.png',
        'Scripts/DrawArchives/stoloto-7x49new/archive.txt','Apps/FortuneCollector/tests/StolotoSevenArchiveTests.cs')
    foreach ($f in $moreSport) { Set-FixtureFile $client $f 'sport' }
    Assert-Guard 'Только согласованные три Спортлото' 0 'для sport-trio пройдена' 'sport-trio'
    Assert-Guard '7 из 49 не принимает общую логику двух полей' 1 $sportFiles[3] '7x49new'
    Set-FixtureFile $client 'Apps/LotteryCalculators/stolotosix.html' 'unrelated'
    Assert-Guard 'Три Спортлото не принимают 6 из 45' 1 'stolotosix.html' 'sport-trio'
    Remove-Item -LiteralPath (Join-Path $client 'Apps/LotteryCalculators/stolotosix.html')
    foreach ($f in ($sportFiles + $moreSport)) { Remove-Item -LiteralPath (Join-Path $client $f) }
    $ultraFiles = @('Apps/LotteryCalculators/stolotoultra.mjs','Scripts/DrawArchives/stoloto-rapido-ultra/archive.txt',
        'Apps/FortuneCollector/tests/Test-StolotoUltraArchive.ps1')
    foreach ($f in $ultraFiles) { Set-FixtureFile $client $f 'ultra' }
    Assert-Guard 'Ультра принимает только свой модуль, архив и тесты' 0 $ultraFiles[1] 'rapido-ultra'
    Assert-Guard 'Драйв не принимает Ультру' 1 $ultraFiles[0] 'rapido-drive'
    Assert-Guard 'Старт не принимает Ультру' 1 $ultraFiles[2] 'rapido-start'
    Assert-Guard 'В совместном выпуске нужны все три игры' 1 'нет изменений игры rapido-pro' 'stoloto-trio'
    $groupFiles = @('Apps/LotteryCalculators/stolotopro.mjs','Scripts/DrawArchives/stoloto-rapido-pro/archive.txt',
        'Apps/FortuneCollector/tests/Test-StolotoProArchive.ps1','Apps/LotteryCalculators/stolotosix.html',
        'Scripts/DrawArchives/stoloto-6x45/archive.txt','Apps/FortuneCollector/tests/StolotoSixArchiveTests.cs',
        'Apps/LotteryCalculators/stoloto-rapido-ui.mjs','Apps/LotteryCalculators/stoloto-rapido-prices.mjs')
    foreach ($f in $groupFiles) { Set-FixtureFile $client $f 'group' }
    Assert-Guard 'Согласованный состав из трёх лотерей' 0 'для stoloto-trio пройдена' 'stoloto-trio'
    Assert-Guard 'Одиночный выпуск по-прежнему отклоняет соседнюю игру' 1 $groupFiles[0] 'rapido-ultra'
    Set-FixtureFile $client $driveFiles[0] 'other'
    Assert-Guard 'Совместный выпуск не принимает Драйв' 1 $driveFiles[0] 'stoloto-trio'
    Remove-Item -LiteralPath (Join-Path $client $driveFiles[0])
    Set-FixtureFile $client 'Apps/LotteryCalculators/eights.mjs' 'other'
    Assert-Guard 'Совместный выпуск не принимает НЛОТО' 1 'eights.mjs' 'stoloto-trio'
    Remove-Item -LiteralPath (Join-Path $client 'Apps/LotteryCalculators/eights.mjs')
    foreach ($f in $groupFiles) { Remove-Item -LiteralPath (Join-Path $client $f) }
    foreach ($f in $ultraFiles) { Remove-Item -LiteralPath (Join-Path $client $f) }
    Set-FixtureFile $client $own 'rapido'
    Assert-Guard 'Драйв не принимает файлы Старта' 1 $own 'rapido-drive'
    Assert-Guard 'Ультра не принимает Старт' 1 $own 'rapido-ultra'
    Set-FixtureFile $client $personalSeed 'seed'
    Set-FixtureFile $client $common 'shared'
    Set-FixtureFile $client 'Apps/FortuneCollector/tests/Test-RapidoArchive.ps1' 'test'
    Set-FixtureFile $client 'Apps/FortuneCollector/tests/Test-ReleaseBase.Tests.ps1' 'self'
    Assert-Guard 'Свой архив, тесты, новые файлы и общий C# разрешены' 0 $common
    Set-FixtureFile $client $context 'log and daily update'
    Assert-Guard 'Дневная запись разрешена и перечислена среди общих файлов' 0 "Общий файл, проверьте изменения — $context"
    Assert-Guard 'Предупреждение о ручной проверке общих файлов' 0 'Изменены общие файлы.'
    Set-FixtureFile $client $catalog ($catalogOk.Replace('1.3.10','1.3.11'))
    Invoke-FixtureGit $client @('add','--',$catalog)
    Assert-Guard 'Ручная правка каталога в индексе запрещена' 1 "Файл $catalog формируется при публикации."
    Invoke-FixtureGit $client @('restore','--source=HEAD','--staged','--worktree','--',$catalog)
    Assert-Guard 'Игра выбрана неправильно' 1 $own 'stoloto-all'
    Set-FixtureFile $client 'Apps/LotteryCalculators/stolotoall-new.mjs' 'foreign'
    Assert-Guard 'Чужой неотслеживаемый файл' 1 'stolotoall-new.mjs'
    Remove-Item -LiteralPath (Join-Path $client 'Apps/LotteryCalculators/stolotoall-new.mjs')
    Set-FixtureFile $client $foreignSeed 'wrong'
    Assert-Guard 'Изменён чужой архив' 1 $foreignSeed
    Invoke-FixtureGit $client @('restore','--',$foreignSeed)
    Set-FixtureFile $client $foreign 'foreign'
    Invoke-FixtureGit $client @('add','--',$foreign)
    Set-FixtureFile $client $foreign 'top3'
    Assert-Guard 'Чужой файл в индексе, рабочая копия восстановлена' 1 $foreign
    Invoke-FixtureGit $client @('restore','--staged','--',$foreign)
    Invoke-FixtureGit $client @('mv',$foreign,'Apps/LotteryCalculators/stolotorapido-old.mjs')
    Assert-Guard 'Переименование чужого файла' 1 $foreign
    Invoke-FixtureGit $client @('restore','--source=HEAD','--staged','--worktree','--',$foreign,'Apps/LotteryCalculators/stolotorapido-old.mjs')
    Set-FixtureFile $client $latest '{"version":"1.3.11"}'
    Assert-Guard 'Предварительная правка latest.json' 1 $latest
    Invoke-FixtureGit $client @('restore','--',$latest)
    Invoke-FixtureGit $client @('add','--',$version)
    Set-FixtureFile $client $version '1.3.12'
    Assert-Guard 'Номера в индексе и рабочей копии не совпадают' 1 '1.3.12'
    Set-FixtureFile $client $version '1.3.11'
    Save-Fixture $client
    Assert-Guard 'Свой коммит без незакоммиченных изменений' 0 $own
    Set-FixtureFile $client $foreign 'foreign commit'
    Save-Fixture $client
    Assert-Guard 'Чужой коммит после общей базы' 1 $foreign
    Set-FixtureFile $client $foreign 'top3'
    Save-Fixture $client
    Set-FixtureFile $server $foreignSeed 'fresh'
    Save-Fixture $server
    Assert-Guard 'Изменения архивов на сервере только информационные' 0 $foreignSeed
    Invoke-FixtureGit $client @('tag','fortune-collector-v1.3.11')
    Assert-Guard 'Номер занят локальным тегом' 1 'fortune-collector-v1.3.11'
    Invoke-FixtureGit $client @('tag','-d','fortune-collector-v1.3.11')
    Invoke-FixtureGit $server @('tag','fortune-collector-v1.3.11')
    Assert-Guard 'Свежий серверный тег без манифеста' 1 'fortune-collector-v1.3.11'
    Invoke-FixtureGit $server @('tag','-d','fortune-collector-v1.3.11')
    Set-FixtureFile $server $catalog ($catalogOk.Replace('1.3.10','1.3.9'))
    Save-Fixture $server
    Assert-Guard 'В каталоге устаревшая версия при совпадении остальных источников' 1 'не согласованы' 'base'
    Set-FixtureFile $server $catalog ($catalogOk.Replace('"Other"','"FortuneCollector"'))
    Save-Fixture $server
    Assert-Guard 'Две записи FortuneCollector в каталоге' 2 'ровно одна запись' 'base'
    Set-FixtureFile $server $catalog ($catalogOk.Replace('"FortuneCollector"','"Another"'))
    Save-Fixture $server
    Assert-Guard 'В каталоге отсутствует FortuneCollector' 2 'ровно одна запись' 'base'
    Set-FixtureFile $server $catalog $catalogOk
    Set-FixtureFile $server $context 'log and server update'
    Save-Fixture $server
    Assert-Guard 'Параллельная запись в дневнике требует сверки' 0 "В origin/main обновлён $context"
    Set-FixtureFile $server $common 'server change'
    Save-Fixture $server
    Assert-Guard 'Обновление общих файлов на сервере' 1 $common
    Set-FixtureFile $server $version '1.3.11'
    Save-Fixture $server
    Assert-Guard 'Серверный VERSION разошёлся с манифестом и тегом' 1 'не согласованы' 'base'
    Invoke-FixtureGit $client @('remote','set-url','origin',(Join-Path $temp 'offline'))
    Assert-Guard 'Сервер недоступен, кеш не используется' 2 'origin'
    Write-Output "Пройдено проверок — $script:passed."
} finally {
    foreach ($key in $envKeys) {
        if ($null -eq $prior[$key]) { Remove-Item -LiteralPath "Env:$key" -ErrorAction SilentlyContinue }
        else { [Environment]::SetEnvironmentVariable($key, $prior[$key]) }
    }
    $resolved = [IO.Path]::GetFullPath($temp)
    if ([IO.Directory]::Exists($resolved) -and [IO.Path]::GetFileName($resolved) -ceq $prefix -and
        [IO.Path]::GetDirectoryName($resolved) -eq [IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\','/')) {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
exit 0
