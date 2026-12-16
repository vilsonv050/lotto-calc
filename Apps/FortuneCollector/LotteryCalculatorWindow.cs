using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class LotteryCalculatorWindow : Form
{
    private const string Host = "lottery.fortunecollector.test";
    private const string ContentPolicy = "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
    private static readonly Dictionary<string, string> Assets = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        { "/eights.html", "text/html; charset=utf-8" },
        { "/eights.mjs", "text/javascript; charset=utf-8" },
        { "/eights-math.mjs", "text/javascript; charset=utf-8" },
        { "/eights.css", "text/css; charset=utf-8" },
        { "/top.html", "text/html; charset=utf-8" },
        { "/trilogy.html", "text/html; charset=utf-8" },
        { "/ui.mjs", "text/javascript; charset=utf-8" },
        { "/math.mjs", "text/javascript; charset=utf-8" },
        { "/help.mjs", "text/javascript; charset=utf-8" },
        { "/generator.mjs", "text/javascript; charset=utf-8" },
        { "/styles.css", "text/css; charset=utf-8" }
    };

    private readonly WebView2 view = new WebView2 { Dock = DockStyle.Fill };
    private readonly CancellationTokenSource lifetime = new CancellationTokenSource();
    private readonly LotteryCalculatorArchive archive;
    private readonly string game;
    private readonly TaskCompletionSource<bool> ready = new TaskCompletionSource<bool>();
    internal event Action<string> CalculatorRequested;

    internal LotteryCalculatorWindow(string game, LotteryCalculatorArchive archive, bool verification)
    {
        if (!Titles.ContainsKey(game)) throw new ArgumentOutOfRangeException("game");
        this.game = game;
        this.archive = archive;
        Text = GameTitle(game) + " — FortuneCollector";
        Width = 1200;
        Height = 820;
        MinimumSize = new Size(420, 400);
        StartPosition = FormStartPosition.CenterScreen;
        if (verification)
        {
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            Location = new Point(SystemInformation.VirtualScreen.Right + 50, SystemInformation.VirtualScreen.Bottom + 50);
        }
        Controls.Add(view);
    }

    internal static readonly string[] Eights = { "super8", "great8", "big8", "bank8" };
    private static readonly Dictionary<string, string> Titles = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        { "top", "Топ 12х24" }, { "trilogy", "Трилогия" },
        { "super8", "Супер 8" }, { "great8", "Великолепная 8" },
        { "big8", "Большая 8" }, { "bank8", "Накопительная 8" }
    };

    internal static bool IsEight(string key) { return Array.IndexOf(Eights, key) >= 0; }
    internal static string GameTitle(string key) { return Titles[key]; }

    private static string DocumentPath(string key)
    {
        return IsEight(key) ? "/eights.html?game=" + key : "/" + key + ".html";
    }

    internal async Task StartAsync(Task<CoreWebView2Environment> environment)
    {
        var engine = await WebViewConfiguration.WithTimeout(environment, TimeSpan.FromSeconds(45), lifetime.Token);
        await view.EnsureCoreWebView2Async(engine);
        lifetime.Token.ThrowIfCancellationRequested();
        var core = view.CoreWebView2;
        WebViewConfiguration.Configure(core);
        core.NavigationStarting += NavigationStarting;
        core.NewWindowRequested += OpenOperatorPage;
        core.NavigationCompleted += (sender, args) =>
        {
            if (args.IsSuccess) ready.TrySetResult(true);
            else ready.TrySetException(new IOException("Не удалось открыть встроенный калькулятор: " + args.WebErrorStatus));
        };
        core.AddWebResourceRequestedFilter("https://*", CoreWebView2WebResourceContext.All);
        core.AddWebResourceRequestedFilter("http://*", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += HandleRequest;
        core.Navigate("https://" + Host + DocumentPath(game));
        await WebViewConfiguration.WithTimeout(ready.Task, TimeSpan.FromSeconds(45), lifetime.Token);
    }

    private static bool IsLocal(Uri uri)
    {
        return uri != null && uri.Scheme == "https" && uri.Host == Host && uri.IsDefaultPort && uri.UserInfo.Length == 0;
    }

    private void NavigationStarting(object sender, CoreWebView2NavigationStartingEventArgs args)
    {
        Uri uri;
        args.Cancel = true;
        if (!Uri.TryCreate(args.Uri, UriKind.Absolute, out uri) || !IsLocal(uri)) return;
        string target = null;
        foreach (var key in Titles.Keys)
            if (uri.PathAndQuery == DocumentPath(key)) { target = key; break; }
        if (target == null) return;
        if (target == game) { args.Cancel = false; return; }
        var handler = CalculatorRequested;
        if (handler != null) BeginInvoke(handler, target);
    }

    private void OpenOperatorPage(object sender, CoreWebView2NewWindowRequestedEventArgs args)
    {
        args.Handled = true;
        Uri uri;
        if (!Uri.TryCreate(args.Uri, UriKind.Absolute, out uri) || uri.Scheme != "https" ||
            uri.Host != "nloto.ru" || !uri.IsDefaultPort || uri.UserInfo.Length != 0 ||
            !IsOperatorLotteryPage(uri.AbsolutePath, "/lottery/" + archive.GetSlug(game))) return;
        try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
        catch (System.ComponentModel.Win32Exception error)
        {
            MessageBox.Show(this, error.Message, "Не удалось открыть официальную страницу",
                MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    private static bool IsOperatorLotteryPage(string path, string lottery)
    {
        return path == lottery + "/rules" || path == lottery + "/history" ||
            path.StartsWith(lottery + "/history/", StringComparison.Ordinal);
    }

    private async void HandleRequest(object sender, CoreWebView2WebResourceRequestedEventArgs args)
    {
        var core = (CoreWebView2)sender;
        var engine = core.Environment;
        var deferral = args.GetDeferral();
        try
        {
            Uri uri;
            if (!Uri.TryCreate(args.Request.Uri, UriKind.Absolute, out uri) || !IsLocal(uri))
            {
                args.Response = Response(engine, 403, "", "text/plain; charset=utf-8");
                return;
            }
            if (uri.AbsolutePath == "/favicon.ico")
            {
                args.Response = Response(engine, 204, "", "text/plain; charset=utf-8");
                return;
            }
            string contentType;
            if (Assets.TryGetValue(uri.AbsolutePath, out contentType))
            {
                if (args.Request.Method != "GET" && args.Request.Method != "HEAD")
                {
                    args.Response = Response(engine, 405, "", "text/plain; charset=utf-8");
                    return;
                }
                var file = FortuneCollector.PayloadPath(@"Calculators\Lottery\" + uri.AbsolutePath.Substring(1));
                var bytes = args.Request.Method == "HEAD" ? new byte[0] : File.ReadAllBytes(file);
                args.Response = Response(engine, 200, bytes, contentType);
                return;
            }
            if (uri.AbsolutePath != "/api/archive" && uri.AbsolutePath != "/api/refresh" &&
                uri.AbsolutePath != "/api/settlements")
            {
                args.Response = Response(engine, 404, "", "text/plain; charset=utf-8");
                return;
            }
            string activeGame = uri.Query == "?game=" + game ? game : "";
            string method = args.Request.Method;
            if (method == "POST" && !(args.Request.Headers.GetHeader("Content-Type") ?? "")
                .StartsWith("application/json", StringComparison.OrdinalIgnoreCase))
            {
                args.Response = Response(engine, 415, "{\"error\":\"Ожидается запрос JSON.\"}", "application/json; charset=utf-8");
                return;
            }
            string body = method == "POST" ? ReadPost(args.Request.Content) : "";
            var result = await archive.HandleAsync(method, uri.AbsolutePath, activeGame, body, lifetime.Token);
            if (!lifetime.IsCancellationRequested)
                args.Response = Response(engine, result.StatusCode, result.Json, "application/json; charset=utf-8");
        }
        catch (OperationCanceledException) { }
        catch (Exception error)
        {
            if (!lifetime.IsCancellationRequested)
                args.Response = Response(engine, error is InvalidDataException ? 400 : 500,
                    WebViewConfiguration.CreateSerializer().Serialize(new { error = error.Message }),
                    "application/json; charset=utf-8");
        }
        finally
        {
            try { deferral.Complete(); }
            catch (System.Runtime.InteropServices.COMException) { }
            catch (ObjectDisposedException) { }
        }
    }

    private static string ReadPost(Stream content)
    {
        if (content == null) return "";
        var buffer = new byte[1024];
        using (var body = new MemoryStream())
        {
            int count;
            while ((count = content.Read(buffer, 0, buffer.Length)) > 0)
            {
                if (body.Length + count > 8192) throw new InvalidDataException("Слишком большой запрос.");
                body.Write(buffer, 0, count);
            }
            return Encoding.UTF8.GetString(body.ToArray());
        }
    }

    private static CoreWebView2WebResourceResponse Response(CoreWebView2Environment engine, int status, string text, string type)
    {
        return Response(engine, status, Encoding.UTF8.GetBytes(text), type);
    }

    private static CoreWebView2WebResourceResponse Response(CoreWebView2Environment engine, int status, byte[] bytes, string type)
    {
        string reason = status == 200 ? "OK" : status == 204 ? "No Content" : status == 404 ? "Not Found" :
            status == 405 ? "Method Not Allowed" : status == 409 ? "Conflict" : status == 415 ? "Unsupported Media Type" :
            status == 403 ? "Forbidden" : status >= 500 ? "Internal Server Error" : "Bad Request";
        return engine.CreateWebResourceResponse(new MemoryStream(bytes, false), status, reason,
            "Content-Type: " + type + "\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n" +
            "Referrer-Policy: no-referrer\r\nContent-Security-Policy: " + ContentPolicy);
    }

    internal void RefreshArchive()
    {
        if (!IsDisposed && view.CoreWebView2 != null) view.CoreWebView2.Reload();
    }

    internal async Task ShowLiveArchiveStatusAsync(object status)
    {
        if (IsDisposed || lifetime.IsCancellationRequested || !ready.Task.IsCompleted || view.CoreWebView2 == null) return;
        string payload = WebViewConfiguration.CreateSerializer().Serialize(status);
        await WebViewConfiguration.WithTimeout(view.CoreWebView2.ExecuteScriptAsync(
            "window.dispatchEvent(new CustomEvent('fortune-lottery-live',{detail:" + payload + "}))"),
            TimeSpan.FromSeconds(10), lifetime.Token);
    }

    internal async Task<int> VerifyLiveArchiveAsync(int expected, int count, int cycle)
    {
        var core = view.CoreWebView2;
        var deadline = DateTime.UtcNow.AddSeconds(35);
        while (DateTime.UtcNow < deadline)
        {
            string value = await WebViewConfiguration.WithTimeout(core.ExecuteScriptAsync(
                "(() => {const a=document.querySelector('#archive-state'), s=document.querySelector('#lottery-live-status');" +
                "return s?.dataset.checked==='true' && Number(s.dataset.cycle)>=" + cycle +
                " && Number(a?.dataset.count)>=" + count + " ? Number(a.dataset.latest) : 0;})()"),
                TimeSpan.FromSeconds(10), lifetime.Token);
            int last;
            if (Int32.TryParse(value, out last) && last >= expected) return last;
            await Task.Delay(150, lifetime.Token);
        }
        throw new TimeoutException("Открытый калькулятор не отобразил результат фоновой сверки.");
    }

    private async Task<object> VerifyEightAsync()
    {
        const string probe = @"(() => {
            const status = document.querySelector('#archive-status')?.dataset.state;
            if (status === 'error') return {error: document.querySelector('#archive-status').textContent};
            if (status !== 'ready') return null;
            const count = Number(document.querySelector('#archive-count')?.dataset.value);
            const last = Number(document.querySelector('#latest-draw')?.dataset.drawId);
            const visible = Boolean(document.querySelector('#archive-rows tr[data-draw-id]'));
            const tabs = ['archive','sets','generator','stats','help'].every(id => document.getElementById('tab-' + id));
            return visible && count && last ? {game: document.body.dataset.game, count, last, tabs} : null;
        })()";
        var deadline = DateTime.UtcNow.AddSeconds(55);
        while (DateTime.UtcNow < deadline)
        {
            string value = await WebViewConfiguration.WithTimeout(view.CoreWebView2.ExecuteScriptAsync(probe),
                TimeSpan.FromSeconds(10), lifetime.Token);
            if (value != "null")
            {
                var info = WebViewConfiguration.CreateSerializer().Deserialize<Dictionary<string, object>>(value);
                if (info.ContainsKey("error")) throw new IOException(Convert.ToString(info["error"]));
                if (Convert.ToString(info["game"]) != game || !Convert.ToBoolean(info["tabs"]) ||
                    Convert.ToInt32(info["count"]) < 1 || Convert.ToInt32(info["last"]) < Convert.ToInt32(info["count"]))
                    throw new InvalidDataException("Проверка вкладок и тиражей не пройдена: " + GameTitle(game));
                await VerifyEightActionsAsync();
                info["savedAndChecked"] = true;
                info["generatorAndHelp"] = true;
                return info;
            }
            await Task.Delay(150, lifetime.Token);
        }
        throw new TimeoutException("В окне нет тиражей: " + GameTitle(game));
    }

    // Only the isolated verification profile reaches this routine.
    private async Task VerifyEightActionsAsync()
    {
        const string script = @"window.__eightCheck = null;
(async () => {
    const get = id => document.getElementById(id);
    const assert = (condition, name) => { if (!condition) throw new Error(name); };
    const tab = async name => {
        get('tab-' + name).click();
        for (let i=0; i<100 && get('panel-' + name).hidden; i++) await new Promise(resolve => setTimeout(resolve, 30));
        assert(!get('panel-' + name).hidden, 'tab ' + name);
    };
    const key = 'fortune.eights.v1.' + document.body.dataset.game;
    const saved = localStorage.getItem(key);
    try {
        await tab('help');
        assert(get('panel-help').querySelectorAll('details[data-help-topic]').length >= 5, 'help');
        await tab('generator');
        const generator = get('generator-form').elements;
        generator.includeMain.value = '1 3';
        generator.count.value = '2';
        generator.seed.value = 'test-' + document.body.dataset.game;
        get('generate').click();
        assert(get('generated-sets').children.length === 2, 'generator');
        get('save-generated').click();
        const lines = JSON.parse(localStorage.getItem(key) || '[]');
        assert(lines.length >= 2 && lines.slice(-2).every(t => t.main.includes(1) && t.main.includes(3)), 'storage');
        await tab('sets');
        get('archive-period').value = '100';
        get('archive-period').dispatchEvent(new Event('change'));
        get('run-check').click();
        assert(!get('report').hidden && get('report').querySelector('table'), 'calculation');
        await tab('stats');
        assert(get('statistics').querySelectorAll('table').length >= 2, 'statistics');
        get('archive-period').value = 'all';
        get('archive-period').dispatchEvent(new Event('change'));
        await tab('archive');
    } finally {
        if (saved === null) localStorage.removeItem(key); else localStorage.setItem(key, saved);
    }
})().then(() => window.__eightCheck = 'ok', e => window.__eightCheck = String(e));";
        var core = view.CoreWebView2;
        await WebViewConfiguration.WithTimeout(core.ExecuteScriptAsync(script), TimeSpan.FromSeconds(10), lifetime.Token);
        var deadline = DateTime.UtcNow.AddSeconds(25);
        while (DateTime.UtcNow < deadline)
        {
            string answer = await WebViewConfiguration.WithTimeout(core.ExecuteScriptAsync("window.__eightCheck"),
                TimeSpan.FromSeconds(10), lifetime.Token);
            if (answer == "\"ok\"") return;
            if (answer != "null") throw new InvalidDataException(GameTitle(game) + ": " + answer);
            await Task.Delay(120, lifetime.Token);
        }
        throw new TimeoutException("Не завершилась проверка вкладок: " + GameTitle(game));
    }

    internal async Task<object> VerifyAsync()
    {
        if (IsEight(game)) return await VerifyEightAsync();
        var core = view.CoreWebView2;
        var archiveDeadline = DateTime.UtcNow.AddSeconds(35);
        for (;;)
        {
            var loaded = await WebViewConfiguration.WithTimeout(core.ExecuteScriptAsync(
                "Boolean(document.querySelector('#panel [data-do=show-draw]'))"), TimeSpan.FromSeconds(10), lifetime.Token);
            if (loaded == "true") break;
            if (DateTime.UtcNow >= archiveDeadline) throw new TimeoutException("Интерфейс не загрузил тиражи через локальный архив.");
            await Task.Delay(150, lifetime.Token);
        }
        string probe = @"window.__fortuneLotteryVerification = null;
Promise.all([import('/math.mjs'), fetch('/api/archive?game=' + document.body.dataset.game).then(r => r.json())])
.then(async ([math, archive]) => {
    const game = document.body.dataset.game;
    const fields = game === 'top'
        ? [Array.from({ length: 12 }, (_, i) => i + 1)]
        : [[11, 12, 21, 24], [6, 7], [1]];
    const coverage = math.coverage(game, [fields]);
    const sample = archive.rows.find(row => row.verified && row.id === (game === 'top' ? 54239 : 20870));
    const samplePayout = sample ? math.evaluate(game, fields, sample).payout : null;
    if (sample && samplePayout !== (game === 'top' ? 100 : 600)) throw new Error('Выплата по контрольному тиражу расходится с архивом.');
    const required = selector => {
        const element = document.querySelector(selector);
        if (!element) throw new Error('Не найден элемент проверки: ' + selector);
        return element;
    };
    const until = async (test, message) => {
        for (let attempt = 0; attempt < 160; attempt++) {
            if (test()) return;
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        throw new Error(message);
    };
    required('#sections a[href=""#help""]').click();
    await until(() => document.querySelector('#sections a[href=""#help""][aria-current=""page""]') &&
        required('#panel').innerText.trim().length > 150, 'Общая справка не отобразилась.');
    required('#sections a[href=""#generator""]').click();
    await until(() => document.querySelector('#generator-form'), 'Генератор не открылся.');
    required('button[data-help=""generator""]').click();
    const dialog = required('#help-dialog');
    await until(() => dialog.open && /генератор/i.test(required('#help-dialog-title').textContent),
        'Подробная справка генератора не отобразилась.');
    dialog.close();
    const setInput = (selector, value) => {
        const input = required(selector);
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    setInput('#generator-form input[name=""include-0""]', '1, 3');
    setInput('#generator-form input[name=""limit""]', '3');
    required('#generator-form button[type=""submit""]').click();
    await until(() => document.querySelector('#generator-results') && document.querySelector('[data-do=""save-generated""]'),
        'Генератор не показал варианты для сохранения.');
    const ticketsKey = 'lottery-calculators/v1/' + game + '/tickets';
    const priorStorage = localStorage.getItem(ticketsKey);
    let generatedSaved;
    try {
        required('[data-do=""save-generated""]').click();
        const previous = JSON.parse(priorStorage || '[]');
        const saved = JSON.parse(localStorage.getItem(ticketsKey) || '[]');
        const previousIds = new Set(previous.map(ticket => ticket.id));
        const added = saved.filter(ticket => !previousIds.has(ticket.id));
        if (!added.length || added.some(ticket => ![1, 3].every(number => ticket.fields[0].includes(number))))
            throw new Error('Сохранённые линии не соответствуют условиям генератора.');
        generatedSaved = added.length;
    } finally {
        if (priorStorage === null) localStorage.removeItem(ticketsKey);
        else localStorage.setItem(ticketsKey, priorStorage);
    }
    required('#sections a[href=""#archive""]').click();
    await until(() => document.querySelector('#panel [data-do=show-draw]'), 'Архив не открылся после проверки генератора.');
    window.__fortuneLotteryVerification = { game, count: archive.rows.length, last: archive.rows.at(-1)?.id,
        probability: coverage.probability, warningCount: archive.warnings.length, samplePayout,
        overviewHelp: true, generatorHelp: true, generatedSaved };
}).catch(error => { window.__fortuneLotteryVerification = { error: error.message }; });";
        await WebViewConfiguration.WithTimeout(core.ExecuteScriptAsync(probe), TimeSpan.FromSeconds(20), lifetime.Token);
        var deadline = DateTime.UtcNow.AddSeconds(35);
        while (DateTime.UtcNow < deadline)
        {
            var value = await WebViewConfiguration.WithTimeout(core.ExecuteScriptAsync(
                "window.__fortuneLotteryVerification && (window.__fortuneLotteryVerification.error || document.querySelector('#panel table')) ? window.__fortuneLotteryVerification : null"),
                TimeSpan.FromSeconds(10), lifetime.Token);
            if (value != "null")
            {
                var results = WebViewConfiguration.CreateSerializer().Deserialize<Dictionary<string, object>>(value);
                if (results.ContainsKey("error")) throw new IOException(Convert.ToString(results["error"]));
                if (!results.ContainsKey("count") || Convert.ToInt32(results["count"]) < 1 ||
                    Convert.ToString(results["game"]) != game ||
                    Math.Abs(Convert.ToDouble(results["probability"]) - (game == "top" ? 0.22034675514 : 0.11490683230)) > 0.0000001)
                    throw new InvalidDataException("Интерфейс и расчёт встроенного калькулятора не подтверждены.");
                return results;
            }
            await Task.Delay(150, lifetime.Token);
        }
        throw new TimeoutException("Встроенный калькулятор не отобразил архив.");
    }

    protected override void OnFormClosing(FormClosingEventArgs args)
    {
        lifetime.Cancel();
        base.OnFormClosing(args);
    }
}
