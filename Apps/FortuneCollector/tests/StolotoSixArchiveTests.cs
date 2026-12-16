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

internal static class StolotoSixArchiveTests
{
    private const int First = 4769;
    private const string Game = "stolotosix";
    private const string Values = "1,33,13,45,32,31";
    private const string Line = "4769|2019-11-20 11:00:00|" + Values + "||";
    private static readonly string Root = Path.Combine(Path.GetTempPath(), "fc-six-" + Guid.NewGuid().ToString("N"));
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
                uri.AbsolutePath == "/local/ajax/api/arhive/" && uri.Query.StartsWith("?game=6x45&count=50&page=1",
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
        if (seed != null) File.WriteAllText(Path.Combine(path, "stoloto-6x45.txt"), seed, new UTF8Encoding(true));
        return path;
    }

    private static string Page(params object[] rows)
    {
        return Json.Serialize(new { requestStatus = "success", draws = rows });
    }

    // Synthetic rows for offline tests. Pairing 1/33 and 13/45 detects 32-bit mask aliasing.
    private static object Result(int id, string numbers = Values, string game = "6x45", bool completed = true,
        string status = "COMPLETED", int price = 100, int categories = 5, bool winner = false, string fault = "")
    {
        string when = new DateTime(2019, 11, 20, 13, 0, 0).AddHours((id - First) * 12)
            .ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture) + "+0500";
        int[] values = numbers.Split(',').Select(s => Int32.Parse(s, CultureInfo.InvariantCulture)).ToArray();
        int[] prizes = { 0, 85237574, 309384, 2179, 278, 100, 17 };
        var groups = Enumerable.Range(1, categories).Reverse().Select(i => new
        {
            number = fault == "duplicate" && i == 2 ? 1 : i,
            title = new { ru = fault == "label" && i == 3 ? "5 из 6" : (7 - i).ToString() + " из 6" },
            participants = i == 1 && !winner ? 0 : 1,
            amount = prizes[i],
            amountCents = fault == "cents" && i == 3 ? 5L : prizes[i] * 100L
        }).ToArray();
        return new { number = id, game, date = when, completed, status,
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
        Check(response.StatusCode == 200 && !response.Json.Contains("\"digits\"") && !response.Json.Contains("\"ticket\"")
            && !response.Json.Contains("\"bonus\""), "Incorrect response shape, status " + response.StatusCode);
        return Json.Deserialize<Snapshot>(response.Json);
    }

    private static async Task LocalAndIsolation()
    {
        string path = DirectoryFor("mixed", Line + "\n" + Line + "\n" +
            "4768|2019-11-20 11:00:00|" + Values + "||\n" +
            "4770|2019-11-20 23:00:00|" + Values + "|100|0,1,2,3,4\n" +
            "4771|2019-11-21 11:00:00|" + Values + "|70|0,0,2800,1400\n" +
            "4772|2019-11-19 23:00:00|" + Values + "||\n");
        string[] invalid = {
            "1,2,3,4,5,45,6||", "1,2,3,4,5||", "1,2,3,4,45,45||", "1,2,3,4,5,46||", "0,1,2,3,4,5||",
            Values + "|1|100|0,0,2800,1400", Values + "|-70|0,0,2800,1400", Values + "|70|0,0,10.123,440",
            Values + "|70|1,2,3", Values + "|70|1,2,3,4,5,6", Values + "|70", "012|009123456"
        };
        File.AppendAllLines(Path.Combine(path, "stoloto-6x45.txt"), invalid.Select((data, i) =>
            (First + 4 + i).ToString(CultureInfo.InvariantCulture) + "|2019-11-21 23:00:00|" + data));
        File.WriteAllText(Path.Combine(path, "stoloto-all.txt"), "181086|2026-08-05 16:01:00|9,8,14,13,1,20,16,21,23,6,17,4\n");
        var site = new Website();
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        using (var other = new StolotoTop3Archive(path, path, "stolotoall"))
        {
            var result = await Read(app);
            Check(result.draws.Length == 3 && result.draws[0].id == First && result.draws[1].id == First + 1 &&
                String.Join(",", result.draws[0].numbers) == Values && result.draws[0].price == null &&
                result.draws[0].payouts == null && result.draws[1].price == 100 &&
                result.draws[1].payouts.SequenceEqual(new decimal[] { 0, 1, 2, 3, 4 }) &&
                result.draws[2].payouts.SequenceEqual(new decimal[] { 0, 0, 2800, 1400 }), "Seed validation");
            Check(result.warning != null && site.Calls.Count == 0, "Offline read");
            foreach (var otherGame in new[] { "stoloto3", "stolotoall", "stolotorapido", "stolotodrive", "stolotoultra", "stolotopro" })
                Check((await app.HandleAsync("GET", "/api/archive", otherGame, "", None)).StatusCode == 400, "Cross-game routing");
            Check((await other.HandleAsync("GET", "/api/archive", Game, "", None)).StatusCode == 400, "6/45 sent to All");
            var snapshot = await other.HandleAsync("GET", "/api/archive", "stolotoall", "", None);
            Check(snapshot.Json.Contains("\"id\":181086") && !snapshot.Json.Contains("\"id\":4769"), "All seed mixed with 6/45");
        }
    }

