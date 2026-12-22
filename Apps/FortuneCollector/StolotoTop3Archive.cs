using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Security.Authentication;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

// One instance per Stoloto game. Each instance has its own feed, cache and writer.
// Retain the original class name for the existing Top-3 host and tests.
// GET is local only. UI refresh and the scheduler share one writer.
internal sealed class StolotoTop3Archive : IDisposable
{
    private readonly string key, title, feed, source;
    private readonly bool all, rapido, six, seven, paired, mini, bigSport, hunt, challenge, keno, retryRange;
    private readonly bool combo, change, express, moment, alfa, lite, russian, loto, shoe, grab;
    private int LotoSize { get { return shoe ? 45 : 90; } }
    private bool grabHasMore;
    private static readonly string[] EightPlusLabels = { "8+1", "8", "7+1", "7", "6+1", "6", "5+1", "5", "4+1" };
    private bool IsTicketGame { get { return combo || change || express || moment || alfa || lite || loto || grab; } }
    private static readonly string[] ExpressLabels = { "Джекпот", "Первыйтур", "Второйтур", "Третийтур", "Четвертыйтур" };
    private const int KenoCategories = 56;
    private static readonly string[] ChallengeLabels = { "2+2", "1+2", "2+1", "0+2", "2+0", "1+1", "1+0", "0+1" };
    private readonly int plusSize;
    private bool IsPlus { get { return plusSize != 0; } }
    // Category order is not lexicographic: 2+2 precedes 3+1, 1+2 precedes 2+1.
    private static readonly string[] BigSportLabels = {
        "5+2", "5+1", "5+0", "4+2", "4+1", "4+0", "3+2", "2+2", "3+1", "3+0", "1+2", "2+1", "2+0", "1+1", "1+0"
    };
    // The order of symmetric match categories is shared by 4/20, Mini and Hunt.
    private static readonly string[] PairMatches = { "44", "43", "42", "41", "40", "33", "32", "31", "30", "22", "21", "20" };
    private readonly int firstDraw;
    private readonly DateTime epoch;
    private const int PageSize = 50;
    private const int BackfillPages = 3;
    private const string FeedRoot = "https://www.lotonews.ru/local/ajax/api/arhive/?game=";
    private const string Stamp = "# updatedAt=";
    private const string LocalFormat = "yyyy-MM-dd HH:mm:ss";
    private static readonly CultureInfo Culture = CultureInfo.InvariantCulture;
    private static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);
    private static readonly TimeSpan Moscow = TimeSpan.FromHours(3);
    private readonly string seedPath, cachePath;
    private readonly HttpClient http;
    private readonly SemaphoreSlim writer = new SemaphoreSlim(1, 1);
    private volatile string lastWarning;
    private int nextGap;
    private const int SevenPlaceholder = 15154;
    private DateTime retrySevenAfterUtc;

    private sealed class Draw
    {
        internal int id;
        internal string date, time, digits, ticket;
        internal int[] numbers, second, rounds, notPlayed;
        internal int ticketCount;
        internal int[] participants;
        internal string[] combinations, prizes;
        internal bool isExpress;
        internal int bonus, column;
        internal string parity;
        internal decimal? price;
        internal decimal[] payouts;

        internal object Payload()
        {
            if (combinations != null) return new { id, date, time, digits, combinations, price, payouts, ticketCount, participants, prizes };
            if (notPlayed != null) return new { id, date, time, numbers, price, payouts, rounds, notPlayed };
            if (isExpress) return new { id, date, time, numbers, price, payouts, rounds };
            if (column != 0) return new { id, date, time, digits, numbers, column, parity, price, payouts };
            if (second != null) return new { id, date, time, numbers, second, price, payouts };
            if (bonus != 0) return new { id, date, time, numbers, bonus, price, payouts };
            if (numbers != null) return new { id, date, time, numbers, price, payouts };
            return new { id, date, time, digits, ticket };
        }

        internal string Fields()
        {
            if (combinations != null)
                return String.Join(",", combinations) + "|" + price.Value.ToString(Culture) + "|" +
                    String.Join(",", payouts.Select(n => n.ToString(Culture))) + "|" + ticketCount.ToString(Culture) + "|" +
                    String.Join(",", participants.Select(n => n.ToString(Culture))) + "|" + String.Join("~", prizes);
            if (numbers == null) return digits + "|" + ticket;
            string values = String.Join(",", numbers.Select(n => n.ToString(Culture)));
            if (column != 0) values = digits + "|" + values + "|" + column.ToString(Culture) + "|" + parity;
            if (second != null) values += "|" + String.Join(",", second.Select(n => n.ToString(Culture)));
            if (bonus != 0) values += "|" + bonus.ToString(Culture);
            return values + "|" + (price.HasValue ? price.Value.ToString(Culture) : "") + "|" +
                (payouts == null ? "" : String.Join(",", payouts.Select(n => n.ToString(Culture)))) +
                (isExpress || notPlayed != null ? "|" + (rounds == null ? "" : String.Join(",", rounds.Select(n => n.ToString(Culture)))) : "") +
                (notPlayed == null ? "" : "|" + String.Join(",", notPlayed.Select(n => n.ToString(Culture))));
        }

        internal bool Conflicts(Draw earlier)
        {
            if (date != earlier.date || time != earlier.time || digits != earlier.digits ||
                (ticket != null && earlier.ticket != null && ticket != earlier.ticket)) return true;
            if (combinations != null)
                return earlier.combinations == null || !combinations.SequenceEqual(earlier.combinations) ||
                    price != earlier.price || ticketCount != earlier.ticketCount || !participants.SequenceEqual(earlier.participants) ||
                    !payouts.SequenceEqual(earlier.payouts) || !prizes.SequenceEqual(earlier.prizes);
            if (column != earlier.column || parity != earlier.parity) return true;
            if (rounds != null && earlier.rounds != null && !rounds.SequenceEqual(earlier.rounds)) return true;
            if (numbers == null) return earlier.numbers != null;
            if ((second == null) != (earlier.second == null) ||
                (second != null && !second.SequenceEqual(earlier.second))) return true;
            if (earlier.numbers == null || bonus != earlier.bonus || !numbers.SequenceEqual(earlier.numbers) ||
                (price.HasValue && earlier.price.HasValue && price != earlier.price)) return true;
            if (payouts != null && earlier.payouts != null)
            {
                if (payouts.Length != earlier.payouts.Length) return true;
                for (int i = 0; i < payouts.Length; i++)
                    if (payouts[i] > 0 && earlier.payouts[i] > 0 && payouts[i] != earlier.payouts[i]) return true;
            }
            return false;
        }

        // Missing optional data may be filled later. Never downgrade a published value.
        internal bool EnrichFrom(Draw earlier)
        {
            if (numbers == null) return earlier.ticket == null && ticket != null;
            if (rounds == null) rounds = earlier.rounds;
            if (!price.HasValue) price = earlier.price;
            if (payouts == null) payouts = earlier.payouts;
            if (payouts != null && earlier.payouts != null)
                for (int i = 0; i < payouts.Length; i++)
                    if (payouts[i] == 0) payouts[i] = earlier.payouts[i];
            return (rounds != null && earlier.rounds == null) || price != earlier.price || (payouts != null &&
                (earlier.payouts == null || !payouts.SequenceEqual(earlier.payouts)));
        }
    }

    private sealed class State
    {
        internal readonly SortedDictionary<int, Draw> Rows = new SortedDictionary<int, Draw>();
        internal readonly SortedDictionary<int, Draw> Delta = new SortedDictionary<int, Draw>();
        internal readonly List<string> Warnings = new List<string>();
        internal DateTime? Checked;
        internal bool CacheUnreadable;
        internal int Latest, Floor, GrabAnchor, GrabPage;

        internal bool Merge(Draw draw, bool delta)
        {
            Draw previous;
            if (Rows.TryGetValue(draw.id, out previous))
            {
                if (draw.Conflicts(previous))
                {
                    if (!Warnings.Any(w => w.StartsWith("Расхождение", StringComparison.Ordinal)))
                        Warnings.Add("Расхождение по тиражу №" + draw.id + ". Сохранены прежние результаты.");
                    return false;
                }
                if (!draw.EnrichFrom(previous)) return false;
            }
            Rows[draw.id] = draw;
            if (delta) Delta[draw.id] = draw;
            Latest = Math.Max(Latest, draw.id);
            return true;
        }
    }

    internal StolotoTop3Archive(string settingsDirectory, string seedDirectory, string game = "stoloto3")
        : this(settingsDirectory, seedDirectory, new HttpClientHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            SslProtocols = SslProtocols.Tls12,
            AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate
        }, game) { }

    internal StolotoTop3Archive(string settingsDirectory, string seedDirectory, HttpMessageHandler handler,
        string game = "stoloto3")
    {
        key = game;
        string file;
        switch (game)
        {
            case "stoloto3":
                source = "top-3"; file = "stoloto-top3"; title = "«Топ-3»";
                firstDraw = 267756; epoch = new DateTime(2026, 9, 8);
                break;
            case "stolotoall":
                all = true; source = "vin"; file = "stoloto-all"; title = "«Всё или ничего»";
                firstDraw = 181086; epoch = new DateTime(2026, 8, 5);
                break;
            case "stolotorapido":
                rapido = true; source = "rapido2"; file = "stoloto-rapido-start"; title = "«Рапидо Старт»";
                firstDraw = 175379; epoch = new DateTime(2026, 3, 23);
                break;
            case "stolotodrive":
                // The hyphenated feed covers both sides of the 20951/20952 transition.
                rapido = retryRange = true; source = "rapido-drive"; file = "stoloto-rapido-drive";
                title = "«Рапидо Драйв»"; firstDraw = 14004; epoch = new DateTime(2025, 8, 9);
                break;
            case "stolotoultra":
                // Ultra also needs the hyphenated identifier for draws through 34377.
                rapido = retryRange = true; source = "rapido-ultra"; file = "stoloto-rapido-ultra";
                title = "«Рапидо Ультра»"; firstDraw = 32550; epoch = new DateTime(2026, 6, 15);
                break;
            case "stolotopro":
                // The historical "rapido" feed also includes the current Pro draws.
                rapido = retryRange = true; source = "rapido"; file = "stoloto-rapido-pro";
                title = "«Рапидо Про»"; firstDraw = 364503; epoch = new DateTime(2026, 7, 7);
                break;
            case "stolotosix":
                six = retryRange = true; source = "6x45"; file = "stoloto-6x45";
                title = "«Спортлото 6 из 45»"; firstDraw = 4769; epoch = new DateTime(2019, 11, 20);
                break;
            case "stolotofour":
                paired = retryRange = true; source = "4x20"; file = "stoloto-4x20";
                title = "«Спортлото 4 из 20»"; firstDraw = 2015; epoch = new DateTime(2020, 7, 8);
                break;
            case "stolotomini":
                mini = paired = retryRange = true; source = "4x20mini"; file = "stoloto-4x20mini";
                title = "«Мини 4 из 20»"; firstDraw = 1; epoch = new DateTime(2026, 5, 20);
                break;
            case "stolotoseven":
                // Historical and current series share the same 7x49 payload identifier.
                seven = retryRange = true; source = "7x49"; file = "stoloto-7x49new";
                title = "«Спортлото 7 из 49»"; firstDraw = 9763; epoch = new DateTime(2019, 10, 21);
                break;
            case "stolotosixplus":
                plusSize = 6; retryRange = true; source = "6x45plus"; file = "stoloto-6x45plus";
                title = "«Спортлото 6 из 45 Плюс»"; firstDraw = 1; epoch = new DateTime(2026, 3, 23);
                break;
            case "stolotofiveplus":
                plusSize = 5; retryRange = true; source = "5x36plus"; file = "stoloto-5x36plus";
                title = "«Спортлото 5 из 36»"; firstDraw = 156757; epoch = new DateTime(2026, 4, 3);
                break;
            case "stolotobigsport":
                bigSport = paired = retryRange = true; source = "5x2"; file = "stoloto-5x2";
                title = "«Большое Спортлото»"; firstDraw = 1; epoch = new DateTime(2022, 4, 12);
                break;
            case "stolotohunt":
                hunt = paired = retryRange = true; source = "oxota"; file = "stoloto-oxota";
                title = "«Охота»"; firstDraw = 35182; epoch = new DateTime(2026, 2, 28);
                break;
            case "stolotochallenge":
                // The same drawing appears under dvazhdydva. Use only one feed and cache.
                challenge = paired = retryRange = true; source = "oxota-vyzov"; file = "stoloto-oxota-vyzov";
                title = "«Охота. Вызов»"; firstDraw = 332110; epoch = new DateTime(2026, 7, 8);
                break;
            case "stolotokeno":
                keno = retryRange = true; source = "keno2"; file = "stoloto-keno2";
                title = "«КЕНО»"; firstDraw = 318643; epoch = new DateTime(2026, 2, 28);
                break;
            case "stolotocombo":
                // Both ticket designs share a drawing. Do not fetch crazycombo a second time.
                combo = retryRange = true; source = "ostatki-sladki"; file = "stoloto-ostatki-sladki";
                title = "«Остатки сладки»"; firstDraw = 12707; epoch = new DateTime(2025, 10, 22);
                break;
            case "stolotochange":
                change = retryRange = true; source = "udachanasdachu"; file = "stoloto-udachanasdachu";
                title = "«Удача на сдачу»"; firstDraw = 418; epoch = new DateTime(2024, 3, 18);
                break;
            case "stolotoexpress":
                express = retryRange = true; source = "rocketbingo"; file = "stoloto-rocketbingo";
                title = "«Русское лото Экспресс»"; firstDraw = 58414; epoch = new DateTime(2024, 5, 25);
                break;
            case "stolotomoment":
                moment = rapido = retryRange = true; source = "lovi_moment"; file = "stoloto-lovi_moment";
                title = "«Лови момент»"; firstDraw = 1; epoch = new DateTime(2026, 2, 7);
                break;
            case "stolotoalfa":
                alfa = paired = retryRange = true; source = "4x20alfa"; file = "stoloto-4x20alfa";
                title = "«4×20 Альфа»"; firstDraw = 1; epoch = new DateTime(2026, 12, 3);
                break;
            case "stolotolite":
                // This alias includes draw 1. The public 5x36lite archive starts at draw 2.
                lite = retryRange = true; source = "5x36lite2"; file = "stoloto-5x36lite";
                title = "«5×36»"; firstDraw = 1; epoch = new DateTime(2026, 3, 14);
                break;
            case "stolotorussian":
                russian = loto = retryRange = true; source = "ruslotto"; file = "stoloto-ruslotto";
                title = "«Русское лото»"; firstDraw = 891; epoch = new DateTime(2011, 11, 6);
                break;
            case "stolotohome":
                loto = retryRange = true; source = "gzhl"; file = "stoloto-gzhl";
                title = "«Жилищная лотерея»"; firstDraw = 1; epoch = new DateTime(2012, 12, 1);
                break;
            case "stolotoring":
                express = retryRange = true; source = "goldenring"; file = "stoloto-goldenring";
                title = "«Золотое кольцо от Русского лото»"; firstDraw = 1; epoch = new DateTime(2026, 8, 4);
                break;
            case "stolotoshoe":
                shoe = loto = retryRange = true; source = "fzp"; file = "stoloto-fzp";
                title = "«Золотая подкова»"; firstDraw = 471; epoch = new DateTime(2024, 9, 7);
                break;
            case "stolotograb":
                grab = retryRange = true; source = "spec"; file = "stoloto-spec";
                title = "«ХочуСхвачу»"; firstDraw = 476; epoch = new DateTime(2020, 6, 3);
                break;
            default:
                throw new ArgumentOutOfRangeException("game");
        }
        feed = FeedRoot + source + "&count=" + PageSize.ToString(Culture) + "&page=1";
        if (String.IsNullOrEmpty(settingsDirectory))
            settingsDirectory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "FortuneCollector");
        cachePath = Path.Combine(settingsDirectory, file + "-cache.txt");
        seedPath = String.IsNullOrEmpty(seedDirectory) ? null : Path.Combine(seedDirectory, file + ".txt");
        http = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(12), MaxResponseContentBufferSize = (keno ? 2 : 1) * 1024 * 1024 };
        http.DefaultRequestHeaders.Accept.ParseAdd("application/json");
        http.DefaultRequestHeaders.CacheControl = new System.Net.Http.Headers.CacheControlHeaderValue { NoCache = true };
        http.DefaultRequestHeaders.UserAgent.ParseAdd("FortuneCollector/1.0");
    }

    private static LotteryCalculatorResponse Response(int code, object value)
    {
        var json = new JavaScriptSerializer { MaxJsonLength = 128 * 1024 * 1024, RecursionLimit = 32 };
        return new LotteryCalculatorResponse(code, json.Serialize(value));
    }

    internal async Task<LotteryCalculatorResponse> HandleAsync(string method, string path, string game, string body,
        CancellationToken token)
    {
        token.ThrowIfCancellationRequested();
        if (game != key) return Response(400, new { error = "Выберите " + title + "." });
        bool refresh = path == "/api/refresh";
        if (!refresh && path != "/api/archive") return Response(404, new { error = "Адрес не найден." });
        if (method != (refresh ? "POST" : "GET")) return Response(405, new { error = "Метод не поддерживается." });
        var requestedAt = DateTime.UtcNow;
        // spec uses chronological order instead of consecutive draw numbers.
        var schedule = refresh && !grab ? new Dictionary<int, DateTimeOffset>() : null;
        LotteryCalculatorRefresh result = null;
        if (refresh)
        {
            result = await RefreshAsync(game, token, schedule).ConfigureAwait(false);
            if (result.Busy) return Response(409, new { verified = false, error = "Сверка " + title + " уже идёт." });
        }
        return await Task.Run(() =>
        {
            var state = Load(token);
            int added = result == null ? 0 : result.NewCount;
            string warning = result == null ? lastWarning : result.Message;
            if (!String.IsNullOrEmpty(warning)) state.Warnings.Add(warning);
            if (state.Rows.Count == 0)
                return Response(503, new { verified = false, draws = new Draw[0], updatedAt = (string)null, added = 0,
                    error = "Нет сохранённых завершённых тиражей " + title + ". Повторите обновление при наличии сети." });
            // Only this POST can confirm this snapshot. A recent cached timestamp, a
            // partial backfill or a previously successful background poll is insufficient.
            bool verified = result != null && result.Succeeded && !result.RequireRetry &&
                state.Warnings.Count == 0 && state.Checked.HasValue && state.Checked.Value >= requestedAt &&
                state.Checked == result.CheckedAtUtc && result.Count == state.Rows.Count &&
                result.WebsiteLatest > 0 && result.WebsiteLatest == result.Latest && result.Latest == LatestId(state);
            if (String.IsNullOrEmpty(warning))
            {
                if (!state.Checked.HasValue || state.Checked.Value < DateTime.UtcNow.AddMinutes(-5))
                    state.Warnings.Add("Показан локальный архив. Свежие результаты ещё не проверены.");
                else if (verified && added == 0)
                    state.Warnings.Add("Архив сверен с сайтом. Новых завершённых тиражей нет.");
            }
            var payload = new Dictionary<string, object>
            {
                { "draws", OrderedDraws(state).Select(row => row.Payload()) }, { "updatedAt", state.Checked.HasValue ? state.Checked.Value.ToString("o", Culture) : null },
                { "added", added }
            };
            if (refresh) payload["verified"] = verified;
            DateTimeOffset next;
            if (verified && schedule != null && schedule.TryGetValue(result.Latest + 1, out next))
                payload["nextDrawAt"] = next.UtcDateTime.ToString("o", Culture);
            if (state.Warnings.Count != 0) payload["warning"] = String.Join(" ", state.Warnings.Distinct());
            return Response(200, payload);
        }, token).ConfigureAwait(false);
    }

    internal Task<LotteryCalculatorRefresh> RefreshLiveAsync(string gameKey, CancellationToken token)
    {
        return RefreshAsync(gameKey, token, null);
    }

    private async Task<LotteryCalculatorRefresh> RefreshAsync(string gameKey, CancellationToken token,
        Dictionary<int, DateTimeOffset> schedule)
    {
        if (gameKey != key) throw new ArgumentException("Выберите " + title + ".");
        if (!await writer.WaitAsync(0, token).ConfigureAwait(false)) return new LotteryCalculatorRefresh { Busy = true };
        try
        {
            var result = await Task.Run(() => UpdateAsync(token, schedule), token).ConfigureAwait(false);
            if (!result.Busy) lastWarning = result.Message;
            return result;
        }
        finally { writer.Release(); }
    }

    // spec draw IDs are allocated before sales close. A draw can take place
    // weeks after larger IDs, so the latest result and new pages follow time.
    private IEnumerable<Draw> OrderedDraws(State state)
    {
        if (!grab) return state.Rows.Values;
        return state.Rows.Values.OrderBy(d => d.date, StringComparer.Ordinal)
            .ThenBy(d => d.time, StringComparer.Ordinal).ThenBy(d => d.id);
    }

    private static int CompareTime(Draw a, Draw b)
    {
        int day = String.CompareOrdinal(a.date, b.date);
        return day == 0 ? String.CompareOrdinal(a.time, b.time) : day;
    }

    private static Draw LastByTime(IEnumerable<Draw> rows)
    {
        Draw last = null;
        foreach (var row in rows)
            if (last == null || CompareTime(row, last) > 0 ||
                (CompareTime(row, last) == 0 && row.id > last.id)) last = row;
        return last;
    }

    private int LatestId(State state)
    {
        return grab && state.Rows.Count > 0 ? LastByTime(state.Rows.Values).id : state.Latest;
    }

    private static void AdvanceGrabPage(State state, List<Draw> page, bool more)
    {
        Draw anchor;
        if (state.GrabAnchor == 0 || !state.Rows.TryGetValue(state.GrabAnchor, out anchor) ||
            !more || page.Any(row => CompareTime(row, anchor) <= 0))
        {
            state.GrabAnchor = state.GrabPage = 0;
            return;
        }
        state.GrabPage++;
    }

    private async Task<LotteryCalculatorRefresh> UpdateAsync(CancellationToken token, Dictionary<int, DateTimeOffset> schedule)
    {
        var result = new LotteryCalculatorRefresh { RequireRetry = true };
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(cachePath));
            // File sharing also protects two processes using the same profile.
            FileStream lease;
            try
            {
                lease = new FileStream(cachePath + ".lock", FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None,
                    1, FileOptions.DeleteOnClose);
            }
            catch (IOException e)
            {
                if ((e.HResult & 0xFFFF) == 32 || (e.HResult & 0xFFFF) == 33)
                    return new LotteryCalculatorRefresh { Busy = true };
                throw;
            }
            using (lease)
            {
                var state = Load(token);
                result.Latest = LatestId(state);
                result.Count = state.Rows.Count;
                result.CheckedAtUtc = state.Checked;
                if (state.CacheUnreadable) throw new IOException();
                bool changed = false;
                bool pending = false;
                try
                {
                    using (var deadline = CancellationTokenSource.CreateLinkedTokenSource(token))
                    {
                        deadline.CancelAfter(TimeSpan.FromSeconds(25));
                        var latest = await FetchAsync(feed, firstDraw, Int32.MaxValue, deadline.Token, schedule).ConfigureAwait(false);
                        if (latest.Count == 0) throw new InvalidDataException();
                        if (grab)
                        {
                            var newest = LastByTime(latest);
                            var previous = LastByTime(state.Rows.Values);
                            if (previous != null && CompareTime(newest, previous) < 0) throw new InvalidDataException();
                            result.WebsiteLatest = newest.id;
                            if (previous != null && state.GrabAnchor == 0)
                            {
                                state.GrabAnchor = previous.id;
                                state.GrabPage = 1;
                                AdvanceGrabPage(state, latest, grabHasMore);
                            }
                        }
                        else
                        {
                            result.WebsiteLatest = latest.Max(d => d.id);
                            if (result.WebsiteLatest < state.Latest)
                            {
                                result.WebsiteLatest = 0;
                                throw new InvalidDataException();
                            }
                        }
                        // A partial installation must not cause the client to replay months of older draws.
                        if (state.Floor == 0) state.Floor = latest.Min(d => d.id);
                        foreach (var draw in latest)
                            if (grab || draw.id >= state.Floor) changed |= state.Merge(draw, true);
                        for (int page = 0; page < BackfillPages; page++)
                        {
                            if (grab && state.GrabAnchor != 0)
                            {
                                string older = feed.Substring(0, feed.Length - 1) + state.GrabPage.ToString(Culture);
                                var rows = await FetchAsync(older, firstDraw, Int32.MaxValue, deadline.Token).ConfigureAwait(false);
                                foreach (var draw in rows) changed |= state.Merge(draw, true);
                                AdvanceGrabPage(state, rows, grabHasMore);
                                continue;
                            }
                            int to = FindGap(state, nextGap);
                            if (to < state.Floor) { nextGap = 0; break; }
                            int from = Math.Max(state.Floor, to - PageSize + 1);
                            if (!retryRange) nextGap = from - 1;
                            string url = feed + "&from=" + from.ToString(Culture) + "&to=" + to.ToString(Culture);
                            foreach (var draw in await FetchAsync(url, from, to, deadline.Token).ConfigureAwait(false))
                                changed |= state.Merge(draw, true);
                            // Keep a failed range available for the next refresh.
                            if (retryRange) nextGap = from - 1;
                        }
                    }
                }
                catch (Exception e)
                {
                    token.ThrowIfCancellationRequested();
                    if (!(e is HttpRequestException || e is OperationCanceledException || e is WebException ||
                          e is IOException || e is InvalidDataException || e is ArgumentException ||
                          e is InvalidOperationException || e is DecoderFallbackException)) throw;
                    if (result.WebsiteLatest == 0)
                    {
                        result.Message = "Не удалось получить свежие тиражи " + title + ". Показаны сохранённые результаты.";
                        return result;
                    }
                    pending = true;
                    state.Warnings.Add("Свежие тиражи получены. Не удалось завершить догрузку истории.");
                }
                pending |= state.GrabAnchor != 0 || FindGap(state, 0) >= state.Floor;
                if (seven && state.Floor <= SevenPlaceholder && state.Latest >= SevenPlaceholder &&
                    !state.Rows.ContainsKey(SevenPlaceholder) && retrySevenAfterUtc > DateTime.UtcNow)
                    state.Warnings.Add("Источник не опубликовал числа тиража №15154. Прочие тиражи обновляются.");
                if (pending) state.Warnings.Add("В архиве есть пропуски. Догрузка продолжится при следующей проверке.");
                state.Checked = DateTime.UtcNow;
                Save(state, token);
                result.NewCount = state.Rows.Count - result.Count;
                result.Changed = changed;
                result.Count = state.Rows.Count;
                result.Latest = LatestId(state);
                result.CheckedAtUtc = state.Checked;
                result.Succeeded = true;
                result.RequireRetry = pending;
                if (state.Warnings.Count > 0) result.Message = String.Join(" ", state.Warnings.Distinct());
            }
        }
        catch (Exception e)
        {
            token.ThrowIfCancellationRequested();
            if (!(e is IOException || e is UnauthorizedAccessException || e is InvalidDataException)) throw;
            result.Message = "Не удалось сохранить обновление " + title + ". Показан прежний локальный архив.";
        }
        return result;
    }

    private int FindGap(State state, int cursor)
    {
        int upper = cursor == 0 ? state.Latest : Math.Min(cursor, state.Latest);
        // Only the verified seed range has known published IDs. Above it the
        // chronological scan handles delayed draws without inventing gaps.
        if (grab) upper = Math.Min(upper, 3872);
        for (int i = upper; i >= state.Floor; i--)
        {
            // Russian Lotto numbering goes directly from 1487 to 1489.
            if (russian && i == 1488) continue;
            if (grab && (i == 2549 || (i >= 3867 && i <= 3869))) continue;
            if (seven && i == SevenPlaceholder && retrySevenAfterUtc > DateTime.UtcNow) continue;
            if (!state.Rows.ContainsKey(i)) return i;
        }
        return 0;
    }

    private static bool Digits(string text, int length)
    {
        return text != null && text.Length == length && text.All(c => c >= '0' && c <= '9');
    }

    private Draw MakeDraw(int id, DateTime local, string digits, string ticket, int[] numbers = null,
        decimal? price = null, decimal[] payouts = null, int bonus = 0, int[] second = null,
        int column = 0, string parity = null, int[] rounds = null, int[] notPlayed = null)
    {
        if (id < firstDraw || id > 9999999 || local < epoch || local > DateTime.UtcNow.Add(Moscow)) return null;
        if (loto && ((russian && id == 1488) || !ValidLoto(numbers, notPlayed, rounds, payouts))) return null;
        if ((rapido || IsPlus) && (bonus < 1 || bonus > 4)) return null;
        if (paired && second == null) return null;
        if (keno)
        {
            if (!Digits(digits, 9) || !KenoOutcome(numbers, column, parity)) return null;
        }
        else if ((all || rapido || six || seven || paired || IsPlus || IsTicketGame) ? numbers == null :
            !Digits(digits, 3) || (ticket != null && !Digits(ticket, 9))) return null;
        return new Draw { id = id, date = local.ToString("yyyy-MM-dd", Culture),
            time = local.ToString("HH:mm:ss", Culture), digits = digits, ticket = ticket,
            numbers = numbers, second = second, price = price, payouts = payouts, bonus = bonus,
            column = column, parity = parity, isExpress = express, rounds = rounds, notPlayed = notPlayed };
    }

    private static int[] ParseNumbers(object[] values, int count = 12, int max = 24)
    {
        if (values == null || values.Length != count) return null;
        var numbers = new int[count];
        // Keno spans 1..80, so a single 64-bit bitset would alias e.g. 1 with 65.
        var used = new bool[max + 1];
        for (int i = 0; i < values.Length; i++)
        {
            string item = values[i] as string;
            int n;
            if (item == null || (!Digits(item, 1) && !Digits(item, 2)) ||
                !Int32.TryParse(item, NumberStyles.None, Culture, out n) || n < 1 || n > max || used[n]) return null;
            used[n] = true;
            numbers[i] = n;
        }
        return numbers;
    }

    private static bool Money(object raw, out decimal amount)
    {
        amount = 0;
        if (!(raw is int || raw is long || raw is decimal || raw is string)) return false;
        string text = Convert.ToString(raw, Culture);
        return text.Length > 0 && text.Length <= 15 && text[0] != '.' && text[text.Length - 1] != '.' &&
            text.All(c => (c >= '0' && c <= '9') || c == '.') &&
            Decimal.TryParse(text, NumberStyles.AllowDecimalPoint, Culture, out amount) &&
            amount <= 99999999999m && Decimal.Round(amount, 2) == amount;
    }

    private static decimal? PositivePrice(object raw)
    {
        decimal price;
        return Money(raw, out price) && price > 0 ? (decimal?)price : null;
    }

    private bool ValidCategoryCount(int count)
    {
        if (moment) return count == EightPlusLabels.Length;
        if (lite) return count == 4;
        if (combo) return count == 4 || count == 5;
        if (change) return count == 5 || count == 6;
        if (express) return count == ExpressLabels.Length;
        if (IsPlus) return count == plusSize || (plusSize == 5 && count == 4);
        if (challenge) return count == ChallengeLabels.Length;
        if (bigSport) return count >= 13 && count <= BigSportLabels.Length;
        if (paired) return count == 12 || (mini && count == 11);
        if (seven) return count == 5 || count == 6;
        return count == 5 || (six && count == 4);
    }

    private bool CategoryMatches(object group, int category)
    {
        var label = Field(Field(group, "title"), "ru") as string;
        if (label == null) return false;
        if (six || change) return label.Replace(" ", "") == (6 - category).ToString(Culture) + "из6";
        label = String.Concat(label.Where(c => !Char.IsWhiteSpace(c)));
        if (moment) return label == EightPlusLabels[category];
        if (lite) return label == (5 - category).ToString(Culture) + "из5";
        if (combo) return label == category.ToString(Culture) + "или" + (12 - category).ToString(Culture);
        if (express) return label.Replace('ё', 'е') == ExpressLabels[category];
        if (bigSport) return label == BigSportLabels[category];
        if (challenge) return label == ChallengeLabels[category];
        if (IsPlus)
        {
            // The bonus separates only the two highest categories.
            return label == (category == 0 ? plusSize.ToString(Culture) + "+1" :
                (plusSize + 1 - category).ToString(Culture));
        }
        if (seven) return label == (7 - category).ToString(Culture) + "из7";
        string pair = PairMatches[category];
        string separator = (mini || hunt) ? "X" : "+";
        string expected = pair[0] + separator + pair[1];
        if (pair[0] != pair[1]) expected += ((mini || hunt) ? "и" : "или") + pair[1] + separator + pair[0];
        return label == expected;
    }

    // All-or-nothing pairs k with 12-k. Six has either 6..3 or 6..2 winning matches.
    // A zero is an unavailable per-winner payout.
    // The advertised jackpot and the total fund are never a substitute for a paid amount.
    private decimal[] ReadPayouts(object[] groups)
    {
        if (groups == null || !ValidCategoryCount(groups.Length)) return null;
        var amounts = new decimal[groups.Length];
        int seen = 0;
        foreach (var group in groups)
        {
            object index = Field(group, "number"), count = Field(group, "participants");
            if (!(index is int) || !(count is int) || (int)count < 0) return null;
            int category = (int)index - 1;
            if (category < 0 || category >= groups.Length || (seen & (1 << category)) != 0) return null;
            if ((six || seven || paired || IsPlus || IsTicketGame) && !CategoryMatches(group, category)) return null;
            seen |= 1 << category;
            decimal paid;
            if ((int)count == 0 || !Money(Field(group, "amount"), out paid)) continue;
            object cents = Field(group, "amountCents");
            if (cents != null && (!(cents is int || cents is long) || Convert.ToDecimal(cents, Culture) != 100m * paid))
                continue;
            amounts[category] = paid;
        }
        return amounts;
    }

    private decimal[] ReadNumberPayouts(object raw, int number)
    {
        var groups = Field(raw, "winCategories") as object[];
        var amounts = ReadPayouts(groups);
        if (IsTicketGame && amounts != null) return ConfirmTicketPayouts(raw, groups, amounts) ? amounts : null;
        if (plusSize != 5 || amounts == null) return amounts;

        // Some 5/36 draws carry the previous draw's winCategories. Check both the
        // source draw number and the amount paid before accepting any of its rows.
        object details = Field(raw, "winningCategories");
        if (details is string)
        {
            try
            {
                details = new JavaScriptSerializer { MaxJsonLength = 65536, RecursionLimit = 16 }
                    .DeserializeObject((string)details);
            }
            catch (ArgumentException) { return null; }
            catch (InvalidOperationException) { return null; }
        }
        bool stale = false;
        if (details != null)
        {
            if ((Field(details, "game") as string) != source || !(Field(details, "number") is int)) return null;
            stale = (int)Field(details, "number") != number;
        }
        object total = Field(raw, "summPayed"), cents = Field(raw, "summPayedCent");
        if (total == null) return stale || cents != null ? null : amounts;
        decimal expected;
        if (!Money(total, out expected) || (cents != null && (!(cents is int || cents is long) ||
            Convert.ToDecimal(cents, Culture) != 100m * expected))) return null;
        decimal sum = 0m;
        foreach (var group in groups)
        {
            int category = (int)Field(group, "number") - 1;
            int participants = (int)Field(group, "participants");
            if (participants > 0 && amounts[category] == 0m) return null;
            sum += participants * amounts[category];
        }
        if (!stale && sum == expected) return amounts;
        return VerifiedFivePlusWinners(Field(raw, "winners") as object[], expected);
    }

    private static decimal[] VerifiedFivePlusWinners(object[] rows, decimal expected)
    {
        // The feed pads winners to nine slots even under the four-prize rules.
        // A paid fifth category proves which table applied without guessing by date.
        if (rows == null || rows.Length < 5 || rows.Length > 9 || expected <= 0m) return null;
        var amounts = new decimal[5];
        int seen = 0;
        decimal sum = 0m;
        foreach (var row in rows)
        {
            object index = Field(row, "category"), count = Field(row, "participants");
            if (!(index is int) || !(count is int) || (int)count < 0) return null;
            int category = (int)index - 1;
            if (category < 0 || category >= rows.Length || (seen & (1 << category)) != 0) return null;
            seen |= 1 << category;
            decimal paid, total;
            if (!Money(Field(row, "amount"), out paid) || !Money(Field(row, "totalAmount"), out total) ||
                ((int)count > 0) != (paid > 0m) || total != paid * (int)count) return null;
            if (category < amounts.Length) amounts[category] = paid;
            else if (paid != 0m) return null;
            sum += total;
        }
        return sum == expected && amounts[4] > 0m ? amounts : null;
    }

    // Only the first nine Rapido categories belong to a standard ticket.
    // The bonus field is independent and can repeat a number from the first field.
    private static decimal[] ReadRapidoPayouts(object[] groups)
    {
        if (groups == null) return null;
        string[] labels = EightPlusLabels;
        var amounts = new decimal[labels.Length];
        int seen = 0;
        foreach (var group in groups)
        {
            object index = Field(group, "number");
            if (!(index is int) || (int)index < 1) return null;
            if ((int)index > labels.Length) continue;
            int k = (int)index - 1;
            var label = Field(Field(group, "title"), "ru") as string;
            if ((seen & (1 << k)) != 0 || label == null || label.Replace(" ", "") != labels[k]) return null;
            seen |= 1 << k;
            object count = Field(group, "participants"), cents = Field(group, "amountCents");
            decimal paid;
            if (!(count is int) || (int)count <= 0 || !Money(Field(group, "amount"), out paid)) continue;
            if (cents != null && (!(cents is int || cents is long) || Convert.ToDecimal(cents, Culture) != paid * 100m))
                continue;
            amounts[k] = paid;
        }
        return seen == 511 ? amounts : null;
    }

    private static int ParseBonus(string value)
    {
        int n;
        return (Digits(value, 1) || Digits(value, 2)) && Int32.TryParse(value, NumberStyles.None, Culture, out n)
            && n >= 1 && n <= 4 ? n : 0;
    }

    private Draw ParseRapidoLine(int id, DateTime local, string[] parts)
    {
        if (parts.Length != 6) return null;
        int[] numbers = ParseNumbers(parts[2].Split(','), 8, 20);
        int bonus = ParseBonus(parts[3]);
        decimal? price = PositivePrice(parts[4]);
        if (parts[4].Length != 0 && !price.HasValue) return null;
        decimal[] payouts = null;
        if (parts[5].Length > 0)
        {
            string[] groups = parts[5].Split(',');
            if (groups.Length != 9) return null;
            payouts = new decimal[9];
            for (int i = 0; i < groups.Length; i++) if (!Money(groups[i], out payouts[i])) return null;
        }
        return MakeDraw(id, local, null, null, numbers, price, payouts, bonus);
    }

    // The winning column is the first one to reach the final maximum.
    // Count in draw order, including column 10 for 10, 20, ... 80.
    private static bool KenoOutcome(int[] numbers, int column, string parity)
    {
        if (numbers == null || numbers.Length != 20) return false;
        int even = 0, highest = 0, winningColumn = 0;
        var counts = new int[10];
        foreach (int value in numbers)
        {
            if (value % 2 == 0) even++;
            int index = (value - 1) % 10;
            if (++counts[index] > highest) { highest = counts[index]; winningColumn = index + 1; }
        }
        return column == winningColumn && parity == (even == 10 ? "FIFTY_FIFTY" : even > 10 ? "EVEN" : "ODD");
    }

    private static bool KenoCategory(int group, int code, int column, string parity, string title)
    {
        if (String.IsNullOrEmpty(title)) return false;
        if (group == 1) return code == (parity == "EVEN" ? 44 : parity == "ODD" ? 45 : 46);
        if (group == 2) return code == 46 + column && title == "Столбец " + column.ToString(Culture);
        // Group 3 is a ten-number selection, group 12 a one-number selection.
        if (group < 3 || group > 12 || code < 2 || code > 43) return false;
        string label = String.Concat(title.Where(c => !Char.IsWhiteSpace(c)));
        return label == KenoLabels[code] && label.EndsWith("из" + (13 - group).ToString(Culture), StringComparison.Ordinal);
    }

    // Indexed by the operator's category number, not by the position within a group.
    // The first round is separate from the 1..10 number selections.
    private static readonly string[] KenoLabels = {
        null, null, "10из10", "9из10", "9из9", "8из10", "8из9", "8из8",
        "7из10", "7из9", "7из8", "7из7", "6из10", "6из9", "6из8", "6из7", "6из6",
        "5из10", "5из9", "5из8", "5из7", "5из6", "5из5", "4из7", "4из6", "4из5", "4из4",
        "3из6", "3из5", "3из4", "3из3", "2из4", "2из3", "2из2", "1из1",
        "0из10", "0из9", "0из8", "0из7", "4из10", "4из9", "4из8", "3из7", "1из2"
    };

    private static bool KenoPayoutShape(decimal[] amounts, int column, string parity)
    {
        int parityCode = parity == "EVEN" ? 44 : parity == "ODD" ? 45 : 46;
        for (int code = 44; code <= KenoCategories; code++)
            if (amounts[code - 1] > 0m && code != parityCode && code != 46 + column) return false;
        return true;
    }

    private static decimal[] ReadKenoPayouts(object raw, int column, string parity)
    {
        // Only winning categories are listed. Missing slots mean "not reported".
        var groups = Field(raw, "groupedCategories") as object[];
        if (groups == null || groups.Length == 0 || groups.Length > 12) return null;
        var amounts = new decimal[KenoCategories];
        var seen = new bool[13];
        decimal sum = 0m;
        foreach (var group in groups)
        {
            object index = Field(group, "group");
            var rows = Field(group, "categories") as object[];
            if (!(index is int) || (int)index < 1 || (int)index > 12 || seen[(int)index] ||
                rows == null || rows.Length == 0 || rows.Length > KenoCategories) return null;
            seen[(int)index] = true;
            foreach (var row in rows)
            {
                object code = Field(row, "number"), count = Field(row, "participants");
                if (!(code is int) || (int)code < 1 || (int)code > KenoCategories || amounts[(int)code - 1] != 0m ||
                    !(count is int) || (int)count <= 0 ||
                    !KenoCategory((int)index, (int)code, column, parity, Field(Field(row, "title"), "ru") as string))
                    return null;
                decimal paid, total;
                if (!Money(Field(row, "amount"), out paid) || paid <= 0m ||
                    !Money(Field(row, "totalAmount"), out total) || total != paid * (int)count ||
                    !CentsAgree(Field(row, "amountCents"), paid) || !CentsAgree(Field(row, "totalAmountCents"), total))
                    return null;
                amounts[(int)code - 1] = paid;
                sum += total;
            }
        }
        decimal expected;
        return Money(Field(raw, "summPayed"), out expected) && expected == sum &&
            CentsAgree(Field(raw, "summPayedCent"), expected) ? amounts : null;
    }

    private static bool CentsAgree(object cents, decimal amount)
    {
        return cents == null || ((cents is int || cents is long) && Convert.ToDecimal(cents, Culture) == amount * 100m);
    }

    private Draw ReadKenoDraw(int id, DateTime local, object[] parts, object raw)
    {
        if (parts.Length != 29) return null;
        object structured = Field(Field(raw, "combination"), "structured");
        var played = Field(structured, "played") as object[];
        object column = Field(structured, "column");
        string parity = Field(structured, "parity") as string;
        if (played == null || played.Length != parts.Length || !(column is int)) return null;
        var digits = new char[9];
        for (int i = 0; i < digits.Length; i++)
        {
            string item = parts[i] as string;
            if (!Digits(item, 1) && !(Digits(item, 2) && item[0] == '0')) return null;
            digits[i] = item[item.Length - 1];
            if (!Object.Equals(played[i], digits[i] - '0')) return null;
        }
        int[] numbers = ParseNumbers(parts.Skip(9).ToArray(), 20, 80);
        if (numbers == null || !played.Skip(9).SequenceEqual(numbers.Cast<object>())) return null;
        return MakeDraw(id, local, new string(digits), null, numbers, PositivePrice(Field(raw, "ticketPrice")),
            ReadKenoPayouts(raw, (int)column, parity), column: (int)column, parity: parity);
    }

    private Draw ParseKenoLine(int id, DateTime local, string[] parts)
    {
        int column;
        if (parts.Length != 8 || !Int32.TryParse(parts[4], NumberStyles.None, Culture, out column)) return null;
        var numbers = ParseNumbers(parts[3].Split(','), 20, 80);
        var price = PositivePrice(parts[6]);
        if (parts[6].Length != 0 && !price.HasValue) return null;
        decimal[] amounts = null;
        if (parts[7].Length != 0)
        {
            string[] groups = parts[7].Split(',');
            if (groups.Length != KenoCategories) return null;
            amounts = new decimal[KenoCategories];
            for (int i = 0; i < groups.Length; i++) if (!Money(groups[i], out amounts[i])) return null;
            if (!KenoPayoutShape(amounts, column, parts[5])) return null;
        }
        return MakeDraw(id, local, parts[2], null, numbers, price, amounts, column: column, parity: parts[5]);
    }

    private static bool ConfirmTicketPayouts(object raw, object[] groups, decimal[] amounts)
    {
        decimal sum = 0m;
        foreach (var group in groups)
        {
            int category = (int)Field(group, "number") - 1;
            int participants = (int)Field(group, "participants");
            if (participants > 0 && amounts[category] == 0m) return false;
            decimal paid = participants * amounts[category], reported;
            if (Field(group, "totalAmount") != null &&
                (!Money(Field(group, "totalAmount"), out reported) || reported != paid)) return false;
            if (!CentsAgree(Field(group, "totalAmountCents"), paid)) return false;
            sum += paid;
        }
        decimal expected;
        return Money(Field(raw, "summPayed"), out expected) && expected == sum &&
            CentsAgree(Field(raw, "summPayedCent"), expected);
    }

    // Jackpot is a separate cutoff. Tours 1..4 are ordered; the last tour
    // can end on different moves, including 71, within the same price period.
    private static bool ValidRounds(int[] rounds, int length)
    {
        return rounds[0] > 0 && rounds[0] <= length && rounds[1] > 0 &&
            rounds[1] < rounds[2] && rounds[2] < rounds[3] && rounds[3] < rounds[4] && rounds[4] == length;
    }

    private static int[] RoundLimits(object[] groups, int[] numbers, string indexName, string ballsName)
    {
        if (groups == null || groups.Length != 5) return null;
        var limits = new int[5];
        foreach (var group in groups)
        {
            object code = Field(group, indexName);
            object[] balls = Field(group, ballsName) as object[];
            if (!(code is int) || (int)code < 1 || (int)code > 5 || limits[(int)code - 1] != 0 ||
                balls == null || balls.Length == 0 || balls.Length > numbers.Length) return null;
            for (int i = 0; i < balls.Length; i++)
                if (!Object.Equals(balls[i], numbers[i])) return null;
            limits[(int)code - 1] = balls.Length;
        }
        return ValidRounds(limits, numbers.Length) ? limits : null;
    }

    private static int[] ReadExpressRounds(object raw, int[] numbers)
    {
        // Jackpot is last in winCategories but first in the encoded source.
        // Match by category number, and verify both ordered ball sequences.
        int[] limits = RoundLimits(Field(raw, "winCategories") as object[], numbers, "number", "numbers");
        var details = Field(raw, "winningCategories") as string;
        if (limits == null || String.IsNullOrEmpty(details)) return null;
        object data;
        try
        {
            data = new JavaScriptSerializer { MaxJsonLength = 65536, RecursionLimit = 16 }.DeserializeObject(details);
        }
        catch (ArgumentException) { return null; }
        catch (InvalidOperationException) { return null; }
        var played = Field(data, "winCombination") as object[];
        if (played == null || !played.SequenceEqual(numbers.Cast<object>())) return null;
        int[] other = RoundLimits(Field(data, "winCategories") as object[], numbers, "wcnumber", "wincomb");
        return other != null && other.SequenceEqual(limits) ? limits : null;
    }

    private Draw ReadExpressDraw(int id, DateTime local, object[] parts, object raw)
    {
        var numbers = ParseMainField(parts);
        var structured = Field(Field(raw, "combination"), "structured");
        var played = Field(structured, "played") as object[];
        var other = Field(structured, "notPlayed") as object[];
        if (numbers == null || played == null || !played.SequenceEqual(numbers.Cast<object>()) ||
            other == null || other.Length != 75 - numbers.Length) return null;
        // Check the complement independently without assuming its display order.
        var seen = new bool[76];
        foreach (int ball in numbers) seen[ball] = true;
        foreach (var ball in other)
        {
            if (!(ball is int) || (int)ball < 1 || (int)ball > 75 || seen[(int)ball]) return null;
            seen[(int)ball] = true;
        }
        var rounds = ReadExpressRounds(raw, numbers);
        return MakeDraw(id, local, null, null, numbers, PositivePrice(Field(raw, "ticketPrice")),
            rounds == null ? null : ReadNumberPayouts(raw, id), rounds: rounds);
    }

    // Each prize round in ХочуСхвачу has two independent digit strings.
    // winCategories[].numbers drops zeroes, so verify all three lossless forms.
    private static bool ValidGrabCode(string value)
    {
        if (value == null || value.Length < 3 || value.Length > 7) return false;
        int split = value.IndexOf(' ');
        return split >= 1 && split <= 3 && value.Length - split >= 2 && value.Length - split <= 4 &&
            Digits(value.Substring(0, split), split) && Digits(value.Substring(split + 1), value.Length - split - 1);
    }

    private static string GrabCode(object structured)
    {
        var first = Field(structured, "first") as object[];
        var second = Field(structured, "second") as object[];
        if (first == null || first.Length < 1 || first.Length > 3 || second == null || second.Length < 1 ||
            second.Length > 3 || first.Concat(second).Any(v => !(v is int) || (int)v < 0 || (int)v > 9)) return null;
        return String.Concat(first) + " " + String.Concat(second);
    }

    private Draw MakeGrab(int id, DateTime local, string[] codes, decimal? price, decimal[] awards,
        int tickets, int[] winners, string[] names)
    {
        if (id < firstDraw || id > 9999999 || local < epoch || local > DateTime.UtcNow.Add(Moscow) ||
            !price.HasValue || tickets < 1 || codes.Length < 1 || codes.Length > 4 ||
            awards.Length != codes.Length || winners.Length != codes.Length || names.Length != codes.Length ||
            codes.Any(code => !ValidGrabCode(code)) || awards.Any(a => a <= 0m) ||
            winners.Any(n => n <= 0) || winners.Sum(n => (long)n) > tickets ||
            names.Any(label => label.Length > 200 || label.Any(c => c == '|' || c == '~' || Char.IsControl(c)))) return null;
        return new Draw { id = id, date = local.ToString("yyyy-MM-dd", Culture), time = local.ToString("HH:mm:ss", Culture),
            combinations = codes, digits = codes[0].Replace(" ", ""), price = price, payouts = awards,
            ticketCount = tickets, participants = winners, prizes = names };
    }

    private Draw ReadGrabDraw(int id, DateTime local, object[] parts, object raw)
    {
        object combination = Field(raw, "combination");
        var serialized = Field(combination, "serialized") as object[];
        var fields = Field(combination, "structured") as object[];
        var groups = Field(raw, "winCategories") as object[];
        object count = Field(raw, "ticketCount");
        if (parts.Length < 1 || parts.Length > 4 || !(count is int) || fields == null || fields.Length != parts.Length ||
            groups == null || groups.Length != parts.Length || serialized == null || !serialized.SequenceEqual(parts)) return null;
        var codes = new string[parts.Length];
        var winners = new int[parts.Length];
        var amounts = new decimal[parts.Length];
        var names = new string[parts.Length];
        decimal sum = 0m;
        for (int i = 0; i < parts.Length; i++)
        {
            object row = groups[i], participants = Field(row, "participants");
            codes[i] = parts[i] as string;
            decimal paid;
            if (!(participants is int) || !Object.Equals(Field(row, "number"), i + 1) ||
                !ValidGrabCode(codes[i]) || GrabCode(fields[i]) != codes[i] ||
                GrabCode(Field(row, "combination")) != codes[i] ||
                !Money(Field(row, "amount"), out amounts[i]) || !CentsAgree(Field(row, "amountCents"), amounts[i]) ||
                !Money(Field(row, "totalAmount"), out paid) || paid != amounts[i] * (int)participants ||
                !CentsAgree(Field(row, "totalAmountCents"), paid)) return null;
            sum += paid;
            winners[i] = (int)participants;
            names[i] = Field(row, "altPrize") as string ?? "";
        }
        decimal expected;
        if (!Money(Field(raw, "summPayed"), out expected) || sum != expected ||
            !CentsAgree(Field(raw, "summPayedCent"), sum)) return null;
        return MakeGrab(id, local, codes, PositivePrice(Field(raw, "ticketPrice")), amounts, (int)count, winners, names);
    }

    private Draw ParseGrabLine(int id, DateTime local, string[] parts)
    {
        int count;
        if (parts.Length != 8 || !Int32.TryParse(parts[5], NumberStyles.None, Culture, out count)) return null;
        var codes = parts[2].Split(',');
        var paid = parts[4].Split(',');
        var winnerCounts = parts[6].Split(',');
        if (codes.Length < 1 || codes.Length > 4 || paid.Length != codes.Length || winnerCounts.Length != codes.Length) return null;
        var amounts = new decimal[codes.Length];
        var winners = new int[codes.Length];
        for (int i = 0; i < codes.Length; i++)
            if (!Money(paid[i], out amounts[i]) ||
                !Int32.TryParse(winnerCounts[i], NumberStyles.None, Culture, out winners[i])) return null;
        return MakeGrab(id, local, codes, PositivePrice(parts[3]), amounts, count, winners, parts[7].Split('~'));
    }

    // The 45- and 90-ball games use deltas, not the cumulative prefixes used by Express.
    // The source's winningCombination consists of placeholders. Verify every turn
    // against the second representation, then independently check the residual set.
    private bool ValidLoto(int[] balls, int[] left, int[] rounds, decimal[] payouts)
    {
        if (balls == null || balls.Length < (shoe ? 15 : 30) || balls.Length > LotoSize || left == null ||
            left.Length != LotoSize - balls.Length || rounds == null || rounds.Length < 3 || rounds.Length > LotoSize ||
            payouts == null || payouts.Length != rounds.Length || rounds[0] < 5 ||
            rounds[1] < (shoe ? 10 : 15) || rounds[2] < (shoe ? 15 : 30) || rounds[rounds.Length - 1] != balls.Length) return false;
        var seen = new bool[LotoSize + 1];
        foreach (int ball in balls.Concat(left))
        {
            if (ball < 1 || ball > LotoSize || seen[ball]) return false;
            seen[ball] = true;
        }
        for (int i = 1; i < rounds.Length; i++)
        {
            // Housing draw 71 lists tours 4..6 with no new balls and no winners.
            if (rounds[i] < rounds[i - 1] ||
                (rounds[i] == rounds[i - 1] && (i < 3 || payouts[i] != 0m))) return false;
        }
        return true;
    }

    private static decimal LotoAward(object group, object main)
    {
        object count = Field(group, "participants");
        decimal amount, other, total;
        // summPayed is often the whole prize fund. Check the per-tour amounts,
        // participant counts and kopecks instead. An absent award stays unknown.
        if (!(count is int) || (int)count <= 0 || !Object.Equals(count, Field(main, "countWins")) ||
            !Money(Field(group, "amount"), out amount) || !Money(Field(main, "amount"), out other) ||
            other != amount || !CentsAgree(Field(group, "amountCents"), amount) ||
            !Money(Field(group, "totalAmount"), out total) || total != (int)count * amount ||
            !CentsAgree(Field(group, "totalAmountCents"), total)) return 0m;
        return amount;
    }

    private Draw ReadLotoDraw(int id, DateTime local, object raw)
    {
        var groups = Field(raw, "winCategories") as object[];
        string details = Field(raw, "winningCategories") as string;
        if (groups == null || groups.Length < 3 || groups.Length > 128 || String.IsNullOrEmpty(details)) return null;
        object data;
        try { data = new JavaScriptSerializer { MaxJsonLength = 65536, RecursionLimit = 16 }.DeserializeObject(details); }
        catch (ArgumentException) { return null; }
        catch (InvalidOperationException) { return null; }
        var main = Field(data, "main") as object[];
        if (main == null || groups.Length != main.Length) return null;
        var balls = new List<int>(LotoSize);
        var rounds = new List<int>();
        var payouts = new List<decimal>();
        bool special = false;
        for (int i = 0; i < groups.Length; i++)
        {
            var group = groups[i];
            var delta = Field(group, "numbers") as object[];
            object text = Field(main[i], "numbers");
            if (delta == null || delta.Length > LotoSize || !(text is string || text is int)) return null;
            // Supplementary prizes by ticket serial / special symbol have no moves.
            if (delta.Length == 1 && Object.Equals(delta[0], 0) && text is string &&
                ((string)text).Any(Char.IsLetter)) { special = true; continue; }
            if (special || !Object.Equals(Field(group, "number"), i + 1) ||
                !Object.Equals(Field(main[i], "winCat"), i + 1) || balls.Count + delta.Length > LotoSize ||
                delta.Any(n => !(n is int)) ||
                String.Join(",", delta.Select(n => Convert.ToString(n, Culture))) != Convert.ToString(text, Culture))
                return null;
            if (delta.Length == 0 && !Object.Equals(Field(group, "participants"), 0)) return null;
            balls.AddRange(delta.Cast<int>());
            rounds.Add(balls.Count);
            payouts.Add(LotoAward(group, main[i]));
        }
        var combination = Field(raw, "combination");
        var other = Field(Field(combination, "structured"), "notPlayed") as object[];
        var serialized = Field(combination, "serialized") as object[];
        if (other == null && serialized == null && balls.Count == LotoSize) other = serialized = new object[0];
        if (other == null || serialized == null || other.Length != LotoSize - balls.Count || other.Any(n => !(n is int))) return null;
        var left = other.Cast<int>().ToArray();
        int[] check = ParseNumbers(serialized, left.Length, LotoSize);
        if (check == null || !check.SequenceEqual(left)) return null;
        return MakeDraw(id, local, null, null, balls.ToArray(), PositivePrice(Field(raw, "ticketPrice")),
            payouts.ToArray(), rounds: rounds.ToArray(), notPlayed: left);
    }

    private Draw ParseLotoLine(int id, DateTime local, string[] parts)
    {
        if (parts.Length != 7) return null;
        string[] played = parts[2].Split(',');
        if (played.Length < (shoe ? 15 : 30) || played.Length > LotoSize) return null;
        int[] numbers = ParseNumbers(played, played.Length, LotoSize);
        int[] left = ParseNumbers(parts[6] == "" ? new string[0] : parts[6].Split(','), LotoSize - played.Length, LotoSize);
        decimal? price = PositivePrice(parts[3]);
        if (parts[3].Length != 0 && !price.HasValue) return null;
        var limits = parts[5].Split(',');
        var awards = parts[4].Split(',');
        if (limits.Length != awards.Length || limits.Length > LotoSize) return null;
        var payouts = new decimal[limits.Length];
        var rounds = new int[limits.Length];
        for (int i = 0; i < limits.Length; i++)
            if (!Int32.TryParse(limits[i], NumberStyles.None, Culture, out rounds[i]) ||
                !Money(awards[i], out payouts[i])) return null;
        return MakeDraw(id, local, null, null, numbers, price, payouts, rounds: rounds, notPlayed: left);
    }

    private int[] ParseMainField(object[] parts)
    {
        if (lite) return ParseNumbers(parts, 5, 36);
        if (combo) return ParseNumbers(parts, 12, 24);
        if (change) return ParseNumbers(parts, 6, 36);
        if (express) return parts.Length >= 15 && parts.Length <= 75 ? ParseNumbers(parts, parts.Length, 75) : null;
        if (IsPlus) return ParseNumbers(parts, plusSize, plusSize == 6 ? 45 : 36);
        if (bigSport) return ParseNumbers(parts, 5, 50);
        if (challenge) return ParseNumbers(parts, 2, 26);
        if (paired) return ParseNumbers(parts, 4, 20);
        if (seven) return ParseNumbers(parts, 7, 49);
        return six ? ParseNumbers(parts, 6, 45) : ParseNumbers(parts);
    }

    private int[] ParseSecondField(object[] parts)
    {
        if (challenge) return ParseNumbers(parts, 2, 26);
        return bigSport ? ParseNumbers(parts, 2, 10) : ParseNumbers(parts, 4, 20);
    }

    private Draw ParseNumberLine(int id, DateTime local, string[] parts)
    {
        if (grab) return ParseGrabLine(id, local, parts);
        if (loto) return ParseLotoLine(id, local, parts);
        int priceColumn = (paired || IsPlus) ? 4 : 3;
        if (!all && parts.Length != priceColumn + (express ? 3 : 2)) return null;
        int[] numbers = ParseMainField(parts[2].Split(','));
        int[] second = paired ? ParseSecondField(parts[3].Split(',')) : null;
        int bonus = IsPlus ? ParseBonus(parts[3]) : 0;
        decimal? price = null;
        decimal[] payouts = null;
        if (parts.Length > priceColumn && parts[priceColumn].Length != 0)
        {
            price = PositivePrice(parts[priceColumn]);
            if (!price.HasValue) return null;
        }
        if (parts.Length >= priceColumn + 2 && parts[priceColumn + 1].Length != 0)
        {
            string[] groups = parts[priceColumn + 1].Split(',');
            if (!ValidCategoryCount(groups.Length)) return null;
            payouts = new decimal[groups.Length];
            for (int i = 0; i < groups.Length; i++) if (!Money(groups[i], out payouts[i])) return null;
        }
        int[] rounds = null;
        if (express && parts[5].Length != 0)
        {
            string[] limits = parts[5].Split(',');
            if (limits.Length != 5 || numbers == null) return null;
            rounds = new int[5];
            for (int i = 0; i < limits.Length; i++)
                if (!Int32.TryParse(limits[i], NumberStyles.None, Culture, out rounds[i])) return null;
            if (!ValidRounds(rounds, numbers.Length)) return null;
        }
        return MakeDraw(id, local, null, null, numbers, price, payouts, bonus, second, rounds: rounds);
    }

    private State Load(CancellationToken token)
    {
        var state = new State();
        if (seedPath != null) ReadFile(state, seedPath, false, token);
        if (state.Rows.Count != 0) state.Floor = state.Rows.Keys.First();
        ReadFile(state, cachePath, true, token);
        if (state.Floor == 0 && state.Rows.Count != 0) state.Floor = state.Rows.Keys.First();
        return state;
    }

    private Stream OpenArchive(string path, bool delta)
    {
        try { return new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete); }
        catch (IOException e)
        {
            // Only packaged seeds have a resource fallback. Never replace
            // a user's cache, an inaccessible file or an explicitly disabled seed.
            if (delta || seedPath == null || !(IsPlus || bigSport || hunt || challenge || keno || IsTicketGame) ||
                !(e is FileNotFoundException || e is DirectoryNotFoundException)) throw;
            var embedded = typeof(StolotoTop3Archive).Assembly.GetManifestResourceStream(
                "Seed." + Path.GetFileName(seedPath));
            if (embedded == null) throw;
            return embedded;
        }
    }

    private void ReadFile(State state, string path, bool delta, CancellationToken token)
    {
        int invalid = 0;
        try
        {
            using (var file = OpenArchive(path, delta))
            using (var reader = new StreamReader(file, Utf8, false))
            {
                if (file.Length > 32 * 1024 * 1024) throw new InvalidDataException();
                string line;
                int index = 0;
                while ((line = reader.ReadLine()) != null)
                {
                    token.ThrowIfCancellationRequested();
                    if (++index == 1) line = line.TrimStart('\uFEFF');
                    if (line.Length == 0) continue;
                    if (index == 1 && delta && line.StartsWith(Stamp, StringComparison.Ordinal))
                    {
                        DateTime date;
                        if (DateTime.TryParseExact(line.Substring(Stamp.Length), "o", Culture,
                            DateTimeStyles.RoundtripKind, out date) && date.Kind == DateTimeKind.Utc &&
                            date <= DateTime.UtcNow) state.Checked = date;
                        else invalid++;
                        continue;
                    }
                    if (grab && delta && index == 2 && line.StartsWith("# spec=", StringComparison.Ordinal))
                    {
                        var cursor = line.Substring(7).Split('|');
                        int anchor, page;
                        if (cursor.Length == 2 && Int32.TryParse(cursor[0], NumberStyles.None, Culture, out anchor) &&
                            anchor >= firstDraw && Int32.TryParse(cursor[1], NumberStyles.None, Culture, out page) &&
                            page >= 2 && page <= 200000) { state.GrabAnchor = anchor; state.GrabPage = page; }
                        else invalid++;
                        continue;
                    }
                    if (line.Length > (keno || loto || grab ? 1024 : express ? 420 : paired ? 280 : (rapido || IsPlus) ? 240 : (all || six || seven || combo || change || lite) ? 180 : 64)) { invalid++; continue; }
                    var parts = line.Split('|');
                    int id;
                    DateTime when;
                    if ((parts.Length < 3 || parts.Length > (keno || grab ? 8 : loto ? 7 : (rapido || paired || IsPlus || express) ? 6 : (all || six || seven || combo || change || lite) ? 5 : 4)) ||
                        !Int32.TryParse(parts[0], NumberStyles.None, Culture, out id) ||
                        !DateTime.TryParseExact(parts[1], LocalFormat, Culture, DateTimeStyles.None, out when))
                    { invalid++; continue; }
                    var draw = keno ? ParseKenoLine(id, when, parts) :
                        rapido ? ParseRapidoLine(id, when, parts) :
                        (all || six || seven || paired || IsPlus || IsTicketGame) ? ParseNumberLine(id, when, parts) :
                        MakeDraw(id, when, parts[2], parts.Length == 4 && parts[3] != "" ? parts[3] : null);
                    if (draw == null) { invalid++; continue; }
                    state.Merge(draw, delta);
                }
            }
        }
        catch (Exception e)
        {
            if (e is FileNotFoundException || e is DirectoryNotFoundException) return;
            if (!(e is UnauthorizedAccessException || e is IOException || e is DecoderFallbackException ||
                  e is InvalidDataException)) throw;
            if (delta) state.CacheUnreadable = true;
            state.Warnings.Add((delta ? "Кэш " : "Стартовый архив ") + title + " прочитан не полностью.");
        }
        if (invalid > 0) state.Warnings.Add("Пропущено повреждённых записей игры " + title + " — " + invalid + ".");
    }

    private void Save(State state, CancellationToken token)
    {
        string temporary = cachePath + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            using (var file = new FileStream(temporary, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            using (var output = new StreamWriter(file, Utf8))
            {
                output.WriteLine(Stamp + state.Checked.Value.ToString("o", Culture));
                if (grab && state.GrabAnchor != 0)
                    output.WriteLine("# spec=" + state.GrabAnchor.ToString(Culture) + "|" + state.GrabPage.ToString(Culture));
                foreach (var row in state.Delta.Values)
                {
                    token.ThrowIfCancellationRequested();
                    output.WriteLine(row.id.ToString(Culture) + "|" + row.date + " " + row.time + "|" + row.Fields());
                }
                output.Flush();
                file.Flush(true);
            }
            token.ThrowIfCancellationRequested();
            if (File.Exists(cachePath)) File.Replace(temporary, cachePath, null);
            else File.Move(temporary, cachePath);
        }
        finally { if (File.Exists(temporary)) File.Delete(temporary); }
    }

    private static object Field(object value, string name)
    {
        var map = value as IDictionary<string, object>;
        object field;
        return map != null && map.TryGetValue(name, out field) ? field : null;
    }

    private static bool ReadDate(string raw, out DateTimeOffset value)
    {
        if (raw != null && raw.Length == 24 && (raw[19] == '+' || raw[19] == '-')) raw = raw.Insert(22, ":");
        return DateTimeOffset.TryParseExact(raw, "yyyy-MM-dd'T'HH:mm:sszzz", Culture, DateTimeStyles.None, out value);
    }

    private async Task<List<Draw>> FetchAsync(string url, int from, int to, CancellationToken token,
        Dictionary<int, DateTimeOffset> schedule = null)
    {
        using (var response = await http.GetAsync(url, token).ConfigureAwait(false))
        {
            response.EnsureSuccessStatusCode();
            var text = await response.Content.ReadAsStringAsync().ConfigureAwait(false);
            token.ThrowIfCancellationRequested();
            object root = new JavaScriptSerializer { MaxJsonLength = (keno ? 2 : 1) * 1024 * 1024, RecursionLimit = 32 }.DeserializeObject(text);
            var rows = Field(root, "draws") as object[];
            if ((Field(root, "requestStatus") as string) != "success" || rows == null || rows.Length > PageSize)
                throw new InvalidDataException();
            if (grab) grabHasMore = Object.Equals(Field(root, "hasMore"), true);
            var accepted = new List<Draw>();
            foreach (var raw in rows)
            {
                string game = Field(raw, "game") as string;
                if (game != source && !(lite && game == "5x36lite") && !(all && game == "1224") && !(key == "stoloto3" && game == "top3"))
                    throw new InvalidDataException();
                object number = Field(raw, "number");
                // A draw can already have started while the numbers are not public yet.
                // Keep the feed's date separate from the completed-results archive.
                if (schedule != null)
                {
                    int id;
                    DateTimeOffset scheduled;
                    if (Int32.TryParse(Convert.ToString(number, Culture), NumberStyles.None, Culture, out id) &&
                        ReadDate(Field(raw, "date") as string, out scheduled))
                        schedule[id] = scheduled;
                }
                if (!Object.Equals(Field(raw, "completed"), true) || (Field(raw, "status") as string) != "COMPLETED")
                    continue;
                if ((paired || seven || IsPlus || keno || IsTicketGame) && number is string)
                {
                    int parsed;
                    var textId = (string)number;
                    if (textId.Length > 10 || !Int32.TryParse(textId, NumberStyles.None, Culture, out parsed))
                        throw new InvalidDataException();
                    number = parsed;
                }
                var parts = Field(raw, "winningCombination") as object[];
                DateTimeOffset when, published;
                if (!(number is int) || (int)number < from || (int)number > to ||
                    !ReadDate(Field(raw, "date") as string, out when) ||
                    !ReadDate(Field(raw, "datePublication") as string, out published) || parts == null)
                    throw new InvalidDataException();
                if (when > DateTimeOffset.UtcNow || published > DateTimeOffset.UtcNow) continue;
                // This historical row alone is returned as seven "00" placeholders.
                // Never overwrite the seed, discard valid neighbours or retry it on every poll.
                if (seven && (int)number == SevenPlaceholder && parts.Length == 7 &&
                    parts.All(v => (v as string) == "00" || (v as string) == "0"))
                {
                    retrySevenAfterUtc = DateTime.UtcNow.AddDays(1);
                    continue;
                }
                Draw draw;
                // These archives extend back to Moscow's UTC+04:00 period.
                var offset = loto && when.UtcDateTime < new DateTime(2014, 10, 25, 22, 0, 0, DateTimeKind.Utc)
                    ? TimeSpan.FromHours(4) : Moscow;
                var local = when.ToOffset(offset).DateTime;
                if (keno) draw = ReadKenoDraw((int)number, local, parts, raw);
                else if (grab) draw = ReadGrabDraw((int)number, local, parts, raw);
                else if (loto) draw = ReadLotoDraw((int)number, local, raw);
                else if (express) draw = ReadExpressDraw((int)number, local, parts, raw);
                else if (rapido)
                {
                    if (parts.Length != 9) throw new InvalidDataException();
                    var numbers = ParseNumbers(parts.Take(8).ToArray(), 8, 20);
                    int bonus = ParseBonus(parts[8] as string);
                    var played = Field(Field(Field(raw, "combination"), "structured"), "played") as object[];
                    if (numbers == null || bonus == 0 || played == null ||
                        !played.SequenceEqual(numbers.Concat(new[] { bonus }).Cast<object>()))
                        throw new InvalidDataException();
                    draw = MakeDraw((int)number, local, null, null, numbers, PositivePrice(Field(raw, "ticketPrice")),
                        moment ? ReadNumberPayouts(raw, (int)number) : ReadRapidoPayouts(Field(raw, "winCategories") as object[]), bonus);
                }
                else if (all || six || seven || paired || IsPlus || combo || change || lite)
                {
                    int firstSize = IsPlus ? plusSize : bigSport ? 5 : challenge ? 2 : paired ? 4 : parts.Length;
                    int extra = IsPlus ? 1 : (bigSport || challenge) ? 2 : paired ? 4 : 0;
                    if (parts.Length != firstSize + extra) throw new InvalidDataException();
                    // Validate uniqueness within each field, never across the two fields.
                    var numbers = ParseMainField(extra == 0 ? parts : parts.Take(firstSize).ToArray());
                    var second = paired ? ParseSecondField(parts.Skip(firstSize).ToArray()) : null;
                    int bonus = IsPlus ? ParseBonus(parts[firstSize] as string) : 0;
                    if (numbers == null || (paired && second == null) || (IsPlus && bonus == 0))
                        throw new InvalidDataException();
                    var structured = Field(Field(raw, "combination"), "structured") as object[];
                    var expected = IsPlus ? numbers.Concat(new[] { bonus }) : paired ? numbers.Concat(second) : numbers;
                    if ((!all && structured == null) ||
                        (structured != null && !structured.SequenceEqual(expected.Cast<object>())))
                        throw new InvalidDataException();
                    draw = MakeDraw((int)number, local, null, null, numbers, PositivePrice(Field(raw, "ticketPrice")),
                        ReadNumberPayouts(raw, (int)number), bonus, second);
                }
                else
                {
                    if ((parts.Length != 12 && parts.Length != 3) || !parts.All(v => Digits(v as string, 1)))
                        throw new InvalidDataException();
                    string combination = String.Concat(parts.Cast<string>());
                    draw = MakeDraw((int)number, local, combination.Substring(0, 3),
                        parts.Length == 12 ? combination.Substring(3) : null);
                }
                if (draw == null) throw new InvalidDataException();
                accepted.Add(draw);
            }
            return accepted;
        }
    }

    public void Dispose() { http.Dispose(); }
}
