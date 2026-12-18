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

internal static class StolotoGrabArchiveTests
{
    private const int First = 476;
    private const string Game = "stolotograb";
    private const string EmptyRow = "055 15,0 0,03 0,03 0|5|100,90,80,70|100|1,2,3,4|Приз, приз~Приз~Приз~Приз";
    private const int Price = 5;
    private const string Source = "spec";
    private const string FileStem = "stoloto-spec";
    private static readonly DateTime Start = new DateTime(2020, 6, 3, 10, 5, 1);
    private static readonly string Root = Path.Combine(Path.GetTempPath(), "fc-grab-" + Guid.NewGuid().ToString("N"));
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer { MaxJsonLength = 128 * 1024 * 1024 };
    private static readonly CancellationToken None = CancellationToken.None;

    private sealed class Draw
    {
        public int id { get; set; }
        public string date { get; set; }
        public string time { get; set; }
        public string digits { get; set; }
        public string[] combinations { get; set; }
        public int ticketCount { get; set; }
        public int[] participants { get; set; }
        public string[] prizes { get; set; }
        public decimal price { get; set; }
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
                uri.AbsolutePath == "/local/ajax/api/arhive/" && uri.Query.StartsWith("?game=spec&count=50&page=",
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
        if (seed != null) File.WriteAllText(Path.Combine(path, "stoloto-spec.txt"), seed, new UTF8Encoding(true));
        return path;
    }

    private static string Page(params object[] rows)
    {
        return Json.Serialize(new { requestStatus = "success", draws = rows });
    }

    private static object Result(int id, string game = Source, string fault = "", int minute = -1)
    {
        string when = Start.AddMinutes(minute < 0 ? (id - First) * 10 : minute)
            .ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture) + "+0300";
        string[] labels = { "055 15", "0 0", "03 0", "03 0" };
        if (fault == "bad-format") labels[0] = "055  15";
        if (fault == "too-many") labels = labels.Concat(new[] { "1 0" }).ToArray();
        if (fault == "conflict") labels[0] = "005 15";
        var fields = labels.Select(code => new {
            first = code.Split(' ').First().Select(c => c - '0').ToArray(),
            second = code.Split(' ').Last().Select(c => c - '0').ToArray()
        }).ToArray();
        var groups = labels.Select((code, i) => new {
            number = fault == "index" && i == 1 ? 1 : i + 1,
            participants = i + 1,
            amount = 100 - 10 * i, amountCents = fault == "cents" && i == 0 ? 1 : (100 - 10 * i) * 100,
            totalAmount = (i + 1) * (100 - 10 * i), totalAmountCents = (i + 1) * (100 - 10 * i) * 100,
            numbers = code.Where(c => c >= '1' && c <= '9').Select(c => c - '0').ToArray(),
            combination = fault == "category" && i == 1 ? fields[0] : fields[i],
            altPrize = fault == "separator" ? "bad|name" : i == 0 ? "Приз, приз" : "Приз"
        }).ToArray();
        int total = groups.Sum(c => c.totalAmount);
        return new {
            number = id.ToString("D7", CultureInfo.InvariantCulture), game, date = when, completed = fault != "incomplete",
            status = fault == "playing" ? "PLAYING" : "COMPLETED", datePublication = fault == "future" ? "2999-01-01T00:00:00+0300" : when,
            winningCombination = labels, combination = new {
                structured = fault == "structured" ? fields.Reverse().ToArray() : fields,
                serialized = fault == "serialized" ? labels.Reverse().ToArray() : labels
            },
            ticketPrice = Price, ticketCount = fault == "count" ? 9 : 100, summPayed = fault == "sum" ? total + 1 : total,
            summPayedCent = total * 100, winCategories = groups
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
        Check(response.StatusCode == 200 && response.Json.Contains("\"digits\"") && !response.Json.Contains("\"second\"")
            && response.Json.Contains("\"combinations\"")
            && !response.Json.Contains("\"bonus\""), "Incorrect response shape, status " + response.StatusCode);
        return Json.Deserialize<Snapshot>(response.Json);
    }