    private static async Task ResultsAndPrizes()
    {
        string path = DirectoryFor("published", Line + "\n");
        string cache = Path.Combine(path, "stoloto-6x45-cache.txt");
        var site = new Website { Produce = u => Page(Result(First + 4, fault: "future"), Result(First + 3, completed: false),
            Result(First + 2, status: "PLAYING"), Result(First + 1, categories: 4, winner: true, price: 70), Result(First)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.added == 1 && result.draws.Length == 2 && result.updatedAt != null &&
                result.draws[0].time == "11:00:00" && String.Join(",", result.draws[1].numbers) == Values, "Order and time");
            Check(result.draws[0].price == 100 && result.draws[0].payouts.SequenceEqual(new decimal[] {0,309384,2179,278,100})
                && result.draws[1].price == 70 && result.draws[1].payouts.SequenceEqual(new decimal[] {85237574,309384,2179,278}),
                "Actual per-winner payout and variable category count");
            Check(site.Calls.Count == 1 && File.Exists(cache) && Directory.GetFiles(path, "*-cache.txt").Length == 1,
                "Separate cache and one request");
            var unchanged = await app.RefreshLiveAsync(Game, None);
            Check(!unchanged.Changed && unchanged.Succeeded && !unchanged.RequireRetry && unchanged.NewCount == 0,
                "Same result duplicated");
            var good = File.ReadAllBytes(cache);
            foreach (var bad in new[] { Result(First + 2, game: "vin"), Result(First + 2, game: "rapido"),
                Result(First + 2, game: "top-3"), Result(First + 2, numbers: "1,2,3"), Result(First + 2, numbers: "1,2,3,4,5,6,7"),
                Result(First + 2, numbers: "1,2,3,4,45,45"), Result(First + 2, fault: "inconsistent"),
                Result(First + 2, fault: "absent"), Result(First + 2, numbers: "1,2,3,4,5,46"), Result(First - 1) })
            {
                site.Produce = u => Page(bad);
                var ignored = await app.RefreshLiveAsync(Game, None);
                Check(!ignored.Succeeded && good.SequenceEqual(File.ReadAllBytes(cache)), "Bad response replaced valid cache");
            }
            site.Produce = u => Page(Result(First + 1, price: 70, categories: 5), Result(First, categories: 4));
            var conflict = await Read(app, true);
            Check(conflict.warning != null && conflict.draws[0].payouts.Length == 5 && conflict.draws[1].payouts.Length == 4,
                "Conflicting category count silently changed");
            site.Produce = u => Page(Result(First + 1, price: 70, categories: 4, numbers: "33,1,13,45,32,31"));
            conflict = await Read(app, true);
            Check(conflict.warning != null && String.Join(",", conflict.draws[1].numbers) == Values, "Conflicting order silently changed");
        }
        using (var app = new StolotoTop3Archive(path, path, new Website(), Game))
        {
            var offline = await Read(app, true);
            Check(offline.warning != null && offline.draws.Length == 2 && offline.draws[1].payouts.Length == 4 &&
                offline.draws[1].payouts[0] == 85237574m, "Offline cache lost prize data");
        }
    }

