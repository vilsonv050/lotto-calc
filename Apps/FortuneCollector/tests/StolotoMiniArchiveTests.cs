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

internal static class StolotoMiniArchiveTests
{
    private const int First = 1;
    private const string Game = "stolotomini";
    private const string Values = "1,20,7,12";
    private const string Other = "18,12,20,2";
    private const int NormalCount = 11;
    private const int Price = 80;
    private const string Source = "4x20mini";
    private const string FileStem = "stoloto-4x20mini";
    private static readonly DateTime Start = new DateTime(2026, 5, 20, 16, 20, 0);
    private static readonly string Root = Path.Combine(Path.GetTempPath(), "fc-mini-" + Guid.NewGuid().ToString("N"));
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 128 * 1024 * 1024 };
    private static readonly CancellationToken None = CancellationToken.None;

    private sealed class Draw
    {
        public int id { get; set; }
        public string date { get; set; }
        public string time { get; set; }
        public int[] numbers { get; set; }
        public int[] second { get; set; }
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
                uri.AbsolutePath == "/local/ajax/api/arhive/" && uri.Query.StartsWith("?game=4x20mini&count=50&page=1",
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
        if (seed != null) File.WriteAllText(Path.Combine(path, "stoloto-4x20mini.txt"), seed, new UTF8Encoding(true));
        return path;
    }

    private static string Page(params object[] rows)
    {
        return Json.Serialize(new { requestStatus = "success", draws = rows });
    }

    // Synthetic responses cover repeated numbers across fields and padded decimal strings.
    private static object Result(int id, string left = Values, string right = Other, string game = Source,
        int categories = NormalCount, bool winner = false, string fault = "")
    {
        string when = Start.AddMinutes((id - First) * 10)
            .ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture) + "+0300";
        int[] values = (left + "," + right).Split(',').Select(s => Int32.Parse(s, CultureInfo.InvariantCulture)).ToArray();
        string[] labels = { "4 X 4", "4 X 3 и 3 X 4", "4 X 2 и 2 X 4", "4 X 1 и 1 X 4", "4 X 0 и 0 X 4", "3 X 3", "3 X 2 и 2 X 3", "3 X 1 и 1 X 3", "3 X 0 и 0 X 3", "2 X 2", "2 X 1 и 1 X 2", "2 X 0 и 0 X 2" };
        var groups = Enumerable.Range(1, categories).Reverse().Select(i => new
        {
            number = fault == "duplicate" && i == 2 ? 1 : i,
            title = new { ru = fault == "label" && i == 3 ? "unexpected" : labels[i - 1] },
            participants = i == 1 && !winner ? 0 : 1,
            amount = i == 1 ? 85237574 : (13 - i) * 100,
            amountCents = fault == "cents" && i == 3 ? 5L : i == 1 ? 8523757400L : (13 - i) * 10000L
        }).ToArray();
        return new { number = fault == "padded" ? (object)id.ToString("D7", CultureInfo.InvariantCulture) : id,
            game, date = when, completed = fault != "incomplete", status = fault == "playing" ? "PLAYING" : "COMPLETED",
            datePublication = fault == "future" ? "2999-01-01T00:00:00+0300" : when,
            winningCombination = values.Select(n => n.ToString("D2", CultureInfo.InvariantCulture)).ToArray(),
            combination = new { structured = fault == "absent" ? null :
                fault == "inconsistent" ? values.Reverse().ToArray() : values },
            ticketPrice = fault == "price" ? -1 : Price, superPrize = 90000000, totalPrizeFund = 123456789, winCategories = groups };
    }

    private static string Row(int id, string fields)
    {
        return id.ToString("D7", CultureInfo.InvariantCulture) + "|" +
            Start.AddMinutes((id - First) * 10).ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture) + "|" + fields + "\n";
    }

    private static async Task<Snapshot> Read(StolotoTop3Archive provider, bool refresh = false)
    {
        var response = await provider.HandleAsync(refresh ? "POST" : "GET", refresh ? "/api/refresh" : "/api/archive",
            Game, refresh ? "{}" : "", None);
        Check(response.StatusCode == 200 && !response.Json.Contains("\"digits\"") && response.Json.Contains("\"second\"")
            && !response.Json.Contains("\"bonus\""), "Incorrect response shape, status " + response.StatusCode);
        return Json.Deserialize<Snapshot>(response.Json);
    }

    private static async Task LocalAndIsolation()
    {
        string fields = Values + "|" + Other;
        string path = DirectoryFor("mixed", Row(First, fields + "||") + Row(First, fields + "||") +
            Row(First - 1, fields + "||") + Row(First + 1, "01,02,19,20|20,19,02,01|80|0,1,2,3,4,5,6,7,8,9,10,11") +
            Row(First + 2, fields + "|100|0,1,2,3,4,5,6,7,8,9,10"));
        string[] invalid = {
            "1,2,3,4,5|1,2,3||", "1,2,3,4|4,3,2||", "1,1,2,3|1,2,3,4||", "1,2,3,4|1,1,2,3||",
            "1,2,3,4|1,2,3,21||", "0,1,2,3|1,2,3,4||", fields + "|-70|", fields + "|70|0,1,2,3,4,5,6,7,8,9,10,1.234",
            fields + "|70|1,2,3,4", fields + "|70|1,2,3,4,5,6,7,8,9,10,11,12,13", fields + "|70", "012|009123456"
        };
        File.AppendAllText(Path.Combine(path, FileStem + ".txt"),
            String.Concat(invalid.Select((data, i) => Row(First + 3 + i, data))));
        File.WriteAllText(Path.Combine(path, "stoloto-4x20.txt"), "2015|2020-07-08 10:00:00|5,20,16,17|10,8,19,5|200|0,0,14687,13522,25829,12408,3039,747,959,667,200,261\n");
        var site = new Website();
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        using (var other = new StolotoTop3Archive(path, path, "stolotofour"))
        {
            var result = await Read(app);
            Check(result.draws.Length == 3 && result.draws[0].id == First && result.draws[1].id == First + 1 &&
                String.Join(",", result.draws[1].numbers) == "1,2,19,20" && String.Join(",", result.draws[1].second) == "20,19,2,1" &&
                result.draws[0].price == null && result.draws[0].payouts == null && result.draws[1].price == 80 &&
                result.draws[1].payouts.Length == 12 && result.draws[2].payouts.Length == NormalCount, "Seed validation");
            Check(result.warning != null && site.Calls.Count == 0, "Offline read");
            foreach (var otherGame in new[] { "stolotosix", "stolotoseven", "stolotofour", "stolotoall", "stolotopro" })
                Check((await app.HandleAsync("GET", "/api/archive", otherGame, "", None)).StatusCode == 400, "Cross-game routing");
            var snapshot = await other.HandleAsync("GET", "/api/archive", "stolotofour", "", None);
            Check(snapshot.StatusCode == 200 && Json.Deserialize<Snapshot>(snapshot.Json).draws.Single().id == 2015,
                "4/20 and Mini seeds mixed");
        }
    }

    private static async Task ResultsAndPrizes()
    {
        string path = DirectoryFor("published", Row(First, Values + "|" + Other + "||"));
        string cache = Path.Combine(path, FileStem + "-cache.txt");
        var site = new Website { Produce = u => Page(Result(First + 4, fault: "future"), Result(First + 3, fault: "incomplete"),
            Result(First + 2, fault: "playing"), Result(First + 1, winner: true, fault: "padded"), Result(First, categories: 12)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.added == 1 && result.draws.Length == 2 && result.updatedAt != null &&
                result.draws[0].time == Start.ToString("HH:mm:ss", CultureInfo.InvariantCulture) &&
                String.Join(",", result.draws[1].numbers) == Values && String.Join(",", result.draws[1].second) == Other,
                "Order, independent fields or time");
            Check(result.draws[0].price == Price && result.draws[0].payouts.Length == 12 && result.draws[0].payouts[0] == 0 &&
                result.draws[0].payouts[11] == 100 && result.draws[1].payouts[0] == 85237574m &&
                result.draws[1].payouts[1] == 1100 && result.draws[1].payouts.Length == NormalCount, "Per-winner payout");
            Check(site.Calls.Count == 1 && File.Exists(cache) && Directory.GetFiles(path, "*-cache.txt").Length == 1,
                "Separate cache and one request");
            var unchanged = await app.RefreshLiveAsync(Game, None);
            Check(!unchanged.Changed && unchanged.Succeeded && !unchanged.RequireRetry && unchanged.NewCount == 0,
                "Same result duplicated");
            var good = File.ReadAllBytes(cache);
            foreach (var bad in new[] { Result(First + 2, game: "4x20"), Result(First + 2, game: "7x49"),
                Result(First + 2, left: "1,2,3"), Result(First + 2, right: "1,2,3,4,5"),
                Result(First + 2, left: "1,1,2,3"), Result(First + 2, right: "20,3,4,20"),
                Result(First + 2, fault: "inconsistent"), Result(First + 2, fault: "absent"),
                Result(First + 2, right: "1,2,3,21"), Result(First - 1) })
            {
                site.Produce = u => Page(bad);
                var ignored = await app.RefreshLiveAsync(Game, None);
                Check(!ignored.Succeeded && good.SequenceEqual(File.ReadAllBytes(cache)), "Bad response replaced valid cache");
            }
            site.Produce = u => Page(Result(First + 1, right: "4,3,2,1"));
            var conflict = await Read(app, true);
            Check(conflict.warning != null && String.Join(",", conflict.draws[1].second) == Other,
                "Conflicting second field silently changed");
            site.Produce = u => Page(Result(First + 1, categories: 12), Result(First, categories: 11));
            conflict = await Read(app, true);
            Check(conflict.warning != null && conflict.draws[0].payouts.Length == 12 && conflict.draws[1].payouts.Length == 11,
                "Conflicting prize table replaced historical data");
        }
        using (var app = new StolotoTop3Archive(path, path, new Website(), Game))
        {
            var offline = await Read(app, true);
            Check(offline.warning != null && offline.draws.Length == 2 && offline.draws[1].payouts.Length == NormalCount &&
                offline.draws[1].payouts[0] == 85237574m && String.Join(",", offline.draws[1].second) == Other,
                "Offline cache lost prize data or second field");
        }
    }

    private static async Task IncompletePrizes()
    {
        string path = DirectoryFor("incomplete", Row(First, Values + "|" + Other + "||"));
        var site = new Website { Produce = u => Page(Result(First, categories: 0), Result(First + 1, categories: NormalCount - 1),
            Result(First + 2, fault: "duplicate"), Result(First + 3, fault: "label"), Result(First + 4, fault: "cents"),
            Result(First + 5, fault: "price")) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.draws.Length == 6 && result.draws.Take(4).All(d => d.payouts == null && d.price == Price) &&
                result.draws[4].payouts[2] == 0 && result.draws[4].payouts[3] == 900 && result.draws[5].price == null,
                "Unknown group or unsafe payout used");
            site.Produce = u => Page(Result(First + 5), Result(First + 4), Result(First + 1));
            result = await Read(app, true);
            Check(result.added == 0 && result.draws[1].payouts[2] == 1000 && result.draws[4].payouts[2] == 1000 &&
                result.draws[5].price == Price, "Price or payout enrichment");
        }
    }

    private static async Task Backfill()
    {
        const int from = 4649;
        string path = DirectoryFor("short", Row(from, Values + "|" + Other + "||"));
        var site = new Website { Produce = u => u.Query.Contains("&to=") ?
            Page(Result(from + 2), Result(from + 1, game: "4x20")) : Page(Result(from + 3)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.RequireRetry && result.Count == 2 && site.Calls.Count == 2 &&
                site.Calls[1].Query.EndsWith("&from=" + from + "&to=" + (from + 2), StringComparison.Ordinal), "Invalid game in range");
            site.Produce = u => u.Query.Contains("&to=") ? Page(Result(from + 2), Result(from + 1, categories: 12)) : Page(Result(from + 3));
            result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && !result.RequireRetry && result.Count == 4 && result.NewCount == 2, "Retry of failed range");
            site.Calls.Clear();
            site.Produce = u => u.Query.Contains("&to=") ? Page() : Page(Result(from + 500));
            result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.RequireRetry && result.NewCount == 1 && site.Calls.Count == 4, "Bounded backfill");
        }
    }

    private static async Task Live(string seedDirectory)
    {
        var seed = Path.Combine(seedDirectory, "stoloto-4x20mini.txt");
        if (!File.Exists(seed)) seed = Path.Combine(seedDirectory, "mini.txt");
        if (!File.Exists(seed)) seed = Path.Combine(seedDirectory, "archive.txt");
        var source = File.ReadAllLines(seed);
        Check(source.Length > 50, "Expected real seed for online test");
        var expected = source.ToDictionary(line => Int32.Parse(line.Split('|')[0], CultureInfo.InvariantCulture));
        var remove = new[] { First + 1, 4649, 4650, 4651, 4652, expected.Keys.Max() }
            .Where(i => i > expected.Keys.Min() && expected.ContainsKey(i)).Distinct().ToArray();
        var remaining = source.Where(line => !remove.Contains(Int32.Parse(line.Split('|')[0], CultureInfo.InvariantCulture)));
        var path = DirectoryFor("live", String.Join("\n", remaining) + "\n");
        using (var app = new StolotoTop3Archive(path, path, Game))
        {
            var before = await Read(app);
            Check(before.draws.Length == source.Length - remove.Length && before.draws.All(d => d.numbers.Distinct().Count() == 4 &&
                d.second.Distinct().Count() == 4 && d.numbers.Concat(d.second).All(n => n >= 1 && n <= 20) &&
                (d.payouts == null || d.payouts.Length == 12 || d.payouts.Length == 11)), "Live seed was not read correctly");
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
                    String.Join(",", restored.second) == fields[3] &&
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
        await Backfill();
        Console.WriteLine("Mini 4/20 offline tests passed.");
        if (args.Length != 0) await Live(args[0]);
    }

    public static void Main(string[] args)
    {
        try { Run(args).GetAwaiter().GetResult(); }
        finally { if (Directory.Exists(Root)) Directory.Delete(Root, true); }
    }
}
