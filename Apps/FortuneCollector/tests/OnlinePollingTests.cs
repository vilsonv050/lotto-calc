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

internal static class OnlinePollingTests
{
    private static readonly CultureInfo Culture = CultureInfo.InvariantCulture;
    private static readonly CancellationToken Token = CancellationToken.None;
    private const int SeedHead = 295;
    private const int SharedHead = SeedHead + 1;
    private const int FirstOfficialHead = SharedHead + 4;

    private sealed class GameFixture
    {
        internal readonly string Key, Product, Slug;
        internal readonly int[][] Fields;

        internal GameFixture(string key, string product, string slug, params int[] fieldSizes)
        {
            Key = key;
            Product = product;
            Slug = slug;
            Fields = fieldSizes.Select(size => Enumerable.Range(1, size).ToArray()).ToArray();
        }
    }

    private sealed class Site : HttpMessageHandler
    {
        private readonly GameFixture game;
        private readonly DateTime publishedAt = DateTime.UtcNow.AddHours(3);
        private readonly HashSet<int> details = new HashSet<int>();
        private int pageRequests, jsonRequests;
        internal int Latest = FirstOfficialHead;
        internal bool Unavailable;

        internal Site(GameFixture game) { this.game = game; }

        internal int PageRequests { get { return pageRequests; } }
        internal int JsonRequests { get { return jsonRequests; } }

        internal bool RequestedDetail(int id)
        {
            lock (details) return details.Contains(id);
        }

        internal string Rows(params int[] ids)
        {
            return String.Concat(ids.Select(id => String.Join(",", id.ToString(Culture),
                publishedAt.ToString("dd.MM.yyyy", Culture),
                String.Join(",", game.Fields.SelectMany(field => field).Select(number => number.ToString("D2", Culture)))) + "\n"));
        }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
        {
            token.ThrowIfCancellationRequested();
            var address = request.RequestUri;
            if (address.Host == "nloto.ru")
            {
                Expect(address.AbsolutePath.StartsWith("/lottery/" + game.Slug + "/history", StringComparison.Ordinal),
                    game, "HTML path uses the wrong lottery");
                Interlocked.Increment(ref pageRequests);
                return Reply(Unavailable ? HttpStatusCode.ServiceUnavailable : HttpStatusCode.Forbidden);
            }

            string prefix = "/_next/image/napi/v2/products/" + game.Product + "/draws/";
            Expect(address.Host == "static.nationallottery.ru" && address.AbsolutePath.StartsWith(prefix, StringComparison.Ordinal),
                game, "JSON path uses the wrong lottery");
            Interlocked.Increment(ref jsonRequests);
            if (Unavailable) return Reply(HttpStatusCode.ServiceUnavailable);

            string route = address.AbsolutePath.Substring(prefix.Length);
            string date = publishedAt.ToString("yyyy-MM-dd'T'HH:mm:ss", Culture);
            var main = game.Fields[0];
            var sub = game.Fields.ElementAtOrDefault(1);
            var third = game.Fields.ElementAtOrDefault(2);
            if (route == "history")
            {
                Expect(address.Query.StartsWith("?page=0&size=", StringComparison.Ordinal), game, "unexpected JSON history page");
                var content = Enumerable.Range(SharedHead + 1, Latest - SharedHead).Reverse().Select(id => new
                {
                    productId = game.Product,
                    drawNum = id.ToString("D6", Culture),
                    drawDate = date,
                    datePublicationResults = date,
                    combination = new { main, sub, third }
                }).ToArray();
                return Reply(HttpStatusCode.OK, new { content, totalPages = 1 });
            }

            var parts = route.Split('/');
            int detailId = 0;
            Expect(parts.Length == 2 && parts[0].Length == 6 && parts[1] == "details" &&
                Int32.TryParse(parts[0], NumberStyles.None, Culture, out detailId), game, "unexpected JSON detail route");
            lock (details) details.Add(detailId);
            if (detailId > Latest) return Reply(HttpStatusCode.NotFound);
            return Reply(HttpStatusCode.OK, new
            {
                productId = game.Product,
                drawNumber = parts[0],
                drawDate = date,
                datePublicationResults = date,
                main,
                sub,
                third,
                basePrice = 100,
                digitalDetails = new[] { new
                {
                    categoryNumber = 1,
                    guessedNumberMainFieldCount = main.Length,
                    secondGuessedNumberMainFieldCount = 0,
                    guessedNumberAdditionalFieldCount = sub == null ? 0 : sub.Length,
                    guessedNumberThirdFieldCount = third == null ? 0 : third.Length,
                    ticketWinAmount = 125,
                    winCombinationCount = 1,
                    sumWinAmount = 125
                } }
            });
        }

        private static Task<HttpResponseMessage> Reply(HttpStatusCode status, object payload = null)
        {
            var response = new HttpResponseMessage(status);
            if (payload != null)
                response.Content = new StringContent(new JavaScriptSerializer().Serialize(payload), Encoding.UTF8, "application/json");
            return Task.FromResult(response);
        }
    }

    private sealed class Snapshot
    {
        public LotteryCalculatorArchive.Draw[] rows { get; set; }
        public int missingCount { get; set; }
    }

    private static void Expect(bool condition, GameFixture game, string message)
    {
        if (!condition) throw new Exception(game.Key + ": " + message);
    }