    private static void CompareRow(Draw row, string line)
    {
        var fields = line.Split('|');
        Check(row.id == Int32.Parse(fields[0], CultureInfo.InvariantCulture) && row.date + " " + row.time == fields[1] &&
            String.Join(",", row.combinations) == fields[2] && row.digits == row.combinations[0].Replace(" ", "") &&
            row.price.ToString(CultureInfo.InvariantCulture) == fields[3] &&
            String.Join(",", row.payouts.Select(a => a.ToString(CultureInfo.InvariantCulture))) == fields[4] &&
            row.ticketCount.ToString(CultureInfo.InvariantCulture) == fields[5] &&
            String.Join(",", row.participants) == fields[6] && String.Join("~", row.prizes) == fields[7],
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
        string path = DirectoryFor("mixed", Row(First, EmptyRow) + Row(First, EmptyRow) + Row(First - 1, EmptyRow));
        string[] invalid = {
            EmptyRow.Replace("055 15", "05515"), EmptyRow.Replace("055 15", "0555 15"),
            EmptyRow.Replace("055 15", "0A5 15"), EmptyRow.Replace("055 15", "055  15"),
            EmptyRow.Replace("055 15", "055 "), EmptyRow.Replace("0 0,", ""),
            EmptyRow.Replace("100,90,", "100.001,90,"), EmptyRow.Replace("100,90,", "100,"),
            EmptyRow.Replace("|100|", "|9|"), EmptyRow.Replace("1,2,3,4", "1,2,3"),
            EmptyRow.Replace("1,2,3,4", "1,2,0,4"), EmptyRow.Replace("|5|", "|-1|"),
            EmptyRow.Replace("~", ","), "012|009123456"
        };
        File.AppendAllText(Path.Combine(path, FileStem + ".txt"),
            String.Concat(invalid.Select((data, i) => Row(First + 2 + i, data))));
        var site = new Website();
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app);
            Check(result.draws.Length == 1 && result.draws[0].digits == "05515" && result.warning != null &&
                result.draws[0].combinations.SequenceEqual(new[] { "055 15","0 0","03 0","03 0" }) &&
                result.draws[0].participants.SequenceEqual(new[] { 1,2,3,4 }) &&
                result.draws[0].prizes[0] == "Приз, приз" && site.Calls.Count == 0, "Offline seed validation");
            foreach (var other in new[] { "stolotoshoe", "stolotorussian", "stoloto3" })
                Check((await app.HandleAsync("GET", "/api/archive", other, "", None)).StatusCode == 400, "Cross-game routing");
        }
    }

