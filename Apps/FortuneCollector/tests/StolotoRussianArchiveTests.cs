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

internal static class StolotoRussianArchiveTests
{
    private const int First = 891;
    private const string Game = "stolotorussian";
    private static readonly string EmptyRow = String.Join(",", Enumerable.Range(1, 86)) +
        "|150|1000,900,800,700,600|6,40,65,85,86|87,88,89,90";
    private const int Price = 150;
    private const string Source = "ruslotto";
    private const string FileStem = "stoloto-ruslotto";
    private static readonly DateTime Start = new DateTime(2011, 11, 6, 8, 15, 0);
    private static readonly string Root = Path.Combine(Path.GetTempPath(), "fc-russian-" + Guid.NewGuid().ToString("N"));
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 128 * 1024 * 1024 };
    private static readonly CancellationToken None = CancellationToken.None;

    private sealed class Draw
    {
        public int id { get; set; }
        public string date { get; set; }
        public string time { get; set; }
        public int[] numbers { get; set; }
        public int[] notPlayed { get; set; }
        public int[] rounds { get; set; }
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
                uri.AbsolutePath == "/local/ajax/api/arhive/" && uri.Query.StartsWith("?game=ruslotto&count=50&page=1",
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
        if (seed != null) File.WriteAllText(Path.Combine(path, "stoloto-ruslotto.txt"), seed, new UTF8Encoding(true));
        return path;
    }

    private static string Page(params object[] rows)
    {
        return Json.Serialize(new { requestStatus = "success", draws = rows });
    }

    private static object Result(int id, string game = Source, string fault = "", int length = 86)
    {
        string when = Start.AddMinutes((id - First) * 10)
            .ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture) + "+0400";
        int[] values = Enumerable.Range(1, length).ToArray();
        if (fault == "repeat") values[0] = values[1];
        if (fault == "ball") values[0] = 91;
        if (fault == "zero") values[0] = 0;
        var left = Enumerable.Range(length + 1, 90 - length).ToArray();
        if (fault == "complement") left[0] = values[0];
        var limits = fault == "empty-tour" ? new[] { 6, 40, 65, 65, 85, length } : new[] { 6, 40, 65, 85, length };
        var groups = new List<object>();
        var main = new List<object>();
        int previous = 0;
        for (int i = 0; i < limits.Length; i++)
        {
            var delta = values.Skip(previous).Take(limits[i] - previous).ToArray();
            previous = limits[i];
            int paid = 1000 - 100 * i;
            int participants = delta.Length == 0 ? 0 : 2;
            groups.Add(new {
                number = fault == "index" && i == 2 ? 1 : i + 1, numbers = delta, participants,
                amount = paid, amountCents = fault == "cents" && i == 1 ? 1 : paid * 100,
                totalAmount = participants * paid, totalAmountCents = participants * paid * 100
            });
            object text = delta.Length == 1 ? (object)delta[0] : String.Join(",", delta);
            if (i == 0 && fault == "order") text = String.Join(",", delta.Reverse());
            main.Add(new { winCat = i + 1, amount = fault == "amount" && i == 1 ? 1 : paid, countWins = participants, numbers = text });
        }
        groups.Add(new { number = limits.Length + 1, numbers = new[] { 0 }, participants = 1, amount = 1000000 });
        main.Add(new { winCat = limits.Length + 1, numbers = "Дополнительный розыгрыш" });
        return new {
            number = id.ToString("D7", CultureInfo.InvariantCulture), game, date = when, completed = fault != "incomplete",
            status = fault == "playing" ? "PLAYING" : "COMPLETED", datePublication = fault == "future" ? "2999-01-01T00:00:00+0300" : when,
            winningCombination = Enumerable.Repeat("00", 13).ToArray(),
            combination = new {
                structured = length == 90 || fault == "absent" ? null : new { notPlayed = left },
                serialized = length == 90 ? null : left.Skip(fault == "serialized" ? 1 : 0).Select(n => n.ToString(CultureInfo.InvariantCulture)).ToArray()
            },
            ticketPrice = Price, summPayed = 10000000, winCategories = groups,
            winningCategories = fault == "missing" ? null : fault == "invalid" ? "bad data" : Json.Serialize(new { main })
        };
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
        Check(response.StatusCode == 200 && !response.Json.Contains("\"digits\"") && !response.Json.Contains("\"second\"")
            && response.Json.Contains("\"rounds\"")
            && !response.Json.Contains("\"bonus\""), "Incorrect response shape, status " + response.StatusCode);
        return Json.Deserialize<Snapshot>(response.Json);
    }

    private static void CompareRow(Draw row, string line)
    {
        var fields = line.Split('|');
        string payouts = row.payouts == null ? "" :
            String.Join(",", row.payouts.Select(p => p.ToString(CultureInfo.InvariantCulture)));
        Check(row.id == Int32.Parse(fields[0], CultureInfo.InvariantCulture) && row.date + " " + row.time == fields[1] &&
            String.Join(",", row.numbers) == fields[2] && String.Join(",", row.notPlayed) == fields[6] &&
            (row.rounds == null ? "" : String.Join(",", row.rounds)) == fields[5] &&
            (row.price.HasValue ? row.price.Value.ToString(CultureInfo.InvariantCulture) : "") == fields[3] && payouts == fields[4],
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
            File.WriteAllText(file, Row(First + 2, EmptyRow));
            var external = await Read(app);
            Check(external.draws.Length == 1 && external.draws[0].id == First + 2, "External seed did not take priority");
            File.WriteAllText(file, "");
            Check((await app.HandleAsync("GET", "/api/archive", Game, "", None)).StatusCode == 503,
                "Empty explicit seed was replaced by a resource");
        }
    }

    private static async Task LocalAndIsolation()
    {
        var path = DirectoryFor("mixed", Row(First, EmptyRow) + Row(First, EmptyRow) + Row(First - 1, EmptyRow));
        var invalid = new[] {
            EmptyRow.Replace("1,2,3,", "1,1,3,"), EmptyRow.Replace("1,2,3,", "0,2,3,"),
            EmptyRow.Replace("87,88,89,90", "87,88,89,1"), EmptyRow.Replace("87,88,89,90", "87,88,89,91"),
            EmptyRow.Replace("87,88,89,90", "87,88,89"), EmptyRow.Replace("6,40,65,85,86|", "6,40,65,85,87|"),
            EmptyRow.Replace("6,40,65,85,86|", "6,40,65,65,86|"), EmptyRow.Replace("6,40,65,85,86|", "6,40,65,86|"),
            EmptyRow.Replace("6,40,65,85,86|", "6,40,65,64,86|"), EmptyRow.Replace("|150|", "|-1|"),
            EmptyRow.Replace("|1000,", "|1000.001,"), "012|009123456"
        };
        File.AppendAllText(Path.Combine(path, FileStem + ".txt"),
            String.Concat(invalid.Select((data, i) => Row(First + 2 + i, data))));
        var site = new Website();
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app);
            Check(result.draws.Length == 1 && result.draws[0].numbers.Length == 86 && result.draws[0].notPlayed.Length == 4 &&
                result.draws[0].rounds.SequenceEqual(new[] {6,40,65,85,86}) && result.draws[0].price == Price &&
                result.draws[0].payouts.Length == 5 && result.warning != null && site.Calls.Count == 0, "Offline seed validation");
            foreach (var other in new[] { "stolotoring", "stolotoexpress", "stoloto3", "stolotohome" })
                Check((await app.HandleAsync("GET", "/api/archive", other, "", None)).StatusCode == 400, "Cross-game routing");
        }
    }

    private static async Task ResultsAndPrizes()
    {
        var path = DirectoryFor("published", Row(First, EmptyRow));
        var cache = Path.Combine(path, FileStem + "-cache.txt");
        var site = new Website { Produce = u => Page(Result(First + 6, fault: "future"), Result(First + 5, fault: "incomplete"),
            Result(First + 4, fault: "playing"), Result(First + 3, length: 90), Result(First + 2, fault: "empty-tour"),
            Result(First + 1), Result(First)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.added == 3 && result.draws.Length == 4 && result.updatedAt != null &&
                result.draws[0].time == Start.ToString("HH:mm:ss", CultureInfo.InvariantCulture) &&
                result.draws[1].numbers.SequenceEqual(Enumerable.Range(1, 86)) && result.draws[1].price == Price &&
                result.draws[1].payouts.SequenceEqual(new decimal[] { 1000,900,800,700,600 }) &&
                result.draws[2].rounds[3] == 65 && result.draws[2].payouts[3] == 0 &&
                result.draws[3].numbers.Length == 90 && result.draws[3].notPlayed.Length == 0,
                "Order, residuals, empty tours, extra prizes or historical time");
            Check(site.Calls.Count == 1 && File.Exists(cache), "Separate cache and one request");
            var unchanged = await app.RefreshLiveAsync(Game, None);
            Check(!unchanged.Changed && unchanged.Succeeded && !unchanged.RequireRetry && unchanged.NewCount == 0,
                "Same result duplicated");
            var good = File.ReadAllBytes(cache);
            foreach (var fault in new[] { "ball", "repeat", "zero", "order", "absent", "game", "complement",
                "serialized", "index", "missing", "invalid" })
            {
                site.Produce = u => Page(Result(First + 4, game: fault == "game" ? "gzhl" : Source, fault: fault));
                var ignored = await app.RefreshLiveAsync(Game, None);
                Check(!ignored.Succeeded && good.SequenceEqual(File.ReadAllBytes(cache)), "Bad result replaced valid cache: " + fault);
            }
            site.Produce = u => Page(Result(First + 3, length: 89));
            var conflict = await Read(app, true);
            Check(conflict.warning != null && conflict.draws[3].numbers.Length == 90, "Changed confirmed moves");
        }
        using (var app = new StolotoTop3Archive(path, path, new Website(), Game))
        {
            var offline = await Read(app, true);
            Check(offline.warning != null && offline.draws.Length == 4 && offline.draws[1].payouts[1] == 900 &&
                offline.draws[3].notPlayed.Length == 0, "Offline cache lost payout or no-remainder result");
        }
    }

    private static async Task PayoutHistory()
    {
        string path = DirectoryFor("history", Row(First, EmptyRow));
        var site = new Website { Produce = u => Page(Result(First + 2, fault: "cents"), Result(First + 1, fault: "amount")) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.draws.Length == 3 && result.draws.Skip(1).All(d => d.payouts[1] == 0 && d.payouts[2] == 800),
                "Unconfirmed amounts counted as published");
            site.Produce = u => Page(Result(First + 2), Result(First + 1));
            result = await Read(app, true);
            Check(result.added == 0 && result.draws.All(d => d.payouts[1] == 900), "Payout enrichment");
            site.Produce = u => Page(Result(First + 2, fault: "amount"));
            result = await Read(app, true);
            Check(result.draws[2].payouts[1] == 900, "Unknown amount erased confirmed payout");
        }
    }

    private static async Task Numbering()
    {
        string path = DirectoryFor("sequence", Row(1487, EmptyRow) + Row(1488, EmptyRow));
        var site = new Website { Produce = u => Page(Result(1489)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.Count == 2 && !result.RequireRetry && site.Calls.Count == 1,
                "Nonexistent draw 1488 was retained or requested");
        }
    }

    private static async Task Backfill()
    {
        const int from = First + 100;
        string path = DirectoryFor("short", Row(from, EmptyRow));
        var site = new Website { Produce = u => u.Query.Contains("&to=") ?
            Page(Result(from + 2), Result(from + 1, game: "6x45plus")) : Page(Result(from + 3)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.RequireRetry && result.Count == 2 && site.Calls.Count == 2 &&
                site.Calls[1].Query.EndsWith("&from=" + from + "&to=" + (from + 2), StringComparison.Ordinal), "Invalid game in range");
            site.Produce = u => u.Query.Contains("&to=") ? Page(Result(from + 2), Result(from + 1)) : Page(Result(from + 3));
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
        var remove = new[] { 892, 1487, 1489, 1509, expected.Keys.Max() }.Where(i => i > expected.Keys.Min() && expected.ContainsKey(i)).Distinct().ToArray();
        var remaining = source.Where(line => !remove.Contains(Int32.Parse(line.Split('|')[0], CultureInfo.InvariantCulture)));
        var path = DirectoryFor("live", String.Join("\n", remaining) + "\n");
        using (var app = new StolotoTop3Archive(path, path, Game))
        {
            var before = await Read(app);
            Check(before.draws.Length == source.Length - remove.Length, "Live seed was not read correctly");
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.NewCount >= remove.Length && result.Count >= source.Length,
                "Live update: " + result.Message);
            var after = await Read(app);
            Check(after.draws.Length == result.Count, "Invalid refreshed row count");
            foreach (int id in remove) CompareRow(after.draws.Single(d => d.id == id), expected[id]);
            Console.WriteLine("Live check: {0} seed + {1} restored from operator, latest #{2}, MSK {3} {4}, {5}",
                before.draws.Length, result.NewCount, result.Latest, after.draws.Last().date, after.draws.Last().time,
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
        await Numbering();
        await Backfill();
        Console.WriteLine("Russian offline and embedded seed tests passed.");
        if (args.Length != 0) await Live(args[0]);
    }

    public static void Main(string[] args)
    {
        try { Run(args).GetAwaiter().GetResult(); }
        finally { if (Directory.Exists(Root)) Directory.Delete(Root, true); }
    }
}
