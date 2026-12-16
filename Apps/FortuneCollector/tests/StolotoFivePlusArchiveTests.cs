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

internal static class StolotoFivePlusArchiveTests
{
    private const int First = 156757;
    private const string Game = "stolotofiveplus";
    private const string Values = "1,33,4,36,32";
    private const string Other = "1";
    private const int NormalCount = 5;
    private const int Price = 75;
    private const string Source = "5x36plus";
    private const string FileStem = "stoloto-5x36plus";
    private static readonly DateTime Start = new DateTime(2026, 4, 3, 23, 0, 30);
    private static readonly string Root = Path.Combine(Path.GetTempPath(), "fc-fiveplus-" + Guid.NewGuid().ToString("N"));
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
                uri.AbsolutePath == "/local/ajax/api/arhive/" && uri.Query.StartsWith("?game=5x36plus&count=50&page=1",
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
        if (seed != null) File.WriteAllText(Path.Combine(path, "stoloto-5x36plus.txt"), seed, new UTF8Encoding(true));
        return path;
    }

    private static string Page(params object[] rows)
    {
        return Json.Serialize(new { requestStatus = "success", draws = rows });
    }

    // Independent fixtures exercise padded digits, category order and per-winner amounts.
    private static object Result(int id, string left = Values, string right = Other, string game = Source,
        int categories = NormalCount, bool winner = false, string fault = "")
    {
        string when = Start.AddMinutes((id - First) * 10)
            .ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture) + "+0300";
        int[] values = (left + "," + right).Split(',').Select(s => Int32.Parse(s, CultureInfo.InvariantCulture)).ToArray();
        string[] labels = { "5 + 1", "5", "4", "3", "2" };
        var groups = Enumerable.Range(1, categories).Reverse().Select(i => new
        {
            number = fault == "duplicate" && i == 2 ? 1 : i,
            title = new { ru = fault == "label" && i == 3 ? "unexpected" : i > labels.Length ? "extra" : labels[i - 1] },
            participants = i == 1 && !winner ? 0 : 1,
            amount = i == 1 ? 85237574 : (18 - i) * 100,
            amountCents = fault == "cents" && i == 3 ? 5L : i == 1 ? 8523757400L : (18 - i) * 10000L
        }).ToArray();
        return new { number = fault == "padded" ? (object)id.ToString("D7", CultureInfo.InvariantCulture) : id,
            game, date = when, completed = fault != "incomplete", status = fault == "playing" ? "PLAYING" : "COMPLETED",
            datePublication = fault == "future" ? "2999-01-01T00:00:00+0300" : when,
            winningCombination = values.Select(n => n.ToString("D2", CultureInfo.InvariantCulture)).ToArray(),
            combination = new { structured = fault == "absent" ? null :
                fault == "inconsistent" ? values.Reverse().ToArray() : values },
            ticketPrice = fault == "price" ? -1 : Price, superPrize = 90000000, totalPrizeFund = 123456789,
            winners = new[] { new { category = 1, participants = 0, amount = 0 } }, winCategories = groups };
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
        Check(response.StatusCode == 200 && !response.Json.Contains("\"digits\"") && response.Json.Contains("\"bonus\"")
            && !response.Json.Contains("\"second\""), "Incorrect response shape, status " + response.StatusCode);
        return Json.Deserialize<Snapshot>(response.Json);
    }

    private static void CompareRow(Draw row, string line)
    {
        var fields = line.Split('|');
        string payouts = row.payouts == null ? "" :
            String.Join(",", row.payouts.Select(p => p.ToString(CultureInfo.InvariantCulture)));
        Check(row.id == Int32.Parse(fields[0], CultureInfo.InvariantCulture) && row.date + " " + row.time == fields[1] &&
            String.Join(",", row.numbers) == fields[2] && row.bonus.ToString(CultureInfo.InvariantCulture) == fields[3] &&
            (row.price.HasValue ? row.price.Value.ToString(CultureInfo.InvariantCulture) : "") == fields[4] && payouts == fields[5],
            "Row differs from independently saved source #" + fields[0]);
    }

    private static async Task EmbeddedSeed()
    {
        // The PowerShell harness compiles the chosen seed as a real manifest resource.
        string path = DirectoryFor("embedded", null);
        string[] lines;
        using (var stream = typeof(StolotoTop3Archive).Assembly.GetManifestResourceStream("Seed." + FileStem + ".txt"))
        {
            Check(stream != null && stream.Length > 0, "Test seed resource missing");
            using (var reader = new StreamReader(stream, Encoding.UTF8, true))
                lines = reader.ReadToEnd().Split(new[] {'\n','\r'}, StringSplitOptions.RemoveEmptyEntries);
        }
        foreach (var disabled in new[] { null, "" })
        using (var app = new StolotoTop3Archive(path, disabled, new Website(), Game))
            Check((await app.HandleAsync("GET", "/api/archive", Game, "", None)).StatusCode == 503,
                "Empty seed directory unexpectedly enabled embedded seed");
        var site = new Website();
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var embedded = await Read(app);
            Check(embedded.draws.Length == lines.Length && site.Calls.Count == 0 &&
                Directory.GetFiles(path).Length == 0, "Embedded archive not loaded independently");
            for (int i = 0; i < lines.Length; i++) CompareRow(embedded.draws[i], lines[i]);
            string file = Path.Combine(path, FileStem + ".txt");
            File.WriteAllText(file, Row(First + 2, Values + "|" + Other + "||"));
            var external = await Read(app);
            Check(external.draws.Length == 1 && external.draws[0].id == First + 2, "External seed did not take priority");
            File.WriteAllText(file, "");
            Check((await app.HandleAsync("GET", "/api/archive", Game, "", None)).StatusCode == 503,
                "Empty explicit seed was replaced by a resource");
        }
    }

    private static async Task LocalAndIsolation()
    {
        string fields = Values + "|" + Other;
        string path = DirectoryFor("mixed", Row(First, fields + "||") + Row(First, fields + "||") +
            Row(First - 1, fields + "||") + Row(First + 1, "01,33,04,36,32|01|80|0,1,2,3,4") +
            Row(First + 2, fields + "|100|0,1,2,3,4"));
        string[] invalid = {
            "1,33,4,36|" + Other + "||", "1,1,33,4,36|" + Other + "||", "37,33,4,36,32|" + Other + "||",
            Values + "|1,2||", Values + "|5||", Values + "|0||", Values + "|||",
            fields + "|-70|", fields + "|70|0,1,2,3,4.001", fields + "|70|1,2,3", fields + "|70", "012|009123456"
        };
        File.AppendAllText(Path.Combine(path, FileStem + ".txt"),
            String.Concat(invalid.Select((data, i) => Row(First + 3 + i, data))));
        File.WriteAllText(Path.Combine(path, "stoloto-6x45plus.txt"), "1|2026-03-23 17:30:00|5,44,24,41,34,33|1|100|0,0,0,10000,500,100\n");
        var site = new Website();
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        using (var other = new StolotoTop3Archive(path, path, "stolotosixplus"))
        {
            var result = await Read(app);
            Check(result.draws.Length == 3 && result.draws[0].id == First && result.draws[1].id == First + 1 &&
                String.Join(",", result.draws[1].numbers) == Values && result.draws[1].bonus == 1 &&
                result.draws[0].price == null && result.draws[0].payouts == null && result.draws[1].price == 80 &&
                result.draws[1].payouts.Length == NormalCount && result.draws[2].payouts.Length == NormalCount, "Seed validation");
            Check(result.warning != null && site.Calls.Count == 0, "Offline read");
            foreach (var otherGame in new[] { "stolotosix", "stolotoseven", "stolotosixplus", "stolotoall", "stolotopro" })
                Check((await app.HandleAsync("GET", "/api/archive", otherGame, "", None)).StatusCode == 400, "Cross-game routing");
            var snapshot = await other.HandleAsync("GET", "/api/archive", "stolotosixplus", "", None);
            Check(snapshot.StatusCode == 200 && Json.Deserialize<Snapshot>(snapshot.Json).draws.Single().id == 1,
                "Seed mixed with a different game");
        }
    }

    private static async Task ResultsAndPrizes()
    {
        string path = DirectoryFor("published", Row(First, Values + "|" + Other + "||"));
        string cache = Path.Combine(path, FileStem + "-cache.txt");
        var site = new Website { Produce = u => Page(Result(First + 4, fault: "future"), Result(First + 3, fault: "incomplete"),
            Result(First + 2, fault: "playing"), Result(First + 1, winner: true, fault: "padded"), Result(First)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.added == 1 && result.draws.Length == 2 && result.updatedAt != null &&
                result.draws[0].time == Start.ToString("HH:mm:ss", CultureInfo.InvariantCulture) &&
                String.Join(",", result.draws[1].numbers) == Values && result.draws[1].bonus == 1, "Field order or time");
            Check(result.draws[0].price == Price && result.draws[0].payouts[0] == 0 &&
                result.draws[1].payouts[0] == 85237574m && result.draws[1].payouts[1] == 1600 &&
                result.draws[1].payouts.Length == NormalCount, "Per-winner payout");
            Check(site.Calls.Count == 1 && File.Exists(cache) && Directory.GetFiles(path, "*-cache.txt").Length == 1,
                "Separate cache and one request");
            var unchanged = await app.RefreshLiveAsync(Game, None);
            Check(!unchanged.Changed && unchanged.Succeeded && !unchanged.RequireRetry && unchanged.NewCount == 0,
                "Same result duplicated");
            var good = File.ReadAllBytes(cache);
            foreach (var bad in new[] { Result(First + 2, game: "6x45plus"), Result(First + 2, game: "7x49"),
                Result(First + 2, left: "1,33,4,36"), Result(First + 2, right: "1,2"),
                Result(First + 2, left: "1,1,33,4,36"), Result(First + 2, left: "37,33,4,36,32"),
                Result(First + 2, fault: "inconsistent"), Result(First + 2, fault: "absent"),
                Result(First + 2, right: "5"), Result(First - 1) })
            {
                site.Produce = u => Page(bad);
                var ignored = await app.RefreshLiveAsync(Game, None);
                Check(!ignored.Succeeded && good.SequenceEqual(File.ReadAllBytes(cache)), "Bad response replaced valid cache");
            }
            site.Produce = u => Page(Result(First + 1, right: "4"));
            var conflict = await Read(app, true);
            Check(conflict.warning != null && conflict.draws[1].bonus == 1, "Conflicting second field silently changed");
        }
        using (var app = new StolotoTop3Archive(path, path, new Website(), Game))
        {
            var offline = await Read(app, true);
            Check(offline.warning != null && offline.draws.Length == 2 && offline.draws[1].payouts.Length == NormalCount &&
                offline.draws[1].payouts[0] == 85237574m && offline.draws[1].bonus == 1, "Offline cache lost prize data or second field");
        }
    }

    private static async Task PayoutHistory()
    {
        string path = DirectoryFor("history", Row(First, Values + "|" + Other + "||"));
        var site = new Website { Produce = u => Page(Result(First, categories: 0), Result(First + 1, categories: 3),
            Result(First + 2, fault: "duplicate"), Result(First + 3, fault: "label"), Result(First + 4, fault: "cents"),
            Result(First + 5, fault: "price"), Result(First + 6, categories: 4),
            Result(First + 7, categories: 5), Result(First + 8, categories: 6)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.draws.Length == 9 && result.draws.Take(4).All(d => d.payouts == null && d.price == Price) &&
                result.draws[4].payouts[2] == 0 && result.draws[4].payouts[3] == 1400 && result.draws[5].price == null &&
                result.draws[6].payouts.Length == 4 && result.draws[7].payouts.Length == 5 &&
                result.draws[8].payouts == null, "Incorrect historical prize table");
            site.Produce = u => Page(Result(First + 8), Result(First + 5), Result(First + 4), Result(First + 1));
            result = await Read(app, true);
            Check(result.added == 0 && result.draws[1].payouts[2] == 1500 && result.draws[4].payouts[2] == 1500 &&
                result.draws[5].price == Price, "Price or payout enrichment");
        }
    }

    private static object StaleRow(int id, string fault)
    {
        var row = (IDictionary<string, object>)Json.DeserializeObject(Json.Serialize(Result(id)));
        row["winningCategories"] = Json.Serialize(new { number = fault == "same-id" ? id : id - 1, game = Source });
        int total = fault == "same-total" ? 5800 : fault == "wrong-total" ? 4500 : 4575;
        row["summPayed"] = total;
        row["summPayedCent"] = 100 * total + (fault == "bad-cents" ? 1 : 0);
        row["winners"] = Enumerable.Range(1, 9).Reverse().Select(i =>
        {
            int participants = i == 4 ? 4 : i == 5 ? 21 : 0;
            int amount = i == 4 ? 750 : i == 5 ? 75 : 0;
            return new { category = fault == "duplicate" && i == 9 ? 5 : i, participants, amount,
                totalAmount = participants * amount + (fault == "bad-row" && i == 4 ? 1 : 0) };
        }).ToArray();
        return row;
    }

    private static async Task StalePayoutTable()
    {
        string path = DirectoryFor("stale", Row(First, Values + "|" + Other + "|75|0,0,0,750,75"));
        var site = new Website { Produce = u => Page(StaleRow(First, "wrong-total"), StaleRow(First + 1, ""),
            StaleRow(First + 2, "wrong-total"), StaleRow(First + 3, "bad-row"), StaleRow(First + 4, "duplicate"),
            StaleRow(First + 5, "bad-cents"), StaleRow(First + 6, "same-total"), StaleRow(First + 7, "same-id")) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.draws.Length == 8 && result.draws.Skip(2).Take(5).All(d => d.payouts == null),
                "Unverified alternative payout table accepted");
            foreach (int i in new[] { 0, 1, 7 })
                Check(result.draws[i].payouts.SequenceEqual(new decimal[] { 0, 0, 0, 750, 75 }),
                    "Lost trusted seed or failed to recover confirmed payouts");
        }
    }

    private static async Task Backfill()
    {
        const int from = 169563;
        string path = DirectoryFor("short", Row(from, Values + "|" + Other + "||"));
        var site = new Website { Produce = u => u.Query.Contains("&to=") ?
            Page(Result(from + 2), Result(from + 1, game: "6x45plus")) : Page(Result(from + 3)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.RequireRetry && result.Count == 2 && site.Calls.Count == 2 &&
                site.Calls[1].Query.EndsWith("&from=" + from + "&to=" + (from + 2), StringComparison.Ordinal), "Invalid game in range");
            site.Produce = u => u.Query.Contains("&to=") ? Page(Result(from + 2), Result(from + 1, categories: 4)) : Page(Result(from + 3));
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
        var source = File.ReadAllLines(Path.Combine(seedDirectory, FileStem + ".txt"));
        Check(source.Length > 50, "Expected real seed for online test");
        var expected = source.ToDictionary(line => Int32.Parse(line.Split('|')[0], CultureInfo.InvariantCulture));
        var remove = new[] { 158707, 159161, 161633, 169563, 169564, 169565, 169566, expected.Keys.Max() }.Where(i => i > expected.Keys.Min() && expected.ContainsKey(i)).Distinct().ToArray();
        var remaining = source.Where(line => !remove.Contains(Int32.Parse(line.Split('|')[0], CultureInfo.InvariantCulture)));
        var path = DirectoryFor("live", String.Join("\n", remaining) + "\n");
        using (var app = new StolotoTop3Archive(path, path, Game))
        {
            var before = await Read(app);
            Check(before.draws.Length == source.Length - remove.Length, "Live seed was not read correctly");
            var result = await app.RefreshLiveAsync(Game, None);
            int restored = result.NewCount;
            if (result.Succeeded && result.RequireRetry)
            {
                result = await app.RefreshLiveAsync(Game, None);
                restored += result.NewCount;
            }
            Check(result.Succeeded && restored >= remove.Length && result.Count >= source.Length,
                "Live update: " + result.Message);
            var after = await Read(app);
            Check(after.draws.Length == result.Count, "Invalid refreshed row count");
            foreach (int id in remove) CompareRow(after.draws.Single(d => d.id == id), expected[id]);
            Console.WriteLine("Live check: {0} seed + {1} restored from operator, latest #{2}, MSK {3} {4}, {5}",
                before.draws.Length, restored, result.Latest, after.draws.Last().date, after.draws.Last().time,
                after.warning ?? "OK");
            Console.WriteLine("Verified restored draws: " + String.Join(", ", remove));
        }
    }

    private static async Task Run(string[] args)
    {
        await EmbeddedSeed();
        await LocalAndIsolation();
        await ResultsAndPrizes();
        await PayoutHistory();
        await StalePayoutTable();
        await Backfill();
        Console.WriteLine("5/36 offline and embedded seed tests passed.");
        if (args.Length != 0) await Live(args[0]);
    }

    public static void Main(string[] args)
    {
        try { Run(args).GetAwaiter().GetResult(); }
        finally { if (Directory.Exists(Root)) Directory.Delete(Root, true); }
    }
}
