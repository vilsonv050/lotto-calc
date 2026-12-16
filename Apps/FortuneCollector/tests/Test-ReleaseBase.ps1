#requires -Version 5.1
<#
.SYNOPSIS
    Сверяет кандидата FortuneCollector с локальным снимком origin/main и тегами.
.DESCRIPTION
    Перед проверкой самостоятельно обновите origin/main и теги командой git fetch origin --tags.
    Скрипт только читает локальные данные. Код 0 допускает предупреждения, 1 означает
    конфликт выпуска, 2 означает, что исходные данные проверить не удалось.
.EXAMPLE
    .\Apps\FortuneCollector\tests\Test-ReleaseBase.ps1
.EXAMPLE
    .\Test-ReleaseBase.ps1 -RepositoryRoot 'C:\src\lotto-calc'
#>
[CmdletBinding()]
param(
    [Alias('RepoRoot', 'Repository')]
    [string] $RepositoryRoot
)

if (-not $RepositoryRoot) { $RepositoryRoot = [IO.Path]::Combine($PSScriptRoot, '..', '..', '..') }
Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'
$versionFile = 'Apps/FortuneCollector/VERSION'
$manifestFile = 'Apps/FortuneCollector/latest.json'
$versionPattern = '\A(0|[1-9][0-9]{0,3})(\.(0|[1-9][0-9]{0,3})){2}\z'
$utf8 = [Text.UTF8Encoding]::new($false, $true)

# Аргументы — только константы, проверенные версии и хеши Git. Пути рабочих
# каталогов передаются отдельно. NUL-разделители сохраняют пробелы и кириллицу.
function Read-LocalGit([string] $Directory, [string] $Command) {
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
    $start.EnvironmentVariables['GIT_ALLOW_PROTOCOL'] = ''
    $process = [Diagnostics.Process]::Start($start)
    try {
        $stdout = $process.StandardOutput.ReadToEndAsync()
        $stderr = $process.StandardError.ReadToEndAsync()
        $process.WaitForExit()
        $message = $stderr.GetAwaiter().GetResult().Trim()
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
    $raw = Read-LocalGit $root "diff --no-ext-diff --no-textconv --name-only --no-renames -z $From $To --"
    $raw.Split([char[]]@([char]0), [StringSplitOptions]::RemoveEmptyEntries)
}

function Get-PendingNames([string] $Directory) {
    $raw = Read-LocalGit $Directory 'status --porcelain=v1 -z --no-renames --untracked-files=all --ignore-submodules=all'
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
    $listing = Read-LocalGit $root 'worktree list --porcelain -z'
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
                $otherBase = (Read-LocalGit $root "merge-base $otherHash $main").Trim()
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

try {
    if ($RepositoryRoot -match '^[\\/]{2}') { throw 'Укажите локальный каталог репозитория.' }
    $directory = (Resolve-Path -LiteralPath $RepositoryRoot).ProviderPath
    $root = [IO.Path]::GetFullPath((Read-LocalGit $directory 'rev-parse --show-toplevel').Trim())
    $head = (Read-LocalGit $root 'rev-parse --verify HEAD^{commit}').Trim()
    $main = (Read-LocalGit $root 'rev-parse --verify refs/remotes/origin/main^{commit}').Trim()
    $base = (Read-LocalGit $root "merge-base $head $main").Trim()
    $manifest = (Read-LocalGit $root "show ${main}:$manifestFile").TrimStart([char]0xFEFF) | ConvertFrom-Json
    $published = [string]$manifest.version
    $candidate = Read-CandidateVersion $root
    Write-Output "Локальный снимок без обращения к сети. Перед проверкой обновите origin/main и теги."
    Write-Output "HEAD        $head"
    Write-Output "origin/main $main"
    Write-Output "Опубликовано $published. Кандидат $candidate."
    if ($published -notmatch $versionPattern) { throw "Некорректная версия в origin/main, $manifestFile." }
    $blocked = @()
    if ($candidate -notmatch $versionPattern) {
        $blocked += "Отсутствует или некорректен $versionFile. Нужен формат X.Y.Z."
    } else {
        if ([version]$candidate -le [version]$published) {
            $blocked += "Кандидат $candidate должен быть выше опубликованной версии $published."
        }
        $tag = "fortune-collector-v$candidate"
        if ((Read-LocalGit $root "tag --list $tag").Trim()) {
            $blocked += "Тег $tag уже существует локально."
        }
    }

    # Считаем только то, что пришло на main после общей базы и ещё отличается
    # в HEAD. Локальные коммиты и уже перенесённые файлы не дают ложных конфликтов.
    $incoming = @(Get-ChangedNames $base $main)
    $different = @(Get-ChangedNames $head $main)
    $behind = @($incoming | Where-Object { $different -ccontains $_ })
    $conflicts = @($behind | Where-Object { Test-ReleasePath $_ })
    if ($conflicts.Count) {
        $blocked += "В origin/main есть изменения файлов выпуска, отсутствующие в HEAD."
        foreach ($path in $conflicts) { Write-Output "  Требует сверки — $path" }
    }
    $pending = @(Get-PendingNames $root)
    $localChanges = @($pending | Where-Object { -not (Test-ArchivePath $_) })
    if ($localChanges.Count) {
        Write-Warning "В текущем каталоге есть незакоммиченные изменения ($($localChanges.Count))."
    }
    foreach ($path in $behind) {
        if (Test-ArchivePath $path) { Write-Output "Архив обновлён в origin/main — $path" }
    }
    foreach ($path in $pending) {
        if (Test-ArchivePath $path) { Write-Output "Архив изменён локально — $path" }
    }
    $ownFiles = @(($pending + @(Get-ChangedNames $base $head)) | Where-Object { Test-ReleasePath $_ })
    try { Show-ParallelWarnings } catch {
        Write-Warning "Не удалось проверить другие рабочие каталоги. $($_.Exception.Message)"
    }
    if ($blocked.Count) {
        foreach ($reason in $blocked) { Write-Output "Выпуск заблокирован. $reason" }
        exit 1
    }
    Write-Output 'Проверка локальной базы выпуска пройдена.'
    exit 0
} catch {
    Write-Output "Не удалось проверить базу выпуска. $($_.Exception.Message)"
    exit 2
}
