using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

internal sealed class ProgramUpdateAsset
{
    public string url { get; set; }
    public long size { get; set; }
    public string sha256 { get; set; }
}

internal sealed class ProgramUpdateRelease
{
    public string version { get; set; }
    public ProgramUpdateAsset update { get; set; }
    public ProgramUpdateAsset setup { get; set; }

    internal Version ProgramVersion
    {
        get { return Version.Parse(version + ".0"); }
    }
}

internal sealed class ProgramUpdates : IDisposable
{
    private const string Manifest = "https://raw.githubusercontent.com/vilsonv050/lotto-calc/main/Apps/FortuneCollector/latest.json";
    private const string ReleasePath = "https://github.com/vilsonv050/lotto-calc/releases/download/fortune-collector-v";
    private const int ManifestLimit = 64 * 1024;
    private const int PackageLimit = 32 * 1024 * 1024;
    private const string Helper = "FortuneUpdater.exe";
    private readonly HttpClient client;

    internal ProgramUpdates()
    {
        client = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false, SslProtocols = SslProtocols.Tls12 })
        {
            Timeout = System.Threading.Timeout.InfiniteTimeSpan
        };
        client.DefaultRequestHeaders.UserAgent.ParseAdd("FortuneCollector/" + InstalledVersion.ToString(3));
    }

    internal static Version InstalledVersion
    {
        get { return Assembly.GetExecutingAssembly().GetName().Version; }
    }

    internal async Task<ProgramUpdateRelease> FindAsync(CancellationToken token)
    {
        using (var deadline = CancellationTokenSource.CreateLinkedTokenSource(token))
        using (var bytes = new MemoryStream())
        {
            deadline.CancelAfter(TimeSpan.FromSeconds(15));
            try
            {
                using (var response = await ReadAsync(new Uri(Manifest), false, deadline.Token))
                {
                    if (response.StatusCode == HttpStatusCode.NotFound) return null;
                    response.EnsureSuccessStatusCode();
                    await CopyAsync(response, bytes, ManifestLimit, deadline.Token);
                }
            }
            catch (OperationCanceledException)
            {
                token.ThrowIfCancellationRequested();
                throw new TimeoutException("GitHub не ответил на проверку версии.");
            }

            var release = ValidateManifest(new UTF8Encoding(false, true).GetString(bytes.ToArray()));
            return release.ProgramVersion > InstalledVersion ? release : null;
        }
    }

    internal static ProgramUpdateRelease ValidateManifest(string json)
    {
        var release = WebViewConfiguration.CreateSerializer().Deserialize<ProgramUpdateRelease>(json);
        if (release == null || !Regex.IsMatch(release.version ?? "", @"\A(?:0|[1-9]\d{0,3})(?:\.(?:0|[1-9]\d{0,3})){2}\z"))
            throw new InvalidDataException("Сервер вернул неизвестный формат выпуска сборщика.");
        string prefix = ReleasePath + release.version + "/";
        RequireAsset(release.update, prefix + "FortuneCollector-update.zip");
        RequireAsset(release.setup, prefix + "Setup.exe");
        return release;
    }

    private static void RequireAsset(ProgramUpdateAsset asset, string expectedUrl)
    {
        if (asset == null || !string.Equals(asset.url, expectedUrl, StringComparison.Ordinal)
            || asset.size <= 0 || asset.size > PackageLimit || !Regex.IsMatch(asset.sha256 ?? "", @"\A[0-9a-fA-F]{64}\z"))
            throw new InvalidDataException("Сервер вернул недопустимое описание файла выпуска.");
    }

    internal async Task DownloadAndLaunchAsync(ProgramUpdateRelease release, string dataDirectory, CancellationToken token)
    {
        if (release.ProgramVersion <= InstalledVersion)
            throw new InvalidOperationException("Установлена актуальная версия.");
        string standardRoot = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Programs", "FortuneCollector");
        if (!string.Equals(Path.GetFullPath(FortuneCollector.InstallDirectory).TrimEnd('\\', '/'),
            standardRoot, StringComparison.OrdinalIgnoreCase))
            throw new IOException("Откройте установленный сборщик из меню «Пуск», чтобы применить обновление.");

        var id = Guid.NewGuid().ToString("N");
        string folder = Path.Combine(dataDirectory, "updates", id);
        Directory.CreateDirectory(folder);
        string package = Path.Combine(folder, "update.zip");
        string launcher = Path.Combine(folder, Helper);
        bool launched = false;
        try
        {
            using (var deadline = CancellationTokenSource.CreateLinkedTokenSource(token))
            {
                deadline.CancelAfter(TimeSpan.FromMinutes(2));
                try
                {
                    using (var response = await ReadAsync(new Uri(release.update.url), true, deadline.Token))
                    using (var output = new FileStream(package, FileMode.CreateNew, FileAccess.Write, FileShare.None, 65536, true))
                    {
                        response.EnsureSuccessStatusCode();
                        if (await CopyAsync(response, output, release.update.size, deadline.Token) != release.update.size)
                            throw new IOException("Размер скачанного пакета обновления не совпадает.");
                    }
                }
                catch (OperationCanceledException)
                {
                    token.ThrowIfCancellationRequested();
                    throw new TimeoutException("Загрузка обновления не завершилась вовремя.");
                }
            }

            string digest;
            using (var input = File.OpenRead(package))
            using (var hash = SHA256.Create())
                digest = BitConverter.ToString(hash.ComputeHash(input)).Replace("-", "");
            if (!string.Equals(digest, release.update.sha256, StringComparison.OrdinalIgnoreCase))
                throw new IOException("Контрольная сумма скачанного обновления не совпадает.");

            token.ThrowIfCancellationRequested();
            File.Copy(FortuneCollector.PayloadPath(Helper), launcher);
            string arguments = "--apply-update " + id + " "
                + Process.GetCurrentProcess().Id.ToString(CultureInfo.InvariantCulture)
                + " " + digest + " " + release.ProgramVersion;
            using (var process = Process.Start(new ProcessStartInfo(launcher, arguments)
            {
                WorkingDirectory = folder,
                UseShellExecute = false,
                CreateNoWindow = true
            }))
            {
                if (process == null) throw new IOException("Windows не запустила программу обновления.");
                launched = true;
            }
        }
        finally
        {
            if (!launched)
            {
                try { File.Delete(package); File.Delete(launcher); Directory.Delete(folder); }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
        }
    }

    private async Task<HttpResponseMessage> ReadAsync(Uri url, bool asset, CancellationToken token)
    {
        for (int hop = 0; hop < 5; hop++)
        {
            if (url.Scheme != Uri.UriSchemeHttps || !url.IsDefaultPort || !string.IsNullOrEmpty(url.UserInfo) ||
                (asset ? url.Host != "github.com" && url.Host != "release-assets.githubusercontent.com"
                    && url.Host != "objects.githubusercontent.com" : url.Host != "raw.githubusercontent.com"))
                throw new IOException("Неизвестный адрес загрузки обновления.");

            var response = await client.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, token);
            int status = (int)response.StatusCode;
            if (status < 300 || status >= 400) return response;
            using (response)
            {
                if (response.Headers.Location == null) throw new IOException("GitHub не вернул адрес файла.");
                url = new Uri(url, response.Headers.Location);
            }
        }
        throw new IOException("Слишком много перенаправлений от GitHub.");
    }

    private static async Task<long> CopyAsync(HttpResponseMessage response, Stream target, long limit, CancellationToken token)
    {
        if (response.Content.Headers.ContentLength > limit)
            throw new IOException("Файл выпуска превышает допустимый размер.");
        using (var input = await response.Content.ReadAsStreamAsync())
        {
            byte[] buffer = new byte[65536];
            long total = 0;
            int count;
            while ((count = await input.ReadAsync(buffer, 0, buffer.Length, token)) > 0)
            {
                total += count;
                if (total > limit) throw new IOException("Файл выпуска превышает допустимый размер.");
                await target.WriteAsync(buffer, 0, count, token);
            }
            return total;
        }
    }

    public void Dispose()
    {
        client.Dispose();
    }
}
