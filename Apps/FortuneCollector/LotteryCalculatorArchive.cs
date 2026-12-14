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
    internal DateTime? CheckedAtUtc { get; set; }
    internal string Message { get; set; }
    internal bool RequireRetry { get; set; }
}

internal sealed class LotteryCalculatorArchive : IDisposable
{
    private const int DrawLimit = 999999;
    private const int SettlementLimit = 20;
    private const int RefreshLimit = 8;
    private const int MaxFileBytes = 16 * 1024 * 1024;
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
        internal int NextGap;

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
        internal int SeedLatest;

        internal LocalArchive(LocalArchive seed = null)
        {
            Rows = seed == null ? new Dictionary<int, Draw>() : new Dictionary<int, Draw>(seed.Rows);
            Sources = seed == null ? new List<object>() : new List<object>(seed.Sources);
            Latest = seed == null ? 0 : seed.Latest;
            SeedLatest = seed == null ? 0 : seed.SeedLatest;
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
            new Source("trilogy", "Трилогия · основной архив")) }
    };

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
            var report = new Dictionary<string, object>();
            var refreshed = await RefreshAsync(game, local, state, report, warnings, token).ConfigureAwait(false);
            var persisted = refreshed && await PersistOfficialAsync(game, state, warnings, token).ConfigureAwait(false);
            var result = new LotteryCalculatorRefresh
            {
                Succeeded = persisted,
                Latest = persisted ? LatestDraw(local, state) : previousLatest,
                NewCount = persisted ? Integer(Value(report, "newCount")) : 0,
                RequireRetry = !persisted || HasMissingDraws(local, state),
                Message = warnings.LastOrDefault()
            };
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

    private static string ReadLocalText(string path)
    {
        using (var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
        {
            if (stream.Length > MaxFileBytes) throw new InvalidDataException("Слишком большой файл.");
            var bytes = new byte[MaxFileBytes < stream.Length + 1 ? MaxFileBytes : (int)stream.Length + 1];
            int count = 0;
            int read;
            while (count < bytes.Length && (read = stream.Read(bytes, count, bytes.Length - count)) > 0) count += read;
            if (count == bytes.Length && stream.ReadByte() >= 0)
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
        Task<LocalArchive> loading;
        lock (game)
        {
            if (game.Seed == null) game.Seed = Task.Run(() => ReadSeed(game));
            loading = game.Seed;
        }
        var seed = await loading.ConfigureAwait(false);
        token.ThrowIfCancellationRequested();
        warnings.AddRange(seed.Warnings);
        Dictionary<string, string> settings;
        try
        {
            settings = await Task.Run(() => ReadSettings(), token).ConfigureAwait(false);
        }
        catch (Exception error)
        {
            if (!IsLocalDataError(error)) throw;
            warnings.Add("Не удалось прочитать локальные настройки архивов: " + settingsPath + ".");
            return seed;
        }
        string configured;
        if (seed.Rows.Count > 0 && !game.Sources.Any(source =>
            settings.TryGetValue(source.Setting, out configured) && !String.IsNullOrWhiteSpace(configured))) return seed;
        var result = new LocalArchive(seed);
        foreach (var source in game.Sources)
        {
            string path;
            if (!settings.TryGetValue(source.Setting, out path) || String.IsNullOrWhiteSpace(path))
            {
                if (!source.Optional && seed.Rows.Count == 0)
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

    private LocalArchive ReadSeed(Game game)
    {
        var seed = new LocalArchive();
        if (String.IsNullOrEmpty(seedDirectory)) return seed;
        try
        {
            var path = Path.Combine(seedDirectory, game.Id + ".txt");
            using (var reader = new StringReader(ReadLocalText(path)))
            {
                string text;
                int lineNumber = 0;
                int first = 0;
                while ((text = reader.ReadLine()) != null)
                {
                    lineNumber++;
                    if (String.IsNullOrWhiteSpace(text)) continue;
                    string[] parts = text.Split(new[] { ',' }, 3);
                    int id;
                    DateTime date;
                    if (parts.Length != 3 || !Int32.TryParse(parts[0], NumberStyles.None, CultureInfo.InvariantCulture, out id) ||
                        id <= seed.Latest || !DateTime.TryParseExact(parts[1], "dd.MM.yyyy", CultureInfo.InvariantCulture,
                            DateTimeStyles.None, out date)) throw InvalidSeedLine(lineNumber);
                    var row = new Draw { id = id, date = date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), fields = SplitFields(parts[2], game) };
                    if (!ValidDraw(row, game)) throw InvalidSeedLine(lineNumber);
                    if (first == 0) first = id;
                    seed.Rows.Add(id, row);
                    seed.Latest = id;
                }
                if (first == 0) throw new InvalidDataException("В комплекте нет завершённых тиражей.");
                seed.SeedLatest = seed.Latest;
                seed.Sources.Add(new { name = "Архив из установщика", path = "", count = seed.Rows.Count, first, last = seed.Latest });
            }
            return seed;
        }
        catch (Exception error)
        {
            if (!IsLocalDataError(error)) throw;
            seed = new LocalArchive();
            seed.Warnings.Add("Стартовый архив установки не прочитан: " + error.Message);
            return seed;
        }
    }

    private static InvalidDataException InvalidSeedLine(int lineNumber)
    {
        return new InvalidDataException("Неизвестный формат или повтор номера в строке " + lineNumber + ".");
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
        return first.date == second.date && first.fields.Select((field, index) =>
            field.SequenceEqual(second.fields[index])).All(same => same);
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
                var stored = Serializer().Deserialize<StoredArchive>(ReadLocalText(path));
                if (stored == null || stored.version != 1 || stored.rows == null)
                    throw new InvalidDataException("Неизвестный формат кэша.");
                foreach (var row in stored.rows.Where(item => ValidDraw(item, game)))
                {
                    Draw previous;
                    state.Official[row.id] = state.Official.TryGetValue(row.id, out previous) && SameDraw(previous, row)
                        ? Merge(previous, row) : row;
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
        AtomicWrite(NativeCachePath(game), Serializer().Serialize(new StoredArchive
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
            payouts = next.verified ? next.payouts : previous.payouts,
            jackpotSettlement = next.verified ? next.jackpotSettlement : previous.jackpotSettlement
        };
    }

    private async Task<Dictionary<string, object>> OfficialPageAsync(Game game, int? id, CancellationToken token)
    {
        var address = new Uri("https://nloto.ru/lottery/" + game.Slug + "/history" +
            (id.HasValue ? "/" + id.Value.ToString("D6", CultureInfo.InvariantCulture) : ""));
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
                    var match = EmbeddedPageData.Match(Utf8.GetString(output.ToArray()));
                    if (!match.Success) throw new InvalidDataException("На официальной странице нет данных тиражей.");
                    return Map(Value(Value(Serializer().DeserializeObject(match.Groups[1].Value), "props"), "pageProps"));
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

    private async Task<Draw[]> RecentAsync(Game game, CancellationToken token)
    {
        var props = await OfficialPageAsync(game, null, token).ConfigureAwait(false);
        string queryName = "/api/v2/products/" + game.Product + "/draws/history";
        var entry = ArrayValue(Value(Value(props, "dehydratedState"), "queries")).FirstOrDefault(query =>
            Text(ArrayValue(Value(query, "queryKey")).FirstOrDefault()) == queryName);
        var pages = ArrayValue(Value(Value(Value(entry, "state"), "data"), "pages"));
        var rows = pages.SelectMany(page => ArrayValue(Value(page, "content"))).Select(row => DecodeOfficial(row, game, false))
            .Where(row => row != null).OrderBy(row => row.id).ToArray();
        if (rows.Length == 0) throw new InvalidDataException("На сайте не найдено завершённых тиражей.");
        return rows;
    }

    private async Task<Draw> DetailAsync(Game game, int id, CancellationToken token)
    {
        var props = await OfficialPageAsync(game, id, token).ConfigureAwait(false);
        var record = Value(props, "drawHistory");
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
                int third = Integer(Value(category, "guessedNumberThirdFieldCount"), -1);
                if (second < 0 || second > game.Sizes[1] || third < 0 || third > game.Sizes[2]) continue;
                row.payouts[String.Join("+", first, second, third)] = amount.Value;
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
        if (state.Official.TryGetValue(row.id, out previous))
        {
            if (!SameDraw(previous, row)) return false;
            row = Merge(previous, row);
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
        try { recent = await RecentAsync(game, token).ConfigureAwait(false); }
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
        int direct = 0;
        if (ValidId(nextId))
        {
            var row = await TryDetailAsync(game, nextId, token).ConfigureAwait(false);
            if (row != null && RecordOfficial(state, row, local) && row.verified) direct = 1;
        }
        var gaps = BackfillBatch(game, local, state, RefreshLimit - direct);
        var additional = recent.Reverse().Select(row => row.id).Where(id => !HasSettlement(state, id))
            .Distinct().Take(Math.Max(0, RefreshLimit - gaps.Count - direct));
        var enrichment = await EnrichAsync(game, gaps.Concat(additional), local, state, token).ConfigureAwait(false);
        if (conflicts + enrichment.Conflicts > 0) warnings.Add("Найдены несовпадающие результаты. Загруженные ранее тиражи сохранены.");
        if (enrichment.Unresolved.Count > 0)
            warnings.Add("Нет подтверждённых карточек или выплат по " + enrichment.Unresolved.Count + " запрошенным тиражам.");
        report["newCount"] = state.Official.Keys.Count(id => !known.Contains(id));
        report["enrichedCount"] = enrichment.Added + direct;
        return true;
    }

    private static int LatestDraw(LocalArchive local, State state)
    {
        return Math.Max(local.Latest, state.Official.Keys.DefaultIfEmpty(0).Max());
    }

    private static int ArchiveBase(LocalArchive local, State state)
    {
        if (local.SeedLatest > 0) return local.SeedLatest;
        if (local.Latest > 0) return local.Latest;
        return state.Official.Keys.DefaultIfEmpty(state.Latest).Min();
    }

    private static bool HasMissingDraws(LocalArchive local, State state)
    {
        int first = ArchiveBase(local, state) + 1;
        for (int id = first; id <= state.Latest; id++)
            if (!local.Rows.ContainsKey(id) && !state.Official.ContainsKey(id)) return true;
        return false;
    }

    private static List<int> BackfillBatch(Game game, LocalArchive local, State state, int limit)
    {
        var gaps = new List<int>();
        int first = ArchiveBase(local, state) + 1;
        if (first > state.Latest || limit <= 0) return gaps;
        int start = game.NextGap >= first && game.NextGap <= state.Latest ? game.NextGap : first;
        int id = start;
        do
        {
            if (!local.Rows.ContainsKey(id) && !state.Official.ContainsKey(id)) gaps.Add(id);
            id = id == state.Latest ? first : id + 1;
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
        int baseId = ArchiveBase(local, state);
        int missing = Math.Max(0, state.Latest - baseId) - rows.Count(row => row.id > baseId && row.id <= state.Latest);
        report["game"] = game.Id;
        report["rows"] = rows;
        report["sources"] = local.Sources;
        report["warnings"] = warnings;
        report["latestLocal"] = NumberOrNull(local.Latest);
        report["latestOfficial"] = NumberOrNull(state.Latest);
        report["lastChecked"] = state.Checked;
        report["missingCount"] = missing;
        report["pendingSettlements"] = rows.Count(row => !row.verified);
        return new LotteryCalculatorResponse(200, Serializer().Serialize(report));
    }

    public void Dispose()
    {
        http.Dispose();
    }
}
