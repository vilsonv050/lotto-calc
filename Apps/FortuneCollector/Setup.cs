using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Установка — Сборщик тиражей")]
[assembly: AssemblyProduct("Сборщик тиражей")]
[assembly: TargetFramework(".NETFramework,Version=v4.8")]

internal static class Setup
{
    private const string Product = "Сборщик тиражей";
    private const string AppName = "FortuneCollector";
    private const string AppExecutable = AppName + ".exe";
    private const string Payload = "FortuneCollector.Setup.Payload";
    private const string InstallMarker = ".fortune-collector-installed";
    private const string PreviousName = ".FortuneCollector-previous";
    private const string StagingPrefix = ".FortuneCollector-stage-";
    private const string ExtractPrefix = ".FortuneCollector-extract-";
    private const string RecoveryPrefix = ".FortuneCollector-recovery-";
    private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private const string EdgeKey = @"SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
    private const string WebViewDownload = "https://go.microsoft.com/fwlink/p/?LinkId=2124703";

    private static readonly string[] RequiredFiles =
    {
        AppExecutable, "FortuneUpdater.exe", "Microsoft.Web.WebView2.Core.dll", "Microsoft.Web.WebView2.WinForms.dll", "WebView2Loader.dll",
        "profiles.json", "BrowserArchive.js", @"Seed\fortune.txt", @"Seed\top.txt", @"Seed\trilogy.txt", @"Calculators\SF-Center.html",
        @"Seed\stoloto-all.txt",
        @"Seed\stoloto-rapido-start.txt",
        @"Seed\stoloto-rapido-drive.txt",
        @"Seed\stoloto-rapido-ultra.txt",
        @"Seed\stoloto-rapido-pro.txt",
        @"Seed\stoloto-6x45.txt",
        @"Seed\stoloto-4x20.txt",
        @"Seed\stoloto-4x20mini.txt",
        @"Seed\stoloto-7x49new.txt",
        @"Calculators\Lottery\stoloto-common.mjs",
        @"Calculators\Lottery\stolotoall.html",
        @"Calculators\Lottery\stolotorapido.html",
        @"Calculators\Lottery\stolotodrive.html",
        @"Calculators\Lottery\stoloto-assets.zip",
        @"Calculators\Lottery\stolotoall.mjs",
        @"Calculators\Lottery\stolotorapido.mjs",
        @"Calculators\Lottery\stolotodrive.mjs",
        @"Calculators\Lottery\stolotoall-math.mjs",
        @"Calculators\Lottery\stolotorapido-math.mjs",
        @"Calculators\Lottery\stolotodrive-math.mjs",
        @"Calculators\Lottery\stolotoall-logo.svg",
        @"Calculators\Lottery\stolotorapido-logo.png",
        @"Calculators\Lottery\stolotodrive-logo.png",
        @"Calculators\Lottery\stolotoall.css",
        @"Calculators\Lottery\stolotorapido.css",
        @"Calculators\Lottery\stolotodrive.css",
        @"Seed\stoloto-top3.txt", @"Calculators\Lottery\stoloto3.html",
        @"Calculators\Lottery\stoloto3.mjs", @"Calculators\Lottery\stoloto3-math.mjs",
        @"Calculators\Lottery\stoloto3-tickets.mjs", @"Calculators\Lottery\stoloto.css",
        @"Calculators\Lottery\stoloto-logo.svg", @"Calculators\Lottery\stoloto3-logo.svg",
        @"Seed\super8.txt", @"Seed\great8.txt",
        @"Seed\big8.txt", @"Seed\bank8.txt",
        @"Calculators\Lottery\eights.html", @"Calculators\Lottery\eights.mjs",
        @"Calculators\Lottery\eights-math.mjs", @"Calculators\Lottery\eights.css",
        @"Calculators\Lottery\top.html", @"Calculators\Lottery\trilogy.html", @"Calculators\Lottery\ui.mjs",
        @"Calculators\Lottery\math.mjs", @"Calculators\Lottery\help.mjs",
        @"Calculators\Lottery\generator.mjs", @"Calculators\Lottery\styles.css"
    };

