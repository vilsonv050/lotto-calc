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

internal static class StolotoKenoArchiveTests
{
    private const int First = 318643;
    private const string Game = "stolotokeno";
    private const string Digits = "007035090";
    // 1/65 and 16/80 would collide in a 64-bit bitset. Columns 3 and 10
    // both get five hits, but 3 reaches its fifth hit before column 10.
    private const string Values = "1,65,16,80,2,12,22,32,8,18,3,13,23,33,43,9,10,20,30,40";
    private const string Fields = Digits + "|" + Values + "|3|EVEN";
    private const int Price = 100;
    private const string Source = "keno2";
    private const string FileStem = "stoloto-keno2";
    private static readonly DateTime Start = new DateTime(2026, 2, 28, 13, 47, 30);
    private static readonly string Root = Path.Combine(Path.GetTempPath(), "fc-keno-" + Guid.NewGuid().ToString("N"));
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 128 * 1024 * 1024 };
    private static readonly CancellationToken None = CancellationToken.None;

    private sealed class Draw
    {
        public int id { get; set; }
        public string date { get; set; }
        public string time { get; set; }
        public int[] numbers { get; set; }
        public string digits { get; set; }
        public string parity { get; set; }
        public int column { get; set; }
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
                uri.AbsolutePath == "/local/ajax/api/arhive/" && uri.Query.StartsWith("?game=keno2&count=50&page=1",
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
        if (seed != null) File.WriteAllText(Path.Combine(path, "stoloto-keno2.txt"), seed, new UTF8Encoding(true));
        return path;
    }

    private static string Page(params object[] rows)
    {
        return Json.Serialize(new { requestStatus = "success", draws = rows });
    }

    private static object Prize(int number, int participants, int amount, string label, int centsError = 0)
    {
        return new { number, participants, amount, amountCents = amount * 100 + centsError, title = new { ru = label },
            totalAmount = amount * participants, totalAmountCents = amount * participants * 100 };
    }

    private static object Result(int id, string game = Source, string fault = "")
    {
        string when = Start.AddMinutes((id - First) * 10)
            .ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture) + "+0300";
        var data = Digits.Select(c => c - '0').Concat(Values.Split(',').Select(s => Int32.Parse(s, CultureInfo.InvariantCulture))).ToArray();
        if (fault == "digit") data[0] = 10;
        if (fault == "ball") data[12] = 81;
        if (fault == "repeat") data[12] = 65;
        if (fault == "short") data = data.Skip(1).ToArray();
        var parts = data.Select(n => n.ToString("D2", CultureInfo.InvariantCulture)).ToArray();
        if (fault == "inconsistent") data[1] = 4;
        if (fault == "order") { data[9] = 65; data[10] = 1; }
        // 2 x 170, 1 x 700, 3 x 364 = 2132 roubles. Empty groups may be absent.
        var groups = new[] {
            new { group = 2, categories = new[] { Prize(fault == "other-column" ? 56 : 49, 1, 700, "Столбец 3") } },
            new { group = 1, categories = new[] { Prize(fault == "other-parity" ? 45 : 44, 2, 170, "Четные") } },
            new { group = 3, categories = new[] { Prize(17, 3, 364, fault == "label" ? "5 из 9" : "5 из 10", fault == "cents" ? 1 : 0) } }
        };
        if (fault == "duplicate") groups = groups.Concat(groups.Take(1)).ToArray();
        int paid = fault == "total" ? 2131 : fault == "partial" ? 1792 : 2132;
        if (fault == "partial") groups = groups.Where(g => g.group != 1).ToArray();
        return new { number = (object)id.ToString("D7", CultureInfo.InvariantCulture), game, date = when, completed = fault != "incomplete",
            status = fault == "playing" ? "PLAYING" : "COMPLETED", datePublication = fault == "future" ? "2999-01-01T00:00:00+0300" : when,
            winningCombination = parts, combination = new { structured = new { played = fault == "absent" ? null : data,
                column = fault == "column" ? 10 : 3, parity = fault == "parity" ? "ODD" : "EVEN" } },
            ticketPrice = fault == "price" ? -1 : Price, superPrize = 90000000, summPayed = paid, summPayedCent = paid * 100,
            winCategories = new object[0], groupedCategories = fault == "missing" ? null : groups };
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
        Check(response.StatusCode == 200 && response.Json.Contains("\"digits\"") && response.Json.Contains("\"column\"")
            && response.Json.Contains("\"parity\"") && !response.Json.Contains("\"ticket\"") &&
            !response.Json.Contains("\"second\""), "Incorrect response shape, status " + response.StatusCode);
        return Json.Deserialize<Snapshot>(response.Json);
    }

    private static void CompareRow(Draw row, string line)
    {
        var fields = line.Split('|');
        string payouts = row.payouts == null ? "" :
            String.Join(",", row.payouts.Select(p => p.ToString(CultureInfo.InvariantCulture)));
        Check(row.id == Int32.Parse(fields[0], CultureInfo.InvariantCulture) && row.date + " " + row.time == fields[1] &&
            row.digits == fields[2] && String.Join(",", row.numbers) == fields[3] &&
            row.column.ToString(CultureInfo.InvariantCulture) == fields[4] && row.parity == fields[5] &&
            (row.price.HasValue ? row.price.Value.ToString(CultureInfo.InvariantCulture) : "") == fields[6] && payouts == fields[7],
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
            File.WriteAllText(file, Row(First + 2, Fields + "||"));
            var external = await Read(app);
            Check(external.draws.Length == 1 && external.draws[0].id == First + 2, "External seed did not take priority");
            File.WriteAllText(file, "");
            Check((await app.HandleAsync("GET", "/api/archive", Game, "", None)).StatusCode == 503,
                "Empty explicit seed was replaced by a resource");
        }
    }

    private static async Task LocalAndIsolation()
    {
        var prizes = new int[56]; prizes[16] = 364; prizes[43] = 170; prizes[48] = 700;
        string valid = Fields + "|100|" + String.Join(",", prizes);
        string path = DirectoryFor("mixed", Row(First, Fields + "||") + Row(First, Fields + "||") +
            Row(First - 1, Fields + "||") + Row(First + 1, valid));
        prizes[55] = 700;
        string[] invalid = {
            Fields.Substring(1) + "||", "a" + Fields.Substring(1) + "||", Fields.Replace("1,65,", "1,1,") + "||",
            Fields.Replace("16,80,", "16,81,") + "||", Fields.Replace("16,80,", "16,0,") + "||",
            Fields.Replace("|3|", "|10|") + "||", Fields.Replace("|EVEN", "|ODD") + "||", Fields + "|-70|",
            valid + ".001", Fields + "|70|1,2", Fields + "|70", "012|009123456", Fields + "|100|" + String.Join(",", prizes)
        };
        File.AppendAllText(Path.Combine(path, FileStem + ".txt"),
            String.Concat(invalid.Select((data, i) => Row(First + 2 + i, data))));
        var site = new Website();
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app);
            var draw = result.draws.Last();
            Check(result.draws.Length == 2 && result.draws[0].price == null && result.draws[0].payouts == null &&
                draw.id == First + 1 && String.Join(",", draw.numbers) == Values && draw.digits == Digits &&
                draw.column == 3 && draw.parity == "EVEN" && draw.price == 100 && draw.payouts.Length == 56 &&
                draw.payouts[16] == 364 && draw.payouts[43] == 170 && draw.payouts[48] == 700, "Seed validation");
            Check(result.warning != null && site.Calls.Count == 0, "Offline read");
            foreach (var otherGame in new[] { "stolotohunt", "stolotochallenge", "stoloto3", "stolotobigsport" })
                Check((await app.HandleAsync("GET", "/api/archive", otherGame, "", None)).StatusCode == 400, "Cross-game routing");
        }
    }

    private static async Task ResultsAndPrizes()
    {
        string path = DirectoryFor("published", Row(First, Fields + "||"));
        string cache = Path.Combine(path, FileStem + "-cache.txt");
        var site = new Website { Produce = u => Page(Result(First + 4, fault: "future"), Result(First + 3, fault: "incomplete"),
            Result(First + 2, fault: "playing"), Result(First + 1), Result(First)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.added == 1 && result.draws.Length == 2 && result.updatedAt != null &&
                result.draws[0].time == Start.ToString("HH:mm:ss", CultureInfo.InvariantCulture) &&
                result.draws.All(d => String.Join(",", d.numbers) == Values && d.digits == Digits && d.column == 3 &&
                    d.parity == "EVEN" && d.price == Price && d.payouts.Length == 56 &&
                    d.payouts[16] == 364 && d.payouts[43] == 170 && d.payouts[48] == 700 && d.payouts.Count(p => p > 0) == 3),
                "Wrong ticket digits, field order, column or grouped prizes");
            Check(site.Calls.Count == 1 && File.Exists(cache), "Separate cache and one request");
            var unchanged = await app.RefreshLiveAsync(Game, None);
            Check(!unchanged.Changed && unchanged.Succeeded && !unchanged.RequireRetry && unchanged.NewCount == 0,
                "Same result duplicated");
            var good = File.ReadAllBytes(cache);
            foreach (var fault in new[] { "digit", "ball", "short", "repeat", "column", "parity", "order", "inconsistent", "absent", "game" })
            {
                site.Produce = u => Page(Result(First + 2, game: fault == "game" ? "keno" : Source, fault: fault));
                var ignored = await app.RefreshLiveAsync(Game, None);
                Check(!ignored.Succeeded && good.SequenceEqual(File.ReadAllBytes(cache)), "Bad result replaced valid cache: " + fault);
            }
        }
        using (var app = new StolotoTop3Archive(path, path, new Website(), Game))
        {
            var offline = await Read(app, true);
            Check(offline.warning != null && offline.draws.Length == 2 && offline.draws[1].digits == Digits &&
                offline.draws[1].payouts[16] == 364 && offline.draws[1].column == 3, "Offline cache lost Keno data");
        }
    }

    private static async Task PayoutHistory()
    {
        string path = DirectoryFor("history", Row(First, Fields + "||"));
        string[] faults = { "missing", "duplicate", "label", "cents", "total", "other-parity", "other-column", "price", "partial" };
        var site = new Website { Produce = u => Page(faults.Select((f, i) => Result(First + i, fault: f)).ToArray()) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.draws.Length == faults.Length && result.draws.Take(7).All(d => d.payouts == null && d.price == Price) &&
                result.draws[7].price == null && result.draws[8].payouts[43] == 0 && result.draws[8].payouts[48] == 700,
                "Incorrect or incomplete groups were used as a prize");
            site.Produce = u => Page(Result(First + 8), Result(First + 7), Result(First + 4), Result(First + 1));
            result = await Read(app, true);
            Check(result.added == 0 && result.draws[1].payouts[16] == 364 && result.draws[4].payouts[16] == 364 &&
                result.draws[7].price == Price && result.draws[8].payouts[43] == 170, "Price or payout enrichment");
        }
    }

    private static async Task Backfill()
    {
        const int from = First + 100;
        string path = DirectoryFor("short", Row(from, Fields + "||"));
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
        var remove = new[] { 318644, 330323, 333636, expected.Keys.Max() }.Where(i => i > expected.Keys.Min() && expected.ContainsKey(i)).Distinct().ToArray();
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
        Console.WriteLine("Keno offline and embedded seed tests passed.");
        if (args.Length != 0) await Live(args[0]);
    }

    public static void Main(string[] args)
    {
        try { Run(args).GetAwaiter().GetResult(); }
        finally { if (Directory.Exists(Root)) Directory.Delete(Root, true); }
    }
}