    private static async Task<Snapshot> ReadAsync(LotteryCalculatorArchive archive, GameFixture game)
    {
        var response = await archive.HandleAsync("GET", "/api/archive", game.Key, "", Token);
        Expect(response.StatusCode == 200, game, "archive read failed");
        return new JavaScriptSerializer().Deserialize<Snapshot>(response.Json);
    }

    private static async Task CheckAsync(string temp, GameFixture game)
    {
        string root = Path.Combine(temp, game.Key);
        string seed = Directory.CreateDirectory(Path.Combine(root, "seed")).FullName;
        string data = Directory.CreateDirectory(Path.Combine(root, "data")).FullName;
        var site = new Site(game);
        // Keep the first two gaps outside the recent-results window.
        var seedIds = Enumerable.Range(1, SeedHead).Where(id => id != 2 && id != 4).ToArray();
        File.WriteAllText(Path.Combine(seed, game.Key + ".txt"), site.Rows(seedIds));
        File.WriteAllText(Path.Combine(data, game.Key + "-shared.txt"), site.Rows(3, SharedHead));

        using (var archive = new LotteryCalculatorArchive(data, seed, site))
        {
            var bundled = await ReadAsync(archive, game);
            Expect(bundled.rows.Select(row => row.id).SequenceEqual(seedIds.Concat(new[] { SharedHead })) &&
                bundled.missingCount == 2,
                game, "seed and shared archive should be usable offline with two internal gaps");
            Expect(site.PageRequests == 0 && site.JsonRequests == 0, game, "offline archive unexpectedly called the site");

            var first = await archive.RefreshLiveAsync(game.Key, Token);
            Expect(first.Succeeded && first.Changed && first.Latest == FirstOfficialHead && first.NewCount == 6 &&
                first.CheckedAtUtc.HasValue && !first.RequireRetry, game, "initial polling did not fill all gaps and extend the archive");
            Expect(site.PageRequests > 0 && site.JsonRequests > 0, game, "official JSON fallback was not used");
            Expect(site.RequestedDetail(2) && site.RequestedDetail(4), game, "draws before the end of the seed were not polled");
            var repaired = await ReadAsync(archive, game);
            Expect(repaired.rows.Select(row => row.id).SequenceEqual(Enumerable.Range(1, FirstOfficialHead)) &&
                repaired.missingCount == 0,
                game, "repaired archive is incomplete");
            Expect(repaired.rows.Where(row => row.id == 2 || row.id == 4).All(row => row.confirmedOnline && row.verified),
                game, "historical draws were not marked as verified by the official site");

            int priorRequests = site.JsonRequests;
            var unchanged = await archive.RefreshLiveAsync(game.Key, Token);
            Expect(unchanged.Succeeded && !unchanged.Changed && unchanged.NewCount == 0 &&
                unchanged.Latest == FirstOfficialHead && site.JsonRequests > priorRequests,
                game, "polling stopped after filling gaps or emitted a duplicate update");

            site.Latest++;
            var newDraw = await archive.RefreshLiveAsync(game.Key, Token);
            Expect(newDraw.Succeeded && newDraw.Changed && newDraw.Latest == site.Latest && newDraw.NewCount == 1,
                game, "subsequent draw was missed");

            site.Unavailable = true;
            var failed = await archive.RefreshLiveAsync(game.Key, Token);
            Expect(!failed.Succeeded && !failed.Changed && failed.RequireRetry && failed.Latest == site.Latest,
                game, "outage should retain the latest draw and request a retry");
            var offline = await ReadAsync(archive, game);
            Expect(offline.rows.Length == site.Latest && offline.missingCount == 0, game, "outage caused data loss");

            site.Latest++;
            site.Unavailable = false;
            var recovered = await archive.RefreshLiveAsync(game.Key, Token);
            Expect(recovered.Succeeded && recovered.Changed && recovered.Latest == site.Latest && recovered.NewCount == 1 &&
                !recovered.RequireRetry, game, "site recovery did not resume polling");
        }

        using (var restart = new LotteryCalculatorArchive(data, seed, new Site(game) { Unavailable = true }))
        {
            var persisted = await ReadAsync(restart, game);
            Expect(persisted.rows.Select(row => row.id).SequenceEqual(Enumerable.Range(1, site.Latest)) &&
                persisted.missingCount == 0,
                game, "restart did not retain the complete archive");
        }
        Console.WriteLine("PASS: " + game.Key);
    }

    private static void Main()
    {
        var games = new[]
        {
            new GameFixture("top", "107011", "digital-12x24", 12),
            new GameFixture("trilogy", "102141", "digital-trilogy", 4, 2, 1),
            new GameFixture("super8", "108031", "digital-8x20-super8", 8, 1),
            new GameFixture("great8", "109031", "digital-8x20", 8, 1),
            new GameFixture("big8", "103151", "digital-8x20-big8", 8, 1),
            new GameFixture("bank8", "112031", "digital-8x20-bank8", 8, 1)
        };
        string temp = Directory.CreateDirectory(Path.Combine(Path.GetTempPath(), "fc-online-polling-test-" +
            Guid.NewGuid().ToString("N"))).FullName;
        try
        {
            foreach (var game in games) CheckAsync(temp, game).GetAwaiter().GetResult();
            Console.WriteLine("PASS: all six archives fill historical gaps and continue polling after outages.");
        }
        finally
        {
            Directory.Delete(temp, true);
        }
    }
}
