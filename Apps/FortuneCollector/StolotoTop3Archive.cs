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
    private readonly bool all, rapido, six, seven, paired, mini, bigSport, retryRange;
    private readonly int plusSize;
    private bool IsPlus { get { return plusSize != 0; } }
    // Category order is not lexicographic: 2+2 precedes 3+1, 1+2 precedes 2+1.
    private static readonly string[] BigSportLabels = {
        "5+2", "5+1", "5+0", "4+2", "4+1", "4+0", "3+2", "2+2", "3+1", "3+0", "1+2", "2+1", "2+0", "1+1", "1+0"
    };
    // The order of symmetric match categories is shared by the two 4/20 games.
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
        internal int[] numbers, second;
        internal int bonus;
        internal decimal? price;
        internal decimal[] payouts;

        internal object Payload()
        {
            if (second != null) return new { id, date, time, numbers, second, price, payouts };
            if (bonus != 0) return new { id, date, time, numbers, bonus, price, payouts };
            if (numbers != null) return new { id, date, time, numbers, price, payouts };
            return new { id, date, time, digits, ticket };
        }

        internal string Fields()
        {
            if (numbers == null) return digits + "|" + ticket;
            string values = String.Join(",", numbers.Select(n => n.ToString(Culture)));
            if (second != null) values += "|" + String.Join(",", second.Select(n => n.ToString(Culture)));
            if (bonus != 0) values += "|" + bonus.ToString(Culture);
            return values + "|" + (price.HasValue ? price.Value.ToString(Culture) : "") + "|" +
                (payouts == null ? "" : String.Join(",", payouts.Select(n => n.ToString(Culture))));
        }

        internal bool Conflicts(Draw earlier)
        {
            if (date != earlier.date || time != earlier.time || digits != earlier.digits ||
                (ticket != null && earlier.ticket != null && ticket != earlier.ticket)) return true;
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
            if (!price.HasValue) price = earlier.price;
            if (payouts == null) payouts = earlier.payouts;
            if (payouts != null && earlier.payouts != null)
                for (int i = 0; i < payouts.Length; i++)
                    if (payouts[i] == 0) payouts[i] = earlier.payouts[i];
            return price != earlier.price || (payouts != null &&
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
        internal int Latest, Floor;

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
            default:
                throw new ArgumentOutOfRangeException("game");
        }
        feed = FeedRoot + source + "&count=" + PageSize.ToString(Culture) + "&page=1";
        if (String.IsNullOrEmpty(settingsDirectory))
            settingsDirectory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "FortuneCollector");
        cachePath = Path.Combine(settingsDirectory, file + "-cache.txt");
        seedPath = String.IsNullOrEmpty(seedDirectory) ? null : Path.Combine(seedDirectory, file + ".txt");
        http = new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(12), MaxResponseContentBufferSize = 1024 * 1024 };
        http.DefaultRequestHeaders.Accept.ParseAdd("application/json");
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
        LotteryCalculatorRefresh result = null;
        if (refresh)
        {
            result = await RefreshLiveAsync(game, token).ConfigureAwait(false);
            if (result.Busy) return Response(409, new { error = "Сверка " + title + " уже идёт." });
        }
        return await Task.Run(() =>
        {
            var state = Load(token);
            int added = result == null ? 0 : result.NewCount;
            string warning = result == null ? lastWarning : result.Message;
            if (!String.IsNullOrEmpty(warning)) state.Warnings.Add(warning);
            if (state.Rows.Count == 0)
                return Response(503, new { draws = new Draw[0], updatedAt = (string)null, added = 0,
                    error = "Нет сохранённых завершённых тиражей " + title + ". Повторите обновление при наличии сети." });
            if (String.IsNullOrEmpty(warning))
            {
                if (!state.Checked.HasValue || state.Checked.Value < DateTime.UtcNow.AddMinutes(-5))
                    state.Warnings.Add("Показан локальный архив. Свежие результаты ещё не проверены.");
                else if (refresh && added == 0)
                    state.Warnings.Add("Архив сверен с сайтом. Новых завершённых тиражей нет.");
            }
            var payload = new Dictionary<string, object>
            {
                { "draws", state.Rows.Values.Select(row => row.Payload()) }, { "updatedAt", state.Checked.HasValue ? state.Checked.Value.ToString("o", Culture) : null },
                { "added", added }
            };
            if (state.Warnings.Count != 0) payload["warning"] = String.Join(" ", state.Warnings.Distinct());
            return Response(200, payload);
        }, token).ConfigureAwait(false);
    }

    internal async Task<LotteryCalculatorRefresh> RefreshLiveAsync(string gameKey, CancellationToken token)
    {
        if (gameKey != key) throw new ArgumentException("Выберите " + title + ".");
        if (!await writer.WaitAsync(0, token).ConfigureAwait(false)) return new LotteryCalculatorRefresh { Busy = true };
        try
        {
            var result = await Task.Run(() => UpdateAsync(token), token).ConfigureAwait(false);
            if (!result.Busy) lastWarning = result.Message;
            return result;
        }
        finally { writer.Release(); }
    }

    private async Task<LotteryCalculatorRefresh> UpdateAsync(CancellationToken token)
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
                result.Latest = state.Latest;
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
                        var latest = await FetchAsync(feed, firstDraw, Int32.MaxValue, deadline.Token).ConfigureAwait(false);
                        if (latest.Count == 0 || latest.Max(d => d.id) < state.Latest) throw new InvalidDataException();
                        result.WebsiteLatest = latest.Max(d => d.id);
                        // A partial installation must not cause the client to replay months of older draws.
                        if (state.Floor == 0) state.Floor = latest.Min(d => d.id);
                        foreach (var draw in latest)
                            if (draw.id >= state.Floor) changed |= state.Merge(draw, true);
                        for (int page = 0; page < BackfillPages; page++)
                        {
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
                pending |= FindGap(state, 0) >= state.Floor;
                if (seven && state.Floor <= SevenPlaceholder && state.Latest >= SevenPlaceholder &&
                    !state.Rows.ContainsKey(SevenPlaceholder) && retrySevenAfterUtc > DateTime.UtcNow)
                    state.Warnings.Add("Источник не опубликовал числа тиража №15154. Прочие тиражи обновляются.");
                if (pending) state.Warnings.Add("В архиве есть пропуски. Догрузка продолжится при следующей проверке.");
                state.Checked = DateTime.UtcNow;
                Save(state, token);
                result.NewCount = state.Rows.Count - result.Count;
                result.Changed = changed;
                result.Count = state.Rows.Count;
                result.Latest = state.Latest;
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
        for (int i = upper; i >= state.Floor; i--)
        {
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
        decimal? price = null, decimal[] payouts = null, int bonus = 0, int[] second = null)
    {
        if (id < firstDraw || id > 9999999 || local < epoch || local > DateTime.UtcNow.Add(Moscow)) return null;
        if ((rapido || IsPlus) && (bonus < 1 || bonus > 4)) return null;
        if (paired && second == null) return null;
        if ((all || rapido || six || seven || paired || IsPlus) ? numbers == null : !Digits(digits, 3) || (ticket != null && !Digits(ticket, 9))) return null;
        return new Draw { id = id, date = local.ToString("yyyy-MM-dd", Culture),
            time = local.ToString("HH:mm:ss", Culture), digits = digits, ticket = ticket,
            numbers = numbers, second = second, price = price, payouts = payouts, bonus = bonus };
    }

    private static int[] ParseNumbers(object[] values, int count = 12, int max = 24)
    {
        if (values == null || values.Length != count) return null;
        var numbers = new int[count];
        long used = 0;
        for (int i = 0; i < values.Length; i++)
        {
            string item = values[i] as string;
            int n;
            if (item == null || (!Digits(item, 1) && !Digits(item, 2)) ||
                !Int32.TryParse(item, NumberStyles.None, Culture, out n) || n < 1 || n > max ||
                (used & (1L << n)) != 0) return null;
            used |= 1L << n;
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
        if (IsPlus) return count == plusSize || (plusSize == 5 && count == 4);
        if (bigSport) return count >= 13 && count <= BigSportLabels.Length;
        if (paired) return count == 12 || (mini && count == 11);
        if (seven) return count == 5 || count == 6;
        return count == 5 || (six && count == 4);
    }

    private bool CategoryMatches(object group, int category)
    {
        var label = Field(Field(group, "title"), "ru") as string;
        if (label == null) return false;
        if (six) return label.Replace(" ", "") == (6 - category).ToString(Culture) + "из6";
        label = String.Concat(label.Where(c => !Char.IsWhiteSpace(c)));
        if (bigSport) return label == BigSportLabels[category];
        if (IsPlus)
        {
            // The bonus separates only the two highest categories.
            return label == (category == 0 ? plusSize.ToString(Culture) + "+1" :
                (plusSize + 1 - category).ToString(Culture));
        }
        if (seven) return label == (7 - category).ToString(Culture) + "из7";
        string pair = PairMatches[category];
        string separator = mini ? "X" : "+";
        string expected = pair[0] + separator + pair[1];
        if (pair[0] != pair[1]) expected += (mini ? "и" : "или") + pair[1] + separator + pair[0];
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
            if ((six || seven || paired || IsPlus) && !CategoryMatches(group, category)) return null;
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
        string[] labels = { "8+1", "8", "7+1", "7", "6+1", "6", "5+1", "5", "4+1" };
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

    private int[] ParseMainField(object[] parts)
    {
        if (IsPlus) return ParseNumbers(parts, plusSize, plusSize == 6 ? 45 : 36);
        if (bigSport) return ParseNumbers(parts, 5, 50);
        if (paired) return ParseNumbers(parts, 4, 20);
        if (seven) return ParseNumbers(parts, 7, 49);
        return six ? ParseNumbers(parts, 6, 45) : ParseNumbers(parts);
    }

    private int[] ParseSecondField(object[] parts)
    {
        return bigSport ? ParseNumbers(parts, 2, 10) : ParseNumbers(parts, 4, 20);
    }

    private Draw ParseNumberLine(int id, DateTime local, string[] parts)
    {
        int priceColumn = (paired || IsPlus) ? 4 : 3;
        if (!all && parts.Length != priceColumn + 2) return null;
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
        if (parts.Length == priceColumn + 2 && parts[priceColumn + 1].Length != 0)
        {
            string[] groups = parts[priceColumn + 1].Split(',');
            if (!ValidCategoryCount(groups.Length)) return null;
            payouts = new decimal[groups.Length];
            for (int i = 0; i < groups.Length; i++) if (!Money(groups[i], out payouts[i])) return null;
        }
        return MakeDraw(id, local, null, null, numbers, price, payouts, bonus, second);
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
            // Only the three packaged seeds have a resource fallback. Never replace
            // a user's cache, an inaccessible file or an explicitly disabled seed.
            if (delta || seedPath == null || !(IsPlus || bigSport) ||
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
                    if (line.Length > (paired ? 280 : (rapido || IsPlus) ? 240 : (all || six || seven) ? 180 : 64)) { invalid++; continue; }
                    var parts = line.Split('|');
                    int id;
                    DateTime when;
                    if ((parts.Length < 3 || parts.Length > ((rapido || paired || IsPlus) ? 6 : (all || six || seven) ? 5 : 4)) ||
                        !Int32.TryParse(parts[0], NumberStyles.None, Culture, out id) ||
                        !DateTime.TryParseExact(parts[1], LocalFormat, Culture, DateTimeStyles.None, out when))
                    { invalid++; continue; }
                    var draw = rapido ? ParseRapidoLine(id, when, parts) :
                        (all || six || seven || paired || IsPlus) ? ParseNumberLine(id, when, parts) :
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

    private async Task<List<Draw>> FetchAsync(string url, int from, int to, CancellationToken token)
    {
        using (var response = await http.GetAsync(url, token).ConfigureAwait(false))
        {
            response.EnsureSuccessStatusCode();
            var text = await response.Content.ReadAsStringAsync().ConfigureAwait(false);
            token.ThrowIfCancellationRequested();
            object root = new JavaScriptSerializer { MaxJsonLength = 1024 * 1024, RecursionLimit = 32 }.DeserializeObject(text);
            var rows = Field(root, "draws") as object[];
            if ((Field(root, "requestStatus") as string) != "success" || rows == null || rows.Length > PageSize)
                throw new InvalidDataException();
            var accepted = new List<Draw>();
            foreach (var raw in rows)
            {
                string game = Field(raw, "game") as string;
                if (game != source && !(all && game == "1224") && !(key == "stoloto3" && game == "top3"))
                    throw new InvalidDataException();
                if (!Object.Equals(Field(raw, "completed"), true) || (Field(raw, "status") as string) != "COMPLETED")
                    continue;
                object number = Field(raw, "number");
                if ((paired || seven || IsPlus) && number is string)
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
                var local = when.ToOffset(Moscow).DateTime;
                if (rapido)
                {
                    if (parts.Length != 9) throw new InvalidDataException();
                    var numbers = ParseNumbers(parts.Take(8).ToArray(), 8, 20);
                    int bonus = ParseBonus(parts[8] as string);
                    var played = Field(Field(Field(raw, "combination"), "structured"), "played") as object[];
                    if (numbers == null || bonus == 0 || played == null ||
                        !played.SequenceEqual(numbers.Concat(new[] { bonus }).Cast<object>()))
                        throw new InvalidDataException();
                    draw = MakeDraw((int)number, local, null, null, numbers, PositivePrice(Field(raw, "ticketPrice")),
                        ReadRapidoPayouts(Field(raw, "winCategories") as object[]), bonus);
                }
                else if (all || six || seven || paired || IsPlus)
                {
                    int firstSize = IsPlus ? plusSize : bigSport ? 5 : paired ? 4 : parts.Length;
                    int extra = IsPlus ? 1 : bigSport ? 2 : paired ? 4 : 0;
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
