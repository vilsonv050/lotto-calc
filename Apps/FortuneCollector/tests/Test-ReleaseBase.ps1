#requires -Version 5.1
<#
.SYNOPSIS
    Проверяет серверную базу и состав выпуска FortuneCollector.
.DESCRIPTION
    Для выпуска обязателен -Calculator. Код 0 допускает предупреждения, 1 означает
    конфликт выпуска, 2 — ошибку проверки, включая недоступность origin.
    При каждом запуске обновляет только локальную ссылку origin/main через fetch,
    читает теги с сервера через ls-remote. Ничего не публикует и не переключает.
    Перед отправкой повторите проверку. Она не резервирует номер на сервере.

    Карта путей (маски внутри Apps/LotteryCalculators)
      rapido-start  stolotorapido*, архив stoloto-rapido-start, тесты *Rapido*
      rapido-drive  stolotodrive*, архив stoloto-rapido-drive, тесты *Drive*
      alpha-trio    совместное обновление lovi_moment, 4x20alfa и 5x36lite
      lovi_moment   stolotomoment*, архив stoloto-lovi_moment, тесты *StolotoMoment*
      4x20alfa      stolotoalfa*, архив stoloto-4x20alfa, тесты *StolotoAlfa*
      5x36lite      stolotolite*, архив stoloto-5x36lite, тесты *StolotoLite*
      stoloto-validation    проверка ввода, поиска, процентов и автотестов Столото
      stoloto-input    проверка ввода, шансов, повторных нажатий и сохранения данных Столото
      stoloto-fixes    запись прогнозов, статусы сверки, ввод и журналы Столото
      stoloto-review   периоды, смена дня, три бонусные игры и защита при нехватке места
      stoloto-safety   защита наборов и журналов Столото, расчёт стоимости двух игр
      stoloto-journal  общий журнал прогнозов тиражных игр, сводка КЕНО и тесты
      village       stolotobonusvillage*, сезонная Новогодняя деревня
      bonus-next    Поиск сокровищ, Карнавал сладостей и Заряд удачи
      treasure      stolotobonustreasure*, карта находок
      carnival      stolotobonuscarnival*, сравнение раскладок
      charge        stolotobonuscharge*, статистика партий и расходы
      bonus-trio    Сапёр, Волшебные бочонки и Плинко
      mines         stolotobonusmines*, расчёт по клеткам
      barrels       stolotobonusbarrels*, объединение символов
      plinko        stolotobonusplinko*, распределение по ячейкам
      design-trio   Новогодний Миллиард, Безумное комбо и Проще, чем дважды два
      instant-sixth Узор удачи, 5 на 10 и 9 Мая
      pattern       stolotopattern*, отрывные края
      fivebyten     stolotofivebyten*, совпадения 5 и 10
      maynine       stolotomaynine*, совпадения 4 и 8
      instant-fifth ГТО, Золотоискатели и Звездная экспедиция
      gto           stolotogto*, совпадения чисел
      goldseekers   stolotogoldseekers*, совпадения чисел
      spacewalk     stolotospacewalk*, отдельные билеты и блок
      instant-fourth Моментальный отрыв, Цвет удачи и Три лимона
      tear          stolototear*, отрывные края
      colors        stolotocolors*, отрывные края
      threelemons   stolotothreelemons*, стираемый слой
      instant-third Боулинг, Открытка и Удачный день
      bowling       stolotobowling*, открытая сумма
      postcard      stolotopostcard*, три одинаковых знака
      luckday       stolotoluckday*, открытая сумма
      instant-next  Гольф, С Новым Годом! и 777
      golf          stolotogolf*, моментальная лотерея без архива тиражей
      newyear       stolotonewyear*, отдельные билеты и блок
      sevens        stolotosevens*, моментальная игра 777
      instant-trio  Узоры на льду, Лимоны и Символы удачи
      ice           stolotoice*, моментальная лотерея без архива тиражей
      lemons        stolotolemons*, моментальная лотерея без архива тиражей
      symbols       stolotosymbols*, моментальная лотерея без архива тиражей
      brand-trio    Драйвер удачи, Альфа-Мания 4×20 и Альфа-Мания 5×36
      draiver-udachi stolotodriver*, общий архив Жилищной лотереи
      4x20alfa2     stolotomaniafour*, общий архив 4×20 Альфа
      5x36lite2     stolotomaniafive*, общий архив 5×36
      special-trio  Золотая подкова, ХочуСхвачу и Забава от Русского лото
      fzp           stolotoshoe*, архив stoloto-fzp, тесты *StolotoShoe*
      spec          stolotograb*, архив stoloto-spec, тесты *StolotoGrab*
      zabavaloto    stolotozabava*, общий интерфейс билетов
      bingo-trio    совместное обновление goldenring, ruslotto и gzhl
      goldenring    stolotoring*, архив stoloto-goldenring, тесты *StolotoRing*
      ruslotto      stolotorussian*, архив stoloto-ruslotto, тесты *StolotoRussian*
      gzhl          stolotohome*, архив stoloto-gzhl, тесты *StolotoHome*
      ticket-trio   совместное обновление ostatki-sladki, udachanasdachu и rocketbingo
      ostatki-sladki stolotocombo*, архив stoloto-ostatki-sladki, тесты *StolotoCombo*
      udachanasdachu stolotochange*, архив stoloto-udachanasdachu, тесты *StolotoChange*
      rocketbingo    stolotoexpress*, архив stoloto-rocketbingo, тесты *StolotoExpress*
      hunt-trio     только совместное обновление oxota, oxota-vyzov и keno2
      oxota         stolotohunt*, архив stoloto-oxota, тесты *StolotoHunt*
      oxota-vyzov   stolotochallenge*, архив stoloto-oxota-vyzov, тесты *StolotoChallenge*
      keno2         stolotokeno*, архив stoloto-keno2, тесты *StolotoKeno*
      plus-trio     только совместное обновление 6x45plus, 5x36plus и 5x2
      6x45plus      stolotosixplus*, архив stoloto-6x45plus, тесты *StolotoSixPlus*
      5x36plus      stolotofiveplus*, архив stoloto-5x36plus, тесты *StolotoFivePlus*
      5x2           stolotobigsport*, архив stoloto-5x2, тесты *StolotoBigSport*
      sport-trio    только совместное обновление 4x20, 4x20mini и 7x49new
      4x20          stolotofour*, архив stoloto-4x20, тесты *StolotoFour*
      4x20mini      stolotomini*, архив stoloto-4x20mini, тесты *StolotoMini*
      7x49new       stolotoseven*, архив stoloto-7x49new, тесты *StolotoSeven*
      stoloto-trio  только совместное обновление rapido-ultra, rapido-pro и 6x45
      rapido-pro    stolotopro*, архив stoloto-rapido-pro, тесты *StolotoPro*
      6x45          stolotosix*, архив stoloto-6x45, тесты *StolotoSix*
      rapido-ultra  stolotoultra*, архив stoloto-rapido-ultra, тесты *Ultra*
      stoloto-top3  stoloto3*, архив stoloto-top3, тесты *StolotoTop3*
      stoloto-all   stolotoall*, архив stoloto-all, тесты *StolotoAll*
      top12         top.html, архив top12
      trilogy       trilogy.html, архив trilogy
      big8, great8, super8, bank8  общие eights*, у каждого свой архив
      fortune       Scripts/! Центр Сумма Фортуны !.html и архив fortune
    Архив каждой игры — Scripts/DrawArchives/<идентификатор>/archive.txt.
    Общие файлы показываются для проверки вручную, включая сборку, окно приложения,
    StolotoTop3Archive.cs и общие модули отдельных семейств игр. Содержимое общих
    файлов нужно просмотреть отдельно, включая дневную запись Codex GPT/PROJECT_CONTEXT.md.
    Серверные VERSION, latest.json, запись FortuneCollector в Apps/catalog.json и
    старший тег должны совпадать. Оба JSON-файла обновляет выпускной процесс.
    Проверяет локальные коммиты после общей базы, индекс, рабочие и новые файлы.
    Изменения архивов, пришедшие с сервера, сами по себе не мешают выпуску.
