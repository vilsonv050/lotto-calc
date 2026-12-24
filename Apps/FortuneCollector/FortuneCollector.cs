using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Сборщик тиражей")]
[assembly: AssemblyProduct("Сборщик тиражей")]

internal sealed class LotteryProfile
{
    public string Id { get; set; }
    public string Name { get; set; }
    public string ProductId { get; set; }
    public string PageUrl { get; set; }
    public string HistoryPath { get; set; }
    public int FirstDraw { get; set; }
    public int IntervalMinutes { get; set; }
    public string Seed { get; set; }
    public string Calculator { get; set; }
    public string ArchivePath { get; set; }
}

internal static class FortuneCollector
{
    internal static readonly string InstallDirectory = AppDomain.CurrentDomain.BaseDirectory;

    [STAThread]
    private static int Main(string[] args)
    {
        string data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "FortuneCollector");
        bool verify = args.Length == 2 && (args[0] == "--verify" || args[0] == "--verify-github" ||
            args[0] == "--verify-auto" || args[0] == "--verify-lottery-calculators" ||
            args[0] == "--verify-lottery-live" || args[0] == "--verify-eights" || args[0] == "--verify-eights-live" ||
            args[0] == "--verify-online-watch" || args[0] == "--verify-stoloto" ||
            args[0] == "--verify-instant" || args[0] == "--verify-bonus" ||
            args[0] == "--verify-stoloto-live") && Path.IsPathRooted(args[1]);
        Guid updateRequest = Guid.Empty;
        bool startedByUpdater = args.Length == 2 && args[0] == "--update-start"
            && Guid.TryParseExact(args[1], "N", out updateRequest);
        bool show = args.Length == 1 && args[0] == "--show";
        if (args.Length != 0 && !verify && !startedByUpdater && !show) return 2;
        if (verify)
        {
            data = Path.GetFullPath(args[1]);
            string temp = Path.GetFullPath(Path.GetTempPath()).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            if (!data.StartsWith(temp, StringComparison.OrdinalIgnoreCase)) return 2;
        }

