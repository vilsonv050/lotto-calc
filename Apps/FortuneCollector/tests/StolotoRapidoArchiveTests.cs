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

internal static class StolotoRapidoArchiveTests
{
    private const int First = 175379;
    private const string Game = "stolotorapido";
    private const string Values = "11,17,8,1,20,4,13,14";
    private const string Line = "175379|2026-03-23 11:35:00|" + Values + "|1|60|";
    private const string Prizes = "0,60000,1200,600,420,360,240,120,60";
    private static readonly string Root = Path.Combine(Path.GetTempPath(), "fc-rapido-start-" + Guid.NewGuid().ToString("N"));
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
                uri.AbsolutePath == "/local/ajax/api/arhive/" && uri.Query.StartsWith("?game=rapido2&count=50&page=1",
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
        if (seed != null) File.WriteAllText(Path.Combine(path, "stoloto-rapido-start.txt"), seed, new UTF8Encoding(true));
        return path;
    }

    private static string Page(params object[] rows)
    {
        return Json.Serialize(new { requestStatus = "success", draws = rows });
    }

    private static object Result(int id, string numbers = Values, int bonus = 1, string game = "rapido2",
        bool completed = true, string status = "COMPLETED", int price = 60, bool winner = false,
        bool inconsistent = false, string fault = "")
    {
        string when = new DateTime(2026, 3, 23, 13, 35, 0).AddMinutes((id - First) * 15)
            .ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture) + "+0500";
        int[] values = numbers.Split(',').Select(s => Int32.Parse(s, CultureInfo.InvariantCulture))
            .Concat(new[] { bonus }).ToArray();
        string[] labels = { "", "8 + 1", "8", "7 + 1", "7", "6 + 1", "6", "5 + 1", "5", "4 + 1" };
        int[] prizes = { 0, 85237574, 60000, 1200, 600, 420, 360, 240, 120, 60 };
        var order = new[] { 16, 4, 2, 1, 15, 5, 3, 11, 6, 9, 8, 7, 10, 12, 13, 14 };
        var groups = order.Where(i => fault != "empty" && !(fault == "missing" && i == 5)).Select(i => new
        {
            number = fault == "duplicate" && i == 16 ? 8 : i,
            title = new { ru = fault == "title" && i == 3 ? "8" : i > 9 ? "Extra" : labels[i] },
            participants = i == 1 && !winner ? 0 : 2,
            amount = i > 9 ? 777777 : prizes[i],
            amountCents = fault == "cents" && i == 3 ? 17L : i > 9 ? 77777700L : prizes[i] * 100L
        }).ToArray();
        return new { number = id, game, date = when, datePublication = when, completed, status,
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
            Line.Replace("175379", "175378") + "\n" +
            "175380|2026-03-23 11:50:00|" + Values + "|04|60|" + Prizes + "\n" +
            "175381|2026-03-23 12:05:00|" + Values + "|2||\n");
        string[] invalid = {
            Values.Replace("11,17", "11,11") + "|1|60|", Values.Replace("20", "21") + "|2|60|",
            Values.Replace("11,17", "0,17") + "|2|60|", Values + ",9|1|60|", "1,2,3|1|60|",
            Values + "|5|60|", Values + "|0|60|", Values + "||60|", Values + "|1|-60|",
            Values + "|1|60|0,1,2,3,4", Values + "|1|60|" + Prizes + ",85",
            Values + "|1|60|0,0,0,0,0,0,0,0,1.234", Values + "|1|60", "012|009123456"
        };
        File.AppendAllLines(Path.Combine(path, "stoloto-rapido-start.txt"), invalid.Select((data, i) =>
            (First + 3 + i).ToString(CultureInfo.InvariantCulture) + "|2026-03-23 12:20:00|" + data));
        File.WriteAllText(Path.Combine(path, "stoloto-top3.txt"), "267756|2026-09-08 13:25:30|181|411655635\n");
        var site = new Website();
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        using (var top = new StolotoTop3Archive(path, path))
        {
            var result = await Read(app);
            Check(result.draws.Length == 3 && result.draws[0].id == First && result.draws[1].id == First + 1 &&
                String.Join(",", result.draws[0].numbers) == Values && result.draws[0].bonus == 1 &&
                result.draws[0].price == 60 && result.draws[0].payouts == null && result.draws[1].bonus == 4 &&
                String.Join(",", result.draws[1].payouts) == Prizes && result.draws[2].price == null, "Seed validation");
            Check(result.warning != null && site.Calls.Count == 0, "Offline read");
            Check((await app.HandleAsync("GET", "/api/archive", "stoloto3", "", None)).StatusCode == 400 &&
                (await app.HandleAsync("GET", "/api/archive", "stolotoall", "", None)).StatusCode == 400 &&
                (await top.HandleAsync("GET", "/api/archive", Game, "", None)).StatusCode == 400, "Cross-game routing");
            var snapshot = await top.HandleAsync("GET", "/api/archive", "stoloto3", "", None);
            Check(snapshot.Json.Contains("\"digits\":\"181\"") && !snapshot.Json.Contains("\"numbers\""), "Top-3 regression");
        }
    }

    private static async Task ResultsAndPrizes()
    {
        string path = DirectoryFor("published", Line + "\n");
        string cache = Path.Combine(path, "stoloto-rapido-start-cache.txt");
        var site = new Website { Produce = u => Page(Result(First + 3, completed: false), Result(First + 2, status: "PLAYING"),
            Result(First + 1, bonus: 4, winner: true, price: 30), Result(First), Result(First)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.added == 1 && result.draws.Length == 2 && result.updatedAt != null &&
                result.draws[0].time == "11:35:00" && result.draws[1].time == "11:50:00" &&
                String.Join(",", result.draws[1].numbers) == Values && result.draws[1].bonus == 4, "Order and time");
            Check(result.draws[0].price == 60 && String.Join(",", result.draws[0].payouts) == Prizes &&
                result.draws[1].price == 30 && result.draws[1].payouts[0] == 85237574m &&
                result.draws[1].payouts.Length == 9, "Classic categories, winner count, or long cents");
            Check(site.Calls.Count == 1 && File.Exists(cache) && !File.Exists(Path.Combine(path, "stoloto-top3-cache.txt"))
                && !File.Exists(Path.Combine(path, "stoloto-all-cache.txt")), "Separate cache and one request");
            var unchanged = await app.RefreshLiveAsync(Game, None);
            Check(!unchanged.Changed && unchanged.Succeeded && !unchanged.RequireRetry && unchanged.NewCount == 0,
                "Same result duplicated");
            var good = File.ReadAllBytes(cache);
            foreach (var bad in new[] { Result(First + 2, game: "rapido"), Result(First + 2, numbers: "1,2,3"),
                Result(First + 2, numbers: Values.Replace("11,17", "11,11")), Result(First + 2, inconsistent: true),
                Result(First + 2, numbers: Values.Replace("20", "21")), Result(First + 2, bonus: 0),
                Result(First + 2, bonus: 5), Result(First - 1) })
            {
                site.Produce = u => Page(bad);
                var ignored = await app.RefreshLiveAsync(Game, None);
                Check(!ignored.Succeeded && good.SequenceEqual(File.ReadAllBytes(cache)), "Bad response replaced valid cache");
            }
            site.Produce = u => Page(Result(First + 1, bonus: 2, price: 30));
            var conflict = await Read(app, true);
            Check(conflict.warning != null && conflict.draws[1].bonus == 4, "Conflicting bonus silently changed");
            site.Produce = u => Page(Result(First + 1, bonus: 4, price: 30, numbers: Values.Replace("11,17", "17,11")));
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
            Check(result.draws.Length == 6 && result.draws.Take(4).All(d => d.payouts == null && d.price == 60) &&
                result.draws[4].payouts[2] == 0 && result.draws[4].payouts[3] == 600 &&
                result.draws[5].price == null, "Unsafe payout or price used");
            site.Produce = u => Page(Result(First + 5), Result(First + 4), Result(First + 1));
            result = await Read(app, true);
            Check(result.added == 0 && result.draws[1].payouts[2] == 1200 && result.draws[4].payouts[2] == 1200 &&
                result.draws[5].price == 60, "Prize/price enrichment");
        }
    }

    private static async Task LimitedHistory()
    {
        string path = DirectoryFor("short", "176379|2026-04-02 21:35:00|" + Values + "|1|60|\n");
        var site = new Website { Produce = u => u.Query.Contains("&to=176381") ?
            Page(Result(176381), Result(176380)) : Page(Result(176382)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && !result.RequireRetry && result.Count == 4 && site.Calls.Count == 2 &&
                site.Calls[1].Query.EndsWith("&from=176379&to=176381", StringComparison.Ordinal), "Seed lower bound");
            site.Calls.Clear();
            site.Produce = u => u.Query.Contains("&to=") ? Page() : Page(Result(179379));
            result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.RequireRetry && result.NewCount == 1 && site.Calls.Count == 4,
                "Backfill should be bounded");
        }
        path = DirectoryFor("empty", null);
        site = new Website { Produce = u => Page(Result(179379), Result(179378)) };
        using (var app = new StolotoTop3Archive(path, null, site, Game))
        {
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && !result.RequireRetry && result.Count == 2 && site.Calls.Count == 1,
                "Missing seed should not trigger thousands of lookups");
        }
    }

    private static async Task Live(string seedDirectory)
    {
        var source = File.ReadAllLines(Path.Combine(seedDirectory, "stoloto-rapido-start.txt"));
        Check(source.Length > 50, "Expected real seed for online test");
        var path = DirectoryFor("live", String.Join("\n", source.Take(source.Length - 1)) + "\n");
        using (var app = new StolotoTop3Archive(path, path, Game))
        {
            var before = await Read(app);
            Check(before.draws.Length == source.Length - 1 && before.draws.All(d => d.numbers.Distinct().Count() == 8 &&
                d.bonus >= 1 && d.bonus <= 4 && (d.payouts == null || d.payouts.Length == 9)), "Live seed was not read correctly");
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.NewCount >= 1 && result.Count >= source.Length, "Live update: " + result.Message);
            var after = await Read(app);
            var fields = source.Last().Split('|');
            Draw restored = after.draws.Single(d => d.id.ToString(CultureInfo.InvariantCulture) == fields[0]);
            Check(before.draws.Length == source.Length - 1 && after.draws.Length == result.Count &&
                restored.date + " " + restored.time == fields[1] && String.Join(",", restored.numbers) == fields[2] &&
                restored.bonus.ToString(CultureInfo.InvariantCulture) == fields[3] &&
                restored.price.Value.ToString(CultureInfo.InvariantCulture) == fields[4] &&
                String.Join(",", restored.payouts.Select(p => p.ToString(CultureInfo.InvariantCulture))) == fields[5],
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
        await IncompletePrizes();
        await LimitedHistory();
        Console.WriteLine("Rapido Start offline tests passed.");
        if (args.Length != 0) await Live(args[0]);
    }

    public static void Main(string[] args)
    {
        try { Run(args).GetAwaiter().GetResult(); }
        finally { if (Directory.Exists(Root)) Directory.Delete(Root, true); }
    }
}