    [STAThread]
    private static int Main(string[] args)
    {
        string localData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        if (string.IsNullOrWhiteSpace(localData)) return 1;
        string installPath = Path.Combine(localData, "Programs", AppName);
        string dataPath = Path.Combine(localData, AppName);

#if UPDATER
        try { return ApplyUpdate(args, installPath, dataPath); }
        catch (Exception error)
        {
            TryLogInstallation(dataPath, "Ошибка обновления: " + error.GetType().Name + " — " + error.Message);
            RestartPrevious(installPath);
            ShowMessage("Не удалось установить обновление.\r\n\r\n" + error.Message, MessageBoxIcon.Error);
            return 1;
        }
#else
        if (args.Length != 0)
        {
            if (args.Length != 2 || !string.Equals(args[0], "--extract-only", StringComparison.Ordinal))
            {
                Console.Error.WriteLine("Usage: Setup.exe [--extract-only <new or empty directory>]");
                return 2;
            }
            try
            {
                ExtractOnly(args[1], installPath, dataPath);
                return 0;
            }
            catch (Exception error)
            {
                Console.Error.WriteLine(error.Message);
                return 1;
            }
        }

        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try
        {
            using (var mutex = new Mutex(false, @"Local\FortuneCollectorSetup"))
            {
                bool acquired;
                try { acquired = mutex.WaitOne(0); }
                catch (AbandonedMutexException) { acquired = true; }
                if (!acquired)
                {
                    ShowMessage("Установщик уже открыт.", MessageBoxIcon.Information);
                    return 1;
                }
                try { return RunInstaller(installPath, dataPath); }
                finally { mutex.ReleaseMutex(); }
            }
        }
        catch (Exception error)
        {
            bool logged = TryLogInstallation(dataPath, "Ошибка установки: " + error.GetType().Name + " — " + error.Message);
            ShowMessage("Установка не завершена.\r\n\r\n" + error.Message
                + (logged ? "\r\n\r\nЖурнал: " + Path.Combine(dataPath, "installer.log") : ""), MessageBoxIcon.Error);
            return 1;
        }
#endif
    }

#if UPDATER
    private static int ApplyUpdate(string[] args, string installPath, string dataPath)
    {
        Guid request;
        int previousId;
        Version next;
        if (args.Length != 5 || args[0] != "--apply-update" || !Guid.TryParseExact(args[1], "N", out request)
            || !int.TryParse(args[2], out previousId) || previousId <= 0
            || !System.Text.RegularExpressions.Regex.IsMatch(args[3], @"\A[0-9A-Fa-f]{64}\z")
            || !Version.TryParse(args[4], out next) || next.Revision != 0)
            return 2;

        string workspace = Path.Combine(dataPath, "updates", request.ToString("N"));
        string zip = Path.Combine(workspace, "update.zip");
        string program = Path.Combine(installPath, AppExecutable);
        string helper = Assembly.GetExecutingAssembly().Location;
        if (!string.Equals(helper, Path.Combine(workspace, "FortuneUpdater.exe"), StringComparison.OrdinalIgnoreCase)
            || (File.GetAttributes(workspace) & FileAttributes.ReparsePoint) != 0
            || (File.GetAttributes(zip) & FileAttributes.ReparsePoint) != 0)
            throw new IOException("Недопустимый путь к пакету обновления.");

        using (var setupLock = new Mutex(false, @"Local\FortuneCollectorSetup"))
        {
            bool acquired;
            try { acquired = setupLock.WaitOne(0); }
            catch (AbandonedMutexException) { acquired = true; }
            if (!acquired)
                throw new IOException("Уже выполняется установка. Закройте её и попробуйте снова.");
            try
            {
                if (!IsOurInstallation(installPath) || next <= AssemblyName.GetAssemblyName(program).Version)
                    throw new IOException("Для обновления нужна более ранняя установленная версия сборщика.");

                WaitForCollectorExit(previousId, program);
                using (var input = new FileStream(zip, FileMode.Open, FileAccess.Read, FileShare.Read))
                {
                    if (input.Length == 0 || input.Length > 32L * 1024 * 1024)
                        throw new IOException("Недопустимый размер пакета обновления.");
                    string actual;
                    using (var hash = SHA256.Create())
                        actual = BitConverter.ToString(hash.ComputeHash(input)).Replace("-", "");
                    if (!string.Equals(actual, args[3], StringComparison.OrdinalIgnoreCase))
                        throw new IOException("Контрольная сумма пакета обновления не совпадает.");
                    input.Position = 0;
                    Install(installPath, input, next, () => StartAndConfirm(installPath, request));
                }
                TryLogInstallation(dataPath, "Обновление установлено. Версия " + next + ".");
                return 0;
            }
            finally
            {
                setupLock.ReleaseMutex();
                try { File.Delete(zip); }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
        }
    }

    private static void WaitForCollectorExit(int processId, string executable)
    {
        Process process;
        try { process = Process.GetProcessById(processId); }
        catch (ArgumentException) { process = null; }
        if (process != null)
        {
            using (process)
            {
                if (!process.HasExited)
                {
                    if (!string.Equals(process.MainModule.FileName, executable, StringComparison.OrdinalIgnoreCase))
                        throw new IOException("Обновление запрошено другим процессом.");
                    if (!process.WaitForExit(30000))
                        throw new IOException("Сборщик ещё работает. Закройте его и повторите обновление.");
                }
            }
        }
        if (IsCollectorRunning(executable))
            throw new IOException("Сборщик ещё работает. Закройте его и повторите обновление.");
    }

    private static void StartAndConfirm(string installPath, Guid request)
    {
        bool eventCreated;
        using (var ready = new EventWaitHandle(false, EventResetMode.ManualReset,
            @"Local\FortuneCollector-update-" + request.ToString("N"), out eventCreated))
        {
            if (!eventCreated) throw new IOException("Обновление уже выполняется.");
            using (var process = StartCollector(installPath, "--update-start " + request.ToString("N")))
            {
                if (process == null) throw new IOException("Windows не запустила новую версию.");
                var deadline = DateTime.UtcNow.AddSeconds(25);
                while (DateTime.UtcNow < deadline && !process.HasExited)
                    if (ready.WaitOne(250)) return;
                if (!process.HasExited)
                {
                    process.Kill();
                    if (!process.WaitForExit(5000))
                        throw new IOException("Не удалось закрыть новую версию для восстановления.");
                }
                throw new IOException("Новая версия не подтвердила запуск.");
            }
        }
    }

    private static Process StartCollector(string installPath, string arguments)
    {
        return Process.Start(new ProcessStartInfo(Path.Combine(installPath, AppExecutable), arguments)
        {
            WorkingDirectory = installPath,
            UseShellExecute = false
        });
    }

    private static void RestartPrevious(string installPath)
    {
        try
        {
            if (IsOurInstallation(installPath) && !IsCollectorRunning(Path.Combine(installPath, AppExecutable)))
                using (var process = StartCollector(installPath, "")) { }
        }
        catch (Exception) { }
    }
#endif

    private static int RunInstaller(string installPath, string dataPath)
    {
        if (!Environment.Is64BitOperatingSystem || !File.Exists(Path.Combine(Environment.SystemDirectory, "winsqlite3.dll")))
            throw new InvalidOperationException("Требуется 64-разрядная Windows с системной библиотекой WinSQLite.");

        bool upgrading = IsOurInstallation(installPath);
        bool repairing = IsIncompleteInstallation(installPath);
        string prompt = (repairing ? "Восстановить приложение?" :
            upgrading ? "Обновить приложение?" : "Установить приложение для текущего пользователя?")
            + "\r\n\r\nПрограмма: " + installPath
            + "\r\nДанные: " + dataPath
            + (repairing ? "\r\nНеполная папка программы будет сохранена рядом с установкой." : "")
            + "\r\n\r\nЯрлыки появятся на рабочем столе и в меню «Пуск». Приложение запустится в трее. Автозапуск при входе в Windows будет включён.";
        if (MessageBox.Show(prompt, Product, MessageBoxButtons.OKCancel, MessageBoxIcon.Information) != DialogResult.OK)
            return 0;

        RequireFramework();
        string executable = Path.Combine(installPath, AppExecutable);
        while (IsCollectorRunning(executable))
        {
            if (MessageBox.Show("Закройте сборщик через меню его значка в трее и нажмите «Повтор».",
                Product, MessageBoxButtons.RetryCancel, MessageBoxIcon.Information) != DialogResult.Retry)
                return 0;
        }

        string recovery = InstallWithProgress(installPath);
        TryLogInstallation(dataPath, recovery == null ? "Файлы программы установлены." :
            "Неполная установка восстановлена. Предыдущая папка: " + recovery);
        string recoveryNote = recovery == null ? "" :
            "\r\n\r\nПредыдущая неполная папка сохранена здесь:\r\n" + recovery;
        var shortcutProblems = new List<string>();
        foreach (var folder in new[] { Environment.SpecialFolder.Programs, Environment.SpecialFolder.DesktopDirectory })
        {
            bool desktop = folder == Environment.SpecialFolder.DesktopDirectory;
            try { CreateShortcut(Environment.GetFolderPath(folder), desktop ? AppName : Product, executable); }
            catch (Exception error)
            {
                shortcutProblems.Add((desktop ? "Рабочий стол" : "Меню «Пуск»") + " — " + error.Message);
            }
        }

        try
        {
            using (Process collector = Process.Start(new ProcessStartInfo(executable)
            {
                WorkingDirectory = installPath,
                UseShellExecute = false
            }))
            {
                if (collector == null) throw new InvalidOperationException("Windows не запустила приложение.");
            }
        }
        catch (Exception error)
        {
            TryLogInstallation(dataPath, "Ошибка запуска после установки: " + error.Message);
            ShowMessage("Приложение установлено, но не запущено. Файл программы: " + executable
                + "\r\n\r\n" + error.Message + recoveryNote, MessageBoxIcon.Warning);
            return 0;
        }

        if (shortcutProblems.Count != 0)
            ShowMessage("Приложение установлено и запущено. Не все ярлыки созданы.\r\n" + string.Join("\r\n", shortcutProblems) + recoveryNote,
                MessageBoxIcon.Warning);
        else if (recovery != null)
            ShowMessage("Приложение восстановлено и запущено." + recoveryNote, MessageBoxIcon.Information);
        return 0;
    }

    private static string InstallWithProgress(string installPath)
    {
        Exception failure = null;
        string recovery = null;
        using (var dialog = new Form
        {
            Text = Product,
            StartPosition = FormStartPosition.CenterScreen,
            ClientSize = new Size(420, 108),
            FormBorderStyle = FormBorderStyle.FixedDialog,
            MaximizeBox = false,
            MinimizeBox = false,
            ControlBox = false
        })
        {
            dialog.Controls.Add(new Label
            {
                Dock = DockStyle.Fill,
                Padding = new Padding(16),
                TextAlign = ContentAlignment.MiddleCenter,
                Text = "Установка приложения.\r\nПри необходимости Windows загрузит Microsoft Edge WebView2."
            });
            dialog.Shown += async delegate
            {
                try { recovery = await Task.Run(() => Install(installPath)); }
                catch (Exception error) { failure = error; }
                finally { dialog.Close(); }
            };
            dialog.ShowDialog();
        }
        if (failure != null) throw failure;
        return recovery;
    }

    private static string Install(string installPath, Stream update = null, Version expected = null,
        Action startUpdated = null)
    {
        string parent = Path.GetDirectoryName(installPath);
        Directory.CreateDirectory(parent);
        string stage = Path.Combine(parent, StagingPrefix + Guid.NewGuid().ToString("N"));
        string previous = Path.Combine(parent, PreviousName);
        string backup = null;
        string recovery = null;
        bool backedUp = false;
        bool activated = false;
        try
        {
            // Recover an interrupted upgrade before publishing a new version.
            if (!Directory.Exists(installPath) && IsOurInstallation(previous))
                Directory.Move(previous, installPath);
            RequireReplaceableInstallation(installPath);

            Directory.CreateDirectory(stage);
            if (update == null) ExtractPayload(stage);
            else ExtractArchive(stage, update);
            if (expected != null && AssemblyName.GetAssemblyName(Path.Combine(stage, AppExecutable)).Version != expected)
                throw new IOException("Версия программы в пакете не совпадает с объявленной.");
            File.WriteAllText(Path.Combine(stage, InstallMarker), AppName);
            if (update == null) EnsureWebView2(stage);

            if (Directory.Exists(installPath))
            {
                RequireReplaceableInstallation(installPath);
                if (IsIncompleteInstallation(installPath))
                {
                    // Keep the existing previous version and preserve the incomplete folder separately.
                    backup = Path.Combine(parent, RecoveryPrefix + Guid.NewGuid().ToString("N"));
                    Directory.Move(installPath, backup);
                    backedUp = true;
                    recovery = backup;
                }
                else if (IsOurInstallation(installPath))
                {
                    if (Directory.Exists(previous))
                    {
                        if (!IsOurInstallation(previous))
                            throw new IOException("Папка резервной версии уже занята: " + previous);
                        DeleteOwnedFolder(parent, previous, PreviousName);
                    }
                    backup = previous;
                    Directory.Move(installPath, backup);
                    backedUp = true;
                }
                else
                    throw new IOException("Папка установки изменилась во время установки: " + installPath);
            }

            Directory.Move(stage, installPath);
            activated = true;
            if (!File.Exists(Path.Combine(installPath, AppExecutable)))
                throw new IOException("После установки не найден файл программы: " + AppExecutable);
            if (startUpdated != null) startUpdated();
            else
                using (var key = Registry.CurrentUser.CreateSubKey(RunKey))
                    key.SetValue(AppName, "\"" + Path.Combine(installPath, AppExecutable) + "\"", RegistryValueKind.String);
        }
        catch
        {
            if (activated) Directory.Move(installPath, stage);
            if (backedUp) Directory.Move(backup, installPath);
            throw;
        }
        finally
        {
            TryRemoveTemporaryFolder(parent, stage, StagingPrefix);
        }
        return recovery;
    }

    private static void RequireReplaceableInstallation(string directory)
    {
        if (Directory.Exists(directory) && !IsOurInstallation(directory) && !IsIncompleteInstallation(directory))
            throw new IOException("Папка установки уже занята. Переместите её вручную и запустите установщик снова: " + directory);
    }

    private static bool IsIncompleteInstallation(string directory)
    {
        return Directory.Exists(directory)
            && (File.GetAttributes(directory) & FileAttributes.ReparsePoint) == 0
            && string.Equals(ReadInstallMarker(directory), AppName, StringComparison.Ordinal)
            && !File.Exists(Path.Combine(directory, AppExecutable));
    }

    private static bool TryLogInstallation(string dataPath, string message)
    {
        try
        {
            Directory.CreateDirectory(dataPath);
            string log = Path.Combine(dataPath, "installer.log");
            if (File.Exists(log) && new FileInfo(log).Length > 128 * 1024)
                File.Move(log, log + "." + Guid.NewGuid().ToString("N"));
            File.AppendAllText(log, DateTimeOffset.Now.ToString("o") + " " + message + Environment.NewLine,
                new UTF8Encoding(false));
            return true;
        }
        catch (IOException) { return false; }
        catch (UnauthorizedAccessException) { return false; }
    }

    private static bool IsOurInstallation(string directory)
    {
        return Directory.Exists(directory)
            && (File.GetAttributes(directory) & FileAttributes.ReparsePoint) == 0
            && string.Equals(ReadInstallMarker(directory), AppName, StringComparison.Ordinal)
            && File.Exists(Path.Combine(directory, AppExecutable));
    }

    private static string ReadInstallMarker(string directory)
    {
        string path = Path.Combine(directory, InstallMarker);
        return File.Exists(path) ? File.ReadAllText(path) : null;
    }

    private static bool IsCollectorRunning(string executable)
    {
        foreach (Process process in Process.GetProcessesByName(AppName))
        {
            using (process)
            {
                try
                {
                    if (string.Equals(process.MainModule.FileName, executable, StringComparison.OrdinalIgnoreCase))
                        return true;
                }
                catch (System.ComponentModel.Win32Exception) { }
                catch (InvalidOperationException) { }
            }
        }
        return false;
    }

    private static void ExtractOnly(string requested, string installPath, string dataPath)
    {
        string target = Path.GetFullPath(requested).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        if (IsSameOrBelow(target, installPath) || IsSameOrBelow(target, dataPath)
            || IsSameOrBelow(installPath, target) || IsSameOrBelow(dataPath, target))
            throw new IOException("Choose a separate extraction directory outside program and user data directories.");

        string parent = Path.GetDirectoryName(target);
        if (string.IsNullOrEmpty(parent)) throw new IOException("Choose a directory below the drive root.");
        if (Directory.Exists(target) && ((File.GetAttributes(target) & FileAttributes.ReparsePoint) != 0
            || Directory.GetFileSystemEntries(target).Length != 0))
            throw new IOException("Extraction requires an empty or new directory.");

        Directory.CreateDirectory(parent);
        string stage = Path.Combine(parent, ExtractPrefix + Guid.NewGuid().ToString("N"));
        try
        {
            Directory.CreateDirectory(stage);
            ExtractPayload(stage);
            if (Directory.Exists(target)) Directory.Delete(target);
            Directory.Move(stage, target);
        }
        finally
        {
            TryRemoveTemporaryFolder(parent, stage, ExtractPrefix);
        }
    }

    private static bool IsSameOrBelow(string path, string folder)
    {
        return string.Equals(path, folder, StringComparison.OrdinalIgnoreCase)
            || path.StartsWith(folder + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);
    }

    private static void ExtractPayload(string directory)
    {
        using (Stream stream = Assembly.GetExecutingAssembly().GetManifestResourceStream(Payload))
        {
            if (stream == null) throw new IOException("В Setup.exe отсутствует вложенный пакет.");
            ExtractArchive(directory, stream);
        }
    }

    private static void ExtractArchive(string directory, Stream stream)
    {
        string root = Path.GetFullPath(directory);
        var extracted = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        long total = 0;
        using (var package = new ZipArchive(stream, ZipArchiveMode.Read, true))
        {
            if (package.Entries.Count > 64)
                throw new IOException("Пакет обновления содержит слишком много файлов.");
            foreach (ZipArchiveEntry entry in package.Entries)
            {
                    if (entry.Length > 64L * 1024 * 1024 - total)
                        throw new IOException("Превышен размер распакованного пакета.");
                    total += entry.Length;
                    string relative = entry.FullName.Replace('\\', '/');
                    bool isDirectory = relative.EndsWith("/", StringComparison.Ordinal);
                    string[] parts = relative.TrimEnd('/').Split('/');
                    foreach (string part in parts)
                        if (!SafeComponent(part)) throw new IOException("Недопустимый путь внутри пакета: " + entry.FullName);

                    string target = Path.GetFullPath(Path.Combine(root, string.Join("\\", parts)));
                    if (!IsSameOrBelow(target, root) || !extracted.Add(target))
                        throw new IOException("Повторяющийся или небезопасный путь внутри пакета: " + entry.FullName);

                    if (isDirectory)
                        Directory.CreateDirectory(target);
                    else
                    {
                        Directory.CreateDirectory(Path.GetDirectoryName(target));
                        using (Stream input = entry.Open())
                        using (var output = new FileStream(target, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                            input.CopyTo(output);
                    }
            }
        }
        foreach (string file in RequiredFiles)
            if (!File.Exists(Path.Combine(root, file)))
                throw new IOException("В пакете не найден необходимый файл: " + file);
    }

    private static bool SafeComponent(string value)
    {
        if (value.Length == 0 || !string.Equals(value, value.Trim(), StringComparison.Ordinal)
            || value.EndsWith(".", StringComparison.Ordinal) || value.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0)
            return false;
        string baseName = value.Split('.')[0].ToUpperInvariant();
        if (baseName == "CON" || baseName == "PRN" || baseName == "AUX" || baseName == "NUL")
            return false;
        return baseName.Length != 4 || !(baseName.StartsWith("COM", StringComparison.Ordinal)
            || baseName.StartsWith("LPT", StringComparison.Ordinal)) || !char.IsDigit(baseName[3]);
    }

    private static void DeleteOwnedFolder(string parent, string folder, string expectedNamePrefix)
    {
        string fullPath = Path.GetFullPath(folder);
        if (!string.Equals(Path.GetDirectoryName(fullPath), Path.GetFullPath(parent), StringComparison.OrdinalIgnoreCase)
            || !Path.GetFileName(fullPath).StartsWith(expectedNamePrefix, StringComparison.Ordinal)
            || HasDirectoryLink(fullPath))
            throw new IOException("Небезопасный путь для очистки: " + fullPath);
        Directory.Delete(fullPath, true);
    }

    private static bool HasDirectoryLink(string directory)
    {
        if ((File.GetAttributes(directory) & FileAttributes.ReparsePoint) != 0) return true;
        foreach (string nested in Directory.GetDirectories(directory))
            if (HasDirectoryLink(nested)) return true;
        return false;
    }

    private static void TryRemoveTemporaryFolder(string parent, string folder, string prefix)
    {
        if (!Directory.Exists(folder)) return;
        try { DeleteOwnedFolder(parent, folder, prefix); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    private static void RequireFramework()
    {
        using (var machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry32))
        using (var framework = machine.OpenSubKey(@"SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full"))
        {
            object release = framework == null ? null : framework.GetValue("Release");
            if (!(release is int) || (int)release < 528040)
                throw new InvalidOperationException("Требуется Microsoft .NET Framework 4.8 или новее. "
                    + "Установите компонент через Центр обновления Windows или с сайта Microsoft и повторите установку.");
        }
    }

    private static bool HasWebView2()
    {
        foreach (RegistryHive hive in new[] { RegistryHive.LocalMachine, RegistryHive.CurrentUser })
        foreach (RegistryView view in new[] { RegistryView.Registry32, RegistryView.Registry64 })
        {
            using (var root = RegistryKey.OpenBaseKey(hive, view))
            using (var key = root.OpenSubKey(EdgeKey))
            {
                Version version;
                if (key != null && Version.TryParse(key.GetValue("pv") as string, out version)
                    && version > new Version(0, 0, 0, 0))
                    return true;
            }
        }
        return false;
    }

    private static void EnsureWebView2(string directory)
    {
        if (HasWebView2()) return;

        string webViewSetup = Path.Combine(directory, "MicrosoftEdgeWebview2Setup.exe");
        try
        {
            DownloadBootstrapper(webViewSetup);
            VerifyBootstrapper(webViewSetup);
            using (Process child = Process.Start(new ProcessStartInfo(webViewSetup, "/silent /install")
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                WorkingDirectory = directory
            }))
            {
                if (child == null || !child.WaitForExit(300000))
                    throw new IOException("Истекло время установки Microsoft Edge WebView2.");
                if (child.ExitCode != 0 && !HasWebView2())
                    throw new IOException("Код установки Microsoft Edge WebView2: " + child.ExitCode);
            }
            if (!HasWebView2()) throw new IOException("Установленный компонент Microsoft Edge WebView2 не найден.");
            File.Delete(webViewSetup);
        }
        catch (Exception error)
        {
            throw new IOException("Не удалось установить Microsoft Edge WebView2 Runtime. Проверьте интернет или "
                + "установите Evergreen Runtime с сайта Microsoft и повторите запуск Setup.exe."
                + "\r\n" + WebViewDownload + "\r\n\r\n" + error.Message, error);
        }
    }

    private static void DownloadBootstrapper(string output)
    {
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        var address = new Uri(WebViewDownload);
        for (int hop = 0; hop < 6; hop++)
        {
            if (address.Scheme != Uri.UriSchemeHttps || !address.IsDefaultPort
                || (address.Host != "microsoft.com" && !address.Host.EndsWith(".microsoft.com", StringComparison.OrdinalIgnoreCase)))
                throw new IOException("Источник загрузки Microsoft Edge WebView2 не подтверждён.");

            var request = (HttpWebRequest)WebRequest.Create(address);
            request.AllowAutoRedirect = false;
            request.Timeout = 30000;
            request.ReadWriteTimeout = 30000;
            using (var response = (HttpWebResponse)request.GetResponse())
            {
                int status = (int)response.StatusCode;
                if (status >= 300 && status < 400)
                {
                    address = new Uri(address, response.Headers[HttpResponseHeader.Location]);
                    continue;
                }

                const int sizeLimit = 16 * 1024 * 1024;
                if (response.StatusCode != HttpStatusCode.OK || response.ContentLength > sizeLimit)
                    throw new IOException("Неожиданный ответ сервера Microsoft.");
                using (Stream content = response.GetResponseStream())
                using (var file = new FileStream(output, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                {
                    byte[] buffer = new byte[65536];
                    int count;
                    int total = 0;
                    while ((count = content.Read(buffer, 0, buffer.Length)) != 0)
                    {
                        total += count;
                        if (total > sizeLimit) throw new IOException("Размер загрузки Microsoft Edge WebView2 превышен.");
                        file.Write(buffer, 0, count);
                    }
                }
                return;
            }
        }
        throw new IOException("Слишком много перенаправлений в загрузке Microsoft Edge WebView2.");
    }

    private static void VerifyBootstrapper(string path)
    {
        const string script = @"$ErrorActionPreference = 'Stop'
$sig = Get-AuthenticodeSignature -LiteralPath $env:FORTUNE_WEBVIEW2_BOOTSTRAPPER
$publisher = if ($sig.SignerCertificate) {
    $sig.SignerCertificate.GetNameInfo([System.Security.Cryptography.X509Certificates.X509NameType]::SimpleName, $false)
} else { '' }
[Console]::WriteLine(('{0}: {1}' -f $sig.Status, $publisher))
if ($sig.Status -eq 'Valid' -and $publisher -eq 'Microsoft Corporation'
    -and $sig.SignerCertificate.Subject -match '(?:^|,\s*)O=Microsoft Corporation(?:,|$)') { exit 0 }
exit 1";
        string encoded = Convert.ToBase64String(Encoding.Unicode.GetBytes(script));
        string powershell = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe");
        var launch = new ProcessStartInfo(powershell, "-NoProfile -NonInteractive -EncodedCommand " + encoded)
        {
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true
        };
        launch.EnvironmentVariables["FORTUNE_WEBVIEW2_BOOTSTRAPPER"] = path;
        using (Process verifier = Process.Start(launch))
        {
            if (verifier == null) throw new IOException("Не удалось проверить подпись файла Microsoft.");
            string signature = verifier.StandardOutput.ReadToEnd().Trim();
            verifier.WaitForExit();
            if (verifier.ExitCode != 0)
                throw new IOException("Подпись Microsoft не подтверждена. " + signature);
        }
    }

    private static void CreateShortcut(string directory, string name, string executable)
    {
        if (string.IsNullOrWhiteSpace(directory)) throw new IOException("Не найдена папка ярлыков.");
        if (!File.Exists(executable)) throw new IOException("Файл программы не найден.");
        Directory.CreateDirectory(directory);
        string path = Path.Combine(directory, name + ".lnk");
        Type type = Type.GetTypeFromProgID("WScript.Shell", true);
        object shell = Activator.CreateInstance(type);
        object shortcut = null;
        object check = null;
        try
        {
            shortcut = type.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { path });
            Type shortcutType = shortcut.GetType();
            if (File.Exists(path))
            {
                string target = (string)shortcutType.InvokeMember("TargetPath", BindingFlags.GetProperty, null, shortcut, null);
                string args = (string)shortcutType.InvokeMember("Arguments", BindingFlags.GetProperty, null, shortcut, null);
                // Previous Start menu links have no arguments.
                if (!string.Equals(target, executable, StringComparison.OrdinalIgnoreCase) ||
                    (!string.IsNullOrEmpty(args) && args != "--show"))
                    throw new IOException("Имя «" + name + "» занято другим ярлыком.");
            }
            shortcutType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, shortcut, new object[] { executable });
            shortcutType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, shortcut,
                new object[] { Path.GetDirectoryName(executable) });
            shortcutType.InvokeMember("Arguments", BindingFlags.SetProperty, null, shortcut, new object[] { "--show" });
            shortcutType.InvokeMember("IconLocation", BindingFlags.SetProperty, null, shortcut, new object[] { executable + ",0" });
            shortcutType.InvokeMember("WindowStyle", BindingFlags.SetProperty, null, shortcut, new object[] { 1 });
            shortcutType.InvokeMember("Save", BindingFlags.InvokeMethod, null, shortcut, null);
            check = type.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { path });
            if (!File.Exists(path) || !string.Equals(executable,
                (string)shortcutType.InvokeMember("TargetPath", BindingFlags.GetProperty, null, check, null), StringComparison.OrdinalIgnoreCase)
                || (string)shortcutType.InvokeMember("Arguments", BindingFlags.GetProperty, null, check, null) != "--show")
                throw new IOException("Ярлык не прошёл проверку.");
        }
        finally
        {
            if (check != null) Marshal.FinalReleaseComObject(check);
            if (shortcut != null) Marshal.FinalReleaseComObject(shortcut);
            Marshal.FinalReleaseComObject(shell);
        }
    }

    private static void ShowMessage(string text, MessageBoxIcon icon)
    {
        MessageBox.Show(text, Product, MessageBoxButtons.OK, icon);
    }
}