        try
        {
            string instanceId;
            using (var sha = SHA256.Create())
                instanceId = Convert.ToBase64String(sha.ComputeHash(Encoding.UTF8.GetBytes(data.ToUpperInvariant())));
            bool ownsMutex;
            string instanceName = @"Local\FortuneCollector-" + instanceId.Replace('/', '-');
            // Keep requests sent during startup until the tray and profiles are ready.
            using (var open = verify ? null : new EventWaitHandle(false, EventResetMode.AutoReset, instanceName + "-show"))
            using (var mutex = new Mutex(true, instanceName, out ownsMutex))
            {
                if (show) open.Set();
                if (!ownsMutex) return 0;
                Directory.CreateDirectory(data);
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                using (var ready = startedByUpdater
                    ? EventWaitHandle.OpenExisting(@"Local\FortuneCollector-update-" + updateRequest.ToString("N"))
                    : null)
                using (var collector = new CollectorWindow(data, verify ? args[0] : null, ready, open))
                {
                    Application.Run(collector);
                    return collector.ExitCode;
                }
            }
        }
        catch (Exception error)
        {
            if (verify)
                File.WriteAllText(Path.Combine(data, "verification.json"),
                    WebViewConfiguration.CreateSerializer().Serialize(new { ok = false, error = error.ToString() }));
            else
                MessageBox.Show(error.Message, "Сборщик тиражей", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    internal static string PayloadPath(string relativePath)
    {
        var top = Path.GetFullPath(InstallDirectory).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        string result = Path.GetFullPath(Path.Combine(top, relativePath));
        if (!result.StartsWith(top, StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("Путь к файлу выходит за пределы пакета.");
        return result;
    }

    internal static List<LotteryProfile> LoadProfiles()
    {
        var profiles = WebViewConfiguration.CreateSerializer().Deserialize<List<LotteryProfile>>(
            File.ReadAllText(PayloadPath("profiles.json")));
        if (profiles == null || profiles.Count == 0) throw new InvalidDataException("В пакете нет лотерей.");
        var ids = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var profile in profiles)
        {
            Uri page;
            if (profile == null || !Regex.IsMatch(profile.Id ?? "", @"\A[a-z0-9][a-z0-9-]{0,40}\z")
                || !ids.Add(profile.Id) || string.IsNullOrWhiteSpace(profile.Name)
                || !Regex.IsMatch(profile.ProductId ?? "", @"\A[0-9]+\z")
                || !Uri.TryCreate(profile.PageUrl, UriKind.Absolute, out page)
                || page.Scheme != "https" || page.Host != "sportslottery.ru" || !page.IsDefaultPort
                || page.AbsolutePath != "/draw-history/" + profile.ProductId
                || profile.HistoryPath != "/napi/v2/products/" + profile.ProductId + "/draws/history"
                || profile.ArchivePath != "Scripts/DrawArchives/" + profile.Id + "/archive.txt"
                || profile.FirstDraw < 1 || profile.IntervalMinutes < 1 || profile.IntervalMinutes > 1440)
                throw new InvalidDataException("Некорректный профиль лотереи.");
            if (!File.Exists(PayloadPath(profile.Seed)) || !File.Exists(PayloadPath(profile.Calculator)))
                throw new FileNotFoundException("В пакете отсутствует архив или калькулятор лотереи " + profile.Name + ".");
        }
        return profiles;
    }
}

internal sealed class CollectorWindow : Form
{
    private sealed class ProfileState
    {
        internal LotteryProfile Profile;
        internal ArchiveStore Store;
        internal int FailureCount;
        internal DateTime DueUtc;
        internal DateTime OfficialDueUtc;
        internal int OfficialLast;
        internal DateTime HoldUntilUtc;
        internal string ReadTag;
        internal int RemoteLast;
        internal ToolStripMenuItem Status;
        internal CalculatorWindow Calculator;
        internal int CalculatorDraw;
    }

    private sealed class LotteryLiveState
    {
        internal readonly string Game;
        internal readonly string PausedPath;
        internal bool Enabled;
        internal bool Busy;
        internal int FailureCount;
        internal DateTime DueUtc;
        internal LotteryCalculatorRefresh Last;
        internal int CompletedChecks;
        internal readonly List<ToolStripMenuItem> StatusItems = new List<ToolStripMenuItem>();
        internal readonly List<ToolStripMenuItem> ToggleItems = new List<ToolStripMenuItem>();
        internal ToolStripMenuItem SharedStatus;
        internal readonly LotterySharedState Shared = new LotterySharedState();
        internal DateTime SharedDueUtc;
        internal DateTime SharedRetryUtc;
        internal bool SharedBusy;
        internal string SharedMessage = "GitHub · ожидается сверка";
        internal CancellationTokenSource SharedCancellation;

        internal LotteryLiveState(string game, string directory, DateTime first)
        {
            Game = game;
            PausedPath = Path.Combine(directory, game + "-archive-live.paused");
            Enabled = !File.Exists(PausedPath);
            DueUtc = first;
            SharedDueUtc = first;
        }
    }

    private readonly List<ProfileState> profiles = new List<ProfileState>();
    private readonly Dictionary<string, LotteryCalculatorWindow> lotteryWindows = new Dictionary<string, LotteryCalculatorWindow>();
    private readonly Dictionary<string, LotteryLiveState> lotteryLive = new Dictionary<string, LotteryLiveState>();
    private readonly LotteryCalculatorArchive lotteryArchive;
    private readonly Dictionary<string, StolotoTop3Archive> stolotoArchives = new Dictionary<string, StolotoTop3Archive>();
    private readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer { Interval = 5000 };
    private readonly System.Windows.Forms.Timer lotteryArchiveTimer = new System.Windows.Forms.Timer { Interval = 5000 };
    private readonly System.Windows.Forms.Timer programUpdateTimer = new System.Windows.Forms.Timer { Interval = 60 * 60 * 1000 };
    private readonly ProgramUpdates programUpdates = new ProgramUpdates();
    private readonly EventWaitHandle startupReady;
    private readonly EventWaitHandle openRequest;
    private RegisteredWaitHandle openListener;
    private readonly Icon appIcon;
    private ToolStripMenuItem programUpdateItem;
    private Version notifiedUpdate;
    private bool programUpdateBusy;
    private readonly CancellationTokenSource lifetime = new CancellationTokenSource();
    private readonly WebView2 source = new WebView2 { Dock = DockStyle.Fill };
    private readonly string dataDirectory;
    private readonly string automaticUpdatesPath;
    private readonly string verifyMode;
    private readonly GitHubArchive github = new GitHubArchive();
    private readonly ArchiveSynchronization synchronization;
    private readonly PublisherSettings publisher;
    private NotifyIcon tray;
    private ArchiveBrowser browser;
    private Task<CoreWebView2Environment> calculatorEnvironment;
    private bool automaticUpdates;
    private bool importing;
    private CancellationTokenSource syncCancellation;
    private bool stopping;
    private bool powerSubscribed;
    private int settingsRevision;
    internal int ExitCode { get; private set; }

    protected override bool ShowWithoutActivation { get { return true; } }

    internal CollectorWindow(string dataDirectory, string verifyMode, EventWaitHandle startupReady, EventWaitHandle openRequest)
    {
        this.dataDirectory = dataDirectory;
        this.startupReady = startupReady;
        this.openRequest = openRequest;
        var archiveRoot = verifyMode == null
            ? Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)
            : dataDirectory;
        var archiveSettings = Path.Combine(archiveRoot, "LotteryCalculators");
        lotteryArchive = new LotteryCalculatorArchive(archiveSettings, FortuneCollector.PayloadPath("Seed"));
        var now = DateTime.UtcNow;
        var keys = new List<string> { "top", "trilogy" };
        keys.AddRange(LotteryCalculatorWindow.Eights);
        if (verifyMode == null || verifyMode.StartsWith("--verify-stoloto", StringComparison.Ordinal))
        {
            foreach (string key in LotteryCalculatorWindow.StolotoKeys)
            {
                // Two storefronts use the same draw, cache, pause setting and poll timer.
                string archiveKey = LotteryCalculatorWindow.ArchiveKey(key);
                if (archiveKey != key)
                {
                    lotteryLive.Add(key, lotteryLive[archiveKey]);
                    continue;
                }
                stolotoArchives.Add(key, new StolotoTop3Archive(archiveSettings, FortuneCollector.PayloadPath("Seed"), key));
                lotteryLive.Add(key, new LotteryLiveState(key, archiveSettings, now.AddSeconds(3 * lotteryLive.Count)));
            }
        }
        foreach (var key in keys)
        {
            if (verifyMode == "--verify-instant" || verifyMode == "--verify-bonus") continue;
            if (verifyMode != null && verifyMode.StartsWith("--verify-stoloto", StringComparison.Ordinal)) continue;
            if (verifyMode != null && verifyMode != "--verify-online-watch" &&
                verifyMode.StartsWith("--verify-eights", StringComparison.Ordinal) != LotteryCalculatorWindow.IsEight(key)) continue;
            lotteryLive.Add(key, new LotteryLiveState(key, archiveSettings, now.AddSeconds(5 * lotteryLive.Count)));
        }
        appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath) ?? (Icon)SystemIcons.Application.Clone();
        Icon = appIcon;
        automaticUpdatesPath = Path.Combine(dataDirectory, "automatic-updates.enabled");
        automaticUpdates = File.Exists(automaticUpdatesPath);
        this.verifyMode = verifyMode;
        publisher = new PublisherSettings(dataDirectory);
        synchronization = new ArchiveSynchronization(github);
        Text = "Сборщик тиражей";
        Width = 1120;
        Height = 820;
        ShowInTaskbar = false;
        FormBorderStyle = FormBorderStyle.FixedToolWindow;
        StartPosition = FormStartPosition.Manual;
        Location = new Point(SystemInformation.VirtualScreen.Right + 50, SystemInformation.VirtualScreen.Bottom + 50);
        Controls.Add(source);
        timer.Tick += async (sender, args) => await RunDueAsync();
        lotteryArchiveTimer.Tick += async (sender, args) => await RunLotteryUpdatesAsync();
        programUpdateTimer.Tick += async (sender, args) => await CheckProgramUpdateAsync(false);
        Shown += async (sender, args) => await StartAsync();
    }

    private async Task StartAsync()
    {
        try
        {
            if (verifyMode == "--verify-online-watch")
            {
                await VerifyOnlineWatchAsync();
                return;
            }
            if (verifyMode == "--verify-stoloto" || verifyMode == "--verify-stoloto-live" ||
                verifyMode == "--verify-instant" || verifyMode == "--verify-bonus" ||
                verifyMode == "--verify-lottery-calculators" || verifyMode == "--verify-lottery-live" ||
                verifyMode == "--verify-eights" || verifyMode == "--verify-eights-live")
            {
                await VerifyLotteryCalculatorsAsync(verifyMode.EndsWith("-live", StringComparison.Ordinal));
                return;
            }
            string archives = Path.Combine(dataDirectory, "archives");
            Directory.CreateDirectory(archives);
            string script = File.ReadAllText(FortuneCollector.PayloadPath("BrowserArchive.js"));
            if (!script.Contains("__FORTUNE_JOB_CONFIGURATION__"))
                throw new InvalidDataException("В пакете повреждён сценарий архива.");
            browser = new ArchiveBrowser(source, Path.Combine(dataDirectory, "WebView2", "Source"), script);
            foreach (var profile in FortuneCollector.LoadProfiles())
            {
                var state = new ProfileState { Profile = profile, DueUtc = DateTime.UtcNow };
                state.Store = new ArchiveStore(Path.Combine(archives, profile.Id + ".sqlite"), profile.FirstDraw);
                profiles.Add(state);
            }

            if (verifyMode != null)
            {
                if (verifyMode == "--verify-auto") await VerifyAutomaticAsync();
                else await VerifyAsync();
                return;
            }
            AddTrayIcon();
            openListener = ThreadPool.RegisterWaitForSingleObject(openRequest, (state, timedOut) =>
            {
                try { BeginInvoke(new Action(OpenDefaultCalculator)); }
                catch (InvalidOperationException) { /* The window has already closed. */ }
            }, null, Timeout.Infinite, false);
            if (startupReady != null) startupReady.Set();
            programUpdateTimer.Start();
            lotteryArchiveTimer.Start();
            try
            {
                SystemEvents.PowerModeChanged += OnPowerModeChanged;
                powerSubscribed = true;
            }
            catch (Exception error)
            {
                Log("Уведомления о выходе из сна недоступны: " + error.Message);
            }
            if (automaticUpdates)
            {
                timer.Start();
                await Task.WhenAll(RunDueAsync(), CheckProgramUpdateAsync(false), RunLotteryUpdatesAsync());
            }
            else
            {
                UpdateManualStatuses();
                await Task.WhenAll(CheckProgramUpdateAsync(false), RunLotteryUpdatesAsync());
            }
        }
        catch (Exception error)
        {
            ExitCode = 1;
            Log(error.ToString());
            if (verifyMode == null)
                MessageBox.Show(error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
            else
                WriteVerification(new { ok = false, error = error.ToString() });
            Close();
        }
    }

    private void AddTrayIcon()
    {
        var menu = new ContextMenuStrip();
        var nloto = new ToolStripMenuItem("НЛОТО");
        var stoloto = new ToolStripMenuItem("Столото");
        menu.Items.Add(nloto);
        menu.Items.Add(stoloto);
        foreach (var key in LotteryCalculatorWindow.StolotoKeys) stoloto.DropDownItems.Add(CreateLotteryMenu(key));
        // Alternate entries share the original archive, live state and calculator window.
        stoloto.DropDownItems.Add(CreateLotteryMenu("stolotorussian", "milliard"));
        stoloto.DropDownItems.Add(CreateLotteryMenu("stolotocombo", "crazy"));
        stoloto.DropDownItems.Add(CreateLotteryMenu("stolotochallenge", "simple"));
        var instant = new ToolStripMenuItem("Моментальные лотереи");
        foreach (var key in LotteryCalculatorWindow.InstantKeys)
        {
            string game = key;
            string title = LotteryCalculatorWindow.GameTitle(game);
            instant.DropDownItems.Add(title, null, async (sender, args) =>
            {
                try { await OpenLotteryWindowAsync(game, false); }
                catch (Exception error) { ShowLotteryError(title, error); }
            });
        }
        menu.Items.Add(instant);
        var bonus = new ToolStripMenuItem("Бонусные игры");
        foreach (var key in LotteryCalculatorWindow.BonusKeys)
        {
            string game = key;
            string title = LotteryCalculatorWindow.GameTitle(game);
            bonus.DropDownItems.Add(title, null, async (sender, args) =>
            {
                try { await OpenLotteryWindowAsync(game, false); }
                catch (Exception error) { ShowLotteryError(title, error); }
            });
        }
        menu.Items.Add(bonus);
        foreach (var state in profiles)
        {
            var item = new ToolStripMenuItem(state.Profile.Name);
            state.Status = new ToolStripMenuItem("Подготовка архива…") { Enabled = false };
            item.DropDownItems.Add(state.Status);
            item.DropDownItems.Add("Открыть калькулятор", null, async (sender, args) => await ShowCalculatorAsync(state));
            item.DropDownItems.Add("Загрузить архив из файла…", null,
                async (sender, args) => await ImportArchiveAsync(state));
            item.DropDownItems.Add("Проверить GitHub сейчас", null, async (sender, args) =>
            {
                if (ArchiveOperationInProgress(state)) return;
                await RunDueAsync(state);
            });
            nloto.DropDownItems.Add(item);
        }
        nloto.DropDownItems.Add(CreateLotteryMenu("top"));
        nloto.DropDownItems.Add(CreateLotteryMenu("trilogy"));
        nloto.DropDownItems.Add(new ToolStripSeparator());
        foreach (var key in LotteryCalculatorWindow.Eights) nloto.DropDownItems.Add(CreateLotteryMenu(key));
        menu.Items.Add(new ToolStripSeparator());
        var automaticItem = new ToolStripMenuItem("Автообновление «Суммы Фортуны»") { Checked = automaticUpdates };
        automaticItem.Click += async (sender, args) => await SetAutomaticUpdatesAsync(automaticItem);
        menu.Items.Add(automaticItem);
        menu.Items.Add("Публикация на GitHub…", null, async (sender, args) =>
        {
            try
            {
                publisher.ShowDialog(this);
                foreach (var lottery in lotteryLive.Values) lottery.SharedDueUtc = DateTime.UtcNow;
                if (!automaticUpdates) return;
                settingsRevision++;
                foreach (var state in profiles)
                {
                    state.FailureCount = 0;
                    state.DueUtc = DateTime.UtcNow;
                    state.OfficialDueUtc = state.DueUtc;
                }
                await RunDueAsync();
            }
            catch (Exception error)
            {
                if (!stopping) MessageBox.Show(this, error.Message, "Публикация на GitHub", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        });
        menu.Items.Add(new ToolStripSeparator());
        programUpdateItem = new ToolStripMenuItem("Проверить обновления программы…");
        programUpdateItem.Click += async (sender, args) => await CheckProgramUpdateAsync(true);
        menu.Items.Add(programUpdateItem);
        menu.Items.Add("Выход", null, (sender, args) => Close());
        tray = new NotifyIcon { Text = Text, Icon = appIcon, ContextMenuStrip = menu, Visible = true };
        tray.DoubleClick += (sender, args) => OpenDefaultCalculator();
    }

    private async void OpenDefaultCalculator()
    {
        if (!stopping) await ShowCalculatorAsync(profiles[0]);
    }

    private ToolStripMenuItem CreateLotteryMenu(string game, string design = null)
    {
        design = design ?? LotteryCalculatorWindow.DefaultDesign(game);
        var title = LotteryCalculatorWindow.DesignTitle(game, design);
        var item = new ToolStripMenuItem(title);
        var liveState = lotteryLive[game];
        var statusItem = new ToolStripMenuItem("Подготовка архива…") { Enabled = false };
        liveState.StatusItems.Add(statusItem);
        item.DropDownItems.Add(statusItem);
        item.DropDownItems.Add("Открыть калькулятор", null, async (sender, args) =>
        {
            try { await OpenLotteryWindowAsync(game, false, design); }
            catch (Exception error) { ShowLotteryError(title, error); }
        });
        var toggle = new ToolStripMenuItem("Автообновление архива") { Checked = liveState.Enabled };
        if (liveState.Game == "stolotoall") toggle.ToolTipText = "Общий архив «Всё или ничего» и «Забавы от Русского лото»";
        if (liveState.Game == "stolotohome") toggle.ToolTipText = "Общий архив «Жилищной лотереи» и «Драйвера удачи»";
        if (liveState.Game == "stolotoalfa") toggle.ToolTipText = "Общий архив «4×20 Альфа» и «Альфа-Мании 4×20»";
        if (liveState.Game == "stolotolite") toggle.ToolTipText = "Общий архив «5×36» и «Альфа-Мании 5×36»";
        if (game == "stolotorussian") toggle.ToolTipText = "Общий архив «Русского лото» и «Новогоднего Миллиарда»";
        if (game == "stolotocombo") toggle.ToolTipText = "Общий архив «Остатки сладки» и «Безумного комбо»";
        if (game == "stolotochallenge") toggle.ToolTipText = "Общий архив «Охоты. Вызов» и «Проще, чем дважды два»";
        toggle.Click += async (sender, args) => await ToggleLotteryUpdatesAsync(liveState);
        liveState.ToggleItems.Add(toggle);
        item.DropDownItems.Add(toggle);
        if (LotteryCalculatorWindow.IsStoloto(game))
        {
            item.DropDownItems.Add("Сверить со Столото сейчас", null, async (sender, args) =>
            {
                var result = await RunLotteryUpdateAsync(liveState, true);
                if (stopping) return;
                string status = liveState.Busy || (result != null && result.Busy) ? "Сверка уже идёт." :
                    result == null ? "Не удалось выполнить сверку. Локальные данные сохранены." :
                    result.Message ?? (result.Succeeded ? "Архив сверен по тираж № " + result.Latest + "." :
                    "Не удалось обновить архив. Сохранены предыдущие данные.");
                MessageBox.Show(this, status, title, MessageBoxButtons.OK, MessageBoxIcon.Information);
            });
            SetLotteryMenuStatus(liveState);
            return item;
        }
        liveState.SharedStatus = new ToolStripMenuItem(liveState.SharedMessage) { Enabled = false };
        item.DropDownItems.Add(liveState.SharedStatus);
        item.DropDownItems.Add("Сверить с GitHub сейчас", null, async (sender, args) =>
            await SyncLotterySharedAsync(liveState, true));
        var mainSetting = game == "trilogy" ? game : game + "Current";
        item.DropDownItems.Add("Выбрать основной архив…", null,
            async (sender, args) => await SelectLotterySourceAsync(game, mainSetting));
        if (game != "trilogy")
            item.DropDownItems.Add("Выбрать ранний архив…", null,
                async (sender, args) => await SelectLotterySourceAsync(game, game + "History"));
        SetLotteryMenuStatus(liveState);
        return item;
    }

    private async Task ToggleLotteryUpdatesAsync(LotteryLiveState state)
    {
        try
        {
            bool enabled = !state.Enabled;
            if (enabled) File.Delete(state.PausedPath);
            else
            {
                Directory.CreateDirectory(Path.GetDirectoryName(state.PausedPath));
                File.WriteAllText(state.PausedPath, "paused");
            }
            state.Enabled = enabled;
            if (!enabled && state.SharedCancellation != null) state.SharedCancellation.Cancel();
            state.DueUtc = state.SharedDueUtc = DateTime.UtcNow;
            state.FailureCount = 0;
            SetLotteryMenuStatus(state);
            await PublishLotteryStatusAsync(state, false);
            if (enabled) await RunLotteryUpdateAsync(state);
        }
        catch (Exception error) { ShowLotteryError(LotteryCalculatorWindow.GameTitle(state.Game), error); }
    }

    private async Task RunLotteryUpdatesAsync()
    {
        var pending = new List<Task>();
        var now = DateTime.UtcNow;
        foreach (var entry in lotteryLive)
        {
            var state = entry.Value;
            if (entry.Key != state.Game || !state.Enabled) continue;
            if (!state.Busy && state.DueUtc <= now) pending.Add(RunLotteryUpdateAsync(state));
            if (!LotteryCalculatorWindow.IsStoloto(state.Game) && verifyMode == null && !state.SharedBusy && state.SharedDueUtc <= now && state.SharedRetryUtc <= now)
                pending.Add(SyncLotterySharedAsync(state, false));
        }
        await Task.WhenAll(pending);
    }

    private async Task<LotteryCalculatorRefresh> RunLotteryUpdateAsync(LotteryLiveState state, bool manual = false)
    {
        if (stopping || (!state.Enabled && !manual) || state.Busy) return null;
        state.Busy = true;
        SetLotteryMenuStatus(state);
        LotteryCalculatorRefresh result = null;
        try
        {
            result = LotteryCalculatorWindow.IsStoloto(state.Game)
                ? await stolotoArchives[state.Game].RefreshLiveAsync(state.Game, lifetime.Token)
                : await lotteryArchive.RefreshLiveAsync(state.Game, lifetime.Token);
            if (stopping) return result;
            if (result.Busy)
            {
                state.DueUtc = DateTime.UtcNow.AddSeconds(10);
                return result;
            }
            state.Last = result;
            if (result.Succeeded)
            {
                state.CompletedChecks++;
                state.FailureCount = 0;
                state.DueUtc = DateTime.UtcNow.AddSeconds(result.RequireRetry ? 30 : 60);
                if (!LotteryCalculatorWindow.IsStoloto(state.Game) && result.NewCount > 0 && publisher.HasSavedToken)
                    state.SharedDueUtc = DateTime.UtcNow;
            }
            else DeferLotteryCheck(state);
        }
        catch (OperationCanceledException)
        {
            if (!stopping) DeferLotteryCheck(state);
        }
        catch (Exception error)
        {
            if (!stopping)
            {
                DeferLotteryCheck(state);
                Log(LotteryCalculatorWindow.GameTitle(state.Game) + ": обновление архива: " + error.Message);
            }
        }
        finally
        {
            state.Busy = false;
            if (!stopping) SetLotteryMenuStatus(state);
        }
        await PublishLotteryStatusAsync(state, result != null && result.Changed);
        return result;
    }

    private async Task SyncLotterySharedAsync(LotteryLiveState state, bool manual)
    {
        if (LotteryCalculatorWindow.IsStoloto(state.Game) || stopping || state.SharedBusy || verifyMode != null || (!manual && !state.Enabled)) return;
        state.SharedBusy = true;
        state.SharedCancellation = CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token);
        var token = state.SharedCancellation.Token;
        SetLotteryMenuStatus(state);
        var revision = state.Shared.Revision;
        state.SharedDueUtc = DateTime.UtcNow.AddMinutes(2);
        try
        {
            // A manual read is safe even when the automatic publisher is paused.
            Func<string> access = manual ? (Func<string>)null : publisher.GetToken;
            var result = await Task.Run(() => lotteryArchive.SyncSharedAsync(
                state.Game, state.Shared, github, access, token), token);
            state.SharedMessage = result;
            state.SharedRetryUtc = DateTime.MinValue;
        }
        catch (OperationCanceledException)
        {
            if (!token.IsCancellationRequested)
            {
                state.SharedMessage = "GitHub · время ожидания истекло";
                state.SharedRetryUtc = DateTime.UtcNow.AddMinutes(3);
            }
        }
        catch (Exception error)
        {
            if (stopping) return;
            var remote = error as GitHubArchiveException;
            state.SharedRetryUtc = remote != null && remote.RetryAt.HasValue
                ? remote.RetryAt.Value.UtcDateTime.AddSeconds(5) : DateTime.UtcNow.AddMinutes(3);
            state.SharedMessage = remote != null && remote.StatusCode == System.Net.HttpStatusCode.NotFound
                ? "GitHub · архив ещё не опубликован"
                : error is InvalidDataException ? "GitHub · проверьте данные архива и настройки публикации"
                : "GitHub · повторим сверку позже";
            Log(LotteryCalculatorWindow.GameTitle(state.Game) + " · GitHub: " + error.Message);
        }
        finally
        {
            state.SharedCancellation.Dispose();
            state.SharedCancellation = null;
            state.SharedBusy = false;
            if (!stopping) SetLotteryMenuStatus(state);
        }
        if (!stopping) await PublishLotteryStatusAsync(state, revision != state.Shared.Revision);
    }

    private static void DeferLotteryCheck(LotteryLiveState state)
    {
        state.FailureCount = Math.Min(4, state.FailureCount + 1);
        state.DueUtc = DateTime.UtcNow.AddSeconds(60 * (1 << state.FailureCount));
    }

    private static void SetLotteryMenuStatus(LotteryLiveState state)
    {
        if (state.StatusItems.Count == 0) return;
        foreach (var toggle in state.ToggleItems) toggle.Checked = state.Enabled;
        if (state.SharedStatus != null) state.SharedStatus.Text = state.SharedBusy ? "Сверка с GitHub…" : state.SharedMessage;
        string text = !state.Enabled ? "Фоновая сверка приостановлена" :
            state.Busy ? (LotteryCalculatorWindow.IsStoloto(state.Game) ? "Сверка со Столото…" : "Сверка с НЛОТО…") :
            state.FailureCount > 0 ? "Сверка не удалась. Повторим позже." :
            state.Last != null && state.Last.Latest > 0 ? "Архив по №" + state.Last.Latest.ToString("D6") : "Архив из установщика";
        foreach (var item in state.StatusItems) item.Text = text;
    }

    private async Task PublishLotteryStatusAsync(LotteryLiveState state, bool loadArchive)
    {
        foreach (var entry in lotteryLive)
        {
            if (entry.Value == state) await PublishWindowStatusAsync(entry.Key, state, loadArchive);
        }
    }

    private async Task PublishWindowStatusAsync(string game, LotteryLiveState state, bool loadArchive)
    {
        LotteryCalculatorWindow window;
        if (stopping || !lotteryWindows.TryGetValue(game, out window)) return;
        var result = state.Last;
        try
        {
            await window.ShowLiveArchiveStatusAsync(new
            {
                enabled = state.Enabled,
                sharedMessage = LotteryCalculatorWindow.IsStoloto(state.Game) ? null : state.SharedMessage,
                cycle = state.CompletedChecks,
                added = result == null ? 0 : result.NewCount,
                websiteLatest = result == null ? 0 : result.WebsiteLatest,
                latest = result == null ? 0 : result.Latest,
                checkedAt = result != null && result.CheckedAtUtc.HasValue
                    ? result.CheckedAtUtc.Value.ToString("o", CultureInfo.InvariantCulture) : null,
                message = state.FailureCount > 0 ? "Проверка сайта будет повторена." : result == null ? null : result.Message,
                loadArchive
            });
        }
        catch (Exception error)
        {
            if (!stopping) Log("Окно " + LotteryCalculatorWindow.GameTitle(state.Game) + ": " + error.Message);
        }
    }

    private async Task SelectLotterySourceAsync(string game, string setting)
    {
        var title = LotteryCalculatorWindow.GameTitle(game);
        try
        {
            string existing = await lotteryArchive.GetSourcePathAsync(setting, lifetime.Token);
            LotteryCalculatorWindow window;
            lotteryWindows.TryGetValue(game, out window);
            using (var dialog = new OpenFileDialog
            {
                Title = title + " — выберите архив тиражей",
                Filter = "Архив INI (*.ini)|*.ini",
                CheckFileExists = true,
                RestoreDirectory = true,
                FileName = existing == null ? "" : Path.GetFileName(existing),
                InitialDirectory = existing == null ? "" : Path.GetDirectoryName(existing)
            })
            {
                if ((window == null ? dialog.ShowDialog() : dialog.ShowDialog(window)) != DialogResult.OK) return;
                await lotteryArchive.SaveSourceAsync(setting, dialog.FileName, lifetime.Token);
            }
            await OpenLotteryWindowAsync(game, false);
            if (window != null) window.RefreshArchive();
        }
        catch (Exception error) { ShowLotteryError(title, error); }
    }

    private void ShowLotteryError(string title, Exception error)
    {
        if (stopping) return;
        Log(title + ": " + error.Message);
        MessageBox.Show(error.Message, title, MessageBoxButtons.OK, MessageBoxIcon.Error);
    }

    private async Task<LotteryCalculatorWindow> OpenLotteryWindowAsync(string game, bool verification, string design = null)
    {
        LotteryCalculatorWindow window;
        if (lotteryWindows.TryGetValue(game, out window))
        {
            window.WindowState = FormWindowState.Normal;
            window.Activate();
            if (design != null) await window.SelectDesignAsync(design);
            return window;
        }
        if (calculatorEnvironment == null || calculatorEnvironment.IsFaulted || calculatorEnvironment.IsCanceled)
            calculatorEnvironment = CoreWebView2Environment.CreateAsync(null, Path.Combine(dataDirectory, "WebView2", "Calculator"), null);
        StolotoTop3Archive stolotoArchive;
        stolotoArchives.TryGetValue(LotteryCalculatorWindow.ArchiveKey(game), out stolotoArchive);
        window = new LotteryCalculatorWindow(game, lotteryArchive, verification, stolotoArchive) { Icon = appIcon };
        window.CalculatorRequested += async target =>
        {
            try { await OpenLotteryWindowAsync(target, verification); }
            catch (Exception error) { ShowLotteryError(LotteryCalculatorWindow.GameTitle(target), error); }
        };
        lotteryWindows.Add(game, window);
        window.FormClosed += (sender, args) => lotteryWindows.Remove(game);
        try
        {
            window.Show();
            await window.StartAsync(calculatorEnvironment, design);
            if (!LotteryCalculatorWindow.IsOffline(game))
                await PublishWindowStatusAsync(game, lotteryLive[game], false);
            return window;
        }
        catch
        {
            if (!window.IsDisposed) window.Close();
            throw;
        }
    }

    private async Task VerifyOnlineWatchAsync()
    {
        // Use the ordinary live timer and fresh WebViews in a temporary profile.
        // No publisher, forced refresh or archive replacement is used by this diagnostic.
        var initial = new Dictionary<string, object>();
        var observations = new List<object>();
        foreach (var key in lotteryLive.Keys)
        {
            var window = await OpenLotteryWindowAsync(key, true);
            initial.Add(key, await window.VerifyAsync());
        }
        var deadline = DateTime.UtcNow.AddMinutes(6);
        lotteryArchiveTimer.Start();
        try
        {
            for (int cycle = 1; cycle <= 4; cycle++)
            {
                foreach (var state in lotteryLive.Values)
                {
                    while (state.CompletedChecks < cycle || state.Busy)
                    {
                        if (DateTime.UtcNow >= deadline)
                            throw new TimeoutException("Не завершилась периодическая проверка " + state.Game);
                        await Task.Delay(250, lifetime.Token);
                    }
                    var result = state.Last;
                    var checkedCycle = state.CompletedChecks;
                    var visible = await lotteryWindows[state.Game].VerifyLiveArchiveAsync(result.Latest, result.Count, checkedCycle);
                    observations.Add(new { game = state.Game, cycle = checkedCycle, latest = visible,
                        total = result.Count, added = result.NewCount, website = result.WebsiteLatest,
                        checkedUtc = result.CheckedAtUtc.Value.ToString("o", CultureInfo.InvariantCulture) });
                }
                WriteVerification(new { ok = cycle == 4, cycle, initial, observations });
            }
        }
        finally { lotteryArchiveTimer.Stop(); }
        Close();
    }

    private async Task VerifyLotteryCalculatorsAsync(bool live)
    {
        var results = new List<object>();
        var initial = new Dictionary<string, object>();
        var games = new List<string>(lotteryLive.Keys);
        if (verifyMode == "--verify-instant" || verifyMode == "--verify-stoloto")
            games.AddRange(LotteryCalculatorWindow.InstantKeys);
        if (verifyMode == "--verify-bonus") games.AddRange(LotteryCalculatorWindow.BonusKeys);
        foreach (var game in games)
        {
            var window = await OpenLotteryWindowAsync(game, true);
            var before = await window.VerifyAsync(dataDirectory);
            if (live) initial.Add(game, before);
            else
            {
                results.Add(before);
                window.Close();
            }
        }
        if (live)
        {
            lotteryArchiveTimer.Start();
            try
            {
                var deadline = DateTime.UtcNow.AddSeconds(90);
                foreach (var game in lotteryLive.Keys)
                {
                    var state = lotteryLive[game];
                    while (state.Last == null || state.Busy)
                    {
                        if (DateTime.UtcNow >= deadline) throw new TimeoutException("Фоновая сверка не завершилась в тестовом запуске.");
                        await Task.Delay(150, lifetime.Token);
                    }
                    var refresh = state.Last;
                    if (!refresh.Succeeded || refresh.Latest < 1)
                        throw new InvalidDataException("Сверка с оператором не подтвердила архив " + LotteryCalculatorWindow.GameTitle(game));
                    var window = lotteryWindows[game];
                    var after = await window.VerifyLiveArchiveAsync(refresh.Latest, refresh.Count, state.CompletedChecks);
                    results.Add(new { before = initial[game], after, official = refresh.Latest, added = refresh.NewCount });
                    window.Close();
                }
            }
            finally { lotteryArchiveTimer.Stop(); }
        }
        WriteVerification(new { ok = true, results, verifiedUtc = DateTime.UtcNow.ToString("o") });
        Close();
    }

    private async Task CheckProgramUpdateAsync(bool interactive)
    {
        if (stopping || programUpdateBusy) return;
        programUpdateBusy = true;
        programUpdateItem.Enabled = false;
        try
        {
            var release = await programUpdates.FindAsync(lifetime.Token);
            if (stopping) return;
            programUpdateItem.Text = release == null ? "Проверить обновления программы…"
                : "Обновить программу до " + release.version + "…";
            if (release == null)
            {
                if (interactive) MessageBox.Show("Установлена версия " + ProgramUpdates.InstalledVersion.ToString(3)
                    + ". Новых выпусков нет.", Text, MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }

            if (!interactive)
            {
                if (notifiedUpdate != release.ProgramVersion)
                {
                    notifiedUpdate = release.ProgramVersion;
                    tray.ShowBalloonTip(7000, "Доступно обновление FortuneCollector", "Версия " + release.version
                        + ". Для установки выберите обновление программы в меню трея.", ToolTipIcon.Info);
                }
                return;
            }

            if (MessageBox.Show("Установить FortuneCollector " + release.version
                + "?\r\nСборщик перезапустится, открытый калькулятор закроется.", Text,
                MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes)
                return;

            programUpdateItem.Text = "Загрузка обновления…";
            await programUpdates.DownloadAndLaunchAsync(release, dataDirectory, lifetime.Token);
            Close();
        }
        catch (OperationCanceledException) { }
        catch (Exception error)
        {
            if (stopping) return;
            Log("Обновление программы: " + error.Message);
            if (interactive) MessageBox.Show(error.Message, "Обновление программы", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
        finally
        {
            programUpdateBusy = false;
            if (!stopping)
            {
                if (programUpdateItem.Text == "Загрузка обновления…")
                    programUpdateItem.Text = "Проверить обновления программы…";
                programUpdateItem.Enabled = true;
            }
        }
    }

    private async Task SetAutomaticUpdatesAsync(ToolStripMenuItem item)
    {
        if (stopping) return;
        try
        {
            bool enable = !automaticUpdates;
            if (enable)
            {
                using (File.Create(automaticUpdatesPath)) { }
            }
            else
                File.Delete(automaticUpdatesPath);
            automaticUpdates = enable;
            item.Checked = enable;
            settingsRevision++;
            if (enable)
            {
                ScheduleChecksNow();
                timer.Start();
                await RunDueAsync();
            }
            else
            {
                timer.Stop();
                if (syncCancellation != null) syncCancellation.Cancel();
                UpdateManualStatuses();
            }
        }
        catch (Exception error)
        {
            if (!stopping) MessageBox.Show(error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private void UpdateManualStatuses()
    {
        foreach (var state in profiles)
            UpdateManualStatus(state);
    }

    private static void UpdateManualStatus(ProfileState state)
    {
        DrawRow draw = state.Store.GetLastDraw();
        SetStatus(state, draw == null ? "Ручной режим" : "Ручной режим · локально №" + draw.Number);
    }

    private bool ArchiveOperationInProgress(ProfileState state)
    {
        if (stopping) return true;
        if (syncCancellation == null && !importing) return false;
        MessageBox.Show(state.Calculator, "Дождитесь окончания загрузки или проверки архива.", Text,
            MessageBoxButtons.OK, MessageBoxIcon.Information);
        return true;
    }

    private async Task ImportArchiveAsync(ProfileState state)
    {
        if (ArchiveOperationInProgress(state)) return;
        importing = true;
        try
        {
            string path;
            using (var dialog = new OpenFileDialog
            {
                Title = "Загрузить архив тиражей — " + state.Profile.Name,
                Filter = "Архивы тиражей (*.txt;*.csv;*.ini)|*.txt;*.csv;*.ini|Все файлы (*.*)|*.*",
                CheckFileExists = true,
                RestoreDirectory = true
            })
            {
                if (dialog.ShowDialog(state.Calculator) != DialogResult.OK) return;
                path = dialog.FileName;
            }

            state.Store.Initialize(FortuneCollector.PayloadPath(state.Profile.Seed));
            var result = state.Store.ImportFile(path);
            int last = state.Store.GetLastDraw().Number;
            if (automaticUpdates) SetStatus(state, "Архив сохранён · локально №" + last);
            else UpdateManualStatus(state);
            Log(state.Profile.Name + ": ручной импорт, добавлено " + result.Added + ", локально №" + last);
            string summary = (result.Added == 0 ? "Все тиражи из файла уже есть в архиве."
                : "Добавлено тиражей: " + result.Added + ".") + Environment.NewLine + "Последний тираж: №" + last + ".";
            try
            {
                await RefreshCalculatorAsync(state);
            }
            catch (OperationCanceledException) { }
            catch (Exception error)
            {
                Log(state.Profile.Name + ": калькулятор: " + error.Message);
                summary += Environment.NewLine + "Архив сохранён. Откройте калькулятор повторно, чтобы увидеть новые данные.";
            }
            if (!stopping)
                MessageBox.Show(state.Calculator, summary, "Архив тиражей", MessageBoxButtons.OK, MessageBoxIcon.Information);
        }
        catch (Exception error)
        {
            if (stopping) return;
            Log(state.Profile.Name + ": ручной импорт: " + error.Message);
            MessageBox.Show(state.Calculator, error.Message, "Не удалось загрузить архив", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
        finally { importing = false; }
    }

    private void OnPowerModeChanged(object sender, PowerModeChangedEventArgs args)
    {
        if (args.Mode != PowerModes.Resume || stopping || !automaticUpdates || !IsHandleCreated) return;
        try
        {
            BeginInvoke(new Action(async () =>
            {
                ScheduleChecksNow();
                await RunDueAsync();
            }));
        }
        catch (InvalidOperationException) { }
    }

    private void ScheduleChecksNow()
    {
        DateTime now = DateTime.UtcNow;
        foreach (var state in profiles)
        {
            state.DueUtc = now;
            state.OfficialDueUtc = now;
        }
    }

    private async Task RunDueAsync(ProfileState requested = null)
    {
        if (syncCancellation != null || importing || stopping || (requested == null && !automaticUpdates)) return;
        syncCancellation = CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token);
        var cancellation = syncCancellation.Token;
        try
        {
            foreach (var state in profiles)
            {
                if (cancellation.IsCancellationRequested) break;
                if (requested != null && state != requested) continue;
                DateTime now = DateTime.UtcNow;
                bool sharedDue = requested != null || state.DueUtc <= now;
                bool officialDue = requested == null && state.OfficialDueUtc <= now && state.HoldUntilUtc <= now
                    && !publisher.HasSavedToken;
                if (!sharedDue && !officialDue) continue;
                int revision = settingsRevision;
                if (sharedDue) await CheckSharedArchiveAsync(state, requested != null, cancellation);
                if (cancellation.IsCancellationRequested) break;
                if (officialDue && !publisher.HasSavedToken)
                    await CheckOfficialArchiveAsync(state, cancellation);
                if (cancellation.IsCancellationRequested) break;
                if (revision != settingsRevision)
                {
                    state.DueUtc = DateTime.UtcNow;
                    state.OfficialDueUtc = state.DueUtc;
                }
                if (state.Calculator != null)
                {
                    try
                    {
                        var last = state.Store.GetLastDraw();
                        if (last != null && state.CalculatorDraw != last.Number) await RefreshCalculatorAsync(state);
                    }
                    catch (OperationCanceledException) { }
                    catch (Exception error) { Log(state.Profile.Name + ": калькулятор: " + error.Message); }
                }
            }
        }
        finally
        {
            syncCancellation.Dispose();
            syncCancellation = null;
        }
    }

    private async Task CheckSharedArchiveAsync(ProfileState state, bool manual, CancellationToken cancellation)
    {
        bool writing = false;
        Exception failure = null;
        try
        {
            SetStatus(state, "Проверка GitHub…");
            state.Store.Initialize(FortuneCollector.PayloadPath(state.Profile.Seed));
            string token = manual ? null : publisher.GetToken();
            writing = !string.IsNullOrEmpty(token) && state.HoldUntilUtc <= DateTime.UtcNow;
            var result = !writing
                ? await ReadSharedAsync(state, cancellation)
                : await synchronization.PublishAsync(state.Store, state.Profile.ArchivePath, token,
                    publisher.GetToken, (checkpoint, operationToken) => browser.ReadAsync(state.Profile, checkpoint, operationToken),
                    cancellation);
            cancellation.ThrowIfCancellationRequested();
            if (result.RemoteLast > 0) state.RemoteLast = result.RemoteLast;
            state.FailureCount = 0;
            if (writing) state.HoldUntilUtc = DateTime.MinValue;
            var last = state.Store.GetLastDraw();
            if (!manual)
                state.DueUtc = writing ? NextCheck(result.OfficialLast, state.Profile.IntervalMinutes) : DateTime.UtcNow.AddMinutes(1);
            string mode = !automaticUpdates ? "Ручной режим"
                : string.IsNullOrEmpty(token) ? "Автообновление" : writing ? "Публикация" : "Пауза источника";
            SetStatus(state, mode + " · GitHub №" + state.RemoteLast
                + (state.RemoteLast == last.Number ? "" : " · локально №" + last.Number));
            if (result.Published > 0)
                Log(state.Profile.Name + ": GitHub №" + result.RemoteLast + ", опубликовано " + result.Published);
        }
        catch (Exception error)
        {
            failure = error;
        }
        if (failure != null && !cancellation.IsCancellationRequested)
            await RecordFailureAsync(state, writing, failure, cancellation);
    }

    private async Task CheckOfficialArchiveAsync(ProfileState state, CancellationToken cancellation)
    {
        int before = 0;
        try
        {
            SetStatus(state, "Проверка официального архива…");
            state.Store.Initialize(FortuneCollector.PayloadPath(state.Profile.Seed));
            before = state.Store.GetLastDraw().Number;
            var reply = await SynchronizeAsync(state, cancellation);
            var officialLast = reply.rows.Count == 0 ? reply.anchor : reply.rows[reply.rows.Count - 1];
            state.OfficialLast = officialLast.Number;
            state.OfficialDueUtc = NextCheck(officialLast, state.Profile.IntervalMinutes);
            int after = state.Store.GetLastDraw().Number;
            string shared = state.RemoteLast > 0 && state.RemoteLast != after ? " · GitHub №" + state.RemoteLast : "";
            SetStatus(state, "Официальный архив · локально №" + after + shared);
            if (after > before)
                Log(state.Profile.Name + ": официальный архив, добавлено " + (after - before) + ", локально №" + after);
        }
        catch (Exception error)
        {
            if (cancellation.IsCancellationRequested) return;
            var sourceError = error as ArchiveSourceException;
            bool rateLimited = sourceError != null && sourceError.RateLimited;
            state.OfficialDueUtc = DateTime.UtcNow.AddMinutes(rateLimited ? 15 : 2);
            if (rateLimited) state.HoldUntilUtc = state.OfficialDueUtc;
            SetStatus(state, "Официальный архив недоступен" + (before > 0 ? " · локально №" + before : ""));
            Log(state.Profile.Name + ": официальный архив: " + error.Message);
        }
    }

    private async Task RecordFailureAsync(ProfileState state, bool writing, Exception error, CancellationToken cancellation)
    {
        var sourceError = error as ArchiveSourceException;
        var githubError = error as GitHubArchiveException;
        state.FailureCount++;
        if (sourceError != null && sourceError.RateLimited)
            state.HoldUntilUtc = DateTime.UtcNow.AddMinutes(15);
        state.DueUtc = DateTime.UtcNow.AddMinutes(Math.Min(10, state.FailureCount));
        if (githubError != null && githubError.RetryAt.HasValue && githubError.RetryAt.Value.UtcDateTime > state.DueUtc)
            state.DueUtc = githubError.RetryAt.Value.UtcDateTime;
        string action = writing ? "Ошибка публикации" : "Ошибка синхронизации";
        Log(state.Profile.Name + ": " + error.Message);
        if (writing && sourceError == null)
        {
            try { await ReadSharedAsync(state, cancellation); }
            catch (OperationCanceledException) { }
            catch (Exception readError) { Log(state.Profile.Name + ": GitHub: " + readError.Message); }
        }
        if (cancellation.IsCancellationRequested) return;
        try
        {
            var last = state.Store.GetLastDraw();
            SetStatus(state, last == null ? action : action + " · локально №" + last.Number);
        }
        catch (Exception storageError)
        {
            SetStatus(state, "Архив не готов · будет повторная проверка");
            Log(state.Profile.Name + ": " + storageError.Message);
        }
    }

    private async Task<SharedArchiveResult> ReadSharedAsync(ProfileState state, CancellationToken cancellation)
    {
        var result = await synchronization.ReadSharedAsync(state.Store, state.Profile.ArchivePath, state.ReadTag, cancellation);
        state.ReadTag = result.ETag;
        if (result.RemoteLast > 0) state.RemoteLast = result.RemoteLast;
        return result;
    }

    private async Task<ArchiveReply> SynchronizeAsync(ProfileState state, CancellationToken cancellation)
    {
        int checkpoint = state.Store.GetLastDraw().Number;
        var reply = await browser.ReadAsync(state.Profile, checkpoint, cancellation);
        cancellation.ThrowIfCancellationRequested();
        ArchiveSynchronization.ApplyOfficialReply(state.Store, checkpoint, reply);
        return reply;
    }

    private static DateTime NextCheck(DrawRow draw, int intervalMinutes)
    {
        DateTime local;
        DateTime now = DateTime.UtcNow;
        if (DateTime.TryParseExact(draw.DrawDate, "yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture,
            DateTimeStyles.None, out local))
        {
            DateTime next = new DateTimeOffset(local, TimeSpan.FromHours(3)).UtcDateTime.AddMinutes(intervalMinutes).AddSeconds(15);
            if (next > now) return next > now.AddMinutes(intervalMinutes) ? now.AddMinutes(intervalMinutes) : next;
        }
        return now.AddMinutes(2);
    }

    private async Task ShowCalculatorAsync(ProfileState state)
    {
        if (stopping) return;
        try
        {
            if (state.Calculator != null)
            {
                state.Calculator.WindowState = FormWindowState.Normal;
                state.Calculator.Activate();
                if (state.CalculatorDraw != state.Store.GetLastDraw().Number)
                    await RefreshCalculatorAsync(state);
                return;
            }
            state.Store.Initialize(FortuneCollector.PayloadPath(state.Profile.Seed));
            if (!automaticUpdates) UpdateManualStatus(state);
            await OpenCalculatorAsync(state);
            await RefreshCalculatorAsync(state);
        }
        catch (OperationCanceledException) { }
        catch (Exception error)
        {
            if (stopping) return;
            Log(state.Profile.Name + ": калькулятор: " + error.Message);
            if (state.Calculator != null) state.Calculator.Close();
            tray.ShowBalloonTip(7000, "Ошибка калькулятора", error.Message, ToolTipIcon.Error);
        }
    }

    private async Task OpenCalculatorAsync(ProfileState state)
    {
        string calculatorFile = FortuneCollector.PayloadPath(state.Profile.Calculator);
        if (calculatorEnvironment == null || calculatorEnvironment.IsFaulted)
            calculatorEnvironment = CoreWebView2Environment.CreateAsync(null, Path.Combine(dataDirectory, "WebView2", "Calculator"), null);
        var window = new CalculatorWindow(state.Profile, calculatorFile, verifyMode != null) { Icon = appIcon };
        state.Calculator = window;
        window.ArchiveImportRequested += async (sender, args) => await ImportArchiveAsync(state);
        window.ArchiveRefreshRequested += async (sender, args) =>
        {
            if (ArchiveOperationInProgress(state)) return;
            try { await RefreshCalculatorAsync(state); }
            catch (OperationCanceledException) { }
            catch (Exception error)
            {
                if (!stopping) MessageBox.Show(window, error.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        };
        window.FormClosed += (sender, args) =>
        {
            state.Calculator = null;
            state.CalculatorDraw = 0;
        };
        window.Show();
        await window.StartAsync(calculatorEnvironment, calculatorFile);
    }

    private async Task<CalculatorResult> RefreshCalculatorAsync(ProfileState state)
    {
        var window = state.Calculator;
        if (window == null) return null;
        var result = await window.RefreshAsync(state.Store);
        if (state.Calculator == window) state.CalculatorDraw = result.last;
        return result;
    }

    private async Task VerifyAsync()
    {
        var results = new List<object>();
        foreach (var state in profiles)
        {
            state.Store.Initialize(FortuneCollector.PayloadPath(state.Profile.Seed));
            await OpenCalculatorAsync(state);
            var before = await RefreshCalculatorAsync(state);
            bool shared = verifyMode == "--verify-github";
            int expectedLast;
            int pages;
            if (shared)
            {
                var result = await ReadSharedAsync(state, lifetime.Token);
                if (result.RemoteLast == 0) throw new InvalidDataException("GitHub не вернул общий архив для проверки.");
                expectedLast = Math.Max(before.last, result.RemoteLast);
                pages = 0;
            }
            else
            {
                var reply = await SynchronizeAsync(state, lifetime.Token);
                expectedLast = reply.latestDraw;
                pages = reply.requests;
            }
            var after = await RefreshCalculatorAsync(state);
            if (after.last != expectedLast || after.count - before.count != after.last - before.last)
                throw new InvalidDataException("Снимки калькулятора не соответствуют результату догрузки.");
            results.Add(new { profile = state.Profile.Id, before, after, added = after.count - before.count, pages, source = shared ? "github" : "operator" });
            state.Calculator.Close();
        }
        WriteVerification(new { ok = true, results, verifiedUtc = DateTime.UtcNow.ToString("o") });
        Close();
    }

    private async Task VerifyAutomaticAsync()
    {
        if (publisher.HasSavedToken)
            throw new InvalidDataException("Для проверки автообновления нужна временная папка без ключа GitHub.");

        var initial = new Dictionary<ProfileState, CalculatorResult>();
        foreach (var state in profiles)
        {
            state.Store.Initialize(FortuneCollector.PayloadPath(state.Profile.Seed));
            await OpenCalculatorAsync(state);
            initial.Add(state, await RefreshCalculatorAsync(state));
        }

        automaticUpdates = true;
        await RunDueAsync();

        var results = new List<object>();
        foreach (var state in profiles)
        {
            var before = initial[state];
            int afterCount = state.Store.GetCount();
            int afterLast = state.Store.GetLastDraw().Number;
            if (state.OfficialLast != afterLast || state.CalculatorDraw != afterLast
                || afterCount - before.count != afterLast - before.last)
                throw new InvalidDataException("Автообновление не подтвердило диапазон или не обновило открытый калькулятор.");
            results.Add(new
            {
                profile = state.Profile.Id,
                before,
                localLast = afterLast,
                localCount = afterCount,
                displayedLast = state.CalculatorDraw,
                githubLast = state.RemoteLast,
                officialLast = state.OfficialLast,
                added = afterCount - before.count,
                nextOfficialCheckUtc = state.OfficialDueUtc.ToString("o")
            });
            state.Calculator.Close();
        }
        WriteVerification(new { ok = true, results, verifiedUtc = DateTime.UtcNow.ToString("o") });
        Close();
    }

    private void WriteVerification(object result)
    {
        File.WriteAllText(Path.Combine(dataDirectory, "verification.json"), WebViewConfiguration.CreateSerializer().Serialize(result));
    }

    private static void SetStatus(ProfileState state, string value)
    {
        if (state.Status != null) state.Status.Text = value;
    }

    private void Log(string message)
    {
        try
        {
            string log = Path.Combine(dataDirectory, "collector.log");
            if (File.Exists(log) && new FileInfo(log).Length > 1024 * 1024)
                File.Copy(log, Path.Combine(dataDirectory, "collector.previous.log"), true);
            string line = DateTimeOffset.Now.ToString("yyyy-MM-dd HH:mm:ss zzz") + " " + message + Environment.NewLine;
            if (File.Exists(log) && new FileInfo(log).Length > 1024 * 1024) File.WriteAllText(log, line);
            else File.AppendAllText(log, line);
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    protected override void OnFormClosing(FormClosingEventArgs args)
    {
        stopping = true;
        if (openListener != null) openListener.Unregister(null);
        timer.Stop();
        lotteryArchiveTimer.Stop();
        programUpdateTimer.Stop();
        lifetime.Cancel();
        if (powerSubscribed) SystemEvents.PowerModeChanged -= OnPowerModeChanged;
        if (tray != null)
        {
            tray.Visible = false;
            tray.ContextMenuStrip.Dispose();
            tray.Dispose();
        }
        foreach (var state in profiles)
        {
            if (state.Calculator != null) state.Calculator.Close();
            state.Store.Dispose();
        }
        foreach (var window in new List<LotteryCalculatorWindow>(lotteryWindows.Values))
            if (!window.IsDisposed) window.Close();
        lotteryArchive.Dispose();
        foreach (var service in stolotoArchives.Values) service.Dispose();
        github.Dispose();
        programUpdates.Dispose();
        timer.Dispose();
        lotteryArchiveTimer.Dispose();
        programUpdateTimer.Dispose();
        appIcon.Dispose();
        base.OnFormClosing(args);
    }
}