    private static async Task ResultsAndPrizes()
    {
        var path = DirectoryFor("published", Row(First, EmptyRow));
        var cache = Path.Combine(path, FileStem + "-cache.txt");
        var site = new Website { Produce = u => Page(Result(First + 6, fault: "future"), Result(First + 5, fault: "incomplete"),
            Result(First + 4, fault: "playing"), Result(First + 1, minute: 60), Result(First + 3, minute: 40),
            Result(First + 2, minute: 40), Result(First)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var result = await Read(app, true);
            Check(result.added == 3 && result.draws.Length == 4 && result.updatedAt != null &&
                result.draws.Select(d => d.id).SequenceEqual(new[] { First, First + 2, First + 3, First + 1 }) &&
                result.draws.All(d => d.combinations[1] == "0 0" && d.digits == "05515" && d.payouts[2] == 80 &&
                    d.prizes[0] == "Приз, приз" && d.ticketCount == 100), "Time order, equal times, zeroes or prizes");
            Check(site.Calls.Count == 1 && File.Exists(cache), "Separate cache and one request");
            var unchanged = await app.RefreshLiveAsync(Game, None);
            Check(!unchanged.Changed && unchanged.Succeeded && !unchanged.RequireRetry && unchanged.NewCount == 0 &&
                unchanged.Latest == First + 1 && unchanged.WebsiteLatest == First + 1, "Same result duplicated or max ID used");
            var good = File.ReadAllBytes(cache);
            foreach (var fault in new[] { "game","bad-format","too-many","structured","category","serialized","count",
                "cents","sum","index","separator" })
            {
                string f = fault;
                site.Produce = u => Page(Result(First + 7, game: f == "game" ? "fzp" : Source, fault: f));
                var ignored = await app.RefreshLiveAsync(Game, None);
                Check(!ignored.Succeeded && good.SequenceEqual(File.ReadAllBytes(cache)), "Bad result replaced valid cache: " + fault);
            }
            site.Produce = u => Page(Result(First + 1, fault: "conflict", minute: 60));
            var conflict = await Read(app, true);
            Check(conflict.warning != null && conflict.draws.Last().digits == "05515", "Changed confirmed digits");
        }
        using (var app = new StolotoTop3Archive(path, path, new Website(), Game))
        {
            var offline = await Read(app, true);
            Check(offline.warning != null && offline.draws.Length == 4 && offline.draws.Last().id == First + 1 &&
                offline.draws.Last().participants[3] == 4, "Offline cache lost payout or chronology");
        }
    }

    private static async Task Chronology()
    {
        var path = DirectoryFor("delayed", Row(3866, EmptyRow) + Row(3870, EmptyRow) + Row(3871, EmptyRow) + Row(3872, EmptyRow));
        var site = new Website { Produce = u => Page(Result(3900)) };
        using (var app = new StolotoTop3Archive(path, path, site, Game))
        {
            var first = await app.RefreshLiveAsync(Game, None);
            Check(first.Succeeded && first.NewCount == 1 && !first.RequireRetry && site.Calls.Count == 1,
                "Unpublished IDs treated as gaps");
            site.Produce = u => Page(Result(3867, minute: 40000));
            var delayed = await app.RefreshLiveAsync(Game, None);
            Check(delayed.Succeeded && delayed.NewCount == 1 && !delayed.RequireRetry && delayed.Latest == 3867 &&
                site.Calls.Count == 2, "Later result with smaller ID lost");
        }
        var dir = DirectoryFor("pages", Row(3901, EmptyRow));
        site = new Website { Produce = u => {
            int page = Int32.Parse(u.Query.Split('=').Last(), CultureInfo.InvariantCulture);
            return Json.Serialize(new { requestStatus = "success", hasMore = page < 5,
                draws = new[] { Result(3906 - page) } });
        }};
        using (var app = new StolotoTop3Archive(dir, dir, site, Game))
        {
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && result.RequireRetry && site.Calls.Count == 4 && result.Count == 5,
                "Chronological backfill was not bounded");
        }
        site.Calls.Clear();
        using (var app = new StolotoTop3Archive(dir, dir, site, Game))
        {
            var result = await app.RefreshLiveAsync(Game, None);
            Check(result.Succeeded && !result.RequireRetry && site.Calls.Count == 2 &&
                site.Calls.Last().Query.EndsWith("page=5", StringComparison.Ordinal), "Lost continuation after restart");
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
        var remove = new[] { 484, 1755, 3146, 3852, 3872 }.Where(i => i > expected.Keys.Min() && expected.ContainsKey(i)).Distinct().ToArray();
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
            Check(after.draws.Length == result.Count && result.Latest == after.draws.Last().id && !result.RequireRetry, "Wrong chronology or false gap");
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
        await Chronology();
        await Backfill();
        Console.WriteLine("Grab offline and embedded seed tests passed.");
        if (args.Length != 0) await Live(args[0]);
    }

    public static void Main(string[] args)
    {
        try { Run(args).GetAwaiter().GetResult(); }
        finally { if (Directory.Exists(Root)) Directory.Delete(Root, true); }
    }
}
