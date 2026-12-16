using System;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal sealed class RemoteArchive
{
    internal string Text;
    internal string Sha;
    internal string ETag;
}

internal sealed class GitHubArchiveException : IOException
{
    internal readonly HttpStatusCode StatusCode;
    internal readonly DateTimeOffset? RetryAt;

    internal GitHubArchiveException(string message, HttpStatusCode statusCode, DateTimeOffset? retryAt)
        : base(message)
    {
        StatusCode = statusCode;
        RetryAt = retryAt;
    }
}

internal sealed class GitHubArchive : IDisposable
{
    private const string Repository = "vilsonv050/lotto-calc";
    private const string Branch = "main";
    private const string JsonMediaType = "application/vnd.github+json";
    private const string RawMediaType = "application/vnd.github.raw+json";
    private const int MaxArchiveBytes = 8 * 1024 * 1024;
    private const int MaxJsonBytes = 12 * 1024 * 1024;
    private const int HttpUnprocessableEntity = 422;
    private static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);
    private static readonly Regex PathPattern = new Regex(@"\AScripts/DrawArchives/[a-z0-9][a-z0-9_-]{0,40}/archive\.txt\z", RegexOptions.CultureInvariant);
    private static readonly Regex ShaPattern = new Regex(@"\A[0-9a-f]{40}\z", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);
    private static readonly Regex TokenPattern = new Regex(@"\A[A-Za-z0-9_]{20,255}\z", RegexOptions.CultureInvariant);
    private readonly HttpClient client;
    private readonly Uri apiBase;
    private readonly Uri rawBase;

    internal GitHubArchive()
        : this(new HttpClientHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            SslProtocols = SslProtocols.Tls12,
            AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate
        }, new Uri("https://api.github.com/"), new Uri("https://raw.githubusercontent.com/"))
    {
    }

    internal GitHubArchive(HttpMessageHandler handler, Uri apiBase, Uri rawBase)
    {
        this.apiBase = ServiceRoot(apiBase);
        this.rawBase = ServiceRoot(rawBase);
        client = new HttpClient(handler);
    }

    internal async Task<RemoteArchive> ReadPublicAsync(string archivePath, string etag, CancellationToken token)
    {
        ValidatePath(archivePath);
        using (var request = new HttpRequestMessage(HttpMethod.Get, new Uri(rawBase, Repository + "/" + Branch + "/" + archivePath)))
        using (var deadline = CreateDeadline(token))
        {
            request.Headers.UserAgent.ParseAdd("FortuneCollector/1.1");
            EntityTagHeaderValue condition;
            if (EntityTagHeaderValue.TryParse(etag, out condition) && condition.Tag != "*")
                request.Headers.IfNoneMatch.Add(condition);
            using (var response = await SendAsync(request, deadline.Token).ConfigureAwait(false))
            {
                if (response.StatusCode == HttpStatusCode.NotModified && request.Headers.IfNoneMatch.Count != 0)
                    return null;
                RequireOk(response, "чтения архива");
                byte[] bytes = await ReadBytesAsync(response.Content, MaxArchiveBytes, deadline.Token).ConfigureAwait(false);
                return MakeArchive(bytes, ComputeBlobSha(bytes), response.Headers.ETag);
            }
        }
    }

    internal async Task<RemoteArchive> ReadForPublishAsync(string archivePath, string accessToken, CancellationToken token)
    {
        ValidatePath(archivePath);
        using (var deadline = CreateDeadline(token))
        {
            ContentFile file;
            using (var request = CreateApiRequest(HttpMethod.Get, ContentsPath(archivePath) + "?ref=" + Branch, accessToken, JsonMediaType))
            using (var response = await SendAsync(request, deadline.Token).ConfigureAwait(false))
            {
                RequireOk(response, "чтения исходной версии");
                file = await ReadJsonAsync<ContentFile>(response, deadline.Token).ConfigureAwait(false);
            }
            if (file == null || file.type != "file" || file.path != archivePath || !IsSha(file.sha)
                || !file.size.HasValue || file.size.Value < 1 || file.size.Value > MaxArchiveBytes)
                throw new InvalidDataException("GitHub вернул некорректное описание файла архива.");

            byte[] bytes;
            if (file.encoding == "base64" && !String.IsNullOrEmpty(file.content))
            {
                try { bytes = Convert.FromBase64String(file.content); }
                catch (FormatException) { throw new InvalidDataException("GitHub вернул некорректное содержимое архива."); }
            }
            else if (file.encoding == "none")
            {
                using (var request = CreateApiRequest(HttpMethod.Get, "repos/" + Repository + "/git/blobs/" + file.sha, accessToken, RawMediaType))
                using (var response = await SendAsync(request, deadline.Token).ConfigureAwait(false))
                {
                    RequireOk(response, "чтения содержимого архива");
                    bytes = await ReadBytesAsync(response.Content, MaxArchiveBytes, deadline.Token).ConfigureAwait(false);
                }
            }
            else
            {
                throw new InvalidDataException("GitHub вернул неизвестную кодировку архива.");
            }
            if (bytes.Length != file.size.Value || !String.Equals(ComputeBlobSha(bytes), file.sha, StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("Данные архива GitHub не совпали с идентификатором файла.");
            return MakeArchive(bytes, file.sha, null);
        }
    }

    internal async Task<bool> TryPublishAsync(string archivePath, string accessToken, string previousSha, string txt, int lastDraw, CancellationToken token)
    {
        ValidatePath(archivePath);
        if (!IsSha(previousSha)) throw new ArgumentException("Требуется исходный идентификатор файла GitHub.", "previousSha");
        if (lastDraw < 1) throw new ArgumentOutOfRangeException("lastDraw");
        if (String.IsNullOrEmpty(txt) || Utf8.GetByteCount(txt) > MaxArchiveBytes)
            throw new InvalidDataException("Размер публикуемого архива выходит за допустимые пределы.");

        byte[] bytes = Utf8.GetBytes(txt);
        string expectedSha = ComputeBlobSha(bytes);
        var body = new
        {
            message = "Обновить архив тиражей по №" + lastDraw.ToString("D6", CultureInfo.InvariantCulture),
            content = Convert.ToBase64String(bytes),
            sha = previousSha,
            branch = Branch
        };
        using (var request = CreateApiRequest(HttpMethod.Put, ContentsPath(archivePath), accessToken, JsonMediaType))
        using (var deadline = CreateDeadline(token))
        {
            request.Content = new StringContent(CreateSerializer().Serialize(body), Utf8, "application/json");
            using (var response = await SendAsync(request, deadline.Token).ConfigureAwait(false))
            {
                if (response.StatusCode == HttpStatusCode.Conflict || (int)response.StatusCode == HttpUnprocessableEntity)
                    return false;
                RequireOk(response, "публикации архива");
                var result = await ReadJsonAsync<PublishedFile>(response, deadline.Token).ConfigureAwait(false);
                if (result == null || result.content == null
                    || !String.Equals(result.content.sha, expectedSha, StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("GitHub не подтвердил содержимое опубликованного файла.");
                return true;
            }
        }
    }

    public void Dispose()
    {
        client.Dispose();
    }

    private HttpRequestMessage CreateApiRequest(HttpMethod method, string path, string accessToken, string mediaType)
    {
        if (String.IsNullOrEmpty(accessToken) || !TokenPattern.IsMatch(accessToken))
            throw new ArgumentException("Неверный формат ключа доступа GitHub.", "accessToken");
        var request = new HttpRequestMessage(method, new Uri(apiBase, path));
        request.Headers.UserAgent.ParseAdd("FortuneCollector/1.1");
        request.Headers.Accept.ParseAdd(mediaType);
        request.Headers.Add("X-GitHub-Api-Version", "2022-11-28");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        return request;
    }

    private async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
    {
        try
        {
            return await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, token).ConfigureAwait(false);
        }
        catch (HttpRequestException)
        {
            throw new IOException("Не удалось установить соединение с GitHub.");
        }
    }

    private static void RequireOk(HttpResponseMessage response, string action)
    {
        if (response.StatusCode == HttpStatusCode.OK) return;
        DateTimeOffset? retryAt = null;
        var retry = response.Headers.RetryAfter;
        if (retry != null)
            retryAt = retry.Date ?? (retry.Delta.HasValue ? DateTimeOffset.UtcNow + retry.Delta.Value : (DateTimeOffset?)null);
        System.Collections.Generic.IEnumerable<string> remaining;
        System.Collections.Generic.IEnumerable<string> resets;
        if (!retryAt.HasValue && response.Headers.TryGetValues("X-RateLimit-Remaining", out remaining)
            && response.Headers.TryGetValues("X-RateLimit-Reset", out resets))
        {
            if (First(remaining) == "0")
            {
                long seconds;
                if (Int64.TryParse(First(resets), NumberStyles.None, CultureInfo.InvariantCulture, out seconds)
                    && seconds >= 0 && seconds <= 253402300799L)
                    retryAt = new DateTimeOffset(1970, 1, 1, 0, 0, 0, TimeSpan.Zero).AddSeconds(seconds);
            }
        }
        throw new GitHubArchiveException("GitHub отклонил запрос " + action + " (HTTP "
            + ((int)response.StatusCode).ToString(CultureInfo.InvariantCulture) + ").", response.StatusCode, retryAt);
    }

    private static string First(System.Collections.Generic.IEnumerable<string> values)
    {
        foreach (string value in values) return value;
        return null;
    }

    private static async Task<T> ReadJsonAsync<T>(HttpResponseMessage response, CancellationToken token)
    {
        byte[] bytes = await ReadBytesAsync(response.Content, MaxJsonBytes, token).ConfigureAwait(false);
        try
        {
            return CreateSerializer().Deserialize<T>(Utf8.GetString(bytes));
        }
        catch (ArgumentException) { throw new InvalidDataException("GitHub вернул некорректный ответ API."); }
        catch (InvalidOperationException) { throw new InvalidDataException("GitHub вернул некорректный ответ API."); }
    }

    private static async Task<byte[]> ReadBytesAsync(HttpContent content, int maximum, CancellationToken token)
    {
        if (content == null || (content.Headers.ContentLength.HasValue && content.Headers.ContentLength.Value > maximum))
            throw new InvalidDataException("Размер ответа GitHub выходит за допустимые пределы.");
        using (var source = await content.ReadAsStreamAsync().ConfigureAwait(false))
        using (token.Register(() => source.Dispose()))
        using (var data = new MemoryStream())
        {
            try
            {
                byte[] buffer = new byte[32768];
                while (true)
                {
                    int count = await source.ReadAsync(buffer, 0, buffer.Length, token).ConfigureAwait(false);
                    if (count == 0) break;
                    if (data.Length + count > maximum)
                        throw new InvalidDataException("Размер ответа GitHub выходит за допустимые пределы.");
                    data.Write(buffer, 0, count);
                }
                token.ThrowIfCancellationRequested();
                return data.ToArray();
            }
            catch (IOException)
            {
                token.ThrowIfCancellationRequested();
                throw;
            }
            catch (ObjectDisposedException)
            {
                token.ThrowIfCancellationRequested();
                throw;
            }
        }
    }

    private static RemoteArchive MakeArchive(byte[] bytes, string sha, EntityTagHeaderValue etag)
    {
        if (bytes.Length == 0) throw new InvalidDataException("Архив GitHub пуст.");
        try
        {
            return new RemoteArchive
            {
                Text = Utf8.GetString(bytes),
                Sha = sha,
                ETag = etag == null ? null : etag.ToString()
            };
        }
        catch (DecoderFallbackException) { throw new InvalidDataException("Архив GitHub не является корректным UTF-8."); }
    }

    internal static string ComputeBlobSha(byte[] bytes)
    {
        byte[] prefix = Encoding.ASCII.GetBytes("blob " + bytes.Length.ToString(CultureInfo.InvariantCulture) + "\0");
        using (var sha = SHA1.Create())
        {
            sha.TransformBlock(prefix, 0, prefix.Length, prefix, 0);
            sha.TransformFinalBlock(bytes, 0, bytes.Length);
            return BitConverter.ToString(sha.Hash).Replace("-", "").ToLowerInvariant();
        }
    }

    private static bool IsSha(string sha)
    {
        return !String.IsNullOrEmpty(sha) && ShaPattern.IsMatch(sha);
    }

    private static void ValidatePath(string path)
    {
        if (String.IsNullOrEmpty(path) || !PathPattern.IsMatch(path))
            throw new ArgumentException("Некорректный путь к общему архиву GitHub.", "archivePath");
    }

    private static Uri ServiceRoot(Uri address)
    {
        if (address == null || !address.IsAbsoluteUri || (address.Scheme != "https" && address.Scheme != "http")
            || address.UserInfo.Length != 0 || address.Query.Length != 0 || address.Fragment.Length != 0)
            throw new ArgumentException("Некорректный адрес сервиса GitHub.", "address");
        return new Uri(address.AbsoluteUri.TrimEnd('/') + "/");
    }

    private static string ContentsPath(string archivePath)
    {
        return "repos/" + Repository + "/contents/" + archivePath;
    }

    private static CancellationTokenSource CreateDeadline(CancellationToken token)
    {
        var deadline = CancellationTokenSource.CreateLinkedTokenSource(token);
        deadline.CancelAfter(TimeSpan.FromSeconds(30));
        return deadline;
    }

    private static JavaScriptSerializer CreateSerializer()
    {
        return new JavaScriptSerializer { MaxJsonLength = MaxJsonBytes };
    }

    private sealed class ContentFile
    {
        public string type { get; set; }
        public string path { get; set; }
        public string sha { get; set; }
        public int? size { get; set; }
        public string encoding { get; set; }
        public string content { get; set; }
    }

    private sealed class PublishedFile
    {
        public ContentFile content { get; set; }
    }
}
