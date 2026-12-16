// Compile alongside the production classes. All writes are isolated; HTTP is simulated.
using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal static class LotterySharedArchiveTests
{
    private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    private const string First = "1,01.01.2026,01,02,03,04,05,06,07,08,01\n";
    private const string Second = "2,02.01.2026,02,03,04,05,06,07,08,09,02\n";
    private const string Third = "3,03.01.2026,01,02,03,04,05,06,07,08,03\n";
    private const string Fourth = "4,04.01.2026,02,03,04,05,06,07,08,09,04\n";

    private sealed class Server : HttpMessageHandler
    {
        internal string Text = First + Third;
        internal int Writes;
        internal int Conditional;
        internal bool Unavailable;
        private string Sha { get { return GitHubArchive.ComputeBlobSha(Encoding.UTF8.GetBytes(Text)); } }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
        {
            token.ThrowIfCancellationRequested();
            const string path = "Scripts/DrawArchives/super8/archive.txt";
            bool raw = request.RequestUri.Host == "raw.test";
            Assert(request.RequestUri.AbsolutePath.EndsWith("/" + path), "wrong archive");
            Assert(raw == (request.Headers.Authorization == null), "credential sent to public host");
            if (Unavailable) return new HttpResponseMessage(HttpStatusCode.ServiceUnavailable);
            if (raw)
            {
                if (request.Headers.IfNoneMatch.ToString() == "\"" + Sha + "\"")
                {
                    Conditional++;
                    return new HttpResponseMessage(HttpStatusCode.NotModified);
                }
                var response = Reply(Text);
                response.Headers.ETag = new System.Net.Http.Headers.EntityTagHeaderValue("\"" + Sha + "\"");
                return response;
            }
            if (request.Method == HttpMethod.Get)
                return Reply(Json.Serialize(new { type = "file", path, size = Encoding.UTF8.GetByteCount(Text),
                    sha = Sha, encoding = "base64", content = Convert.ToBase64String(Encoding.UTF8.GetBytes(Text)) }));
            Assert(request.Method == HttpMethod.Put, "unexpected method");
            var body = Json.Deserialize<System.Collections.Generic.Dictionary<string, object>>(
                await request.Content.ReadAsStringAsync());
            Assert((string)body["sha"] == Sha && (string)body["branch"] == "main", "stale write");
            if (++Writes == 1)
            {
                // Computer B finishes uploading while A is assembling the same archive.
                Text += Fourth;
                return new HttpResponseMessage(HttpStatusCode.Conflict);
            }
            Text = Encoding.UTF8.GetString(Convert.FromBase64String((string)body["content"]));
            return Reply(Json.Serialize(new { content = new { sha = Sha } }));
        }

        private static HttpResponseMessage Reply(string value)
        {
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(value, Encoding.UTF8) };
        }
    }

    private static void Assert(bool ok, string detail)
    {
        if (!ok) throw new Exception(detail);
    }

    private static async Task TestAsync()
    {
        var temp = Path.Combine(Path.GetTempPath(), "fc-shared-test-" + Guid.NewGuid().ToString("N"));
        var seed = Directory.CreateDirectory(Path.Combine(temp, "seed")).FullName;
        var a = Directory.CreateDirectory(Path.Combine(temp, "a")).FullName;
        var b = Directory.CreateDirectory(Path.Combine(temp, "b")).FullName;
        File.WriteAllText(Path.Combine(seed, "super8.txt"), First);
        var native = Path.Combine(a, "super8-windows-official-v1.json");
        var shared = Path.Combine(b, "super8-shared.txt");
        var input = new[] {
            new { id = 2, date = "2026-01-02", fields = new[] { new[] { 2,3,4,5,6,7,8,9 }, new[] { 2 } }, confirmedOnline = true },
            new { id = 5, date = "2026-01-05", fields = new[] { new[] { 1,2,3,4,5,6,7,8 }, new[] { 1 } }, confirmedOnline = false }
        };
        File.WriteAllText(native, Json.Serialize(new { version = 1, rows = input }));
        var server = new Server();
        var writer = new LotterySharedState();
        var reader = new LotterySharedState();
        var token = CancellationToken.None;
        using (var github = new GitHubArchive(server, new Uri("https://api.test"), new Uri("https://raw.test")))
        using (var publisher = new LotteryCalculatorArchive(a, seed))
        using (var client = new LotteryCalculatorArchive(b, seed))
        {
            await client.SyncSharedAsync("super8", reader, github, null, token);
            Assert(reader.Latest == 3 && server.Writes == 0, "reader published data");
            await client.SyncSharedAsync("super8", reader, github, null, token);
            Assert(server.Conditional == 1 && reader.Revision == 1, "conditional GET failed");
            Func<string> access = () => new string('x', 30);
            await publisher.SyncSharedAsync("super8", writer, github, access, token);
            Assert(server.Writes == 2 && server.Text == First + Second + Third + Fourth, "merge or privacy failure");
            await client.SyncSharedAsync("super8", reader, github, null, token);
            Assert(reader.Latest == 4 && reader.Revision == 2 && File.ReadAllText(shared) == server.Text, "second PC stale");
            var good = server.Text;
            foreach (var bad in new[] { First + Second, "invalid", First + First, First.Replace("08,", "18,") + Second + Third + Fourth })
            {
                server.Text = bad;
                bool rejected = false;
                try { await client.SyncSharedAsync("super8", reader, github, null, token); }
                catch (InvalidDataException) { rejected = true; }
                Assert(rejected && File.ReadAllText(shared) == good, "corrupt file or rollback accepted");
            }
            server.Unavailable = true;
            try { await client.SyncSharedAsync("super8", reader, github, null, token); throw new Exception("expected HTTP error"); }
            catch (GitHubArchiveException) { }
            using (var restart = new LotteryCalculatorArchive(b, seed))
            {
                var response = await restart.HandleAsync("GET", "/api/archive", "super8", "", token);
                var data = Json.Deserialize<System.Collections.Generic.Dictionary<string, object>>(response.Json);
                Assert(((System.Collections.ArrayList)data["rows"]).Count == 4, "offline restart failed");
            }
            Assert(server.Writes == 2, "unexpected additional writes");
        }
        Console.WriteLine("PASS: two clients, ETag, market data only, gap fill, concurrent writer, rollback, conflict, offline restart.");
    }

    private static void Main() { TestAsync().GetAwaiter().GetResult(); }
}
