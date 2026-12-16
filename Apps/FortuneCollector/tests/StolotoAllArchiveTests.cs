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

internal static class StolotoAllArchiveTests
{
    private const int First = 181086;
    private const string Game = "stolotoall";
    private const string Values = "9,8,14,13,1,20,16,21,23,6,17,4";
    private const string Line = "181086|2026-08-05 16:01:00|" + Values;
    private const string Prices = "|150|0,0,3000,600,150";
    private static readonly string Root = Path.Combine(Path.GetTempPath(), "fc-all-" + Guid.NewGuid().ToString("N"));
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 128 * 1024 * 1024 };
    private static readonly CancellationToken None = CancellationToken.None;

    private sealed class Draw
    {
        public int id { get; set; }
        public string date { get; set; }
        public string time { get; set; }
        public int[] numbers { get; set; }
        public decimal? price { get; set; }
        public decimal[] payouts { get; set; }
    }

    private sealed class Snapshot
    {
        public Draw[] draws { get; set; }
        public string warning { get; set; }
        public string updatedAt { get; set; }
        public int added { get; set; }
    }

    private sealed class Website : HttpMessageHandler
    {
        internal readonly List<Uri> Calls = new List<Uri>();
        internal Func<Uri, string> Produce;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
        {
            token.ThrowIfCancellationRequested();
            var uri = request.RequestUri;
            Check(request.Method == HttpMethod.Get && uri.Scheme == "https" && uri.Host == "www.lotonews.ru" &&
                uri.AbsolutePath == "/local/ajax/api/arhive/" && uri.Query.StartsWith("?game=vin&count=50&page=1",
                StringComparison.Ordinal) && request.Headers.Authorization == null, "Unexpected game or credentials");
            Calls.Add(uri);
            if (Produce == null) return Task.FromResult(new HttpResponseMessage(HttpStatusCode.ServiceUnavailable));
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(Produce(uri), Encoding.UTF8, "application/json")
            });
        }
    }

    private static void Check(bool success, string description)
    {
        if (!success) throw new Exception(description);
    }

    private static string DirectoryFor(string test, string seed)
    {
        var path = Path.Combine(Root, test);
        Directory.CreateDirectory(path);
        if (seed != null) File.WriteAllText(Path.Combine(path, "stoloto-all.txt"), seed, new UTF8Encoding(true));
        return path;
    }

    private static string Page(params object[] rows)
    {
        return Json.Serialize(new { requestStatus = "success", draws = rows });
    }

    private static object Result(int id, string numbers = Values, string game = "1224", bool completed = true,
        string status = "COMPLETED", int price = 150, bool winner = false, bool inconsistent = false)
    {
        string when = new DateTime(2026, 8, 5, 18, 1, 0).AddMinutes((id - First) * 15)
            .ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture) + "+0500";
        int[] structured = numbers.Split(',').Select(s => Int32.Parse(s, CultureInfo.InvariantCulture)).ToArray();
        var group = new[] { 4, 2, 1, 5, 3 }.Select(i => new
        {
            number = i,
            participants = i == 1 && !winner ? 0 : 1,
            amount = i == 1 ? 85237574 : i == 2 ? 30000 : i == 3 ? 3000 : i == 4 ? 600 : 150,
            amountCents = i == 1 ? 8523757400L : i == 2 ? 3000000L : i == 3 ? 300000L : i == 4 ? 60000L : 15000L
        }).ToArray();
        return new { number = id, game, date = when, datePublication = when, completed, status,
            winningCombination = structured.Select(n => n.ToString("D2", CultureInfo.InvariantCulture)).ToArray(),
            combination = new { structured = inconsistent ? structured.Reverse().ToArray() : structured },
            ticketPrice = price, superPrize = 90000000, totalPrizeFund = 123456789, winCategories = group };
    }

    private static async Task<Snapshot> Read(StolotoTop3Archive provider, bool refresh = false)
    {
        var response = await provider.HandleAsync(refresh ? "POST" : "GET", refresh ? "/api/refresh" : "/api/archive",
            Game, refresh ? "{}" : "", None);
        Check(response.StatusCode == 200 && !response.Json.Contains("\"digits\"") && !response.Json.Contains("\"ticket\""),
            "Incorrect response shape, status " + response.StatusCode);
        return Json.Deserialize<Snapshot>(response.Json);
    }

    private static async Task LocalAndIsolation()
    {
        string path = DirectoryFor("mixed", Line + "\n" + Line + "\n" +
            "181085|2026-08-05 15:46:00|" + Values + "\n" +
            "181087|2026-08-05 16:16:00|" + Values + Prices + "\n" +
            "181088|2026-08-05 16:31:00|" + Values.Replace("9,8", "9,9") + "\n" +
            "181089|2026-08-05 16:46:00|" + Values.Replace("20", "25") + "\n" +
            "181090|2026-08-05 17:01:00|" + Values + ",7\n" +
            "181091|2026-08-05 17:16:00|012|009123456\n" +
            "181092|2026-08-05 17:31:00|" + Values + "|-110|0,0,2200,440,110\n" +
            "181093|2026-08-05 17:46:00|" + Values + "|110|1,2,3,4\n" +
            "181094|2026-08-05 18:01:00|" + Values + "|110|0,0,10.123,440,110\n" +
            "181095|2026-08-05 18:16:00|" + Values.Replace("9,8", "0,8") + "\n");
        File.WriteAllText(Path.Combine(path, "stoloto-top3.txt"), "267756|2026-09-08 13:25:30|181|411655635\n");
        var site = new Website();
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        using (var top = new StolotoTop3Archive(path, path))
        {
            var result = await Read(app);
            Check(result.draws.Length == 2 && result.draws[0].id == First && result.draws[1].id == First + 1 &&
                String.Join(",", result.draws[0].numbers) == Values && result.draws[0].price == null &&
                result.draws[0].payouts == null && result.draws[1].price == 150 &&
                result.draws[1].payouts.SequenceEqual(new decimal[] { 0, 0, 3000, 600, 150 }), "Seed validation");
            Check(result.warning != null && site.Calls.Count == 0, "Offline read");
            Check((await app.HandleAsync("GET", "/api/archive", "stoloto3", "", None)).StatusCode == 400 &&
                (await top.HandleAsync("GET", "/api/archive", Game, "", None)).StatusCode == 400, "Cross-game routing");
            var snapshot = await top.HandleAsync("GET", "/api/archive", "stoloto3", "", None);
            Check(snapshot.Json.Contains("\"digits\":\"181\"") && !snapshot.Json.Contains("\"numbers\""), "Top-3 regression");
        }
    }

    private static async Task ResultsAndPrizes()
    {
        string path = DirectoryFor("published", Line + "\n");
        string cache = Path.Combine(path, "stoloto-all-cache.txt");
        var site = new Website { Produce = u => Page(Result(First + 3, completed: false), Result(First + 2, status: "PLAYING"),
            Result(First + 1, game: "vin", winner: true, price: 500), Result(First)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.added == 1 && result.draws.Length == 2 && result.updatedAt != null &&
                result.draws[0].time == "16:01:00" && String.Join(",", result.draws[1].numbers) == Values, "Order and time");
            Check(result.draws[0].price == 150 && result.draws[0].payouts[0] == 0 &&
                result.draws[0].payouts[1] == 30000 && result.draws[1].price == 500 &&
                result.draws[1].payouts[0] == 85237574m && result.draws[1].payouts[4] == 150, "Actual per-winner payout");
            Check(site.Calls.Count == 1 && File.Exists(cache) && !File.Exists(Path.Combine(path, "stoloto-top3-cache.txt")),
                "Separate cache and one request for continuous history");
            var unchanged = await app.RefreshLiveAsync(Game, None);
            Check(!unchanged.Changed && unchanged.Succeeded && !unchanged.RequireRetry && unchanged.NewCount == 0,
                "Same result duplicated");
            var good = File.ReadAllBytes(cache);
            foreach (var bad in new[] { Result(First + 2, game: "top3"), Result(First + 2, numbers: "1,2,3"),
                Result(First + 2, numbers: Values.Replace("9,8", "9,9")), Result(First + 2, inconsistent: true),
                Result(First + 2, numbers: Values.Replace("20", "25")), Result(First - 1) })
            {
                site.Produce = u => Page(bad);
                var ignored = await app.RefreshLiveAsync(Game, None);
                Check(!ignored.Succeeded && good.SequenceEqual(File.ReadAllBytes(cache)), "Bad response replaced valid cache");
            }
            site.Produce = u => Page(Result(First + 1, numbers: Values.Replace("9,8", "8,9")));
            var conflict = await Read(app, true);
            Check(conflict.warning != null && String.Join(",", conflict.draws[1].numbers) == Values,
                "Conflicting order silently changed");
        }
        using (var app = new StolotoTop3Archive(path, path, new Website(), Game))
        {
            var offline = await Read(app, true);
            Check(offline.warning != null && offline.draws.Length == 2 && offline.draws[1].payouts[0] == 85237574m,
                "Offline cache lost prize data");
        }
    }

    private static async Task LimitedHistory()
    {
        string path = DirectoryFor("short", "182086|2026-08-16 02:01:00|" + Values + "\n");
        var site = new Website { Produce = u => u.Query.Contains("&to=182088") ?
            Page(Result(182088), Result(182087)) : Page(Result(182089)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && !result.RequireRetry && result.Count == 4 && site.Calls.Count == 2 &&
                site.Calls[1].Query.EndsWith("&from=182086&to=182088", StringComparison.Ordinal), "Seed lower bound");
            site.Calls.Clear();
            site.Produce = u => u.Query.Contains("&to=") ? Page() : Page(Result(185086));
            result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.RequireRetry && result.NewCount == 1 && site.Calls.Count == 4,
                "Backfill should be bounded");
        }
        path = DirectoryFor("empty", null);
        site = new Website { Produce = u => Page(Result(185086), Result(185085)) };
        using (var app = new StolotoTop3Archive(path, null, site, Game))
        {
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && !result.RequireRetry && result.Count == 2 && site.Calls.Count == 1,
                "Missing seed should not trigger thousands of lookups");
        }
    }

    private static async Task Live(string seedDirectory)
    {
        var source = File.ReadAllLines(Path.Combine(seedDirectory, "stoloto-all.txt"));
        Check(source.Length > 50, "Expected real seed for online test");
        var path = DirectoryFor("live", String.Join("\n", source.Take(source.Length - 1)) + "\n");
        using (var app = new StolotoTop3Archive(path, path, Game))
        {
            var before = await Read(app);
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.NewCount >= 1 && result.Count >= source.Length, "Live update: " + result.Message);
            var after = await Read(app);
            var fields = source.Last().Split('|');
            Draw restored = after.draws.Single(d => d.id.ToString(CultureInfo.InvariantCulture) == fields[0]);
            Check(before.draws.Length == source.Length - 1 && after.draws.Length == result.Count &&
                restored.date + " " + restored.time == fields[1] && String.Join(",", restored.numbers) == fields[2] &&
                restored.price.Value.ToString(CultureInfo.InvariantCulture) == fields[3] &&
                String.Join(",", restored.payouts.Select(p => p.ToString(CultureInfo.InvariantCulture))) == fields[4],
                "Live data differed from independently saved seed");
            Console.WriteLine("Live check: {0} seed + {1} restored from operator, latest #{2}, MSK {3} {4}, {5}",
                before.draws.Length, result.NewCount, result.Latest, after.draws.Last().date, after.draws.Last().time,
                after.warning ?? "OK");
        }
    }

    private static async Task Run(string[] args)
    {
        await LocalAndIsolation();
        await ResultsAndPrizes();
        await LimitedHistory();
        Console.WriteLine("All-or-nothing offline tests passed.");
        if (args.Length != 0) await Live(args[0]);
    }

    public static void Main(string[] args)
    {
        try { Run(args).GetAwaiter().GetResult(); }
        finally { if (Directory.Exists(Root)) Directory.Delete(Root, true); }
    }
}
