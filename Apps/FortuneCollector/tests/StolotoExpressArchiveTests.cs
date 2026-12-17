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

internal static class StolotoExpressArchiveTests
{
    private const int First = 58414;
    private const string Game = "stolotoexpress";
    private const string Values = "1,65,3,4,75,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35";
    private const string EmptyRow = Values + "|||";
    private const int NormalCount = 5;
    private const int Price = 75;
    private const string Source = "rocketbingo";
    private const string FileStem = "stoloto-rocketbingo";
    private static readonly DateTime Start = new DateTime(2024, 5, 25, 7, 47, 30);
    private static readonly string Root = Path.Combine(Path.GetTempPath(), "fc-express-" + Guid.NewGuid().ToString("N"));
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 128 * 1024 * 1024 };
    private static readonly CancellationToken None = CancellationToken.None;

    private sealed class Draw
    {
        public int id { get; set; }
        public string date { get; set; }
        public string time { get; set; }
        public int[] numbers { get; set; }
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
                uri.AbsolutePath == "/local/ajax/api/arhive/" && uri.Query.StartsWith("?game=rocketbingo&count=50&page=1",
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
        if (seed != null) File.WriteAllText(Path.Combine(path, "stoloto-rocketbingo.txt"), seed, new UTF8Encoding(true));
        return path;
    }

    private static string Page(params object[] rows)
    {
        return Json.Serialize(new { requestStatus = "success", draws = rows });
    }

    private static object Result(int id, string game = Source, string fault = "", int length = 35, int jackpot = 23)
    {
        string when = Start.AddMinutes((id - First) * 10)
            .ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture) + "+0300";
        // Include pairs 1/65 and 11/75 to catch accidental 64-bit duplicate masks.
        int[] values = Enumerable.Range(1, length).Select(n => n == 2 ? 65 : n == 65 ? 2 : n == 5 ? 75 : n == 75 ? 5 : n).ToArray();
        if (fault == "repeat") values[0] = values[1];
        if (fault == "ball") values[0] = 76;
        if (fault == "zero") values[0] = 0;
        var notPlayed = Enumerable.Range(1, 75).Except(values).Reverse().ToArray();
        if (fault == "complement") notPlayed[0] = values[0];
        if (fault == "missing-ball") notPlayed = notPlayed.Skip(1).ToArray();
        var limits = new[] { jackpot, 6, 15, length <= 33 ? 25 : 28, length };
        if (fault == "last-round") limits[4]--;
        if (fault == "overlap") limits[3] = 15;
        if (fault == "short") values = values.Take(12).ToArray();
        string[] labels = { "Джекпот", "Первый тур", "Второй тур", "Третий тур", "Четвёртый тур" };
        var groups = new[] { 2, 3, 4, 5, 1 }.Select(i => new
        {
            number = fault == "duplicate" && i == 2 ? 1 : i,
            title = new { ru = fault == "label" && i == 3 ? "unexpected" : labels[i - 1] },
            participants = i == 1 ? 0 : 2,
            amount = i == 1 ? 12345678 : (18 - i) * 100,
            amountCents = fault == "cents" && i == 3 ? 5 : i == 1 ? 1234567800 : (18 - i) * 10000,
            totalAmount = i == 1 ? 0 : (18 - i) * 200,
            numbers = values.Take(limits[i - 1]).ToArray()
        }).ToArray();
        if (fault == "bad-prefix") groups[1].numbers[1] = values[0];
        int total = groups.Sum(g => g.totalAmount);
        var details = new { winCombination = values, winCategories = Enumerable.Range(1, 5).Select(i =>
            new { wcnumber = i, wincomb = values.Take(limits[i - 1] + (fault == "different" && i == 2 ? 1 : 0)).ToArray() }).ToArray() };
        return new { number = id.ToString("D7", CultureInfo.InvariantCulture), game, date = when, completed = fault != "incomplete",
            status = fault == "playing" ? "PLAYING" : "COMPLETED", datePublication = fault == "future" ? "2999-01-01T00:00:00+0300" : when,
            winningCombination = values.Select(n => n.ToString("D2", CultureInfo.InvariantCulture)).ToArray(),
            combination = new { structured = new { played = fault == "absent" ? null : fault == "inconsistent" ? values.Reverse().ToArray() : values,
                notPlayed } },
            ticketPrice = fault == "price" ? -1 : Price, superPrize = 90000000, summPayed = fault == "total" ? total + 1 : total,
            summPayedCent = total * 100, winCategories = groups, winningCategories = fault == "missing" ? null :
                fault == "invalid" ? "bad data" : Json.Serialize(details) };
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
            String.Join(",", row.numbers) == fields[2] &&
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
        const string paid = "|75|0,1600,1500,1400,1300|";
        string valid = Values + paid + "23,6,15,28,35";
        string path = DirectoryFor("mixed", Row(First, EmptyRow) + Row(First, EmptyRow) +
            Row(First - 1, EmptyRow) + Row(First + 1, "0" + valid));
        string[] invalid = {
            EmptyRow.Replace("1,65,", "1,1,"), EmptyRow.Replace("1,65,", "1,76,"), EmptyRow.Replace("1,65,", "1,0,"),
            Values + paid + "0,6,15,28,35", Values + paid + "36,6,15,28,35", Values + paid + "23,6,15,15,35",
            Values + paid + "23,6,15,28,31", Values + paid + "23,6,15,28", Values + paid + "23,6,15,28,35,35",
            Values + "|75|0,0,0,0,0.001|", Values + "|-70||", Values + "|70|1,2|", Values + "|70|", "012|009123456"
        };
        File.AppendAllText(Path.Combine(path, FileStem + ".txt"),
            String.Concat(invalid.Select((data, i) => Row(First + 2 + i, data))));
        var site = new Website();
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app);
            Check(result.draws.Length == 2 && result.draws[0].price == null && result.draws[0].payouts == null &&
                result.draws[0].rounds == null && result.draws[1].id == First + 1 && String.Join(",", result.draws[1].numbers) == Values &&
                result.draws[1].price == Price && result.draws[1].payouts.Length == NormalCount &&
                result.draws[1].rounds.SequenceEqual(new[] {23,6,15,28,35}), "Seed validation");
            Check(result.warning != null && site.Calls.Count == 0, "Offline read");
            foreach (var otherGame in new[] { "stolotokeno", "stolotochange", "stolotocombo", "stoloto3" })
                Check((await app.HandleAsync("GET", "/api/archive", otherGame, "", None)).StatusCode == 400, "Cross-game routing");
        }
    }

    private static async Task ResultsAndPrizes()
    {
        string path = DirectoryFor("published", Row(First, EmptyRow));
        string cache = Path.Combine(path, FileStem + "-cache.txt");
        var site = new Website { Produce = u => Page(Result(First + 4, fault: "future"), Result(First + 3, fault: "incomplete"),
            Result(First + 2, fault: "playing"), Result(First + 1), Result(First, jackpot: 30)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.added == 1 && result.draws.Length == 2 && result.updatedAt != null &&
                result.draws[0].time == Start.ToString("HH:mm:ss", CultureInfo.InvariantCulture) &&
                result.draws.All(d => String.Join(",", d.numbers) == Values && d.price == Price && d.payouts.Length == NormalCount &&
                    d.payouts[0] == 0 && d.payouts[1] == 1600 && d.payouts[2] == 1500) &&
                result.draws[0].rounds[0] == 30 && result.draws[1].rounds[0] == 23, "Wrong order, cutoffs or payout");
            Check(site.Calls.Count == 1 && File.Exists(cache), "Separate cache and one request");
            var unchanged = await app.RefreshLiveAsync(Game, None);
            Check(!unchanged.Changed && unchanged.Succeeded && !unchanged.RequireRetry && unchanged.NewCount == 0,
                "Same result duplicated");
            var good = File.ReadAllBytes(cache);
            foreach (var fault in new[] { "ball", "short", "repeat", "zero", "inconsistent", "absent", "game", "complement", "missing-ball" })
            {
                site.Produce = u => Page(Result(First + 2, game: fault == "game" ? "bingo75" : Source, fault: fault));
                var ignored = await app.RefreshLiveAsync(Game, None);
                Check(!ignored.Succeeded && good.SequenceEqual(File.ReadAllBytes(cache)), "Bad result replaced valid cache: " + fault);
            }
            site.Produce = u => Page(Result(First + 1, jackpot: 30));
            var conflict = await Read(app, true);
            Check(conflict.warning != null && conflict.draws[1].rounds[0] == 23, "Changed confirmed cutoffs");
        }
        using (var app = new StolotoTop3Archive(path, path, new Website(), Game))
        {
            var offline = await Read(app, true);
            Check(offline.warning != null && offline.draws.Length == 2 && offline.draws[1].payouts[2] == 1500 &&
                offline.draws[1].rounds.SequenceEqual(new[] {23,6,15,28,35}), "Offline cache lost payout or cutoffs");
        }
    }

    private static async Task PayoutHistory()
    {
        string path = DirectoryFor("history", Row(First, EmptyRow));
        string[] faults = { "missing", "duplicate", "bad-prefix", "different", "last-round", "overlap", "invalid",
            "label", "cents", "total", "price" };
        int[] lengths = { 31, 32, 33, 35, 41, 42, 71 };
        var site = new Website { Produce = u => Page(faults.Select((f, i) => Result(First + i, fault: f)).Concat(
            lengths.Select((n, i) => Result(First + faults.Length + i, length: n))).ToArray()) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.draws.Length == faults.Length + lengths.Length && result.draws.Take(10).All(d => d.payouts == null) &&
                result.draws.Take(7).All(d => d.rounds == null) && result.draws[10].price == null,
                "Unverified payout or round cutoff");
            for (int i = 0; i < lengths.Length; i++)
            {
                var draw = result.draws[faults.Length + i];
                Check(draw.numbers.Length == lengths[i] && draw.rounds[4] == lengths[i] &&
                    draw.rounds[3] == (lengths[i] <= 33 ? 25 : 28), "Incorrect historical tour length");
            }
            site.Produce = u => Page(Result(First + faults.Length + lengths.Length - 1, length: 71),
                Result(First + 10), Result(First + 8), Result(First + 1));
            result = await Read(app, true);
            Check(result.added == 0 && result.draws[1].rounds[4] == 35 && result.draws[8].payouts[2] == 1500 &&
                result.draws[10].price == Price, "Price, cutoffs or payout enrichment");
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
        var remove = new[] { 58415, 73241, 73242, 73362, 73363, expected.Keys.Max() }.Where(i => i > expected.Keys.Min() && expected.ContainsKey(i)).Distinct().ToArray();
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
        await Backfill();
        Console.WriteLine("Express offline and embedded seed tests passed.");
        if (args.Length != 0) await Live(args[0]);
    }

    public static void Main(string[] args)
    {
        try { Run(args).GetAwaiter().GetResult(); }
        finally { if (Directory.Exists(Root)) Directory.Delete(Root, true); }
    }
}
