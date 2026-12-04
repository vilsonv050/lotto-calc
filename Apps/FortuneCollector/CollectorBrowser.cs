using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class ArchiveReply
{
    public string status { get; set; }
    public string reason { get; set; }
    public bool rateLimited { get; set; }
    public DrawRow anchor { get; set; }
    public List<DrawRow> rows { get; set; }
    public int latestDraw { get; set; }
    public int requests { get; set; }
}

internal sealed class ArchiveSourceException : Exception
{
    internal readonly bool RateLimited;

    internal ArchiveSourceException(string message, bool rateLimited) : base(message)
    {
        RateLimited = rateLimited;
    }
}

internal static class WebViewConfiguration
{
    internal static JavaScriptSerializer CreateSerializer()
    {
        return new JavaScriptSerializer { MaxJsonLength = 16 * 1024 * 1024 };
    }

    internal static void Configure(CoreWebView2 core)
    {
        core.Settings.AreHostObjectsAllowed = false;
        core.Settings.IsWebMessageEnabled = false;
        core.Settings.AreDefaultScriptDialogsEnabled = false;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.NewWindowRequested += (sender, args) => { args.Handled = true; };
        core.DownloadStarting += (sender, args) => { args.Cancel = true; args.Handled = true; };
        core.PermissionRequested += (sender, args) => { args.State = CoreWebView2PermissionState.Deny; };
    }

    internal static async Task<T> WithTimeout<T>(Task<T> task, TimeSpan timeout, CancellationToken token)
    {
        if (await Task.WhenAny(task, Task.Delay(timeout, token)) == task) return await task;
        token.ThrowIfCancellationRequested();
        throw new TimeoutException("WebView2 не ответил вовремя.");
    }
}

internal sealed class ArchiveBrowser
{
    private readonly WebView2 view;
    private readonly string userData;
    private readonly string script;
    private readonly JavaScriptSerializer json = WebViewConfiguration.CreateSerializer();
    private Task readiness;

    internal ArchiveBrowser(WebView2 view, string userData, string script)
    {
        this.view = view;
        this.userData = userData;
        this.script = script;
    }

    private async Task InitializeAsync()
    {
        var environment = await CoreWebView2Environment.CreateAsync(null, userData, null);
        await view.EnsureCoreWebView2Async(environment);
        WebViewConfiguration.Configure(view.CoreWebView2);
    }

    internal async Task<ArchiveReply> ReadAsync(LotteryProfile profile, int checkpoint, CancellationToken token)
    {
        if (readiness == null || readiness.IsFaulted) readiness = InitializeAsync();
        await WebViewConfiguration.WithTimeout(WaitForInitialization(), TimeSpan.FromSeconds(45), token);
        var core = view.CoreWebView2;
        var navigation = new TaskCompletionSource<CoreWebView2NavigationCompletedEventArgs>();
        var requested = new Uri(profile.PageUrl);
        ulong? navigationId = null;
        EventHandler<CoreWebView2NavigationStartingEventArgs> starting = (sender, args) =>
        {
            if (!SameArchivePage(requested, args.Uri))
            {
                args.Cancel = true;
                if (!navigation.Task.IsCompleted)
                    navigation.TrySetException(new ArchiveSourceException("Архив перенаправил окно на другой адрес.", false));
                return;
            }
            if (!navigationId.HasValue) navigationId = args.NavigationId;
        };
        EventHandler<CoreWebView2NavigationCompletedEventArgs> completed = (sender, args) =>
        {
            if (navigationId == args.NavigationId) navigation.TrySetResult(args);
        };
        core.NavigationStarting += starting;
        core.NavigationCompleted += completed;
        try
        {
            core.Navigate(profile.PageUrl);
            var result = await WebViewConfiguration.WithTimeout(navigation.Task, TimeSpan.FromSeconds(45), token);
            if (!result.IsSuccess || result.HttpStatusCode >= 400)
                throw new ArchiveSourceException("Страница архива недоступна (HTTP " +
                    result.HttpStatusCode.ToString(CultureInfo.InvariantCulture) + ", " + result.WebErrorStatus + ").",
                    result.HttpStatusCode == 429);

            var configuration = new
            {
                pageUrl = profile.PageUrl,
                historyPath = profile.HistoryPath,
                productId = profile.ProductId,
                checkpoint = checkpoint,
                intervalMinutes = profile.IntervalMinutes,
                jobId = Guid.NewGuid().ToString("N")
            };
            string job = script.Replace("__FORTUNE_JOB_CONFIGURATION__", json.Serialize(configuration));
            DateTime deadline = DateTime.UtcNow.AddMinutes(11);
            while (DateTime.UtcNow < deadline)
            {
                token.ThrowIfCancellationRequested();
                if (!SameArchivePage(requested, core.Source))
                    throw new ArchiveSourceException("Адрес страницы архива изменился.", false);
                string value = await WebViewConfiguration.WithTimeout(core.ExecuteScriptAsync(job), TimeSpan.FromSeconds(20), token);
                var reply = json.Deserialize<ArchiveReply>(value);
                if (reply == null) throw new InvalidDataException("Сценарий архива не вернул результат.");
                if (reply.status == "complete") return reply;
                if (reply.status == "error") throw new ArchiveSourceException(reply.reason, reply.rateLimited);
                if (reply.status != "working") throw new InvalidDataException("Сценарий вернул неизвестное состояние.");
                await Task.Delay(650, token);
            }
            throw new TimeoutException("Истекло время догрузки архива.");
        }
        finally
        {
            if (!view.IsDisposed)
            {
                core.NavigationStarting -= starting;
                core.NavigationCompleted -= completed;
                core.Stop();
            }
        }
    }