.PARAMETER BaseOnly
    Диагностика уже опубликованной базы. Не проверяет новый номер и состав кандидата.
.EXAMPLE
    .\Apps\FortuneCollector\tests\Test-ReleaseBase.ps1 -Calculator rapido-start
.EXAMPLE
    .\Test-ReleaseBase.ps1 -RepositoryRoot 'C:\src\lotto-calc' -BaseOnly
#>
[CmdletBinding()]
param(
    [Alias('RepoRoot', 'Repository')]
    [string] $RepositoryRoot,
    [ValidateSet('stoloto-validation','stoloto-input','stoloto-fixes','stoloto-review','stoloto-safety','stoloto-journal','village','bonus-next','treasure','carnival','charge','bonus-trio','mines','barrels','plinko','design-trio','instant-sixth','instant-fifth','instant-fourth','instant-third','instant-next','instant-trio','brand-trio','special-trio','bingo-trio','alpha-trio','ticket-trio','hunt-trio','plus-trio','sport-trio','stoloto-trio','rapido-start','rapido-drive','rapido-ultra','rapido-pro','6x45','4x20','4x20mini','7x49new','6x45plus','5x36plus','5x2','oxota','oxota-vyzov','keno2','fzp','spec','zabavaloto','draiver-udachi','4x20alfa2','5x36lite2','ice','lemons','symbols','golf','newyear','sevens','bowling','postcard','luckday','tear','colors','threelemons','gto','goldseekers','spacewalk','pattern','fivebyten','maynine','goldenring','ruslotto','gzhl','lovi_moment','4x20alfa','5x36lite','ostatki-sladki','udachanasdachu','rocketbingo','stoloto-top3','stoloto-all','top12','trilogy','big8','great8','super8','bank8','fortune')]
    [string] $Calculator,
    [switch] $BaseOnly
)

if (-not $RepositoryRoot) { $RepositoryRoot = [IO.Path]::Combine($PSScriptRoot, '..', '..', '..') }
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
$versionFile = 'Apps/FortuneCollector/VERSION'
$manifestFile = 'Apps/FortuneCollector/latest.json'
$catalogFile = 'Apps/catalog.json'
$contextFile = 'Codex GPT/PROJECT_CONTEXT.md'
$versionPattern = '\A(0|[1-9][0-9]{0,3})(\.(0|[1-9][0-9]{0,3})){2}\z'
$utf8 = [Text.UTF8Encoding]::new($false, $true)

# Аргументы — только константы, проверенные версии и хеши Git. Пути рабочих
# каталогов передаются отдельно. NUL-разделители сохраняют пробелы и кириллицу.
function Read-ReleaseGit([string] $Directory, [string] $Command, [switch] $Remote) {
    $start = [Diagnostics.ProcessStartInfo]::new()
    $start.FileName = 'git'
    $start.WorkingDirectory = $Directory
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    $start.StandardOutputEncoding = $utf8
    $start.StandardErrorEncoding = $utf8
    $start.Arguments = '--no-pager --no-optional-locks -c core.fsmonitor=false -c core.quotepath=false ' + $Command
    $start.EnvironmentVariables['GIT_TERMINAL_PROMPT'] = '0'
    $start.EnvironmentVariables['GIT_NO_LAZY_FETCH'] = '1'
    if (-not $Remote) { $start.EnvironmentVariables['GIT_ALLOW_PROTOCOL'] = '' }
    $start.EnvironmentVariables['GCM_INTERACTIVE'] = 'Never'
    $process = [Diagnostics.Process]::Start($start)
    try {
        $stdout = $process.StandardOutput.ReadToEndAsync()
        $stderr = $process.StandardError.ReadToEndAsync()
        if (-not $process.WaitForExit(90000)) {
            try { $process.Kill() } catch {}
            throw 'Время ожидания Git истекло. Проверьте подключение к origin.'
        }
        $message = $stderr.GetAwaiter().GetResult().Trim()
        if ($Remote -and $process.ExitCode -ne 0) {
            throw 'Не удалось получить свежие данные origin. Проверьте сеть и доступ к репозиторию.'
        }
        if ($process.ExitCode -ne 0) {
            throw "Не удалось выполнить git $Command. $message"
        }
        return $stdout.GetAwaiter().GetResult()
    } finally {
        $process.Dispose()
    }
}

function Test-ReleasePath([string] $Path) {
    return ($Path -like 'Apps/FortuneCollector/*' -or
            $Path -like 'Apps/LotteryCalculators/*' -or
            $Path -eq 'Scripts/! Центр Сумма Фортуны !.html' -or
            $Path -eq '.github/workflows/fortune-collector-release.yml' -or
            $Path -in @('AGENTS.md', 'Apps/AGENTS.md', 'Scripts/AGENTS.md',
                         '.github/AGENTS.md', '.github/workflows/AGENTS.md'))
}

function Test-ArchivePath([string] $Path) {
    return ($Path -like 'Scripts/DrawArchives/*/archive.txt' -or
            $Path -in @('Scripts/! Архив Сумма Фортуны.txt', 'Scripts/Н Лото Архив.txt'))
}

function Get-ChangedNames([string] $From, [string] $To) {
    if ($From -eq $To) { return }
    $raw = Read-ReleaseGit $root "diff --no-ext-diff --no-textconv --name-only --no-renames -z $From $To --"
    $raw.Split([char[]]@([char]0), [StringSplitOptions]::RemoveEmptyEntries)
}

