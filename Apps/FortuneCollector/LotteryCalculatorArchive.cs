using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Security.Authentication;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal sealed class LotteryCalculatorResponse
{
    internal readonly int StatusCode;
    internal readonly string Json;

    internal LotteryCalculatorResponse(int statusCode, string json)
    {
        StatusCode = statusCode;
        Json = json;
    }
}

internal sealed class LotteryCalculatorRefresh
{
    internal bool Busy { get; set; }
    internal bool Succeeded { get; set; }
    internal bool Changed { get; set; }
    internal int Latest { get; set; }
    internal int NewCount { get; set; }
    internal int Count { get; set; }
    internal int WebsiteLatest { get; set; }
    internal DateTime? CheckedAtUtc { get; set; }
    internal string Message { get; set; }
    internal bool RequireRetry { get; set; }
}

internal sealed partial class LotteryCalculatorArchive : IDisposable
{
    private const int DrawLimit = 999999;
    private const int SettlementLimit = 20;
    private const int RefreshLimit = 8;
    private const int RecentGapWindow = 250;
    private const int HistoryPageSize = 200;
    private const int MaxFileBytes = 16 * 1024 * 1024;
    private const int MaxArchiveBytes = 128 * 1024 * 1024;
    private static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);
    private static readonly Regex DataLine = new Regex(@"\A([0-9]{4})([0-9]{2})([0-9]{2})[0-9]{3}\s*=\s*([0-9]{1,6})\s*,\s*(.*)\z",
        RegexOptions.CultureInvariant);
    private static readonly Regex SourcePath = new Regex(@"\A(?:[a-z]:[\\/]|\\\\[^\\]+\\[^\\]+\\).+\.ini\z",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    private static readonly Regex EmbeddedPageData = new Regex(@"<script\b[^>]*\bid=[""']__NEXT_DATA__[""'][^>]*>([\s\S]*?)</script>",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

    private sealed class Source
    {
        internal readonly string Setting;
        internal readonly string Name;
        internal readonly bool Optional;

        internal Source(string setting, string name, bool optional = false)
        {
            Setting = setting;
            Name = name;
            Optional = optional;
        }
    }

    private sealed class Game
    {
        internal readonly string Id;
        internal readonly string Product;
        internal readonly string Slug;
        internal readonly int[] Sizes;
        internal readonly int[] Maximums;
        internal readonly Source[] Sources;
        internal readonly SemaphoreSlim Operation = new SemaphoreSlim(1);
        internal Task<LocalArchive> Seed;
        internal LocalArchive CombinedBase;
        internal DateTime SharedModified;
        internal long SharedLength = -1;
        internal bool SharedInvalidated = true;
        internal readonly Dictionary<int, Draw> VerifiedIniSamples = new Dictionary<int, Draw>();
        internal readonly Dictionary<int, DateTime> HistoricalRetryAt = new Dictionary<int, DateTime>();
        internal int NextGap;
        internal volatile bool PreferOfficialJson;
        internal int HistoryPages;
        internal int LastHistoricalPage = -1;
        internal bool IsEight { get { return Sizes[0] == 8; } }

        internal Game(string id, string product, string slug, int[] sizes, int[] maximums, params Source[] sources)
        {
            Id = id;
            Product = product;
            Slug = slug;
            Sizes = sizes;
            Maximums = maximums;
            Sources = sources;
        }
    }

    public sealed class Draw
    {
        public int id { get; set; }
        public string date { get; set; }
        public string time { get; set; }
        public int[][] fields { get; set; }
        public decimal? price { get; set; }
        public decimal? jackpot { get; set; }
        public bool verified { get; set; }
        public bool confirmedOnline { get; set; }
        public Dictionary<string, decimal> payouts { get; set; }
        public JackpotShare jackpotSettlement { get; set; }
    }

    public sealed class JackpotShare
    {
        public int winners { get; set; }
        public decimal pool { get; set; }
    }

    public sealed class StoredArchive
    {
        public int version { get; set; }
        public int? latestOfficial { get; set; }
        public string lastChecked { get; set; }
        public Draw[] rows { get; set; }
    }

    private sealed class State
    {
        internal readonly Dictionary<int, Draw> Official = new Dictionary<int, Draw>();
        internal int Latest;
        internal string Checked;
    }

    private sealed class ParsedFile
    {
        internal readonly Dictionary<int, Draw> Rows = new Dictionary<int, Draw>();
        internal int BadRows;
    }

    private sealed class LocalArchive
    {
        internal readonly Dictionary<int, Draw> Rows;
        internal readonly List<object> Sources;
        internal readonly List<string> Warnings = new List<string>();
        internal int Latest;

        internal LocalArchive(LocalArchive seed = null)
        {
            Rows = seed == null ? new Dictionary<int, Draw>() : new Dictionary<int, Draw>(seed.Rows);
            Sources = seed == null ? new List<object>() : new List<object>(seed.Sources);
            Latest = seed == null ? 0 : seed.Latest;
            if (seed != null) Warnings.AddRange(seed.Warnings);
        }
    }

    private sealed class Enrichment
    {
        internal readonly List<int> Unresolved = new List<int>();
        internal int Added;
        internal int Conflicts;
    }

    private readonly Dictionary<string, Game> games = new Dictionary<string, Game>(StringComparer.Ordinal)
    {
        { "top", new Game("top", "107011", "digital-12x24", new[] { 12 }, new[] { 24 },
            new Source("topHistory", "Топ 12х24 · ранняя история", true),
            new Source("topCurrent", "Топ 12х24 · основной архив")) },
        { "trilogy", new Game("trilogy", "102141", "digital-trilogy", new[] { 4, 2, 1 }, new[] { 24, 8, 3 },
            new Source("trilogy", "Трилогия · основной архив")) },
        { "super8", Eight("super8", "108031", "digital-8x20-super8", "Супер 8") },
        { "great8", Eight("great8", "109031", "digital-8x20", "Великолепная 8") },
        { "big8", Eight("big8", "103151", "digital-8x20-big8", "Большая 8") },
        { "bank8", Eight("bank8", "112031", "digital-8x20-bank8", "Накопительная 8") }
    };

    private static Game Eight(string id, string product, string slug, string name)
    {
        return new Game(id, product, slug, new[] { 8, 1 }, new[] { 20, 4 },
            new Source(id + "History", name + " · ранняя история", true),
            new Source(id + "Current", name + " · основной архив"));
    }

    private readonly string directory;
    private readonly string seedDirectory;
    private readonly string settingsPath;
    private readonly HttpClient http;
    private readonly SemaphoreSlim writingSettings = new SemaphoreSlim(1);

    internal LotteryCalculatorArchive(string dataDirectory)
        : this(dataDirectory, null, CreateHandler())
    {
    }

    internal LotteryCalculatorArchive(string dataDirectory, string seedDirectory)
        : this(dataDirectory, seedDirectory, CreateHandler())
    {
    }

    private static HttpClientHandler CreateHandler()
    {
        return new HttpClientHandler
        {
            AllowAutoRedirect = false,
            AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate,
            SslProtocols = SslProtocols.Tls12,
            UseCookies = false
        };
    }

    internal LotteryCalculatorArchive(string dataDirectory, HttpMessageHandler handler)
        : this(dataDirectory, null, handler)
    {
    }

    internal LotteryCalculatorArchive(string dataDirectory, string seedDirectory, HttpMessageHandler handler)
    {
        directory = String.IsNullOrEmpty(dataDirectory)
            ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LotteryCalculators")
            : dataDirectory;
        this.seedDirectory = seedDirectory;
        settingsPath = Path.Combine(directory, "sources.json");
        http = new HttpClient(handler) { Timeout = Timeout.InfiniteTimeSpan };
        http.DefaultRequestHeaders.Accept.ParseAdd("text/html");
        http.DefaultRequestHeaders.UserAgent.ParseAdd("FortuneCollector/1.0");
    }

    internal async Task<string> GetSourcePathAsync(string setting, CancellationToken token)
    {
        GameForSetting(setting);
        var settings = await Task.Run(() => ReadSettings(), token).ConfigureAwait(false);
        string path;
        return settings.TryGetValue(setting, out path) ? path : null;
    }

    internal async Task SaveSourceAsync(string setting, string absolutePath, CancellationToken token)
    {
        var game = GameForSetting(setting);
        if (String.IsNullOrEmpty(absolutePath) || !SourcePath.IsMatch(absolutePath))
            throw new ArgumentException("Укажите полный путь к файлу INI.");
        var parsed = await ReadArchiveFileAsync(absolutePath, game, token).ConfigureAwait(false);
        if (parsed.Rows.Count == 0) throw new InvalidDataException("В файле нет завершённых тиражей этой лотереи.");
        await VerifyIniIdentityAsync(game, parsed, await LoadBaseArchiveAsync(game, token).ConfigureAwait(false),
            token).ConfigureAwait(false);
        await writingSettings.WaitAsync(token).ConfigureAwait(false);
        try
        {
            await Task.Run(() =>
            {
                var settings = ReadSettings();
                settings[setting] = absolutePath;
                AtomicWrite(settingsPath, Serializer().Serialize(settings));
            }, token).ConfigureAwait(false);
        }
        finally
        {
            writingSettings.Release();
        }
    }

    internal async Task<LotteryCalculatorResponse> HandleAsync(string method, string path, string gameKey, string body,
        CancellationToken token)
    {
        Game game;
        if (gameKey == null || !games.TryGetValue(gameKey, out game))
            return Error(400, "Выберите лотерею.");
        bool read = path == "/api/archive";
        bool refresh = path == "/api/refresh";
        if (!read && !refresh && path != "/api/settlements") return Error(404, "Адрес не найден.");
        if (method != (read ? "GET" : "POST")) return Error(405, "Метод не поддерживается.");
        int[] requested = null;
        if (!read && !refresh)
        {
            requested = ReadRequestedIds(body);
            if (requested == null) return Error(400, "Укажите от 1 до 20 номеров тиражей.");
        }
        // The installed seed is immutable and the website cache is replaced atomically.
        // Reading the archive should not wait for an in-flight network refresh.
        if (!read && !await game.Operation.WaitAsync(0, token).ConfigureAwait(false))
            return Error(409, "Сверка этой лотереи уже идёт.");
        try
        {
            var warnings = new List<string>();
            var local = await ReadLocalAsync(game, warnings, token).ConfigureAwait(false);
            var state = await Task.Run(() => ReadOfficialState(game, warnings), token).ConfigureAwait(false);
            var report = new Dictionary<string, object>();
            bool save = false;
            if (refresh)
            {
                save = await RefreshAsync(game, local, state, report, warnings, token).ConfigureAwait(false);
            }
            else if (!read)
            {
                var unavailable = requested.Where(id => !local.Rows.ContainsKey(id) && !state.Official.ContainsKey(id)).ToArray();
                var eligible = requested.Except(unavailable).Where(id => !HasSettlement(state, id));
                var enrichment = await EnrichAsync(game, eligible, local, state, token).ConfigureAwait(false);
                report["requestedCount"] = requested.Length;
                report["enrichedCount"] = enrichment.Added;
                report["unresolvedIds"] = unavailable.Concat(enrichment.Unresolved).ToArray();
                if (enrichment.Conflicts > 0) warnings.Add("Несовпадающие результаты сайта пропущены при сверке.");
                save = enrichment.Added > 0;
            }
            if (save) await PersistOfficialAsync(game, state, warnings, token).ConfigureAwait(false);
            return Snapshot(game, local, state, report, warnings);
        }
        finally
        {
            if (!read) game.Operation.Release();
        }
    }

    internal async Task<LotteryCalculatorRefresh> RefreshLiveAsync(string gameKey, CancellationToken token)
    {
        Game game;
        if (gameKey == null || !games.TryGetValue(gameKey, out game)) throw new ArgumentException("Выберите лотерею.");
        if (!await game.Operation.WaitAsync(0, token).ConfigureAwait(false))
            return new LotteryCalculatorRefresh { Busy = true };
        try
        {
            var warnings = new List<string>();
            var local = await ReadLocalAsync(game, warnings, token).ConfigureAwait(false);
            var state = await Task.Run(() => ReadOfficialState(game, warnings), token).ConfigureAwait(false);
            int previousLatest = LatestDraw(local, state);
            int previousCount = local.Rows.Count + state.Official.Keys.Count(id => !local.Rows.ContainsKey(id));
            var report = new Dictionary<string, object>();
            var refreshed = await RefreshAsync(game, local, state, report, warnings, token).ConfigureAwait(false);
            var persisted = refreshed && await PersistOfficialAsync(game, state, warnings, token).ConfigureAwait(false);
            var result = new LotteryCalculatorRefresh
            {
                Succeeded = persisted,
                Latest = persisted ? LatestDraw(local, state) : previousLatest,
                NewCount = persisted ? Integer(Value(report, "newCount")) : 0,
                RequireRetry = !persisted || HasRecentGaps(local, state),
                Message = warnings.LastOrDefault()
            };
            result.Count = previousCount + result.NewCount;
            result.WebsiteLatest = persisted ? Integer(Value(report, "websiteLatest")) : 0;
            DateTime checkedAt;
            if (persisted && DateTime.TryParse(state.Checked, CultureInfo.InvariantCulture,
                DateTimeStyles.AdjustToUniversal, out checkedAt)) result.CheckedAtUtc = checkedAt;
            result.Changed = persisted && (result.NewCount > 0 || Integer(Value(report, "enrichedCount")) > 0);
            return result;
        }
        finally
        {
            game.Operation.Release();
        }
    }

    private async Task<bool> PersistOfficialAsync(Game game, State state, List<string> warnings, CancellationToken token)
    {
        try
        {
            await Task.Run(() => SaveOfficialState(game, state), token).ConfigureAwait(false);
            return true;
        }
        catch (Exception error)
        {
            if (!(error is IOException) && !(error is UnauthorizedAccessException)) throw;
            warnings.Add("Не удалось записать новые данные в локальный кэш.");
            return false;
        }
    }

    private static JavaScriptSerializer Serializer()
    {
        return new JavaScriptSerializer { MaxJsonLength = MaxFileBytes, RecursionLimit = 100 };
    }

    private static JavaScriptSerializer ArchiveSerializer()
    {
        return new JavaScriptSerializer { MaxJsonLength = MaxArchiveBytes, RecursionLimit = 100 };
    }

    private static LotteryCalculatorResponse Error(int code, string message)
    {
        return new LotteryCalculatorResponse(code, Serializer().Serialize(new { error = message }));
    }

    private Game GameForSetting(string setting)
    {
        var game = games.Values.FirstOrDefault(item => item.Sources.Any(source => source.Setting == setting));
        if (game == null) throw new ArgumentException("Неизвестный параметр архива.");
        return game;
    }

    internal string GetSlug(string gameKey)
    {
        Game game;
        if (gameKey == null || !games.TryGetValue(gameKey, out game))
            throw new ArgumentException("Выберите лотерею.");
        return game.Slug;
    }

    internal void InvalidateSharedArchive(string gameKey)
    {
        Game game;
        if (gameKey != null && games.TryGetValue(gameKey, out game))
            lock (game) game.SharedInvalidated = true;
    }

    private static string ReadLocalText(string path, int maximumBytes = MaxFileBytes)
    {
        using (var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
        {
            long length = stream.Length;
            if (length > maximumBytes) throw new InvalidDataException("Слишком большой файл.");
            var bytes = new byte[(int)Math.Min(length + 1, maximumBytes)];
            int count = 0;
            int read;
            while (count < bytes.Length && (read = stream.Read(bytes, count, bytes.Length - count)) > 0) count += read;
            if (count < length || (count == bytes.Length && stream.ReadByte() >= 0))
                throw new IOException("Файл изменился в процессе чтения. Повторите попытку.");
            return Utf8.GetString(bytes, 0, count).TrimStart('\uFEFF');
        }
    }

    private Dictionary<string, string> ReadSettings()
    {
        try
        {
            var settings = Serializer().Deserialize<Dictionary<string, string>>(ReadLocalText(settingsPath));
            if (settings == null) throw new InvalidDataException("Ожидается объект JSON.");
            return settings;
        }
        catch (FileNotFoundException) { return new Dictionary<string, string>(); }
        catch (DirectoryNotFoundException) { return new Dictionary<string, string>(); }
    }

    private static void AtomicWrite(string destination, string text)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(destination));
        string temporary = destination + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            File.WriteAllText(temporary, text, Utf8);
            if (File.Exists(destination)) File.Replace(temporary, destination, null);
            else File.Move(temporary, destination);
        }
        finally
        {
            if (File.Exists(temporary)) File.Delete(temporary);
        }
    }

    private async Task<LocalArchive> ReadLocalAsync(Game game, List<string> warnings, CancellationToken token)
    {
        var archive = await LoadBaseArchiveAsync(game, token).ConfigureAwait(false);
        warnings.AddRange(archive.Warnings);
        Dictionary<string, string> settings;
        try
        {
            settings = await Task.Run(() => ReadSettings(), token).ConfigureAwait(false);
        }
        catch (Exception error)
        {
            if (!IsLocalDataError(error)) throw;
            warnings.Add("Не удалось прочитать локальные настройки архивов: " + settingsPath + ".");
            return archive;
        }
        string configured;
        if (archive.Rows.Count > 0 && !game.Sources.Any(source =>
            settings.TryGetValue(source.Setting, out configured) && !String.IsNullOrWhiteSpace(configured))) return archive;
        var result = new LocalArchive(archive);
        foreach (var source in game.Sources)
        {
            string path;
            if (!settings.TryGetValue(source.Setting, out path) || String.IsNullOrWhiteSpace(path))
            {
                if (!source.Optional && archive.Rows.Count == 0)
                    warnings.Add(source.Name + ": выберите файл INI в настройках архива.");
                continue;
            }
            if (!SourcePath.IsMatch(path))
            {
                warnings.Add(source.Name + ": укажите полный путь к файлу INI.");
                continue;
            }
            try
            {
                var file = await ReadArchiveFileAsync(path, game, token).ConfigureAwait(false);
                await VerifyIniIdentityAsync(game, file, archive, token).ConfigureAwait(false);
                int conflicts = 0;
                foreach (var row in file.Rows.Values)
                {
                    Draw previous;
                    if (result.Rows.TryGetValue(row.id, out previous) && !SameDraw(previous, row)) conflicts++;
                    else result.Rows[row.id] = row;
                }
                int first = file.Rows.Keys.DefaultIfEmpty(0).Min();
                int last = file.Rows.Keys.DefaultIfEmpty(0).Max();
                result.Latest = Math.Max(result.Latest, last);
                result.Sources.Add(new { name = source.Name, path, count = file.Rows.Count, first = NumberOrNull(first), last = NumberOrNull(last) });
                if (file.BadRows != 0) warnings.Add(source.Name + ": пропущено строк с ошибками — " + file.BadRows + ".");
                if (conflicts != 0) warnings.Add(source.Name + ": несовпадений с уже загруженным архивом — " + conflicts + ".");
                if (last == 0) warnings.Add(source.Name + ": завершённых тиражей в файле нет.");
            }
            catch (Exception error)
            {
                if (!IsLocalDataError(error) && !(error is TimeoutException)) throw;
                warnings.Add(source.Name + ": " + error.Message);
                result.Sources.Add(new { name = source.Name, path, count = 0, first = (int?)null, last = (int?)null });
            }
        }
        return result;
    }

    private async Task<LocalArchive> LoadBaseArchiveAsync(Game game, CancellationToken token)
    {
        Task<LocalArchive> loading;
        lock (game)
        {
            if (game.Seed == null) game.Seed = Task.Run(() => ReadSeed(game));
            loading = game.Seed;
        }
        var seed = await loading.ConfigureAwait(false);
        return await Task.Run(() => ReadSharedArchive(game, seed), token).ConfigureAwait(false);
    }

    private LocalArchive ReadSharedArchive(Game game, LocalArchive seed)
    {
        lock (game)
        {
            var file = new FileInfo(Path.Combine(directory, game.Id + "-shared.txt"));
            if (!file.Exists)
            {
                game.SharedInvalidated = true;
                return game.CombinedBase ?? seed;
            }
            if (!game.SharedInvalidated && game.SharedLength == file.Length && game.SharedModified == file.LastWriteTimeUtc)
                return game.CombinedBase;
            try
            {
                var shared = ParseArchiveFile(game, file.FullName);
                var result = new LocalArchive(seed);
                int conflicts = 0;
                foreach (var row in shared.Rows.Values)
                {
                    Draw previous;
                    if (!result.Rows.TryGetValue(row.id, out previous)) result.Rows.Add(row.id, row);
                    else if (!SameDraw(previous, row)) conflicts++;
                }
                result.Latest = Math.Max(result.Latest, shared.Latest);
                if (conflicts > 0)
                    result.Warnings.Add("Общий архив GitHub: несовпадающих результатов пропущено — " + conflicts + ".");
                result.Sources.Add(new { name = "Общий архив GitHub", path = "", count = shared.Rows.Count,
                    first = shared.Rows.Keys.Min(), last = shared.Latest });
                game.CombinedBase = result;
                game.SharedLength = file.Length;
                game.SharedModified = file.LastWriteTimeUtc;
                game.SharedInvalidated = false;
                return game.CombinedBase;
            }
            catch (Exception error)
            {
                if (!IsLocalDataError(error)) throw;
                var lastValid = new LocalArchive(game.CombinedBase ?? seed);
                lastValid.Warnings.Add("Общий архив GitHub не прочитан. Показаны сохранённые данные.");
                return lastValid;
            }
        }
    }

    private LocalArchive ReadSeed(Game game)
    {
        if (String.IsNullOrEmpty(seedDirectory)) return new LocalArchive();
        try
        {
            var seed = ParseArchiveFile(game, Path.Combine(seedDirectory, game.Id + ".txt"));
            seed.Sources.Add(new { name = "Архив из установщика", path = "", count = seed.Rows.Count,
                first = seed.Rows.Keys.Min(), last = seed.Latest });
            return seed;
        }
        catch (Exception error)
        {
            if (!IsLocalDataError(error)) throw;
            var seed = new LocalArchive();
            seed.Warnings.Add("Стартовый архив установки не прочитан: " + error.Message);
            return seed;
        }
    }

    private LocalArchive ParseArchiveFile(Game game, string path)
    {
        return ParseArchiveText(game, ReadLocalText(path));
    }

    private LocalArchive ParseArchiveText(Game game, string text)
    {
        var archive = new LocalArchive();
        using (var reader = new StringReader(text.TrimStart('\uFEFF')))
        {
            string line;
            int lineNumber = 0;
            while ((line = reader.ReadLine()) != null)
            {
                lineNumber++;
                if (String.IsNullOrWhiteSpace(line)) continue;
                string[] parts = line.Split(new[] { ',' }, 3);
                int id;
                DateTime date;
                if (parts.Length != 3 || !Int32.TryParse(parts[0], NumberStyles.None, CultureInfo.InvariantCulture, out id) ||
                    id <= archive.Latest || !DateTime.TryParseExact(parts[1], "dd.MM.yyyy", CultureInfo.InvariantCulture,
                        DateTimeStyles.None, out date)) throw InvalidSeedLine(lineNumber);
                var row = new Draw { id = id, date = date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                    fields = SplitFields(parts[2], game) };
                if (!ValidDraw(row, game)) throw InvalidSeedLine(lineNumber);
                archive.Rows.Add(id, row);
                archive.Latest = id;
            }
        }
        if (archive.Rows.Count == 0) throw new InvalidDataException("В архиве нет завершённых тиражей.");
        return archive;
    }

    private static InvalidDataException InvalidSeedLine(int lineNumber)
    {
        return new InvalidDataException("Неизвестный формат или повтор номера в строке " + lineNumber + ".");
    }

    private async Task VerifyIniIdentityAsync(Game game, ParsedFile file, LocalArchive archive, CancellationToken token)
    {
        if (!game.IsEight || file.Rows.Count == 0) return;
        bool overlap = false;
        foreach (var row in file.Rows.Values)
        {
            Draw known;
            if (!archive.Rows.TryGetValue(row.id, out known)) continue;
            if (!SameDraw(known, row))
                throw new InvalidDataException("Тиражи INI расходятся с проверенным архивом этой лотереи.");
            overlap = true;
        }
        if (overlap) return;

        var samples = file.Rows.Values.OrderByDescending(row => row.id).Take(3).ToArray();
        foreach (var sample in samples)
        {
            Draw known;
            lock (game) game.VerifiedIniSamples.TryGetValue(sample.id, out known);
            if (known == null) continue;
            if (SameDraw(known, sample)) return;
            throw new InvalidDataException("Тиражи INI расходятся с официальными результатами этой лотереи.");
        }
        var details = await Task.WhenAll(samples.Select(row => TryDetailAsync(game, row.id, token))).ConfigureAwait(false);
        bool confirmed = false;
        for (int index = 0; index < samples.Length; index++)
        {
            var detail = details[index];
            if (detail == null) continue;
            if (!SameDraw(detail, samples[index]))
                throw new InvalidDataException("Тиражи INI расходятся с официальными результатами этой лотереи.");
            lock (game) game.VerifiedIniSamples[detail.id] = detail;
            confirmed = true;
        }
        if (!confirmed) throw new InvalidDataException("Нет общих тиражей для сверки INI. Проверьте подключение к сайту НЛОТО.");
    }

    private static async Task<ParsedFile> ReadArchiveFileAsync(string path, Game game, CancellationToken token)
    {
        var work = Task.Run(() => ParseIni(ReadLocalText(path), game, path), token);
        using (var deadline = CancellationTokenSource.CreateLinkedTokenSource(token))
        {
            var timeout = Task.Delay(TimeSpan.FromSeconds(8), deadline.Token);
            if (await Task.WhenAny(work, timeout).ConfigureAwait(false) == work)
            {
                deadline.Cancel();
                return await work.ConfigureAwait(false);
            }
            var observe = work.ContinueWith(failed => GC.KeepAlive(failed.Exception),
                CancellationToken.None, TaskContinuationOptions.OnlyOnFaulted | TaskContinuationOptions.ExecuteSynchronously,
                TaskScheduler.Default);
            GC.KeepAlive(observe);
            token.ThrowIfCancellationRequested();
            throw new TimeoutException("NAS не ответил вовремя. Повторите чтение файла.");
        }
    }

    private static ParsedFile ParseIni(string text, Game game, string path)
    {
        var result = new ParsedFile();
        string section = "", guid = null, pools = null;
        bool foundData = false;
        using (var reader = new StringReader(text))
        {
            string raw;
            while ((raw = reader.ReadLine()) != null)
            {
                string line = raw.Trim();
                if (line.Length == 0 || line[0] == ';' || line[0] == '#') continue;
                if (line[0] == '[' && line[line.Length - 1] == ']')
                {
                    section = line.ToLowerInvariant();
                    foundData |= section == "[data]";
                    continue;
                }
                if (section == "[lottery]")
                {
                    int separator = line.IndexOf('=');
                    if (separator <= 0) continue;
                    string key = line.Substring(0, separator).Trim();
                    string value = line.Substring(separator + 1).Trim();
                    if (String.Equals(key, "GUID", StringComparison.OrdinalIgnoreCase)) guid = value;
                    if (String.Equals(key, "Pools", StringComparison.OrdinalIgnoreCase)) pools = value;
                    continue;
                }
                if (section != "[data]") continue;
                var match = DataLine.Match(line);
                if (!match.Success)
                {
                    result.BadRows++;
                    continue;
                }
                var row = new Draw
                {
                    id = Int32.Parse(match.Groups[4].Value, CultureInfo.InvariantCulture),
                    date = String.Join("-", match.Groups[1].Value, match.Groups[2].Value, match.Groups[3].Value),
                    fields = SplitFields(match.Groups[5].Value, game)
                };
                Draw previous;
                if (!ValidDraw(row, game) || (result.Rows.TryGetValue(row.id, out previous) && !SameDraw(previous, row)))
                    result.BadRows++;
                else result.Rows[row.id] = row;
            }
        }
        string expected = String.Join(":", game.Sizes.Select((size, index) => "1," + game.Maximums[index] + "," + size + ",0"));
        Guid fileId, headerId;
        if (!foundData || !Guid.TryParse(guid, out headerId) ||
            !Guid.TryParse(Path.GetFileNameWithoutExtension(path), out fileId) || headerId != fileId || pools != expected)
            throw new InvalidDataException("Идентификатор или поля INI не соответствуют этой лотерее.");
        return result;
    }

    private static int[][] SplitFields(string line, Game game)
    {
        string[] values = line.Split(',');
        if (values.Length != game.Sizes.Sum()) return null;
        var fields = new int[game.Sizes.Length][];
        int offset = 0;
        for (int field = 0; field < fields.Length; field++)
        {
            fields[field] = new int[game.Sizes[field]];
            for (int index = 0; index < fields[field].Length; index++)
            {
                if (!Int32.TryParse(values[offset++].Trim(), NumberStyles.None, CultureInfo.InvariantCulture,
                    out fields[field][index])) return null;
            }
        }
        return fields;
    }

    private static bool ValidId(int id) { return id > 0 && id <= DrawLimit; }

    private static bool ValidDate(string text)
    {
        DateTime date;
        return DateTime.TryParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out date);
    }

    private static bool ValidDraw(Draw draw, Game game)
    {
        if (draw == null || !ValidId(draw.id) || !ValidDate(draw.date) || draw.fields == null ||
            draw.fields.Length != game.Sizes.Length) return false;
        for (int index = 0; index < draw.fields.Length; index++)
        {
            var field = draw.fields[index];
            int maximum = game.Maximums[index];
            if (field == null || field.Length != game.Sizes[index] ||
                field.Any(number => number < 1 || number > maximum) || field.Distinct().Count() != field.Length) return false;
        }
        return true;
    }

    private static bool SameDraw(Draw first, Draw second)
    {
        // The archive may list the winning numbers in a different order within each field.
        return first.date == second.date && first.fields.Select((field, index) =>
            field.SequenceEqual(second.fields[index]) || field.All(second.fields[index].Contains)).All(same => same);
    }

    private static int? NumberOrNull(int value) { return value > 0 ? (int?)value : null; }

    private string NativeCachePath(Game game) { return Path.Combine(directory, game.Id + "-windows-official-v1.json"); }

    private State ReadOfficialState(Game game, List<string> warnings)
    {
        var state = new State();
        string standalone = Path.Combine(directory, game.Id + "-official-v1.json");
        foreach (string path in new[] { standalone, NativeCachePath(game) })
        {
            try
            {
                var stored = ArchiveSerializer().Deserialize<StoredArchive>(ReadLocalText(path, MaxArchiveBytes));
                if (stored == null || stored.version != 1 || stored.rows == null)
                    throw new InvalidDataException("Неизвестный формат кэша.");
                foreach (var row in stored.rows.Where(item => ValidDraw(item, game)))
                {
                    if (path == standalone) row.confirmedOnline = false;
                    Draw previous;
                    if (!state.Official.TryGetValue(row.id, out previous)) state.Official[row.id] = row;
                    else if (SameDraw(previous, row)) state.Official[row.id] = Merge(previous, row);
                    else if (!previous.confirmedOnline) state.Official[row.id] = row;
                    state.Latest = Math.Max(state.Latest, row.id);
                }
                if (stored.latestOfficial.HasValue && ValidId(stored.latestOfficial.Value))
                    state.Latest = Math.Max(state.Latest, stored.latestOfficial.Value);
                if (!String.IsNullOrEmpty(stored.lastChecked) && String.CompareOrdinal(stored.lastChecked, state.Checked) > 0)
                    state.Checked = stored.lastChecked;
            }
            catch (FileNotFoundException) { }
            catch (DirectoryNotFoundException) { }
            catch (Exception error)
            {
                if (!IsLocalDataError(error)) throw;
                warnings.Add("Локальный кэш сайта не прочитан. Показаны доступные записи архива.");
            }
        }
        return state;
    }

    private void SaveOfficialState(Game game, State state)
    {
        AtomicWrite(NativeCachePath(game), ArchiveSerializer().Serialize(new StoredArchive
        {
            version = 1, latestOfficial = NumberOrNull(state.Latest), lastChecked = state.Checked,
            rows = state.Official.Values.OrderBy(row => row.id).ToArray()
        }));
    }

    private static Draw Merge(Draw previous, Draw next)
    {
        return new Draw
        {
            id = next.id, date = next.date, fields = next.fields,
            time = next.time ?? previous.time, price = next.price ?? previous.price,
            jackpot = next.jackpot ?? previous.jackpot, verified = next.verified || previous.verified,
            confirmedOnline = next.confirmedOnline || previous.confirmedOnline,
            payouts = next.verified ? next.payouts : previous.payouts,
            jackpotSettlement = next.verified ? next.jackpotSettlement : previous.jackpotSettlement
        };
    }

    private async Task<Dictionary<string, object>> OfficialPageAsync(Game game, int? id, CancellationToken token)
    {
        var address = new Uri("https://nloto.ru/lottery/" + game.Slug + "/history" +
            (id.HasValue ? "/" + id.Value.ToString("D6", CultureInfo.InvariantCulture) : ""));
        var html = await OfficialResponseAsync(address, token).ConfigureAwait(false);
        var match = EmbeddedPageData.Match(html);
        if (!match.Success) throw new InvalidDataException("На официальной странице нет данных тиражей.");
        return Map(Value(Value(Serializer().DeserializeObject(match.Groups[1].Value), "props"), "pageProps"));
    }

    private async Task<Dictionary<string, object>> OfficialJsonAsync(Game game, string path, CancellationToken token)
    {
        var address = new Uri("https://static.nationallottery.ru/_next/image/napi/v2/products/" + game.Product + "/draws/" + path);
        return Map(Serializer().DeserializeObject(await OfficialResponseAsync(address, token).ConfigureAwait(false)));
    }

    private async Task<string> OfficialResponseAsync(Uri address, CancellationToken token)
    {
        using (var deadline = CancellationTokenSource.CreateLinkedTokenSource(token))
        {
            deadline.CancelAfter(TimeSpan.FromSeconds(10));
            using (var response = await http.GetAsync(address, HttpCompletionOption.ResponseHeadersRead, deadline.Token).ConfigureAwait(false))
            {
                response.EnsureSuccessStatusCode();
                if (response.Content.Headers.ContentLength > MaxFileBytes) throw new InvalidDataException("Слишком длинная страница.");
                using (var input = await response.Content.ReadAsStreamAsync().ConfigureAwait(false))
                using (var output = new MemoryStream())
                {
                    var buffer = new byte[32768];
                    int read;
                    while ((read = await input.ReadAsync(buffer, 0, buffer.Length, deadline.Token).ConfigureAwait(false)) > 0)
                    {
                        if (output.Length + read > MaxFileBytes) throw new InvalidDataException("Слишком длинная страница.");
                        output.Write(buffer, 0, read);
                    }
                    return Utf8.GetString(output.ToArray());
                }
            }
        }
    }

    private static readonly Dictionary<string, object> EmptyMap = new Dictionary<string, object>();

    private static Dictionary<string, object> Map(object value)
    {
        return value as Dictionary<string, object> ?? EmptyMap;
    }

    private static object Value(object value, string key)
    {
        object item;
        return Map(value).TryGetValue(key, out item) ? item : null;
    }

    private static object[] ArrayValue(object value) { return value as object[] ?? new object[0]; }

    private static string Text(object value) { return Convert.ToString(value, CultureInfo.InvariantCulture) ?? ""; }

    private static int Integer(object value, int fallback = 0)
    {
        int parsed;
        return Int32.TryParse(Text(value), NumberStyles.None, CultureInfo.InvariantCulture, out parsed) ? parsed : fallback;
    }

    private static decimal? PositiveMoney(object value)
    {
        decimal parsed;
        return Decimal.TryParse(Text(value), NumberStyles.Number, CultureInfo.InvariantCulture, out parsed) && parsed > 0
            ? (decimal?)parsed : null;
    }

    private static string DatePart(object value)
    {
        var text = Text(value);
        return text.Length >= 10 ? text.Substring(0, 10) : "";
    }

    private static Draw DecodeOfficial(object record, Game game, bool detail)
    {
        if (Text(Value(record, "productId")) != game.Product ||
            !ValidDate(DatePart(Value(record, "datePublicationResults")))) return null;
        object combination = detail ? record : Value(record, "combination");
        string dateTime = Text(Value(record, "drawDate"));
        string clock = dateTime.Length >= 16 ? dateTime.Substring(11, 5) : "";
        DateTime time;
        var row = new Draw
        {
            id = Integer(Value(record, detail ? "drawNumber" : "drawNum")),
            date = DatePart(dateTime),
            time = DateTime.TryParseExact(clock, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out time) ? clock : null,
            price = PositiveMoney(Value(record, "basePrice")),
            jackpot = PositiveMoney(Value(record, detail ? "jackpotAmount" : "jackpot")),
            fields = new[] { "main", "sub", "third" }.Take(game.Sizes.Length)
                .Select(key => ArrayValue(Value(combination, key)).Select(number => Integer(number)).ToArray()).ToArray()
        };
        return ValidDraw(row, game) ? row : null;
    }

    private async Task<Draw[]> RecentAsync(Game game, int latestKnown, CancellationToken token)
    {
        bool jsonFirst = game.PreferOfficialJson;
        var first = await TryRecentSourceAsync(game, jsonFirst, token).ConfigureAwait(false);
        if (first != null && first.Last().id >= latestKnown && IsRecent(first.Last())) return first;
        var second = await TryRecentSourceAsync(game, !jsonFirst, token).ConfigureAwait(false);
        if (first == null && second == null)
            throw new InvalidDataException("На сайте не найдено завершённых тиражей.");
        if (first != null && (second == null || first.Last().id > second.Last().id ||
            (first.Last().id == second.Last().id && first.Length >= second.Length))) return first;
        game.PreferOfficialJson = !jsonFirst;
        return second;
    }

    private async Task<Draw[]> TryRecentSourceAsync(Game game, bool json, CancellationToken token)
    {
        try
        {
            if (json) return await HistoryJsonAsync(game, 0, token).ConfigureAwait(false);
            return await RecentPageAsync(game, token).ConfigureAwait(false);
        }
        catch (Exception error)
        {
            if (!IsOfficialError(error)) throw;
            token.ThrowIfCancellationRequested();
            return null;
        }
    }

    private static bool IsRecent(Draw draw)
    {
        DateTime time;
        return DateTime.TryParseExact(draw.date + " " + draw.time, "yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture,
            DateTimeStyles.None, out time) && time >= DateTime.UtcNow.AddHours(3).AddMinutes(-20);
    }

    private async Task<Draw[]> HistoryJsonAsync(Game game, int page, CancellationToken token)
    {
        var json = await OfficialJsonAsync(game,
            String.Format(CultureInfo.InvariantCulture, "history?page={0}&size={1}", page, HistoryPageSize), token).ConfigureAwait(false);
        if (page == 0) game.HistoryPages = Integer(Value(json, "totalPages"));
        return DecodeHistory(game, ArrayValue(Value(json, "content")));
    }

    private static Draw[] DecodeHistory(Game game, IEnumerable<object> content)
    {
        var rows = content.Select(row => DecodeOfficial(row, game, false)).Where(row => row != null)
            .OrderBy(row => row.id).ToArray();
        if (rows.Length == 0) throw new InvalidDataException("На сайте не найдено завершённых тиражей.");
        return rows;
    }

    private async Task<Draw[]> RecentPageAsync(Game game, CancellationToken token)
    {
        var props = await OfficialPageAsync(game, null, token).ConfigureAwait(false);
        string queryName = "/api/v2/products/" + game.Product + "/draws/history";
        var entry = ArrayValue(Value(Value(props, "dehydratedState"), "queries")).FirstOrDefault(query =>
            Text(ArrayValue(Value(query, "queryKey")).FirstOrDefault()) == queryName);
        var pages = ArrayValue(Value(Value(Value(entry, "state"), "data"), "pages"));
        return DecodeHistory(game, pages.SelectMany(page => ArrayValue(Value(page, "content"))));
    }

    private async Task<Draw> DetailAsync(Game game, int id, CancellationToken token)
    {
        if (game.PreferOfficialJson) return await DetailJsonAsync(game, id, token).ConfigureAwait(false);
        try
        {
            var props = await OfficialPageAsync(game, id, token).ConfigureAwait(false);
            return DecodeDetail(game, id, Value(props, "drawHistory"));
        }
        catch (Exception error)
        {
            if (!IsOfficialError(error)) throw;
            token.ThrowIfCancellationRequested();
        }
        return await DetailJsonAsync(game, id, token).ConfigureAwait(false);
    }

    private async Task<Draw> DetailJsonAsync(Game game, int id, CancellationToken token)
    {
        var record = await OfficialJsonAsync(game,
            id.ToString("D6", CultureInfo.InvariantCulture) + "/details", token).ConfigureAwait(false);
        return DecodeDetail(game, id, record);
    }

    private static Draw DecodeDetail(Game game, int id, object record)
    {
        var row = DecodeOfficial(record, game, true);
        if (row == null || row.id != id) throw new InvalidDataException("Карточка не подтвердила завершённый тираж.");
        var details = ArrayValue(Value(record, "digitalDetails"));
        if (!row.price.HasValue || details.Length == 0) return row;
        row.verified = true;
        row.payouts = new Dictionary<string, decimal>();
        foreach (object category in details)
        {
            int winners = Integer(Value(category, "winCombinationCount"));
            if (winners <= 0) continue;
            var pool = PositiveMoney(Value(category, "sumWinAmount"));
            if (Integer(Value(category, "categoryNumber")) == 1 && pool.HasValue)
                row.jackpotSettlement = new JackpotShare { winners = winners, pool = pool.Value };
            decimal? amount = PositiveMoney(Value(category, "ticketWinAmount"));
            int first = Integer(Value(category, "guessedNumberMainFieldCount"), -1);
            if (!amount.HasValue || first < 0 || first > game.Sizes[0]) continue;
            if (game.Id == "top")
            {
                int other = Integer(Value(category, "secondGuessedNumberMainFieldCount"), -1);
                if (other < 0 || first + other != 12) continue;
                row.payouts[first.ToString(CultureInfo.InvariantCulture)] = amount.Value;
                row.payouts[other.ToString(CultureInfo.InvariantCulture)] = amount.Value;
            }
            else
            {
                int second = Integer(Value(category, "guessedNumberAdditionalFieldCount"), -1);
                if (second < 0 || second > game.Sizes[1]) continue;
                if (game.IsEight) row.payouts[String.Join("+", first, second)] = amount.Value;
                else
                {
                    int third = Integer(Value(category, "guessedNumberThirdFieldCount"), -1);
                    if (third >= 0 && third <= game.Sizes[2]) row.payouts[String.Join("+", first, second, third)] = amount.Value;
                }
            }
        }
        return row;
    }

    private async Task<Draw> TryDetailAsync(Game game, int id, CancellationToken token)
    {
        try { return await DetailAsync(game, id, token).ConfigureAwait(false); }
        catch (Exception error)
        {
            if (!IsOfficialError(error)) throw;
            token.ThrowIfCancellationRequested();
            return null;
        }
    }

    private static bool IsOfficialError(Exception error)
    {
        return IsLocalDataError(error) || error is HttpRequestException || error is OperationCanceledException;
    }

    private static bool IsLocalDataError(Exception error)
    {
        return error is IOException || error is UnauthorizedAccessException || error is ArgumentException ||
            error is InvalidOperationException || error is InvalidDataException;
    }

    private static bool RecordOfficial(State state, Draw row, LocalArchive local)
    {
        Draw original, previous;
        if (local.Rows.TryGetValue(row.id, out original) && !SameDraw(original, row)) return false;
        row.confirmedOnline = true;
        if (state.Official.TryGetValue(row.id, out previous))
        {
            if (SameDraw(previous, row)) row = Merge(previous, row);
            else if (previous.confirmedOnline) return false;
        }
        state.Official[row.id] = row;
        state.Latest = Math.Max(state.Latest, row.id);
        return true;
    }

    private static bool HasSettlement(State state, int id)
    {
        Draw row;
        return state.Official.TryGetValue(id, out row) && row.verified;
    }

    private async Task<Enrichment> EnrichAsync(Game game, IEnumerable<int> ids, LocalArchive local, State state,
        CancellationToken token)
    {
        var targets = ids.ToArray();
        var result = new Enrichment();
        for (int offset = 0; offset < targets.Length; offset += 3)
        {
            var batch = targets.Skip(offset).Take(3).ToArray();
            var details = await Task.WhenAll(batch.Select(id => TryDetailAsync(game, id, token))).ConfigureAwait(false);
            for (int index = 0; index < batch.Length; index++)
            {
                var row = details[index];
                if (row == null)
                {
                    result.Unresolved.Add(batch[index]);
                    continue;
                }
                bool stored = RecordOfficial(state, row, local);
                if (!stored) result.Conflicts++;
                if (stored && row.verified) result.Added++;
                else result.Unresolved.Add(batch[index]);
            }
        }
        return result;
    }

    private async Task<bool> RefreshAsync(Game game, LocalArchive local, State state, Dictionary<string, object> report,
        List<string> warnings, CancellationToken token)
    {
        Draw[] recent;
        try { recent = await RecentAsync(game, Math.Max(local.Latest, state.Latest), token).ConfigureAwait(false); }
        catch (Exception error)
        {
            if (!IsOfficialError(error)) throw;
            token.ThrowIfCancellationRequested();
            warnings.Add("Свежие тиражи с официального сайта не получены. Показаны сохранённые данные.");
            report["newCount"] = 0;
            report["enrichedCount"] = 0;
            report["refreshFailed"] = true;
            return false;
        }
        state.Checked = DateTime.UtcNow.ToString("o", CultureInfo.InvariantCulture);
        var known = new HashSet<int>(local.Rows.Keys.Concat(state.Official.Keys));
        int conflicts = recent.Count(row => !RecordOfficial(state, row, local));
        int nextId = Math.Max(local.Latest, state.Latest) + 1;
        report["websiteLatest"] = recent.Last().id;
        int direct = 0, directRequests = 0;
        if (ValidId(nextId))
        {
            directRequests++;
            var row = await TryDetailAsync(game, nextId, token).ConfigureAwait(false);
            if (row != null && RecordOfficial(state, row, local))
            {
                report["websiteLatest"] = row.id;
                if (row.verified) direct = 1;
            }
        }
        var urgent = RecentGaps(local, state).Take(2).ToArray();
        var pending = recent.Reverse().Select(row => row.id).Where(id => !HasSettlement(state, id)).Distinct().ToArray();
        var newest = pending.Take(3).ToArray();
        var priority = new HashSet<int>(urgent.Concat(newest));
        if (directRequests > 0) priority.Add(nextId);
        var gaps = BackfillBatch(game, local, state, RefreshLimit - directRequests - urgent.Length - newest.Length, priority);
        // Check fresh results and their payouts before any request for older archive gaps.
        var enrichment = await EnrichAsync(game, urgent.Concat(newest), local, state, token).ConfigureAwait(false);
        int historyRequests = await TryBulkBackfillAsync(game, recent.Last().id, gaps, local, state, token).ConfigureAwait(false);
        var remainingGaps = gaps.Where(id => !state.Official.ContainsKey(id)).Take(gaps.Count - historyRequests).ToArray();
        int remaining = RefreshLimit - directRequests - urgent.Length - newest.Length - historyRequests - remainingGaps.Length;
        var older = await EnrichAsync(game, remainingGaps.Concat(pending.Skip(newest.Length).Take(remaining)), local, state, token)
            .ConfigureAwait(false);
        foreach (int id in remainingGaps)
        {
            if (state.Official.ContainsKey(id)) game.HistoricalRetryAt.Remove(id);
            else if (id <= Math.Max(local.Latest, state.Latest) - RecentGapWindow)
                game.HistoricalRetryAt[id] = DateTime.UtcNow.AddHours(12);
        }
        if (conflicts + enrichment.Conflicts + older.Conflicts > 0)
            warnings.Add("Найдены несовпадающие результаты. Загруженные ранее тиражи сохранены.");
        int unresolvedRecent = enrichment.Unresolved.Count + older.Unresolved.Count(id => !remainingGaps.Contains(id));
        if (unresolvedRecent > 0)
            warnings.Add("Нет подтверждённых карточек или выплат по " + unresolvedRecent + " недавним тиражам.");
        report["newCount"] = state.Official.Keys.Count(id => !known.Contains(id));
        report["enrichedCount"] = enrichment.Added + older.Added + direct;
        return true;
    }

    private async Task<int> TryBulkBackfillAsync(Game game, int officialHead, List<int> gaps, LocalArchive local,
        State state, CancellationToken token)
    {
        if (gaps.Count < 2 || gaps[0] > officialHead) return 0;
        int page = (officialHead - gaps[0]) / HistoryPageSize;
        if (page == game.LastHistoricalPage || (game.HistoryPages > 0 && page >= game.HistoryPages)) return 0;
        int last = officialHead - page * HistoryPageSize;
        int first = Math.Max(1, last - HistoryPageSize + 1);
        if (Enumerable.Range(first, last - first + 1)
            .Where(id => !local.Rows.ContainsKey(id) && !state.Official.ContainsKey(id)).Take(15).Count() < 15) return 0;
        game.LastHistoricalPage = page;
        try
        {
            var history = await HistoryJsonAsync(game, page, token).ConfigureAwait(false);
            foreach (var row in history.Where(row => !local.Rows.ContainsKey(row.id) && !state.Official.ContainsKey(row.id)))
                RecordOfficial(state, row, local);
        }
        catch (Exception error)
        {
            if (!IsOfficialError(error)) throw;
            token.ThrowIfCancellationRequested();
        }
        return 1;
    }

    private static int LatestDraw(LocalArchive local, State state)
    {
        return Math.Max(local.Latest, state.Official.Keys.DefaultIfEmpty(0).Max());
    }

    private static bool HasRecentGaps(LocalArchive local, State state)
    {
        return RecentGaps(local, state).Any();
    }

    private static IEnumerable<int> RecentGaps(LocalArchive local, State state)
    {
        int latest = Math.Max(local.Latest, state.Latest);
        int first = Math.Max(1, latest - RecentGapWindow + 1);
        for (int id = latest; id >= first; id--)
            if (!local.Rows.ContainsKey(id) && !state.Official.ContainsKey(id)) yield return id;
    }

    private static List<int> BackfillBatch(Game game, LocalArchive local, State state, int limit, HashSet<int> priority)
    {
        var gaps = new List<int>();
        const int first = 1;
        int latest = Math.Max(local.Latest, state.Latest);
        if (first > latest || limit <= 0) return gaps;
        int start = game.NextGap >= first && game.NextGap <= latest ? game.NextGap : first;
        int id = start;
        var now = DateTime.UtcNow;
        do
        {
            DateTime retryAt;
            if (!local.Rows.ContainsKey(id) && !state.Official.ContainsKey(id) && !priority.Contains(id) &&
                (!game.HistoricalRetryAt.TryGetValue(id, out retryAt) || retryAt <= now)) gaps.Add(id);
            id = id == latest ? first : id + 1;
        }
        while (id != start && gaps.Count < limit);
        // Continue beyond a temporarily unavailable draw on the next poll.
        game.NextGap = id;
        return gaps;
    }

    private static int[] ReadRequestedIds(string body)
    {
        if (String.IsNullOrEmpty(body) || body.Length > 8192) return null;
        try
        {
            var values = ArrayValue(Value(Serializer().DeserializeObject(body), "ids"));
            if (values.Length < 1 || values.Length > SettlementLimit ||
                values.Any(value => !(value is int) || !ValidId((int)value))) return null;
            return values.Cast<int>().Distinct().ToArray();
        }
        catch (Exception error)
        {
            if (!(error is ArgumentException) && !(error is InvalidOperationException)) throw;
            return null;
        }
    }

    private static LotteryCalculatorResponse Snapshot(Game game, LocalArchive local, State state,
        Dictionary<string, object> report, List<string> warnings)
    {
        var merged = new Dictionary<int, Draw>(local.Rows);
        int conflicts = 0;
        foreach (var row in state.Official.Values)
        {
            Draw original;
            if (merged.TryGetValue(row.id, out original) && !SameDraw(original, row)) conflicts++;
            else merged[row.id] = row;
        }
        if (conflicts > 0) warnings.Add("Числа из стартового или локального архива отличаются от сайта в " + conflicts + " тиражах. В выборке оставлены загруженные ранее записи.");
        var rows = merged.Values.OrderBy(row => row.id).ToArray();
        int latest = Math.Max(local.Latest, state.Latest);
        int missing = Math.Max(0, latest - rows.Length);
        report["game"] = game.Id;
        report["rows"] = rows;
        report["sources"] = local.Sources;
        report["warnings"] = warnings;
        report["latestLocal"] = NumberOrNull(local.Latest);
        report["latestOfficial"] = NumberOrNull(state.Latest);
        report["lastChecked"] = state.Checked;
        report["missingCount"] = missing;
        report["pendingSettlements"] = rows.Count(row => !row.verified);
        return new LotteryCalculatorResponse(200, ArchiveSerializer().Serialize(report));
    }

    public void Dispose()
    {
        http.Dispose();
    }
}