    private async Task<bool> WaitForInitialization()
    {
        await readiness;
        return true;
    }

    private static bool SameArchivePage(Uri requested, string address)
    {
        Uri actual;
        return Uri.TryCreate(address, UriKind.Absolute, out actual)
            && actual.Scheme == requested.Scheme && actual.Authority == requested.Authority
            && actual.AbsolutePath.TrimEnd('/') == requested.AbsolutePath.TrimEnd('/');
    }
}

internal sealed class CalculatorResult
{
    public bool ok { get; set; }
    public int count { get; set; }
    public int last { get; set; }
}

internal sealed class CalculatorWindow : Form
{
    private readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill };
    private readonly JavaScriptSerializer json = WebViewConfiguration.CreateSerializer();
    private readonly SemaphoreSlim updateGate = new SemaphoreSlim(1);
    private readonly TaskCompletionSource<bool> ready = new TaskCompletionSource<bool>();
    private readonly CancellationTokenSource lifetime = new CancellationTokenSource();
    private readonly string host;
    private readonly string page;
    private readonly bool offscreen;

    internal event EventHandler ArchiveImportRequested;
    internal event EventHandler ArchiveRefreshRequested;

    protected override bool ShowWithoutActivation { get { return offscreen; } }

    internal CalculatorWindow(LotteryProfile profile, string calculator, bool offscreen)
    {
        host = profile.Id + ".collector.test";
        page = "https://" + host + "/" + Uri.EscapeDataString(Path.GetFileName(calculator));
        this.offscreen = offscreen;
        Text = "СФ Центр — " + profile.Name;
        Width = 1350;
        Height = 900;
        StartPosition = offscreen ? FormStartPosition.Manual : FormStartPosition.CenterScreen;
        ShowInTaskbar = !offscreen;
        if (offscreen) Location = new Point(SystemInformation.VirtualScreen.Right + 50, SystemInformation.VirtualScreen.Bottom + 50);
        Controls.Add(view);
        FormClosed += (sender, args) =>
        {
            lifetime.Cancel();
            ready.TrySetCanceled();
        };
    }

    internal async Task StartAsync(Task<CoreWebView2Environment> environment, string calculator)
    {
        try
        {
            await view.EnsureCoreWebView2Async(await environment);
            var core = view.CoreWebView2;
            WebViewConfiguration.Configure(core);
            core.Settings.AreDefaultScriptDialogsEnabled = true;
            core.SetVirtualHostNameToFolderMapping(host, Path.GetDirectoryName(calculator), CoreWebView2HostResourceAccessKind.DenyCors);
            core.NavigationStarting += (sender, args) => { if (args.Uri != page) args.Cancel = true; };
            core.AddWebResourceRequestedFilter("http://*", CoreWebView2WebResourceContext.All);
            core.AddWebResourceRequestedFilter("https://*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (sender, args) =>
            {
                Uri target;
                if (Uri.TryCreate(args.Request.Uri, UriKind.Absolute, out target)
                    && target.Scheme == "https" && target.Authority == host) return;
                args.Response = core.Environment.CreateWebResourceResponse(null, 403, "Forbidden", "");
            };
            core.Settings.IsWebMessageEnabled = true;
            core.WebMessageReceived += (sender, args) =>
            {
                if (!string.Equals(args.Source, page, StringComparison.Ordinal)) return;
                EventHandler handler = null;
                if (args.WebMessageAsJson == "\"import-archive\"") handler = ArchiveImportRequested;
                if (args.WebMessageAsJson == "\"refresh-archive\"") handler = ArchiveRefreshRequested;
                if (handler != null) handler(this, EventArgs.Empty);
            };
            await core.AddScriptToExecuteOnDocumentCreatedAsync(@"(() => {
                if (window !== window.top) return;
                const importButtons = '#bindDrawFileBtn, #changeDrawFileBtn, label[for=""fileInput""]';
                const refreshButtons = '#refreshDrawsBtn, #multiRefresh, #strategyRefresh';
                window.addEventListener('DOMContentLoaded', () => {
                    document.querySelectorAll(importButtons).forEach(button => button.textContent = 'Загрузить архив');
                }, {once:true});
                window.addEventListener('click', event => {
                    if (!event.isTrusted || !event.target.closest) return;
                    const button = event.target.closest(importButtons + ', ' + refreshButtons);
                    if (!button) return;
                    event.preventDefault();
                    event.stopImmediatePropagation();
                    window.chrome.webview.postMessage(button.matches(importButtons) ? 'import-archive' : 'refresh-archive');
                }, true);
            })();");
            core.NavigationCompleted += (sender, args) =>
            {
                if (args.IsSuccess) ready.TrySetResult(true);
                else ready.TrySetException(new IOException("Не удалось открыть встроенный калькулятор: " + args.WebErrorStatus));
            };
            core.Navigate(page);
            await WebViewConfiguration.WithTimeout(ready.Task, TimeSpan.FromSeconds(45), lifetime.Token);
        }
        catch (Exception error)
        {
            ready.TrySetException(error);
            throw;
        }
    }

    internal async Task<CalculatorResult> RefreshAsync(ArchiveStore store)
    {
        await WebViewConfiguration.WithTimeout(ready.Task, TimeSpan.FromSeconds(45), lifetime.Token);
        await updateGate.WaitAsync(lifetime.Token);
        try
        {
            var core = view.CoreWebView2;
            var count = store.GetCount();
            var last = store.GetLastDraw().Number;
            var archive = store.GetCalculatorTxt();
            const int chunkSize = 100000;
            await ExecuteAsync(core, "window.__collectorTransfer = [];");
            for (int position = 0; position < archive.Length; position += chunkSize)
            {
                string chunk = archive.Substring(position, Math.Min(chunkSize, archive.Length - position));
                await ExecuteAsync(core, "window.__collectorTransfer.push(" + json.Serialize(chunk) + ");");
            }
            const string import = @"(() => {
                const archive = window.__collectorTransfer.join('');
                delete window.__collectorTransfer;
                if (typeof load !== 'function' || typeof S === 'undefined') return {ok:false};
                const ok = load(archive, 'Архив сборщика', {cache:true, updatedAt:Date.now()});
                return {ok:ok, count:S.entries.length, last:Number(S.entries.at(-1)?.id)};
            })()";
            var result = json.Deserialize<CalculatorResult>(await ExecuteAsync(core, import));
            if (result == null || !result.ok || result.count != count || result.last != last)
                throw new InvalidDataException("Число тиражей или последний номер в калькуляторе не совпадает с архивом сборщика.");
            return result;
        }
        finally
        {
            updateGate.Release();
        }
    }

    private Task<string> ExecuteAsync(CoreWebView2 core, string source)
    {
        return WebViewConfiguration.WithTimeout(core.ExecuteScriptAsync(source), TimeSpan.FromSeconds(45), lifetime.Token);
    }
}