    private static async Task IncompletePrizes()
    {
        string path = DirectoryFor("incomplete", Line + "\n");
        var site = new Website { Produce = u => Page(Result(First, categories: 0), Result(First + 1, categories: 3),
            Result(First + 2, fault: "duplicate"), Result(First + 3, fault: "label"), Result(First + 4, fault: "cents"),
            Result(First + 5, price: -1), Result(First + 6, categories: 6)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.draws.Length == 7 && result.draws.Take(4).All(d => d.payouts == null && d.price == 100) &&
                result.draws[4].payouts[2] == 0 && result.draws[4].payouts[3] == 278 && result.draws[5].price == null &&
                result.draws[6].payouts == null, "Unknown group or unsafe payout used");
            site.Produce = u => Page(Result(First + 6, categories: 4), Result(First + 5), Result(First + 4), Result(First + 1));
            result = await Read(app, true);
            Check(result.added == 0 && result.draws[1].payouts[2] == 2179 && result.draws[4].payouts[2] == 2179 &&
                result.draws[5].price == 100 && result.draws[6].payouts.Length == 4, "Price or payout enrichment");
        }
    }

    private static async Task Backfill()
    {
        string path = DirectoryFor("short", "4800|2019-12-05 23:00:00|" + Values + "||\n");
        var site = new Website { Produce = u => u.Query.Contains("&to=") ?
            Page(Result(4802), Result(4801, game: "rapido")) : Page(Result(4803)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.RequireRetry && result.Count == 2 && site.Calls.Count == 2 &&
                site.Calls[1].Query.EndsWith("&from=4800&to=4802", StringComparison.Ordinal), "Invalid game in range");
            site.Produce = u => u.Query.Contains("&to=") ? Page(Result(4802, categories: 4), Result(4801)) : Page(Result(4803));
            result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && !result.RequireRetry && result.Count == 4 && result.NewCount == 2, "Retry of failed range");
            site.Calls.Clear();
            site.Produce = u => u.Query.Contains("&to=") ? Page() : Page(Result(6000));
            result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.RequireRetry && result.NewCount == 1 && site.Calls.Count == 4, "Bounded backfill");
        }
    }

    private static async Task Live(string seedDirectory)
    {
        var seed = Path.Combine(seedDirectory, "stoloto-6x45.txt");
        if (!File.Exists(seed)) seed = Path.Combine(seedDirectory, "six.txt");
        if (!File.Exists(seed)) seed = Path.Combine(seedDirectory, "archive.txt");
        var source = File.ReadAllLines(seed);
        Check(source.Length > 50, "Expected real seed for online test");
        var expected = source.ToDictionary(line => Int32.Parse(line.Split('|')[0], CultureInfo.InvariantCulture));
        var remove = new[] { First + 1, 19719, 19767, expected.Keys.Max() }
            .Where(i => i > expected.Keys.Min() && expected.ContainsKey(i)).Distinct().ToArray();
        var remaining = source.Where(line => !remove.Contains(Int32.Parse(line.Split('|')[0], CultureInfo.InvariantCulture)));
        var path = DirectoryFor("live", String.Join("\n", remaining) + "\n");
        using (var app = new StolotoTop3Archive(path, path, Game))
        {
            var before = await Read(app);
            Check(before.draws.Length == source.Length - remove.Length && before.draws.All(d => d.numbers.Distinct().Count() == 6 &&
                d.numbers.All(n => n >= 1 && n <= 45) && (d.payouts == null || d.payouts.Length == 4 || d.payouts.Length == 5)), "Live seed was not read correctly");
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
        Console.WriteLine("Sportloto 6/45 offline tests passed.");
        if (args.Length != 0) await Live(args[0]);
    }

    public static void Main(string[] args)
    {
        try { Run(args).GetAwaiter().GetResult(); }
        finally { if (Directory.Exists(Root)) Directory.Delete(Root, true); }
    }
}
