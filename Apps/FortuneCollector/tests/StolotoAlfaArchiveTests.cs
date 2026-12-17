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

internal static class StolotoAlfaArchiveTests
{
    private const int First = 1;
    private const string Game = "stolotoalfa";
    private const string Values = "1,20,2,18";
    private const string Fields = Values + "|20,1,7,16";
    private const string EmptyRow = Fields + "||";
    private const int NormalCount = 12;
    private const int Price = 250;
    private const string Source = "4x20alfa";
    private const string FileStem = "stoloto-4x20alfa";
    private static readonly DateTime Start = new DateTime(2026, 12, 3, 12, 0, 30);
    private static readonly string Root = Path.Combine(Path.GetTempPath(), "fc-alfa-" + Guid.NewGuid().ToString("N"));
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
                uri.AbsolutePath == "/local/ajax/api/arhive/" && uri.Query.StartsWith("?game=4x20alfa&count=50&page=1",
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
        if (seed != null) File.WriteAllText(Path.Combine(path, "stoloto-4x20alfa.txt"), seed, new UTF8Encoding(true));
        return path;
    }

    private static string Page(params object[] rows)
    {
        return Json.Serialize(new { requestStatus = "success", draws = rows });
    }

    private static object Result(int id, string game = Source, string fault = "", int categories = NormalCount)
    {
        string when = Start.AddMinutes((id - First) * 10)
            .ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture) + "+0300";
        int[] values = Fields.Replace('|', ',').Split(',').Select(s => Int32.Parse(s, CultureInfo.InvariantCulture)).ToArray();
        if (fault == "short") values = values.Skip(1).ToArray();
        if (fault == "repeat") values[0] = values[1];
        if (fault == "ball") values[0] = 21;
        if (fault == "second") values[6] = values[7];
        if (fault == "zero") values[0] = 0;
        if (fault == "conflict") Array.Reverse(values, 0, 4);
        string[] labels = { "4 + 4", "4 + 3 или 3 + 4", "4 + 2 или 2 + 4", "4 + 1 или 1 + 4", "4 + 0 или 0 + 4", "3 + 3", "3 + 2 или 2 + 3", "3 + 1 или 1 + 3", "3 + 0 или 0 + 3", "2 + 2", "2 + 1 или 1 + 2", "2 + 0 или 0 + 2" };
        var groups = Enumerable.Range(1, categories).Reverse().Select(i => new
        {
            number = fault == "duplicate" && i == 2 ? 1 : i,
            title = new { ru = fault == "label" && i == 3 ? "unexpected" : i > labels.Length ? "extra" : labels[i - 1] },
            participants = i == 1 ? 0 : 2,
            amount = i == 1 ? 12345678 : (18 - i) * 100,
            amountCents = fault == "cents" && i == 3 ? 5 : i == 1 ? 1234567800 : (18 - i) * 10000,
            totalAmount = i == 1 ? 0 : (18 - i) * 200
        }).ToArray();
        int total = groups.Sum(g => g.totalAmount);
        return new { number = id.ToString("D7", CultureInfo.InvariantCulture), game, date = when, completed = fault != "incomplete",
            status = fault == "playing" ? "PLAYING" : "COMPLETED", datePublication = fault == "future" ? "2999-01-01T00:00:00+0300" : when,
            winningCombination = values.Select(n => n.ToString("D2", CultureInfo.InvariantCulture)).ToArray(),
            combination = new { structured = fault == "absent" ? null : fault == "inconsistent" ? values.Reverse().ToArray() : values },
            ticketPrice = fault == "price" ? -1 : Price, superPrize = 90000000, summPayed = fault == "total" ? total + 1 : total,
            summPayedCent = total * 100, winCategories = groups };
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
            && !response.Json.Contains("\"rounds\"")
            && !response.Json.Contains("\"bonus\""), "Incorrect response shape, status " + response.StatusCode);
        return Json.Deserialize<Snapshot>(response.Json);
    }

    private static void CompareRow(Draw row, string line)
    {
        var fields = line.Split('|');
        string payouts = row.payouts == null ? "" :
            String.Join(",", row.payouts.Select(p => p.ToString(CultureInfo.InvariantCulture)));
        Check(row.id == Int32.Parse(fields[0], CultureInfo.InvariantCulture) && row.date + " " + row.time == fields[1] &&
            String.Join(",", row.numbers) == fields[2] && String.Join(",", row.second) == fields[3] &&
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
        string valid = Fields + "|" + Price + "|0,1,2,3,4,5,6,7,8,9,10,11";
        string path = DirectoryFor("mixed", Row(First, EmptyRow) + Row(First, EmptyRow) +
            Row(First - 1, EmptyRow) + Row(First + 1, "0" + valid) + Row(First + 2, valid));
        string[] invalid = {
            EmptyRow.Substring(2), EmptyRow.Replace("1,20,", "1,1,"), EmptyRow.Replace("1,20,", "1,21,"),
            EmptyRow.Replace("1,20,", "1,0,"), valid + ".001", Fields + "|-70|", Fields + "|70|1,2",
            Fields + "|70", valid + "|", "012|009123456", Values + "|20,1,7,7|250|", Values + "|20,1,21,4|250|"
        };
        File.AppendAllText(Path.Combine(path, FileStem + ".txt"),
            String.Concat(invalid.Select((data, i) => Row(First + 3 + i, data))));
        var site = new Website();
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app);
            Check(result.draws.Length == 3 && result.draws[0].price == null && result.draws[0].payouts == null &&
                result.draws[1].id == First + 1 && String.Join(",", result.draws[1].numbers) == Values &&
                result.draws[1].price == Price && result.draws[1].payouts.Length == NormalCount &&
                result.draws[2].payouts.Length == NormalCount, "Seed validation");
            Check(result.warning != null && site.Calls.Count == 0, "Offline read");
            foreach (var otherGame in new[] { "stolotoall", "stolotoexpress", "stolotosix", "stolotocombo" })
                Check((await app.HandleAsync("GET", "/api/archive", otherGame, "", None)).StatusCode == 400, "Cross-game routing");
        }
    }

    private static async Task ResultsAndPrizes()
    {
        string path = DirectoryFor("published", Row(First, EmptyRow));
        string cache = Path.Combine(path, FileStem + "-cache.txt");
        var site = new Website { Produce = u => Page(Result(First + 4, fault: "future"), Result(First + 3, fault: "incomplete"),
            Result(First + 2, fault: "playing"), Result(First + 1), Result(First)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.added == 1 && result.draws.Length == 2 && result.updatedAt != null &&
                result.draws[0].time == Start.ToString("HH:mm:ss", CultureInfo.InvariantCulture) &&
                result.draws.All(d => String.Join(",", d.numbers) == Values && String.Join(",", d.second) == "20,1,7,16" && d.price == Price && d.payouts.Length == NormalCount &&
                    d.payouts[0] == 0 && d.payouts[1] == 1600 && d.payouts[2] == 1500), "Field order or payout");
            Check(site.Calls.Count == 1 && File.Exists(cache), "Separate cache and one request");
            var unchanged = await app.RefreshLiveAsync(Game, None);
            Check(!unchanged.Changed && unchanged.Succeeded && !unchanged.RequireRetry && unchanged.NewCount == 0,
                "Same result duplicated");
            var good = File.ReadAllBytes(cache);
            foreach (var fault in new[] { "ball", "short", "repeat", "zero", "inconsistent", "absent", "game", "second" })
            {
                site.Produce = u => Page(Result(First + 2, game: fault == "game" ? "4x20" : Source, fault: fault));
                var ignored = await app.RefreshLiveAsync(Game, None);
                Check(!ignored.Succeeded && good.SequenceEqual(File.ReadAllBytes(cache)), "Bad result replaced valid cache: " + fault);
            }
            site.Produce = u => Page(Result(First + 1, fault: "conflict"));
            var conflict = await Read(app, true);
            Check(conflict.warning != null && String.Join(",", conflict.draws[1].numbers) == Values, "Changed draw order");
        }
        using (var app = new StolotoTop3Archive(path, path, new Website(), Game))
        {
            var offline = await Read(app, true);
            Check(offline.warning != null && offline.draws.Length == 2 && offline.draws[1].payouts[2] == 1500,
                "Offline cache lost payout");
        }
    }

    private static async Task PayoutHistory()
    {
        string path = DirectoryFor("history", Row(First, EmptyRow));
        var site = new Website { Produce = u => Page(Result(First, categories: 0), Result(First + 1, categories: NormalCount - 2),
            Result(First + 2, fault: "duplicate"), Result(First + 3, fault: "label"), Result(First + 4, fault: "cents"),
            Result(First + 5, fault: "price"), Result(First + 6, categories: NormalCount - 1),
            Result(First + 7, fault: "total"), Result(First + 8, categories: NormalCount + 1)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.draws.Length == 9 && result.draws.Take(5).All(d => d.payouts == null && d.price == Price) &&
                result.draws[5].price == null && result.draws[6].payouts == null &&
                result.draws[7].payouts == null && result.draws[8].payouts == null, "Incorrect historical prize table");
            site.Produce = u => Page(Result(First + 8), Result(First + 5), Result(First + 4), Result(First + 1));
            result = await Read(app, true);
            Check(result.added == 0 && result.draws[1].payouts[2] == 1500 && result.draws[4].payouts[2] == 1500 &&
                result.draws[5].price == Price, "Price or payout enrichment");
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
        Check(source.Length >= 8, "Expected real seed for online test");
        var expected = source.ToDictionary(line => Int32.Parse(line.Split('|')[0], CultureInfo.InvariantCulture));
        var remove = new[] { 2, 5, expected.Keys.Max() }.Where(i => i > expected.Keys.Min() && expected.ContainsKey(i)).Distinct().ToArray();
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
        Console.WriteLine("Alfa offline and embedded seed tests passed.");
        if (args.Length != 0) await Live(args[0]);
    }

    public static void Main(string[] args)
    {
        try { Run(args).GetAwaiter().GetResult(); }
        finally { if (Directory.Exists(Root)) Directory.Delete(Root, true); }
    }
}
