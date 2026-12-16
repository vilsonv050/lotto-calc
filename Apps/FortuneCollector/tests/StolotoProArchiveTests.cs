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

internal static class StolotoProArchiveTests
{
    private const int First = 364503;
    private const string Game = "stolotopro";
    private const string Values = "10,14,2,18,11,15,6,16";
    private const string Line = "364503|2026-07-07 12:37:30|" + Values + "|2|350|";
    private const string Prizes = "0,120000,100000,27000,3500,1750,1050,700,350";
    private static readonly string Root = Path.Combine(Path.GetTempPath(), "fc-rapido-pro-" + Guid.NewGuid().ToString("N"));
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 128 * 1024 * 1024 };
    private static readonly CancellationToken None = CancellationToken.None;

    private sealed class Draw
    {
        public int id { get; set; }
        public string date { get; set; }
        public string time { get; set; }
        public int[] numbers { get; set; }
        public int bonus { get; set; }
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
                uri.AbsolutePath == "/local/ajax/api/arhive/" && uri.Query.StartsWith("?game=rapido&count=50&page=1",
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
        if (seed != null) File.WriteAllText(Path.Combine(path, "stoloto-rapido-pro.txt"), seed, new UTF8Encoding(true));
        return path;
    }

    private static string Page(params object[] rows)
    {
        return Json.Serialize(new { requestStatus = "success", draws = rows });
    }

    // Synthetic response for isolated tests. Live() checks the independently archived results.
    private static object Result(int id, string numbers = Values, int bonus = 2, string game = "rapido",
        bool completed = true, string status = "COMPLETED", int price = 350, bool winner = false,
        bool inconsistent = false, string fault = "")
    {
        string when = new DateTime(2026, 7, 7, 14, 37, 30).AddMinutes((id - First) * 30)
            .ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture) + "+0500";
        int[] values = numbers.Split(',').Select(s => Int32.Parse(s, CultureInfo.InvariantCulture))
            .Concat(new[] { bonus }).ToArray();
        string[] labels = { "", "8 + 1", "8", "7 + 1", "7", "6 + 1", "6", "5 + 1", "5", "4 + 1" };
        int[] prizes = { 0, 85237574, 120000, 100000, 27000, 3500, 1750, 1050, 700, 350 };
        var order = new[] { 16, 4, 2, 1, 15, 5, 3, 11, 6, 9, 8, 7, 10, 12, 13, 14 };
        var groups = order.Where(i => fault != "empty" && !(fault == "missing" && i == 5)).Select(i => new
        {
            number = fault == "duplicate" && i == 16 ? 8 : i,
            title = new { ru = fault == "title" && i == 3 ? "8" : i > 9 ? "Extra" : labels[i] },
            participants = i == 1 && !winner ? 0 : 2,
            amount = i > 9 ? 777777 : prizes[i],
            amountCents = fault == "cents" && i == 3 ? 17L : i > 9 ? 77777700L : prizes[i] * 100L
        }).ToArray();
        return new { number = id, game, date = when,
            datePublication = fault == "future" ? "2999-12-31T23:59:59+0300" : when, completed, status,
            winningCombination = values.Select(n => n.ToString("D2", CultureInfo.InvariantCulture)).ToArray(),
            combination = new { structured = new { played = inconsistent ? values.Reverse().ToArray() : values } },
            ticketPrice = price, superPrize = 90000000, totalPrizeFund = 123456789, winCategories = groups };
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
        // The extra field may equal one of the first eight. Repetitions within the first field are invalid.
        string path = DirectoryFor("mixed", Line + "\n" + Line + "\n" +
            Line.Replace("364503", "364502") + "\n" +
            "364506|2026-07-06 23:59:59|" + Values + "|3|350|\n" +
            "364504|2026-07-07 13:07:30|" + Values + "|02|350|" + Prizes + "\n" +
            "364505|2026-07-07 13:37:30|" + Values + "|2||\n");
        string[] invalid = {
            Values.Replace("10,14", "10,10") + "|1|350|", Values.Replace("18", "21") + "|2|350|",
            Values.Replace("10,14", "0,14") + "|2|350|", Values + ",20|1|350|", "1,2,3|1|350|",
            Values + "|5|350|", Values + "|0|350|", Values + "||350|", Values + "|1|-60|",
            Values + "|1|350|0,1,2,3,4", Values + "|2|350|" + Prizes + ",85",
            Values + "|1|350|0,0,0,0,0,0,0,0,1.234", Values + "|1|60", "012|009123456"
        };
        File.AppendAllLines(Path.Combine(path, "stoloto-rapido-pro.txt"), invalid.Select((data, i) =>
            (First + 3 + i).ToString(CultureInfo.InvariantCulture) + "|2026-07-07 14:07:30|" + data));
        File.WriteAllText(Path.Combine(path, "stoloto-top3.txt"), "267756|2026-09-08 13:25:30|181|411655635\n");
        File.WriteAllText(Path.Combine(path, "stoloto-rapido-start.txt"),
            "175379|2026-03-23 11:35:00|11,17,8,1,20,4,13,14|1|60|0,0,1200,0,420,360,240,120,60\n");
        File.WriteAllText(Path.Combine(path, "stoloto-rapido-drive.txt"),
            "14004|2025-08-09 15:55:00|13,7,20,19,14,1,3,5|1|50|0,0,0,500,350,300,200,100,50\n");
        File.WriteAllText(Path.Combine(path, "stoloto-rapido-ultra.txt"),
            "32550|2026-06-15 02:02:30|5,2,6,10,16,19,18,9|3|450|0,0,0,0,4500,2250,1800,900,900\n");
        var site = new Website();
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        using (var start = new StolotoTop3Archive(path, path, "stolotorapido"))
        using (var drive = new StolotoTop3Archive(path, path, "stolotodrive"))
        using (var ultra = new StolotoTop3Archive(path, path, "stolotoultra"))
        using (var top = new StolotoTop3Archive(path, path))
        {
            var result = await Read(app);
            Check(result.draws.Length == 3 && result.draws[0].id == First && result.draws[1].id == First + 1 &&
                String.Join(",", result.draws[0].numbers) == Values && result.draws[0].bonus == 2 &&
                result.draws[0].price == 350 && result.draws[0].payouts == null && result.draws[1].bonus == 2 &&
                String.Join(",", result.draws[1].payouts) == Prizes && result.draws[2].price == null, "Seed validation");
            Check(result.warning != null && site.Calls.Count == 0, "Offline read");
            Check((await app.HandleAsync("GET", "/api/archive", "stoloto3", "", None)).StatusCode == 400 &&
                (await app.HandleAsync("GET", "/api/archive", "stolotoall", "", None)).StatusCode == 400 &&
                (await top.HandleAsync("GET", "/api/archive", Game, "", None)).StatusCode == 400, "Cross-game routing");
            Check((await app.HandleAsync("GET", "/api/archive", "stolotorapido", "", None)).StatusCode == 400 &&
                (await start.HandleAsync("GET", "/api/archive", Game, "", None)).StatusCode == 400, "Start and Pro routing");
            var startRows = Json.Deserialize<Snapshot>((await start.HandleAsync("GET", "/api/archive", "stolotorapido", "", None)).Json);
            Check(startRows.draws.Length == 1 && startRows.draws[0].id == 175379, "Start seed mixed with Pro");
            Check((await app.HandleAsync("GET", "/api/archive", "stolotodrive", "", None)).StatusCode == 400 &&
                (await drive.HandleAsync("GET", "/api/archive", Game, "", None)).StatusCode == 400, "Drive and Pro routing");
            var driveRows = Json.Deserialize<Snapshot>((await drive.HandleAsync("GET", "/api/archive", "stolotodrive", "", None)).Json);
            Check(driveRows.draws.Length == 1 && driveRows.draws[0].id == 14004, "Drive seed mixed with Pro");
            Check((await app.HandleAsync("GET", "/api/archive", "stolotoultra", "", None)).StatusCode == 400 &&
                (await ultra.HandleAsync("GET", "/api/archive", Game, "", None)).StatusCode == 400 &&
                (await app.HandleAsync("GET", "/api/archive", "stolotosix", "", None)).StatusCode == 400,
                "Ultra, Pro and 6/45 routing");
            var ultraRows = Json.Deserialize<Snapshot>((await ultra.HandleAsync("GET", "/api/archive", "stolotoultra", "", None)).Json);
            Check(ultraRows.draws.Length == 1 && ultraRows.draws[0].id == 32550, "Ultra seed mixed with Pro");
            var snapshot = await top.HandleAsync("GET", "/api/archive", "stoloto3", "", None);
            Check(snapshot.Json.Contains("\"digits\":\"181\"") && !snapshot.Json.Contains("\"numbers\""), "Top-3 regression");
        }
    }

    private static async Task ResultsAndPrizes()
    {
        string path = DirectoryFor("published", Line + "\n");
        string cache = Path.Combine(path, "stoloto-rapido-pro-cache.txt");
        var site = new Website { Produce = u => Page(Result(First + 4, fault: "future"),
            Result(First + 3, completed: false), Result(First + 2, status: "PLAYING"),
            Result(First + 1, bonus: 4, winner: true, price: 250), Result(First), Result(First)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.added == 1 && result.draws.Length == 2 && result.updatedAt != null &&
                result.draws[0].time == "12:37:30" && result.draws[1].time == "13:07:30" &&
                String.Join(",", result.draws[1].numbers) == Values && result.draws[1].bonus == 4, "Order and time");
            Check(result.draws[0].price == 350 && String.Join(",", result.draws[0].payouts) == Prizes &&
                result.draws[1].price == 250 && result.draws[1].payouts[0] == 85237574m &&
                result.draws[1].payouts.Length == 9, "Classic categories, winner count, or long cents");
            Check(site.Calls.Count == 1 && File.Exists(cache) && !File.Exists(Path.Combine(path, "stoloto-top3-cache.txt"))
                && !File.Exists(Path.Combine(path, "stoloto-rapido-start-cache.txt"))
                && !File.Exists(Path.Combine(path, "stoloto-rapido-drive-cache.txt"))
                && !File.Exists(Path.Combine(path, "stoloto-rapido-ultra-cache.txt"))
                && !File.Exists(Path.Combine(path, "stoloto-6x45-cache.txt"))
                && !File.Exists(Path.Combine(path, "stoloto-all-cache.txt")), "Separate cache and one request");
            var unchanged = await app.RefreshLiveAsync(Game, None);
            Check(!unchanged.Changed && unchanged.Succeeded && !unchanged.RequireRetry && unchanged.NewCount == 0,
                "Same result duplicated");
            var good = File.ReadAllBytes(cache);
            foreach (var bad in new[] { Result(First + 2, game: "rapido2"), Result(First + 2, game: "rapidopro"),
                Result(First + 2, game: "rapido-drive"), Result(First + 2, game: "rapido-ultra"),
                Result(First + 2, game: "6x45"), Result(First + 2, game: "vin"), Result(First + 2, numbers: "1,2,3"),
                Result(First + 2, numbers: Values.Replace("10,14", "10,10")), Result(First + 2, inconsistent: true),
                Result(First + 2, numbers: Values.Replace("18", "21")), Result(First + 2, bonus: 0),
                Result(First + 2, bonus: 5), Result(First - 1) })
            {
                site.Produce = u => Page(bad);
                var ignored = await app.RefreshLiveAsync(Game, None);
                Check(!ignored.Succeeded && good.SequenceEqual(File.ReadAllBytes(cache)), "Bad response replaced valid cache");
            }
            site.Produce = u => Page(Result(First + 1, bonus: 2, price: 250));
            var conflict = await Read(app, true);
            Check(conflict.warning != null && conflict.draws[1].bonus == 4, "Conflicting bonus silently changed");
            site.Produce = u => Page(Result(First + 1, bonus: 4, price: 250, numbers: Values.Replace("10,14", "14,10")));
            conflict = await Read(app, true);
            Check(conflict.warning != null && String.Join(",", conflict.draws[1].numbers) == Values,
                "Conflicting order silently changed");
        }
        using (var app = new StolotoTop3Archive(path, path, new Website(), Game))
        {
            var offline = await Read(app, true);
            Check(offline.warning != null && offline.draws.Length == 2 && offline.draws[1].bonus == 4 &&
                offline.draws[1].payouts[0] == 85237574m, "Offline cache lost prize data");
        }
    }

    private static async Task IncompletePrizes()
    {
        string path = DirectoryFor("incomplete", Line + "\n");
        var site = new Website { Produce = u => Page(Result(First, fault: "empty"), Result(First + 1, fault: "missing"),
            Result(First + 2, fault: "duplicate"), Result(First + 3, fault: "title"),
            Result(First + 4, fault: "cents"), Result(First + 5, price: -1)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.draws.Length == 6 && result.draws.Take(4).All(d => d.payouts == null && d.price == 350) &&
                result.draws[4].payouts[2] == 0 && result.draws[4].payouts[3] == 27000 &&
                result.draws[5].price == null, "Unsafe payout or price used");
            site.Produce = u => Page(Result(First + 5), Result(First + 4), Result(First + 1));
            result = await Read(app, true);
            Check(result.added == 0 && result.draws[1].payouts[2] == 100000 && result.draws[4].payouts[2] == 100000 &&
                result.draws[5].price == 350, "Prize/price enrichment");
        }
    }

    private static async Task LimitedHistory()
    {
        string path = DirectoryFor("short", "365503|2026-07-28 08:37:30|" + Values + "|1|350|\n");
        var site = new Website { Produce = u => u.Query.Contains("&to=365505") ?
            Page(Result(365505), Result(365504)) : Page(Result(365506)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && !result.RequireRetry && result.Count == 4 && site.Calls.Count == 2 &&
                site.Calls[1].Query.EndsWith("&from=365503&to=365505", StringComparison.Ordinal), "Seed lower bound");
            site.Calls.Clear();
            site.Produce = u => u.Query.Contains("&to=") ? Page() : Page(Result(368503));
            result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.RequireRetry && result.NewCount == 1 && site.Calls.Count == 4,
                "Backfill should be bounded");
        }
        path = DirectoryFor("empty", null);
        site = new Website { Produce = u => Page(Result(368503), Result(368502)) };
        using (var app = new StolotoTop3Archive(path, null, site, Game))
        {
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && !result.RequireRetry && result.Count == 2 && site.Calls.Count == 1,
                "Missing seed should not trigger thousands of lookups");
        }
    }

    private static async Task Boundary()
    {
        // Exercise an old-only gap, a new-only gap, a crossing gap, and separated gaps.
        // The latest response is intentionally short to force the ranged lookup.
        var ids = Enumerable.Range(366710, 6).ToArray();
        foreach (var holes in new[] { new[] { 366711, 366712 }, new[] { 366713, 366714 },
            new[] { 366712, 366713 }, new[] { 366711, 366714 }, new[] { 366711, 366712, 366713, 366714 } })
        {
            string seed = String.Join("\n", ids.Except(holes).Select(i =>
                i.ToString(CultureInfo.InvariantCulture) + "|" +
                new DateTime(2026, 7, 7, 12, 37, 30).AddMinutes((i - First) * 30).ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture) +
                "|" + Values + "|2|350|")) + "\n";
            string path = DirectoryFor("edge-" + String.Join("-", holes), seed);
            var site = new Website { Produce = u => u.Query.Contains("&to=") ?
                Page(holes.Reverse().Select(i => Result(i)).ToArray()) : Page(Result(366715)) };
            using (var app = new StolotoTop3Archive(path, path, site, Game))
            {
                var result = await app.RefreshLiveAsync(Game, None);
                Check(result.Succeeded && !result.RequireRetry && result.NewCount == holes.Length && result.Count == 6 &&
                    site.Calls.Count == 2 && site.Calls[1].Query.EndsWith("&from=366710&to=" + holes.Max(), StringComparison.Ordinal),
                    "Incomplete range at Pro series boundary " + String.Join(",", holes));
                var snapshot = await Read(app);
                Check(snapshot.draws.Select(d => d.id).SequenceEqual(ids) &&
                    snapshot.draws.Where(d => holes.Contains(d.id)).All(d => d.price == 350 && d.payouts.Length == 9),
                    "Results out of order or prizes lost at Pro series boundary");
            }
        }

        // If a server page mixes games, no part of that page may enter the cache.
        string local = DirectoryFor("wrong-series", "366711|2026-08-03 23:37:30|9,12,11,19,10,7,20,16|4|600|\n");
        var wrong = new Website { Produce = u => u.Query.Contains("&to=") ?
            Page(Result(366713), Result(366712, game: "rapido-drive")) : Page(Result(366714)) };
        using (var app = new StolotoTop3Archive(local, local, wrong, Game))
        {
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.RequireRetry && result.Count == 2 &&
                (await Read(app)).draws.Select(d => d.id).SequenceEqual(new[] { 366711, 366714 }),
                "Foreign game in a backfill page");
            wrong.Produce = u => u.Query.Contains("&to=") ?
                Page(Result(366713), Result(366712)) : Page(Result(366714));
            result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && !result.RequireRetry && result.Count == 4 && result.NewCount == 2,
                "Retry did not repair the boundary");
        }
    }

    private static async Task Live(string seedDirectory)
    {
        var seed = Path.Combine(seedDirectory, "stoloto-rapido-pro.txt");
        if (!File.Exists(seed)) seed = Path.Combine(seedDirectory, "pro.txt");
        if (!File.Exists(seed)) seed = Path.Combine(seedDirectory, "archive.txt");
        var source = File.ReadAllLines(seed);
        Check(source.Length > 50, "Expected real seed for online test");
        var expected = source.ToDictionary(line => Int32.Parse(line.Split('|')[0], CultureInfo.InvariantCulture));
        var remove = new[] { 364504, 366711, 366712, 366713, 366714, expected.Keys.Max() }
            .Where(i => i > expected.Keys.Min() && expected.ContainsKey(i)).Distinct().ToArray();
        var remaining = source.Where(line => !remove.Contains(Int32.Parse(line.Split('|')[0], CultureInfo.InvariantCulture)));
        var path = DirectoryFor("live", String.Join("\n", remaining) + "\n");
        using (var app = new StolotoTop3Archive(path, path, Game))
        {
            var before = await Read(app);
            Check(before.draws.Length == source.Length - remove.Length && before.draws.All(d => d.numbers.Distinct().Count() == 8 &&
                d.bonus >= 1 && d.bonus <= 4 && (d.payouts == null || d.payouts.Length == 9)), "Live seed was not read correctly");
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
                    restored.bonus.ToString(CultureInfo.InvariantCulture) == fields[3] &&
                    restored.price.Value.ToString(CultureInfo.InvariantCulture) == fields[4] && payouts == fields[5],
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
        await LimitedHistory();
        await Boundary();
        Console.WriteLine("Rapido Pro offline tests passed.");
        if (args.Length != 0) await Live(args[0]);
    }

    public static void Main(string[] args)
    {
        try { Run(args).GetAwaiter().GetResult(); }
        finally { if (Directory.Exists(Root)) Directory.Delete(Root, true); }
    }
}
