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

internal static class StolotoSevenArchiveTests
{
    private const int First = 9763;
    private const string Game = "stolotoseven";
    private const string Values = "1,33,17,49,32,31,45";
    private const string Line = "9763|2019-10-21 22:30:00|" + Values + "||";
    private static readonly string Root = Path.Combine(Path.GetTempPath(), "fc-seven-" + Guid.NewGuid().ToString("N"));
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
                uri.AbsolutePath == "/local/ajax/api/arhive/" && uri.Query.StartsWith("?game=7x49&count=50&page=1",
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
        if (seed != null) File.WriteAllText(Path.Combine(path, "stoloto-7x49new.txt"), seed, new UTF8Encoding(true));
        return path;
    }

    private static string Page(params object[] rows)
    {
        return Json.Serialize(new { requestStatus = "success", draws = rows });
    }

    // Synthetic rows for offline tests. Pairing 1/33 and 17/49 detects 32-bit mask aliasing.
    private static object Result(int id, string numbers = Values, string game = "7x49", bool completed = true,
        string status = "COMPLETED", int price = 40, int categories = 6, bool winner = false, string fault = "")
    {
        string when = new DateTime(2019, 10, 22, 0, 30, 0).AddHours((id - First) * 3)
            .ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture) + "+0500";
        int[] values = numbers.Split(',').Select(s => Int32.Parse(s, CultureInfo.InvariantCulture)).ToArray();
        int[] prizes = { 0, 85237574, 30000, 2400, 280, 120, 40, 10 };
        var groups = Enumerable.Range(1, categories).Reverse().Select(i => new
        {
            number = fault == "duplicate" && i == 2 ? 1 : i,
            title = new { ru = fault == "label" && i == 3 ? "6 из 7" : (8 - i).ToString() + " из 7" },
            participants = i == 1 && !winner ? 0 : 1,
            amount = prizes[i],
            amountCents = fault == "cents" && i == 3 ? 5L : prizes[i] * 100L
        }).ToArray();
        return new { number = fault == "padded" ? (object)id.ToString("D7", CultureInfo.InvariantCulture) : id,
            game, date = when, completed, status,
            datePublication = fault == "future" ? "2999-01-01T00:00:00+0300" : when,
            winningCombination = values.Select(n => n.ToString("D2", CultureInfo.InvariantCulture)).ToArray(),
            combination = new { structured = fault == "absent" ? null :
                fault == "inconsistent" ? values.Reverse().ToArray() : values },
            ticketPrice = price, superPrize = 90000000, totalPrizeFund = 123456789, winCategories = groups };
    }

    private static async Task<Snapshot> Read(StolotoTop3Archive provider, bool refresh = false)
    {
        var response = await provider.HandleAsync(refresh ? "POST" : "GET", refresh ? "/api/refresh" : "/api/archive",
            Game, refresh ? "{}" : "", None);
        Check(response.StatusCode == 200 && !response.Json.Contains("\"digits\"") && !response.Json.Contains("\"second\"")
            && !response.Json.Contains("\"bonus\""), "Incorrect response shape, status " + response.StatusCode);
        return Json.Deserialize<Snapshot>(response.Json);
    }

    private static async Task LocalAndIsolation()
    {
        string path = DirectoryFor("mixed", Line + "\n" + Line + "\n" +
            "9762|2019-10-21 22:30:00|" + Values + "||\n" +
            "009764|2019-10-22 10:30:00|01,33,17,49,32,31,45|50|0,0,2620,301,87,50\n" +
            "9765|2019-10-22 22:30:00|" + Values + "|40|0,0,2400,280,120\n" +
            "9766|2019-10-20 23:00:00|" + Values + "||\n");
        string[] invalid = {
            "1,2,3,4,5,45,6,7||", "1,2,3,4,5,6||", "1,2,3,4,5,49,49||", "1,2,3,4,5,6,50||", "0,1,2,3,4,5,6||",
            Values + "|1|100|0,0,2400,280,120", Values + "|-40|0,0,2400,280,120", Values + "|40|0,0,10.123,440,120",
            Values + "|40|1,2,3,4", Values + "|40|1,2,3,4,5,6,7", Values + "|40", "012|009123456"
        };
        File.AppendAllLines(Path.Combine(path, "stoloto-7x49new.txt"), invalid.Select((data, i) =>
            (First + 4 + i).ToString(CultureInfo.InvariantCulture) + "|2019-10-23 23:00:00|" + data));
        File.WriteAllText(Path.Combine(path, "stoloto-6x45.txt"), "4769|2019-11-20 11:00:00|12,22,7,20,21,2|100|0,309384,2179,278,100\n");
        var site = new Website();
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        using (var other = new StolotoTop3Archive(path, path, "stolotosix"))
        {
            var result = await Read(app);
            Check(result.draws.Length == 3 && result.draws[0].id == First && result.draws[1].id == First + 1 &&
                String.Join(",", result.draws[1].numbers) == Values && result.draws[0].price == null &&
                result.draws[0].payouts == null && result.draws[1].price == 50 &&
                result.draws[1].payouts.SequenceEqual(new decimal[] { 0, 0, 2620, 301, 87, 50 }) &&
                result.draws[2].payouts.SequenceEqual(new decimal[] { 0, 0, 2400, 280, 120 }), "Seed validation");
            Check(result.warning != null && site.Calls.Count == 0, "Offline read");
            foreach (var otherGame in new[] { "stolotosix", "stolotofour", "stolotomini", "stolotoall", "stolotopro" })
                Check((await app.HandleAsync("GET", "/api/archive", otherGame, "", None)).StatusCode == 400, "Cross-game routing");
            var snapshot = await other.HandleAsync("GET", "/api/archive", "stolotosix", "", None);
            Check(snapshot.Json.Contains("\"id\":4769") && !snapshot.Json.Contains("\"id\":9763"), "6/45 seed mixed with 7/49");
        }
    }

    private static async Task ResultsAndPrizes()
    {
        string path = DirectoryFor("published", Line + "\n");
        string cache = Path.Combine(path, "stoloto-7x49new-cache.txt");
        var site = new Website { Produce = u => Page(Result(First + 4, fault: "future"), Result(First + 3, completed: false),
            Result(First + 2, status: "PLAYING"), Result(First + 1, categories: 5, winner: true, fault: "padded"), Result(First)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.added == 1 && result.draws.Length == 2 && result.updatedAt != null &&
                result.draws[0].time == "22:30:00" && String.Join(",", result.draws[1].numbers) == Values, "Order and time");
            Check(result.draws[0].price == 40 && result.draws[0].payouts.SequenceEqual(new decimal[] {0,30000,2400,280,120,40})
                && result.draws[1].payouts.SequenceEqual(new decimal[] {85237574,30000,2400,280,120}),
                "Actual per-winner payout and variable category count");
            Check(site.Calls.Count == 1 && File.Exists(cache) && Directory.GetFiles(path, "*-cache.txt").Length == 1,
                "Separate cache and one request");
            var unchanged = await app.RefreshLiveAsync(Game, None);
            Check(!unchanged.Changed && unchanged.Succeeded && !unchanged.RequireRetry && unchanged.NewCount == 0,
                "Same result duplicated");
            var good = File.ReadAllBytes(cache);
            foreach (var bad in new[] { Result(First + 2, game: "6x45"), Result(First + 2, game: "4x20"),
                Result(First + 2, game: "4x20mini"), Result(First + 2, numbers: "1,2,3,4,5,6"),
                Result(First + 2, numbers: "1,2,3,4,5,6,7,8"), Result(First + 2, numbers: "1,2,3,4,5,49,49"),
                Result(First + 2, fault: "inconsistent"), Result(First + 2, fault: "absent"),
                Result(First + 2, numbers: "1,2,3,4,5,6,50"), Result(First - 1) })
            {
                site.Produce = u => Page(bad);
                var ignored = await app.RefreshLiveAsync(Game, None);
                Check(!ignored.Succeeded && good.SequenceEqual(File.ReadAllBytes(cache)), "Bad response replaced valid cache");
            }
            site.Produce = u => Page(Result(First + 1, categories: 6), Result(First, categories: 5));
            var conflict = await Read(app, true);
            Check(conflict.warning != null && conflict.draws[0].payouts.Length == 6 && conflict.draws[1].payouts.Length == 5,
                "Conflicting category count silently changed");
        }
        using (var app = new StolotoTop3Archive(path, path, new Website(), Game))
        {
            var offline = await Read(app, true);
            Check(offline.warning != null && offline.draws.Length == 2 && offline.draws[1].payouts.Length == 5 &&
                offline.draws[1].payouts[0] == 85237574m, "Offline cache lost prize data");
        }
    }

    private static async Task IncompletePrizes()
    {
        string path = DirectoryFor("incomplete", Line + "\n");
        var site = new Website { Produce = u => Page(Result(First, categories: 0), Result(First + 1, categories: 4),
            Result(First + 2, fault: "duplicate"), Result(First + 3, fault: "label"), Result(First + 4, fault: "cents"),
            Result(First + 5, price: -1), Result(First + 6, categories: 7)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.draws.Length == 7 && result.draws.Take(4).All(d => d.payouts == null && d.price == 40) &&
                result.draws[4].payouts[2] == 0 && result.draws[4].payouts[3] == 280 && result.draws[5].price == null &&
                result.draws[6].payouts == null, "Unknown group or unsafe payout used");
            site.Produce = u => Page(Result(First + 6, categories: 5), Result(First + 5), Result(First + 4), Result(First + 1));
            result = await Read(app, true);
            Check(result.added == 0 && result.draws[1].payouts[2] == 2400 && result.draws[4].payouts[2] == 2400 &&
                result.draws[5].price == 40 && result.draws[6].payouts.Length == 5, "Price or payout enrichment");
        }
    }

    private static async Task Backfill()
    {
        string path = DirectoryFor("short", "24174|2026-10-11 19:00:00|16,21,30,49,39,4,44|40|0,0,2400,280,120,40\n");
        var site = new Website { Produce = u => u.Query.Contains("&to=") ?
            Page(Result(24176), Result(24175, game: "6x45")) : Page(Result(24177)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.RequireRetry && result.Count == 2 && site.Calls.Count == 2 &&
                site.Calls[1].Query.EndsWith("&from=24174&to=24176", StringComparison.Ordinal), "Invalid game in range");
            site.Produce = u => u.Query.Contains("&to=") ? Page(Result(24176, categories: 5), Result(24175)) : Page(Result(24177));
            result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && !result.RequireRetry && result.Count == 4 && result.NewCount == 2,
                "Retry did not repair the 24175/24176 transition");
            site.Calls.Clear();
            site.Produce = u => u.Query.Contains("&to=") ? Page() : Page(Result(24500));
            result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.RequireRetry && result.NewCount == 1 && site.Calls.Count == 4, "Bounded backfill");
        }
    }

    private static async Task HistoricalPlaceholder()
    {
        const string known = "15154|2022-11-01 13:30:00|6,4,36,34,14,17,1|50|0,0,3000,350,100,50\n";
        foreach (bool withSeed in new[] { true, false })
        {
            string path = DirectoryFor(withSeed ? "confirmed" : "missing",
                "15151|2022-10-31 13:30:00|" + Values + "||\n" + (withSeed ? known : ""));
            var site = new Website { Produce = u => u.Query.Contains("&to=")
                ? Page(Result(15155), Result(15154, numbers: "0,0,0,0,0,0,0", fault: "absent"), Result(15153), Result(15152))
                : Page(Result(15156)) };
            using (var app = new StolotoTop3Archive(path, path, site, Game))
            {
                var result = await app.RefreshLiveAsync(Game, None);
                var data = await Read(app);
                Check(result.Succeeded && !result.RequireRetry && result.NewCount == 4 &&
                    data.draws.Any(d => d.id == 15152) && data.draws.Any(d => d.id == 15155),
                    "Placeholder prevented loading neighbouring draws");
                var row = data.draws.SingleOrDefault(d => d.id == 15154);
                Check(withSeed ? row != null && String.Join(",", row.numbers) == "6,4,36,34,14,17,1" :
                    row == null && data.warning != null && data.warning.Contains("15154"), "Placeholder replaced a draw or invented one");
                result = await app.RefreshLiveAsync(Game, None);
                Check(result.Succeeded && result.NewCount == 0 && site.Calls.Count == 3, "Repeated request for placeholder");
                site.Produce = u => Page(Result(15157, numbers: "0,0,0,0,0,0,0", fault: "absent"));
                result = await app.RefreshLiveAsync(Game, None);
                Check(!result.Succeeded, "A different invalid draw was accepted");
            }
        }
    }

    private static async Task Live(string seedDirectory)
    {
        var seed = Path.Combine(seedDirectory, "stoloto-7x49new.txt");
        if (!File.Exists(seed)) seed = Path.Combine(seedDirectory, "seven.txt");
        if (!File.Exists(seed)) seed = Path.Combine(seedDirectory, "archive.txt");
        var source = File.ReadAllLines(seed);
        Check(source.Length > 50, "Expected real seed for online test");
        var expected = source.ToDictionary(line => Int32.Parse(line.Split('|')[0], CultureInfo.InvariantCulture));
        var remove = new[] { First + 1, 15153, 15155, 24174, 24175, 24176, 24177, expected.Keys.Max() }
            .Where(i => i > expected.Keys.Min() && expected.ContainsKey(i)).Distinct().ToArray();
        var remaining = source.Where(line => !remove.Contains(Int32.Parse(line.Split('|')[0], CultureInfo.InvariantCulture)));
        var path = DirectoryFor("live", String.Join("\n", remaining) + "\n");
        using (var app = new StolotoTop3Archive(path, path, Game))
        {
            var before = await Read(app);
            Check(before.draws.Length == source.Length - remove.Length && before.draws.All(d => d.numbers.Distinct().Count() == 7 &&
                d.numbers.All(n => n >= 1 && n <= 49) && (d.payouts == null || d.payouts.Length == 5 || d.payouts.Length == 6)), "Live seed was not read correctly");
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.NewCount >= remove.Length && result.Count >= source.Length,
                "Live update: " + result.Message);
            var after = await Read(app);
            Check(after.draws.Length == result.Count, "Invalid refreshed row count");
            foreach (int id in remove)
            {
                var fields = expected[id].Split('|');
                Draw restored = after.draws.Single(d => d.id == id);
                string payouts = restored.payouts == null ? "" :
                    String.Join(",", restored.payouts.Select(p => p.ToString(CultureInfo.InvariantCulture)));
                Check(restored.date + " " + restored.time == fields[1] && String.Join(",", restored.numbers) == fields[2] &&
                    restored.price.Value.ToString(CultureInfo.InvariantCulture) == fields[3] && payouts == fields[4],
                    "Live data differed from independently saved seed at #" + id);
            }
            Console.WriteLine("Live check: {0} seed + {1} restored from operator, latest #{2}, MSK {3} {4}, {5}",
                before.draws.Length, result.NewCount, result.Latest, after.draws.Last().date, after.draws.Last().time,
                after.warning ?? "OK");
            Console.WriteLine("Verified restored draws: " + String.Join(", ", remove));
        }
    }

    private static async Task Run(string[] args)
    {
        await LocalAndIsolation();
        await ResultsAndPrizes();
        await IncompletePrizes();
        await Backfill();
        await HistoricalPlaceholder();
        Console.WriteLine("Sportloto 7/49 offline tests passed.");
        if (args.Length != 0) await Live(args[0]);
    }

    public static void Main(string[] args)
    {
        try { Run(args).GetAwaiter().GetResult(); }
        finally { if (Directory.Exists(Root)) Directory.Delete(Root, true); }
    }
}