function Get-PendingNames([string] $Directory) {
    $raw = Read-ReleaseGit $Directory 'status --porcelain=v1 -z --no-renames --untracked-files=all --ignore-submodules=none'
    foreach ($entry in $raw.Split([char[]]@([char]0), [StringSplitOptions]::RemoveEmptyEntries)) {
        $entry.Substring(3)
    }
}

function Read-CandidateVersion([string] $Directory) {
    $path = Join-Path $Directory $versionFile
    if (-not [IO.File]::Exists($path)) { return '' }
    return [IO.File]::ReadAllText($path, $utf8).Trim()
}

function Test-DifferentContent([string] $Directory, [string] $Path) {
    $left = Join-Path $root $Path
    $right = Join-Path $Directory $Path
    $a = [IO.File]::Exists($left)
    $b = [IO.File]::Exists($right)
    if (-not ($a -and $b)) { return ($a -ne $b) }
    if ([IO.Path]::GetExtension($Path) -in @('', '.cs', '.md', '.ps1', '.yml', '.mjs', '.js', '.css', '.html', '.json', '.svg')) {
        try {
            $first = [IO.File]::ReadAllText($left, $utf8).Replace("`r`n", "`n")
            $second = [IO.File]::ReadAllText($right, $utf8).Replace("`r`n", "`n")
            return (-not [string]::Equals($first, $second, [StringComparison]::Ordinal))
        } catch [Text.DecoderFallbackException] {
            # Неизвестная кодировка. Сравниваем байты.
        }
    }
    return ((Get-FileHash -LiteralPath $left -Algorithm SHA256).Hash -ne
            (Get-FileHash -LiteralPath $right -Algorithm SHA256).Hash)
}

function Show-ParallelWarnings {
    $listing = Read-ReleaseGit $root 'worktree list --porcelain -z'
    foreach ($record in ($listing -split '\x00\x00')) {
        $fields = $record.Split([char]0)
        if ($fields[0] -notlike 'worktree *' -or $fields -contains 'bare') { continue }
        $directory = $fields[0].Substring(9)
        if ($directory -match '^[\\/]{2}' -or -not [IO.Directory]::Exists($directory)) { continue }
        $directory = [IO.Path]::GetFullPath($directory)
        if ($directory -eq $root) { continue }
        try {
            # В списке Git остаются частично удалённые временные деревья.
            if (-not [IO.File]::Exists((Join-Path $directory $versionFile)) -and
                -not [IO.File]::Exists((Join-Path $directory 'AGENTS.md'))) { continue }
            $otherVersion = Read-CandidateVersion $directory
            $otherLocal = @(Get-PendingNames $directory)
            $otherFiles = @($otherLocal | Where-Object { Test-ReleasePath $_ })
            $otherArchives = @($otherLocal | Where-Object { Test-ArchivePath $_ })
            $message = @()
            if ($otherVersion -match $versionPattern -and [version]$otherVersion -gt [version]$published) {
                if ($otherVersion -eq $candidate) {
                    $message += "совпадает номер кандидата $otherVersion"
                } else {
                    $message += "другой кандидат $otherVersion"
                }
            } elseif ($otherFiles -contains $versionFile) {
                $message += "изменён VERSION ($otherVersion)"
            } elseif ($otherFiles.Count -and $otherVersion) {
                $message += "версия $otherVersion"
            }
            if ($otherFiles.Count) { $message += "изменений в файлах выпуска — $($otherFiles.Count)" }
            if ($otherArchives.Count) {
                Write-Output "Архивы в $directory изменены локально ($($otherArchives.Count))."
            }
            if (-not $message.Count) { continue }
            Write-Warning "$directory — $($message -join ', ')."
            $otherHead = ($fields | Where-Object { $_ -match '^HEAD [0-9a-f]{40,64}$' } | Select-Object -First 1)
            $otherCommitted = @()
            if ($otherHead) {
                $otherHash = $otherHead.Substring(5)
                $otherBase = (Read-ReleaseGit $root "merge-base $otherHash $main").Trim()
                $otherCommitted = @(Get-ChangedNames $otherBase $otherHash)
            }
            $shared = @(($otherFiles + $otherCommitted) | Where-Object { $ownFiles -contains $_ } | Sort-Object -Unique)
            foreach ($path in $shared) {
                if (Test-DifferentContent $directory $path) {
                    Write-Output "  В обоих каталогах изменён по-разному — $path"
                }
            }
        } catch {
            Write-Warning "Не удалось проверить дополнительный каталог $directory. $($_.Exception.Message)"
        }
    }
}

