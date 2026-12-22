using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal static class StolotoTop3ArchiveTests
{
    private const int First = 267756;
    private const string Game = "stoloto3";
    private const string Source = "267756|2026-09-08 13:25:30|181|411655635\n";
    private static readonly CancellationToken None = CancellationToken.None;
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 32 * 1024 * 1024 };
    private static readonly string Root = Path.Combine(Path.GetTempPath(), "fc-top3-" + Guid.NewGuid().ToString("N"));

    private static void Check(bool success, string message)
    {
        if (!success) throw new Exception(message);
    }

    private sealed class Entry
    {
        public int id { get; set; }
        public string date { get; set; }
        public string time { get; set; }
        public string digits { get; set; }
        public string ticket { get; set; }
    }

    private sealed class Payload
    {
        public Entry[] draws { get; set; }
        public string updatedAt { get; set; }
        public int added { get; set; }
        public bool? verified { get; set; }
        public string nextDrawAt { get; set; }
        public string warning { get; set; }
        public string error { get; set; }
    }

    private sealed class Website : HttpMessageHandler
    {
        internal readonly List<Uri> Calls = new List<Uri>();
        internal readonly TaskCompletionSource<bool> Entered = new TaskCompletionSource<bool>();
        internal readonly TaskCompletionSource<bool> Hold = new TaskCompletionSource<bool>();
        internal bool Pause, Offline;
        internal Func<Uri, string> Produce;

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
        {
            var uri = request.RequestUri;
            Check(request.Method == HttpMethod.Get && uri.Scheme == "https" && uri.Host == "www.lotonews.ru" &&
                uri.AbsolutePath == "/local/ajax/api/arhive/" && uri.Query.StartsWith("?game=top-3&count=50&page=1",
                StringComparison.Ordinal) && request.Headers.Authorization == null, "Wrong source or game");
            Calls.Add(uri);
            Entered.TrySetResult(true);
            if (Pause)
            {
                await Task.WhenAny(Hold.Task, Task.Delay(Timeout.Infinite, token));
                token.ThrowIfCancellationRequested();
            }
            if (Offline) return new HttpResponseMessage(HttpStatusCode.ServiceUnavailable);
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(Produce(uri), Encoding.UTF8, "application/json")
            };
        }
    }

    private static object Draw(int id, string digits, string status = "COMPLETED", string game = "top3",
        string date = null, bool completed = true, string published = null)
    {
        date = date ?? new DateTime(2026, 9, 8, 13, 25, 30).AddMinutes((id - First) * 30)
            .ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture) + "+0300";
        return new { number = id, game, date, completed, status, datePublication = published ?? date,
            winningCombination = digits.Select(c => c.ToString()).ToArray() };
    }

    private static string Page(params object[] rows)
    {
        return Json.Serialize(new { requestStatus = "success", draws = rows });
    }

    private static string Prepare(string name, string seed)
    {
        string path = Path.Combine(Root, name);
        Directory.CreateDirectory(path);
        if (seed != null) File.WriteAllText(Path.Combine(path, "stoloto-top3.txt"), seed, new UTF8Encoding(true));
        return path;
    }

    private static async Task<Payload> Read(StolotoTop3Archive archive, bool refresh = false, int status = 200)
    {
        var response = await archive.HandleAsync(refresh ? "POST" : "GET", refresh ? "/api/refresh" : "/api/archive",
            Game, refresh ? "{}" : "", None);
        Check(response.StatusCode == status, "Unexpected HTTP response: " + response.StatusCode);
        var payload = Json.Deserialize<Payload>(response.Json);
        if (refresh)
            Check(payload.verified.HasValue && (status == 200 || payload.verified == false), "Missing or unsafe POST verification");
        else
            Check(payload.verified != true, "A cached GET must never attest to archive freshness");
        return payload;
    }

    private static async Task Local()
    {
        var path = Prepare("input", "267757|2026-09-08 14:25:30|012\n" + Source + Source +
            "267755|2026-09-08 11:40:00|912|750653790\n" +
            "267758|2026-05-01 08:55:30|987|123456789\n" +
            "267758|2099-12-01 08:55:30|142|123456789\n" +
            "267758|2026-11-31 13:25:30|123|123456789\n" +
            "267758|2026-09-08 13:25:30|12|000000001\n" +
            "267758|2026-09-08 13:25:30|１２３|000000001\n" +
            "267758|2026-09-08 13:25:30|011|00000001A\n" +
            "267758|2026-09-08 13:25:30|001|123456789|extra\n" +
            "267758|2026-09-08 14:55:30|001|\n");
        var site = new Website { Offline = true };
        using (var app = new StolotoTop3Archive(path, path, site))
        {
            var saved = await Read(app);
            Check(saved.draws.Length == 3 && saved.draws[0].id == First && saved.draws[1].digits == "012" &&
                saved.draws[1].ticket == null && saved.draws[2].digits == "001", "Validation or ascending order");
            Check(site.Calls.Count == 0 && saved.warning != null && saved.updatedAt == null, "GET must work offline");
            Check((await app.HandleAsync("GET", "/api/archive", "top", "", None)).StatusCode == 400, "Wrong game");
            Check((await app.HandleAsync("POST", "/api/archive", Game, "", None)).StatusCode == 405, "Wrong method");
            Check((await app.HandleAsync("GET", "/api/refresh", Game, "", None)).StatusCode == 405, "GET refresh");
            Check((await app.HandleAsync("POST", "/api/settlements", Game, "", None)).StatusCode == 404, "Wrong path");
        }
        var missing = Prepare("missing", null);
        using (var app = new StolotoTop3Archive(missing, null, new Website { Offline = true }))
        {
            Check((await Read(app, false, 503)).error != null, "Empty archive");
            Check((await Read(app, true, 503)).error != null, "Empty offline archive");
        }
    }

    private static async Task Update()
    {
        var path = Prepare("online", Source + "267757|2026-09-08 13:55:30|002\n");
        var cache = Path.Combine(path, "stoloto-top3-cache.txt");
        var site = new Website { Produce = u => Page(
            Draw(267761, "999777222333", "PLAYING", completed: false),
            Draw(267760, "999777222333", completed: false),
            Draw(267759, "999777222333", published: "2099-09-08T11:25:30+0300"),
            Draw(267758, "000012345678", game: "top-3", date: "2026-09-08T16:25:30+0500"),
            Draw(267757, "002000001234"), Draw(267756, "181411655635")) };
        using (var app = new StolotoTop3Archive(path, path, site))
        {
            var fresh = await Read(app, true);
            Check(fresh.draws.Length == 3 && fresh.added == 1 && fresh.draws[1].ticket == "000001234", "Merge");
            Check(fresh.verified == true && fresh.nextDrawAt == "2026-09-08T11:55:30.0000000Z",
                "Missing start time for a draw awaiting publication");
            Check(fresh.draws[2].digits == "000" && fresh.draws[2].ticket == "012345678" &&
                fresh.draws[2].time == "14:25:30" && fresh.draws[2].date == "2026-09-08", "Moscow time or digits");
            Check(fresh.updatedAt.EndsWith("Z", StringComparison.Ordinal) && File.Exists(cache), "Saved check timestamp");
            var unchanged = await app.RefreshLiveAsync(Game, None);
            Check(unchanged.Succeeded && !unchanged.Changed && unchanged.NewCount == 0 && unchanged.Latest == 267758 &&
                unchanged.Count == 3 && unchanged.WebsiteLatest == 267758 && !unchanged.RequireRetry, "Idempotent check");
            site.Produce = u => Page(Draw(267758, "000012345678"));
            var checkedAgain = await Read(app, true);
            Check(checkedAgain.verified == true && checkedAgain.added == 0 && checkedAgain.nextDrawAt == null,
                "Current archive was not verified or stale schedule reused");
            Check((await Read(app)).verified == null, "Verification leaked into GET");
            var bytes = File.ReadAllBytes(cache);
            site.Offline = true;
            var failure = await Read(app, true);
            Check(failure.verified == false && failure.updatedAt == checkedAgain.updatedAt, "Offline POST reused cached confirmation");
            Check(failure.added == 0 && failure.warning != null && failure.draws.Length == 3 &&
                bytes.SequenceEqual(File.ReadAllBytes(cache)), "Offline retry changed saved data");
            site.Offline = false;
            foreach (var bad in new[] { "bad json", "{}", Page(), Page(Draw(267757, "002000001234")),
                Page(Draw(267759, "111", game: "other")), Page(Draw(267759, "1x9")),
                Page(Draw(267759, "000", status: "PLAYING")), Page(Draw(267759, "0123456789")),
                Page(Draw(267759, "333", date: "2026-09-08T15:00:00")),
                Page(Draw(267759, "333", date: "2099-09-08T11:25:30+0300")) })
            {
                site.Produce = u => bad;
                var ignored = await app.RefreshLiveAsync(Game, None);
                Check(!ignored.Succeeded && ignored.RequireRetry && bytes.SequenceEqual(File.ReadAllBytes(cache)),
                    "Unsafe data accepted: " + bad);
            }
            site.Produce = u => Page(Draw(267758, "999111222333"));
            var conflict = await Read(app, true);
            Check(conflict.verified == false && conflict.warning != null && conflict.draws[2].digits == "000",
                "Conflicting saved result overwritten or marked verified");
            var before = File.ReadAllBytes(cache);
            using (var locked = File.Open(cache, FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                site.Produce = u => Page(Draw(267759, "333111222333"));
                var denied = await app.RefreshLiveAsync(Game, None);
                Check(!denied.Succeeded && !denied.Changed && denied.NewCount == 0, "Failed write reported success");
            }
            Check(before.SequenceEqual(File.ReadAllBytes(cache)) && Directory.GetFiles(path, "*.tmp").Length == 0,
                "Failed replacement damaged the offline cache");
        }
        using (var app = new StolotoTop3Archive(path, path, new Website { Offline = true }))
        {
            var restored = await Read(app);
            Check(restored.draws.Length == 3 && restored.draws[2].ticket == "012345678" &&
                restored.draws[1].ticket == "000001234", "Offline restart");
        }
    }

    private static async Task ConcurrentRefresh()
    {
        var path = Prepare("parallel", Source);
        var site = new Website { Pause = true, Produce = u => Page(Draw(267757, "321000000111")) };
        using (var app = new StolotoTop3Archive(path, path, site))
        using (var second = new StolotoTop3Archive(path, path, new Website { Offline = true }))
        {
            var refresh = app.RefreshLiveAsync(Game, None);
            await site.Entered.Task;
            Check((await Read(app)).draws.Length == 1, "GET should not wait for the writer");
            Check((await Read(app, true, 409)).error != null, "Overlapping POST");
            Check((await second.RefreshLiveAsync(Game, None)).Busy, "Parallel instances should not overwrite one another");
            site.Hold.SetResult(true);
            Check((await refresh).NewCount == 1 && (await Read(second)).draws.Length == 2, "Published atomic snapshot");
        }
        var slow = new Website { Pause = true };
        using (var app = new StolotoTop3Archive(path, path, slow))
        using (var cancel = new CancellationTokenSource())
        {
            var refresh = app.RefreshLiveAsync(Game, cancel.Token);
            await slow.Entered.Task;
            cancel.Cancel();
            try { await refresh; throw new Exception("Cancellation ignored"); }
            catch (OperationCanceledException) { }
            slow.Pause = false;
            slow.Produce = u => Page(Draw(267758, "222000001111"));
            Check((await app.RefreshLiveAsync(Game, None)).NewCount == 1, "Writer lock left after cancellation");
        }
    }

    private static async Task Gaps()
    {
        var path = Prepare("gaps", Source);
        var site = new Website { Produce = u => u.Query.Contains("&to=267758")
            ? Page(Draw(267758, "889"), Draw(267757, "018")) : Page(Draw(267759, "123")) };
        using (var app = new StolotoTop3Archive(path, path, site))
        {
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.Latest == 267759 && result.NewCount == 3 && !result.RequireRetry &&
                site.Calls.Count == 2 && (await Read(app)).draws.Select(x => x.id).SequenceEqual(Enumerable.Range(First, 4)),
                "Range backfill and ascending order");
        }
    }

    private static async Task Verification()
    {
        var path = Prepare("pending", Source);
        var site = new Website { Produce = u => u.Query.Contains("&to=") ? Page() : Page(Draw(267758, "089")) };
        using (var app = new StolotoTop3Archive(path, path, site))
        {
            var partial = await Read(app, true);
            Check(partial.verified == false && partial.updatedAt != null && partial.warning != null &&
                partial.added == 1 && partial.draws.Last().id == 267758, "Pending gap falsely confirmed");
            site.Produce = u => u.Query.Contains("&to=") ? Page(Draw(267757, "018")) : Page(Draw(267758, "089"));
            var repaired = await Read(app, true);
            Check(repaired.verified == true && repaired.added == 1 && repaired.draws.Length == 3, "Completed backfill not verified");
            site.Produce = u => Page(Draw(267759, "000", "PLAYING", completed: false), Draw(267758, "089"));
            var playing = await Read(app, true);
            Check(playing.verified == true && playing.nextDrawAt == "2026-09-08T11:55:30.0000000Z" &&
                playing.draws.Last().id == 267758, "Playing draw missing or mistaken for a result");
            site.Produce = u => Page(Draw(267757, "018"));
            Check((await Read(app, true)).verified == false, "Older result accepted after successful refresh");
        }
    }

    private static async Task Live(string seedDirectory)
    {
        var path = Prepare("live", null);
        using (var provider = new StolotoTop3Archive(path, seedDirectory))
        {
            var baseline = await Read(provider);
            var result = await provider.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.WebsiteLatest >= baseline.draws.Last().id,
                "Live source verification failed: " + result.Message);
            var online = await Read(provider);
            Check(online.draws.Length == baseline.draws.Length + result.NewCount, "Live snapshot count");
            Console.WriteLine("Live check: {0} seed + {1} new, latest #{2}, MSK {3} {4} {5}|{6}, {7}",
                baseline.draws.Length, result.NewCount, result.Latest, online.draws.Last().date, online.draws.Last().time,
                online.draws.Last().digits, online.draws.Last().ticket, online.warning ?? "OK");
        }
    }

    private static async Task Run(string[] args)
    {
        await Local();
        await Update();
        await ConcurrentRefresh();
        await Gaps();
        await Verification();
        Console.WriteLine("Top-3 offline tests passed.");
        if (args.Length != 0) await Live(args[0]);
    }

    public static void Main(string[] args)
    {
        try { Run(args).GetAwaiter().GetResult(); }
        finally { if (Directory.Exists(Root)) Directory.Delete(Root, true); }
    }
}