# Каждому конкретному файлу соответствует одна игра, группа или приложение.
# Неизвестные пути требуют явного расширения карты, чтобы новая игра не попала
# в чужой выпуск. Внутри общего файла проверка строк остаётся за автором.
function Get-PathOwner([string] $Path) {
    switch -Regex ($Path) {
        '^Scripts/DrawArchives/([^/]+)/archive\.txt$' {
            if ($Matches[1] -eq 'stoloto-rapido-start') { return 'rapido-start' }
            if ($Matches[1] -eq 'stoloto-rapido-drive') { return 'rapido-drive' }
            if ($Matches[1] -eq 'stoloto-rapido-ultra') { return 'rapido-ultra' }
            if ($Matches[1] -eq 'stoloto-rapido-pro') { return 'rapido-pro' }
            if ($Matches[1] -eq 'stoloto-6x45plus') { return '6x45plus' }
            if ($Matches[1] -eq 'stoloto-5x36plus') { return '5x36plus' }
            if ($Matches[1] -eq 'stoloto-oxota') { return 'oxota' }
            if ($Matches[1] -eq 'stoloto-oxota-vyzov') { return 'oxota-vyzov' }
            if ($Matches[1] -eq 'stoloto-lovi_moment') { return 'lovi_moment' }
            if ($Matches[1] -eq 'stoloto-4x20alfa') { return '4x20alfa' }
            if ($Matches[1] -eq 'stoloto-5x36lite') { return '5x36lite' }
            if ($Matches[1] -eq 'stoloto-fzp') { return 'fzp' }
            if ($Matches[1] -eq 'stoloto-spec') { return 'spec' }
            if ($Matches[1] -eq 'stoloto-goldenring') { return 'goldenring' }
            if ($Matches[1] -eq 'stoloto-ruslotto') { return 'ruslotto' }
            if ($Matches[1] -eq 'stoloto-gzhl') { return 'gzhl' }
            if ($Matches[1] -eq 'stoloto-ostatki-sladki') { return 'ostatki-sladki' }
            if ($Matches[1] -eq 'stoloto-udachanasdachu') { return 'udachanasdachu' }
            if ($Matches[1] -eq 'stoloto-rocketbingo') { return 'rocketbingo' }
            if ($Matches[1] -eq 'stoloto-keno2') { return 'keno2' }
            if ($Matches[1] -eq 'stoloto-5x2') { return '5x2' }
            if ($Matches[1] -eq 'stoloto-6x45') { return '6x45' }
            if ($Matches[1] -eq 'stoloto-4x20') { return '4x20' }
            if ($Matches[1] -eq 'stoloto-4x20mini') { return '4x20mini' }
            if ($Matches[1] -eq 'stoloto-7x49new') { return '7x49new' }
            if ($Matches[1] -in $gameNames -and $Matches[1] -notin @('rapido-start','rapido-drive','rapido-ultra','rapido-pro','6x45','4x20','4x20mini','7x49new','6x45plus','5x36plus','5x2','oxota','oxota-vyzov','keno2','fzp','spec','zabavaloto','draiver-udachi','4x20alfa2','5x36lite2','ice','lemons','symbols','golf','newyear','sevens','bowling','postcard','luckday','tear','colors','threelemons','gto','goldseekers','spacewalk','pattern','fivebyten','maynine','goldenring','ruslotto','gzhl','lovi_moment','4x20alfa','5x36lite','ostatki-sladki','udachanasdachu','rocketbingo')) { return $Matches[1] }
            return 'unknown'
        }
        '^Scripts/! (Центр Сумма Фортуны !\.html|Калькулятор Сумма Фортуны\.html|Архив Сумма Фортуны\.txt)$' { return 'fortune' }
        '^Scripts/! Калькулятор (Восьмерки\.html|Восьмёрки/.*)$' { return 'eights' }
        # Match driver before drive, which belongs to Rapido.
        '^Apps/LotteryCalculators/stolotodriver[^/]*$' { return 'draiver-udachi' }
        # 777 (sevens) проверяется до общего префикса 7 из 49 (seven).
        '^Apps/LotteryCalculators/stolotosevens[^/]*$' { return 'sevens' }
        '^Apps/LotteryCalculators/stolotogolf[^/]*$' { return 'golf' }
        '^Apps/LotteryCalculators/stolotonewyear[^/]*$' { return 'newyear' }
        '^Apps/LotteryCalculators/stolotobowling[^/]*$' { return 'bowling' }
        '^Apps/LotteryCalculators/stolotopostcard[^/]*$' { return 'postcard' }
        '^Apps/LotteryCalculators/stolotoluckday[^/]*$' { return 'luckday' }
        '^Apps/LotteryCalculators/stolotobonustreasure[^/]*$' { return 'treasure' }
        '^Apps/LotteryCalculators/stolotobonuscarnival[^/]*$' { return 'carnival' }
        '^Apps/LotteryCalculators/stolotobonusvillage[^/]*$' { return 'village' }
        '^Apps/LotteryCalculators/stolotobonuscharge[^/]*$' { return 'charge' }
        '^Apps/LotteryCalculators/stolotobonusmines[^/]*$' { return 'mines' }
        '^Apps/LotteryCalculators/stolotobonusbarrels[^/]*$' { return 'barrels' }
        '^Apps/LotteryCalculators/stolotobonusplinko[^/]*$' { return 'plinko' }
        '^Apps/LotteryCalculators/stoloto-bonus(?:-[^/]+)?\.(html|css|mjs)$' { return 'bonus' }
        '^Apps/LotteryCalculators/stolotopattern[^/]*$' { return 'pattern' }
        '^Apps/LotteryCalculators/stolotofivebyten[^/]*$' { return 'fivebyten' }
        '^Apps/LotteryCalculators/stolotomaynine[^/]*$' { return 'maynine' }
        '^Apps/LotteryCalculators/stolotogto[^/]*$' { return 'gto' }
        '^Apps/LotteryCalculators/stolotogoldseekers[^/]*$' { return 'goldseekers' }
        '^Apps/LotteryCalculators/stolotospacewalk[^/]*$' { return 'spacewalk' }
        '^Apps/LotteryCalculators/stolototear[^/]*$' { return 'tear' }
        '^Apps/LotteryCalculators/stolotocolors[^/]*$' { return 'colors' }
        '^Apps/LotteryCalculators/stolotothreelemons[^/]*$' { return 'threelemons' }
        '^Apps/LotteryCalculators/stolotoice[^/]*$' { return 'ice' }
        '^Apps/LotteryCalculators/stolotolemons[^/]*$' { return 'lemons' }
        '^Apps/LotteryCalculators/stolotosymbols[^/]*$' { return 'symbols' }
        '^Apps/LotteryCalculators/stoloto-instant(?:-[^/]+)?\.(html|css|mjs)$' { return 'instant' }
        '^Apps/LotteryCalculators/stolotomaniafour[^/]*$' { return '4x20alfa2' }
        '^Apps/LotteryCalculators/stolotomaniafive[^/]*$' { return '5x36lite2' }
        '^Apps/LotteryCalculators/stoloto-mania\.css$' { return 'mania' }
        '^Apps/LotteryCalculators/stoloto-alpha-ui\.mjs$' { return 'alpha-view' }
        '^Apps/LotteryCalculators/stoloto-loto-ui\.mjs$' { return 'loto-view' }
        '^Apps/LotteryCalculators/stolotodrive[^/]*$' { return 'rapido-drive' }
        '^Apps/LotteryCalculators/stolotoultra[^/]*$' { return 'rapido-ultra' }
        '^Apps/LotteryCalculators/stolotopro[^/]*$' { return 'rapido-pro' }
        '^Apps/LotteryCalculators/stolotosixplus[^/]*$' { return '6x45plus' }
        '^Apps/LotteryCalculators/stolotofiveplus[^/]*$' { return '5x36plus' }
        '^Apps/LotteryCalculators/stolotohunt[^/]*$' { return 'oxota' }
        '^Apps/LotteryCalculators/stolotochallenge[^/]*$' { return 'oxota-vyzov' }
        '^Apps/LotteryCalculators/stolotomoment[^/]*$' { return 'lovi_moment' }
        '^Apps/LotteryCalculators/stolotoalfa[^/]*$' { return '4x20alfa' }
        '^Apps/LotteryCalculators/stolotolite[^/]*$' { return '5x36lite' }
        '^Apps/LotteryCalculators/stoloto-alpha-[^/]*$' { return 'alpha-pair' }
        '^Apps/LotteryCalculators/stolotoshoe[^/]*$' { return 'fzp' }
        '^Apps/LotteryCalculators/stolotograb[^/]*$' { return 'spec' }
        '^Apps/LotteryCalculators/stolotozabava[^/]*$' { return 'zabavaloto' }
        '^Apps/LotteryCalculators/stolotoring[^/]*$' { return 'goldenring' }
        '^Apps/LotteryCalculators/stolotorussian[^/]*$' { return 'ruslotto' }
        '^Apps/LotteryCalculators/stolotohome[^/]*$' { return 'gzhl' }
        '^Apps/LotteryCalculators/stoloto-loto-[^/]*$' { return 'loto-pair' }
        '^Apps/LotteryCalculators/stolotocombo[^/]*$' { return 'ostatki-sladki' }
        '^Apps/LotteryCalculators/stolotochange[^/]*$' { return 'udachanasdachu' }
        '^Apps/LotteryCalculators/stolotoexpress[^/]*$' { return 'rocketbingo' }
        '^Apps/LotteryCalculators/stolotokeno[^/]*$' { return 'keno2' }
        '^Apps/LotteryCalculators/stolotobigsport[^/]*$' { return '5x2' }
        '^Apps/LotteryCalculators/stolotosix[^/]*$' { return '6x45' }
        '^Apps/LotteryCalculators/stolotofour[^/]*$' { return '4x20' }
        '^Apps/LotteryCalculators/stolotomini[^/]*$' { return '4x20mini' }
        '^Apps/LotteryCalculators/stolotoseven[^/]*$' { return '7x49new' }
        '^Apps/LotteryCalculators/stoloto-ticket-ui\.mjs$' { return 'ticket-view' }
        '^Apps/LotteryCalculators/stoloto-ticket-[^/]*$' { return 'ticket-pair' }
        '^Apps/LotteryCalculators/stoloto-hunt-[^/]*$' { return 'hunt-pair' }
        '^Apps/LotteryCalculators/stoloto-plus-[^/]*$' { return 'plus-pair' }
        '^Apps/LotteryCalculators/stoloto-four-[^/]*$' { return 'four-pair' }
        '^Apps/LotteryCalculators/stoloto-rapido-(ui|prices)\.mjs$' { return 'rapido-pair' }
        '^Apps/LotteryCalculators/stolotorapido[^/]*$' { return 'rapido-start' }
        '^Apps/LotteryCalculators/stoloto3[^/]*$' { return 'stoloto-top3' }
        '^Apps/LotteryCalculators/stolotoall[^/]*$' { return 'stoloto-all' }
        '^Apps/LotteryCalculators/(stoloto-common\.mjs|stoloto-logo\.svg|stoloto\.css)$' { return 'stoloto' }
        '^Apps/LotteryCalculators/eights[^/]*$' { return 'eights' }
        '^Apps/LotteryCalculators/top\.html$' { return 'top12' }
        '^Apps/LotteryCalculators/trilogy\.html$' { return 'trilogy' }
        '^Apps/LotteryCalculators/((math|generator|ui|help)(\.test)?\.mjs|styles\.css)$' { return 'pair' }
        '^Apps/LotteryCalculators/(launch\.ps1|server\.mjs|Start\.cmd)$' { return 'common' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoDriver[^/]*$' { return 'draiver-udachi' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoManiaFour[^/]*$' { return '4x20alfa2' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoManiaFive[^/]*$' { return '5x36lite2' }
        '^Apps/FortuneCollector/tests/[^/]*Drive[^/]*$' { return 'rapido-drive' }
        '^Apps/FortuneCollector/tests/[^/]*Ultra[^/]*$' { return 'rapido-ultra' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoPro[^/]*$' { return 'rapido-pro' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoSixPlus[^/]*$' { return '6x45plus' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoFivePlus[^/]*$' { return '5x36plus' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoHunt[^/]*$' { return 'oxota' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoChallenge[^/]*$' { return 'oxota-vyzov' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoMoment[^/]*$' { return 'lovi_moment' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoAlfa[^/]*$' { return '4x20alfa' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoLite[^/]*$' { return '5x36lite' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoShoe[^/]*$' { return 'fzp' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoGrab[^/]*$' { return 'spec' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoZabava[^/]*$' { return 'zabavaloto' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoRing[^/]*$' { return 'goldenring' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoRussian[^/]*$' { return 'ruslotto' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoHome[^/]*$' { return 'gzhl' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoCombo[^/]*$' { return 'ostatki-sladki' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoChange[^/]*$' { return 'udachanasdachu' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoExpress[^/]*$' { return 'rocketbingo' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoKeno[^/]*$' { return 'keno2' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoBigSport[^/]*$' { return '5x2' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoSix[^/]*$' { return '6x45' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoFour[^/]*$' { return '4x20' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoMini[^/]*$' { return '4x20mini' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoSeven[^/]*$' { return '7x49new' }
        '^Apps/FortuneCollector/tests/[^/]*Rapido[^/]*$' { return 'rapido-start' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoTop3[^/]*$' { return 'stoloto-top3' }
        '^Apps/FortuneCollector/tests/[^/]*StolotoAll[^/]*$' { return 'stoloto-all' }
        '^Apps/FortuneCollector/tests/[^/]*Eights[^/]*$' { return 'eights' }
        '^Apps/FortuneCollector/tests/[^/]*Top12[^/]*$' { return 'top12' }
        '^Apps/FortuneCollector/tests/[^/]*Trilogy[^/]*$' { return 'trilogy' }
        '^Apps/FortuneCollector/tests/[^/]*(SharedArchive|OnlinePolling|ReleaseBase)[^/]*$' { return 'common' }
        '^Apps/FortuneCollector/(ArchiveStore|ArchiveSynchronization|CollectorBrowser|FortuneCollector|GitHubArchive|LotteryCalculatorArchive|LotteryCalculatorWindow|LotterySharedArchive|ProgramUpdates|PublisherSettings|Setup|StolotoTop3Archive)\.cs$' { return 'common' }
        '^Apps/FortuneCollector/(VERSION|BrowserArchive\.js|Build(Setup)?\.ps1|Publish-Release\.ps1|FortuneCollector\.ico|profiles\.json|README\.md|setup\.manifest)$' { return 'common' }
        '^Apps/(FortuneCollector/latest|catalog)\.json$' { return 'manifest' }
        '^Codex GPT/PROJECT_CONTEXT\.md$' { return 'common' }
        '^\.github/workflows/fortune-collector-release\.yml$' { return 'common' }
        '^((Apps(/FortuneCollector(/tests)?|/LotteryCalculators)?|Scripts|\.github(/workflows)?)/)?AGENTS\.md$' { return 'common' }
    }
    return 'unknown'
}

function Read-ServerSnapshot {
    # Список тегов читаем на сервере. Принудительно заменять локальные теги нельзя.
    $null = Read-ReleaseGit $root 'fetch --no-tags --no-recurse-submodules --no-write-fetch-head --no-auto-maintenance origin +refs/heads/main:refs/remotes/origin/main' -Remote
    $mainHash = (Read-ReleaseGit $root 'rev-parse --verify refs/remotes/origin/main^{commit}').Trim()
    $refs = Read-ReleaseGit $root 'ls-remote --refs origin refs/heads/main refs/tags/fortune-collector-v*' -Remote
    $confirmed = $false
    $versions = @()
    foreach ($line in ($refs -split '\r?\n')) {
        if ($line -cmatch '^([a-f0-9]{40,64})\s+refs/heads/main$') {
            $confirmed = ($Matches[1] -ceq $mainHash)
        } elseif ($line -cmatch '^[a-f0-9]{40,64}\s+refs/tags/fortune-collector-v([0-9.]+)$') {
            $v = $Matches[1]
            if ($v -match $versionPattern) { $versions += $v }
        }
    }
    if (-not $confirmed) { throw 'Серверная main изменилась в ходе проверки или недоступна. Повторите проверку.' }
    $latestTag = $versions | Sort-Object { [version]$_ } -Descending | Select-Object -First 1
    return @{ Hash = $mainHash; Versions = $versions; Latest = [string]$latestTag }
}

$gameNames = @('rapido-start','rapido-drive','rapido-ultra','rapido-pro','6x45','4x20','4x20mini','7x49new','6x45plus','5x36plus','5x2','oxota','oxota-vyzov','keno2','fzp','spec','zabavaloto','draiver-udachi','4x20alfa2','5x36lite2','ice','lemons','symbols','golf','newyear','sevens','bowling','postcard','luckday','tear','colors','threelemons','gto','goldseekers','spacewalk','pattern','fivebyten','maynine','goldenring','ruslotto','gzhl','lovi_moment','4x20alfa','5x36lite','ostatki-sladki','udachanasdachu','rocketbingo','stoloto-top3','stoloto-all','top12','trilogy','big8','great8','super8','bank8','fortune')
$families = @{
    'bonus' = @('mines','barrels','plinko','treasure','carnival','charge','village')
    'instant' = @('ice','lemons','symbols','golf','newyear','sevens','bowling','postcard','luckday','tear','colors','threelemons','gto','goldseekers','spacewalk','pattern','fivebyten','maynine')
    'mania' = @('4x20alfa2','5x36lite2')
    'alpha-view' = @('4x20alfa','5x36lite','4x20alfa2','5x36lite2')
    'loto-view' = @('ruslotto','gzhl','draiver-udachi')
    'alpha-pair' = @('4x20alfa','5x36lite')
    'loto-pair' = @('ruslotto','gzhl')
    'ticket-view' = @('ostatki-sladki','udachanasdachu','zabavaloto')
    'ticket-pair' = @('ostatki-sladki','udachanasdachu')
    'hunt-pair' = @('oxota','oxota-vyzov')
    'plus-pair' = @('6x45plus','5x36plus')
    'four-pair' = @('4x20','4x20mini')
    'rapido-pair' = @('rapido-ultra','rapido-pro')
    stoloto = @('rapido-start','rapido-drive','rapido-ultra','rapido-pro','6x45','4x20','4x20mini','7x49new','6x45plus','5x36plus','5x2','oxota','oxota-vyzov','keno2','fzp','spec','zabavaloto','draiver-udachi','4x20alfa2','5x36lite2','ice','lemons','symbols','golf','newyear','sevens','bowling','postcard','luckday','tear','colors','threelemons','gto','goldseekers','spacewalk','pattern','fivebyten','maynine','goldenring','ruslotto','gzhl','lovi_moment','4x20alfa','5x36lite','ostatki-sladki','udachanasdachu','rocketbingo','stoloto-top3','stoloto-all')
    pair = @('top12','trilogy')
    eights = @('big8','great8','super8','bank8')
}

try {
    if (-not $BaseOnly -and -not $Calculator) { throw 'Для выпуска укажите -Calculator, например -Calculator rapido-start.' }
    if ($BaseOnly -and $Calculator) { throw 'Выберите проверку выпуска с -Calculator либо диагностику -BaseOnly.' }
    if ($RepositoryRoot -match '^[\\/]{2}') { throw 'Укажите локальный каталог репозитория.' }
    $directory = (Resolve-Path -LiteralPath $RepositoryRoot).ProviderPath
    $root = [IO.Path]::GetFullPath((Read-ReleaseGit $directory 'rev-parse --show-toplevel').Trim())
    $head = (Read-ReleaseGit $root 'rev-parse --verify HEAD^{commit}').Trim()
    $server = Read-ServerSnapshot
    $main = $server.Hash
    $base = (Read-ReleaseGit $root "merge-base $head $main").Trim()
    $manifest = (Read-ReleaseGit $root "show ${main}:$manifestFile").TrimStart([char]0xFEFF) | ConvertFrom-Json
    $published = [string]$manifest.version
    $catalog = (Read-ReleaseGit $root "show ${main}:$catalogFile").TrimStart([char]0xFEFF) | ConvertFrom-Json
    $entries = @($catalog.apps | Where-Object { $_.name -ceq 'FortuneCollector' })
    if ($catalog.schema -ne 1 -or $entries.Count -ne 1) {
        throw "В $catalogFile на origin/main ожидается схема 1 и ровно одна запись FortuneCollector."
    }
    $catalogVersion = [string]$entries[0].version
    $mainVersion = (Read-ReleaseGit $root "show ${main}:$versionFile").TrimStart([char]0xFEFF).Trim()
    Write-Output "HEAD        $head"
    Write-Output "origin/main $main"
    Write-Output "Сервер — VERSION $mainVersion, latest.json $published, $catalogFile $catalogVersion, последний тег $($server.Latest)."
    if ($published -notmatch $versionPattern -or $mainVersion -notmatch $versionPattern -or $catalogVersion -notmatch $versionPattern) {
        throw 'Некорректная версия в VERSION, latest.json или Apps/catalog.json на origin/main.'
    }
    $blocked = @()
    if ($mainVersion -ne $published -or $server.Latest -ne $published -or $catalogVersion -ne $published) {
        $blocked += 'Серверные VERSION, latest.json, Apps/catalog.json и последний тег не согласованы. Проверьте незавершённый выпуск.'
    }
    $incoming = @(Get-ChangedNames $base $main)
    $different = @(Get-ChangedNames $head $main)
    $behind = @($incoming | Where-Object { $different -ccontains $_ })
    $conflicts = @($behind | Where-Object { Test-ReleasePath $_ })
    if ($conflicts.Count) {
        $blocked += 'В origin/main есть изменения файлов выпуска, отсутствующие в HEAD.'
        foreach ($path in $conflicts) { Write-Output "  Требует сверки — $path" }
    }
    foreach ($path in $behind) {
        if (Test-ArchivePath $path) { Write-Output "Архив обновлён в origin/main — $path" }
        if ($path -eq $contextFile) { Write-Warning "В origin/main обновлён $path. Сохраните новые записи при добавлении своей." }
    }
    if (-not $BaseOnly) {
        $candidate = Read-CandidateVersion $root
        Write-Output "Калькулятор $Calculator. Кандидат $candidate."
        if ($candidate -notmatch $versionPattern) {
            $blocked += "Отсутствует или некорректен $versionFile. Нужен формат X.Y.Z."
        } else {
            if ([version]$candidate -le [version]$published -or [version]$candidate -le [version]$mainVersion) {
                $blocked += "Кандидат $candidate должен быть выше серверной версии."
            }
            $tag = "fortune-collector-v$candidate"
            if ($server.Versions -contains $candidate) {
                $blocked += "Тег $tag уже существует на сервере."
            } elseif ((Read-ReleaseGit $root "tag --list $tag").Trim()) {
                $blocked += "Тег $tag уже существует локально."
            }
        }

        # Porcelain без объединения переименований показывает обе стороны перемещения,
        # включая изменения, добавленные в индекс и затем отменённые в рабочей копии.
        $pending = @(Get-PendingNames $root)
        $committed = @(Get-ChangedNames $base $head | Where-Object { $different -ccontains $_ })
        $paths = @(($pending + $committed) | Sort-Object -Unique -CaseSensitive)
        if ($pending.Count) { Write-Warning "Есть незакоммиченные изменения ($($pending.Count))." }
        if ((Read-ReleaseGit $root 'ls-files --unmerged -z')) { $blocked += 'В индексе остались неразрешённые конфликты.' }
        if ((Read-ReleaseGit $root "diff --cached --name-only --no-renames -- $versionFile").Trim()) {
            $indexVersion = (Read-ReleaseGit $root "show :$versionFile").TrimStart([char]0xFEFF).Trim()
            if ($indexVersion -ne $candidate) { $blocked += "В индексе VERSION $indexVersion, в рабочей копии $candidate." }
        }
        $selectedGames = @($Calculator)
        if ($Calculator -in @('stoloto-trio','sport-trio','plus-trio','hunt-trio','ticket-trio','alpha-trio','bingo-trio','special-trio','brand-trio','instant-trio','instant-next','instant-third','instant-fourth','instant-fifth','instant-sixth','design-trio','bonus-trio','bonus-next')) {
            if ($Calculator -eq 'bonus-next') {
                $selectedGames = @('treasure','carnival','charge')
            } elseif ($Calculator -eq 'bonus-trio') {
                $selectedGames = @('mines','barrels','plinko')
            } elseif ($Calculator -eq 'design-trio') {
                $selectedGames = @('ruslotto','ostatki-sladki','oxota-vyzov')
            } elseif ($Calculator -eq 'instant-sixth') {
                $selectedGames = @('pattern','fivebyten','maynine')
            } elseif ($Calculator -eq 'instant-fifth') {
                $selectedGames = @('gto','goldseekers','spacewalk')
            } elseif ($Calculator -eq 'instant-fourth') {
                $selectedGames = @('tear','colors','threelemons')
            } elseif ($Calculator -eq 'instant-third') {
                $selectedGames = @('bowling','postcard','luckday')
            } elseif ($Calculator -eq 'instant-next') {
                $selectedGames = @('golf','newyear','sevens')
            } elseif ($Calculator -eq 'instant-trio') {
                $selectedGames = @('ice','lemons','symbols')
            } elseif ($Calculator -eq 'brand-trio') {
                $selectedGames = @('draiver-udachi','4x20alfa2','5x36lite2')
            } elseif ($Calculator -eq 'special-trio') {
                $selectedGames = @('fzp','spec','zabavaloto')
            } elseif ($Calculator -eq 'bingo-trio') {
                $selectedGames = @('goldenring','ruslotto','gzhl')
            } elseif ($Calculator -eq 'alpha-trio') {
                $selectedGames = @('lovi_moment','4x20alfa','5x36lite')
            } elseif ($Calculator -eq 'ticket-trio') {
                $selectedGames = @('ostatki-sladki','udachanasdachu','rocketbingo')
            } elseif ($Calculator -eq 'hunt-trio') {
                $selectedGames = @('oxota','oxota-vyzov','keno2')
            } elseif ($Calculator -eq 'plus-trio') {
                $selectedGames = @('6x45plus','5x36plus','5x2')
            } elseif ($Calculator -eq 'sport-trio') {
                $selectedGames = @('4x20','4x20mini','7x49new')
            } else {
                $selectedGames = @('rapido-ultra','rapido-pro','6x45')
            }
            $owners = @($paths | ForEach-Object { Get-PathOwner $_ })
            foreach ($member in $selectedGames) {
                if ($owners -notcontains $member) { $blocked += "Для совместного выпуска нет изменений игры $member." }
            }
        }
        $restricted = $Calculator -in @('stoloto-journal','stoloto-safety','stoloto-review','stoloto-fixes','stoloto-input','stoloto-validation')
        if ($restricted) {
            # 31 окно с прогнозами использует 20 модулей. Широкие маски игр
            # захватили бы математику и архивы за пределами общего исправления.
            $drawUi = @(
                'stoloto-alpha-ui','stoloto-four-ui','stoloto-hunt-ui','stoloto-loto-ui',
                'stoloto-plus-ui','stoloto-rapido-ui','stoloto-ticket-ui',
                'stoloto3','stolotoall','stolotobigsport','stolotodrive','stolotoexpress','stolotograb',
                'stolotokeno','stolotomoment','stolotorapido','stolotoring','stolotoseven','stolotoshoe','stolotosix'
            ) | ForEach-Object { "Apps/LotteryCalculators/$_.mjs" }
            $approvedFiles = @(
                $versionFile, $contextFile, 'Apps/FortuneCollector/README.md',
                'Apps/FortuneCollector/tests/Test-ReleaseBase.ps1','Apps/FortuneCollector/tests/Test-ReleaseBase.Tests.ps1',
                'Apps/LotteryCalculators/stoloto-common.test.mjs'
            )
            if ($Calculator -eq 'stoloto-journal') {
                $scope = 'журналов'
                $requiredFiles = @('Apps/LotteryCalculators/stoloto-common.mjs','Apps/LotteryCalculators/stolotokeno.mjs')
                $approvedFiles += $drawUi + @(
                    'Apps/LotteryCalculators/stoloto-common.mjs',
                    'Apps/FortuneCollector/LotteryCalculatorWindow.cs','Apps/FortuneCollector/StolotoTop3Archive.cs',
                    'Apps/FortuneCollector/tests/StolotoTop3ArchiveTests.cs'
                )
            } elseif ($Calculator -eq 'stoloto-validation') {
                $scope = 'stoloto-validation'
                $requiredFiles = @(
                    'stoloto-common','stoloto-common.test','stoloto-coverage.test','stoloto3',
                    'stoloto-loto-ui','stolotoshoe','stoloto-instant-ui','stoloto-instant-math.test',
                    'stoloto-bonus-ui','stoloto-bonus-log','stoloto-bonus-log.test',
                    'stolotobonusmines','stolotobonusmines.test','stolotobonustreasure','stolotobonustreasure.test',
                    'stolotobonusplinko','stolotobonusplinko.test','stolotobonuscharge','stolotobonuscharge.test'
                ) | ForEach-Object { "Apps/LotteryCalculators/$_.mjs" }
                $requiredFiles += @('Apps/LotteryCalculators/stoloto-instant.html',
                    'Apps/LotteryCalculators/stoloto-instant.css','Apps/FortuneCollector/Build.ps1')
                $approvedFiles += $requiredFiles
            } elseif ($Calculator -eq 'stoloto-input') {
                $scope = 'stoloto-input'
                $extraFiles = @(
                    'stoloto-common','stoloto-common.test','stolotorussian-milliard','stoloto-instant-ui',
                    'stoloto-instant-check','stoloto-instant-math','stoloto-instant-math.test','stoloto-bonus-ui',
                    'stolotobonusmines','stolotobonusmines.test','stolotobonustreasure','stolotobonustreasure.test',
                    'stolotobonusvillage','stolotobonusvillage.test','stolotobonuscharge','stolotobonuscharge.test',
                    'stolotobonusplinko','stolotobonusplinko.test'
                ) | ForEach-Object { "Apps/LotteryCalculators/$_.mjs" }
                $requiredFiles = $drawUi + $extraFiles
                $approvedFiles += $requiredFiles
            } elseif ($Calculator -eq 'stoloto-fixes') {
                $scope = 'stoloto-fixes'
                $requiredFiles = @(
                    'stoloto-common','stoloto-common.test','stoloto-loto-ui','stolotoexpress','stolotoring','stolotoshoe',
                    'stoloto-instant-log','stoloto-instant-log.test','stoloto-instant-check','stoloto-instant-ui',
                    'stolotonewyear-block','stolotospacewalk',
                    'stoloto-bonus-log','stoloto-bonus-log.test','stolotobonuscharge','stolotobonuscharge.test',
                    'stolotobonusplinko','stolotobonusplinko.test','stolotobonustreasure','stolotobonustreasure.test'
                ) | ForEach-Object { "Apps/LotteryCalculators/$_.mjs" }
                $approvedFiles += $requiredFiles
            } elseif ($Calculator -eq 'stoloto-review') {
                $scope = 'stoloto-review'
                $requiredFiles = @(
                    'stoloto-common','stoloto-common.test','stolotograb',
                    'stoloto-instant-log','stoloto-instant-log.test','stoloto-bonus-log','stoloto-bonus-ui',
                    'stolotobonusplinko','stolotobonusplinko.test','stolotobonusvillage','stolotobonusvillage.test',
                    'stolotobonuscharge','stolotobonuscharge.test'
                ) | ForEach-Object { "Apps/LotteryCalculators/$_.mjs" }
                $approvedFiles += $requiredFiles
            } else {
                $scope = 'stoloto-safety'
                $requiredFiles = $drawUi + @(
                    'Apps/LotteryCalculators/stoloto-common.mjs',
                    'Apps/LotteryCalculators/stolotoexpress-math.mjs','Apps/LotteryCalculators/stolotoring-math.mjs',
                    'Apps/LotteryCalculators/stoloto-instant-log.mjs','Apps/LotteryCalculators/stoloto-bonus-log.mjs',
                    'Apps/LotteryCalculators/stoloto-bonus-ui.mjs','Apps/LotteryCalculators/stolotobonusvillage.mjs'
                )
                $approvedFiles += $requiredFiles + @(
                    'Apps/LotteryCalculators/stolotoexpress-math.test.mjs','Apps/LotteryCalculators/stolotoring-math.test.mjs',
                    'Apps/LotteryCalculators/stoloto-instant-log.css','Apps/LotteryCalculators/stoloto-instant-log.test.mjs',
                    'Apps/LotteryCalculators/stoloto-bonus-log.test.mjs','Apps/LotteryCalculators/stolotobonusvillage.test.mjs'
                )
            }
            foreach ($required in $requiredFiles) {
                if ($paths -cnotcontains $required) { $blocked += "Для выпуска $scope нет изменений $required." }
            }
        }
        $warnedCommon = $false
        foreach ($path in $paths) {
            $owner = Get-PathOwner $path
            if ($restricted -and $owner -ne 'manifest') {
                if ($approvedFiles -cnotcontains $path) {
                    $blocked += "Вне состава выпуска $scope Столото — $path"
                    continue
                }
                if ($Calculator -in @('stoloto-safety','stoloto-review','stoloto-fixes','stoloto-input','stoloto-validation') -and -not (Test-Path -LiteralPath (Join-Path $root $path) -PathType Leaf)) {
                    $blocked += "Выпуск $scope не должен удалять $path."
                    continue
                }
                $owner = 'common'
            }
            if ($selectedGames -contains $owner) {
                Write-Output "  Файл $owner — $path"
            } elseif ($owner -eq 'common' -or ($families.ContainsKey($owner) -and @($selectedGames | Where-Object { $families[$owner] -contains $_ }).Count -gt 0)) {
                if (-not $warnedCommon) {
                    Write-Warning 'Изменены общие файлы. Перед выпуском проверьте, что правки относятся только к выбранному калькулятору и его выпуску.'
                    $warnedCommon = $true
                }
                Write-Output "  Общий файл, проверьте изменения — $path"
            } elseif ($owner -eq 'manifest') {
                $blocked += "Файл $path формируется при публикации. Уберите его из кандидата."
            } elseif ($owner -eq 'unknown') {
                $blocked += "Путь вне карты файлов выпуска — $path"
            } else {
                $blocked += "Файл другой игры или группы ($owner) — $path"
            }
        }
        $ownFiles = @($paths | Where-Object { Test-ReleasePath $_ })
        try { Show-ParallelWarnings } catch {
            Write-Warning "Не удалось проверить другие рабочие каталоги. $($_.Exception.Message)"
        }
    }
    if ($blocked.Count) {
        foreach ($reason in $blocked) { Write-Output "Выпуск заблокирован. $reason" }
        exit 1
    }
    if ($BaseOnly) {
        Write-Output 'Проверена только серверная база. Кандидат на выпуск не проверялся.'
    } else {
        Write-Output "Проверка состава и версии $candidate для $Calculator пройдена."
    }
    exit 0
} catch {
    Write-Output "Не удалось проверить базу выпуска. $($_.Exception.Message)"
    exit 2
}
