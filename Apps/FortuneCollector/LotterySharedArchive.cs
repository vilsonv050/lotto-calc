using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

// One session per game. Only the scheduler writes it; readers use the atomically replaced text file.
internal sealed class LotterySharedState
{
    internal string ETag;
    internal string Sha;
    internal int Latest;
    internal int Revision;
    internal DateTime NextUpload;
    internal Dictionary<int, LotteryCalculatorArchive.Draw> Rows;
}

internal sealed partial class LotteryCalculatorArchive
{
    private static string PublicArchivePath(Game game)
    {
        return "Scripts/DrawArchives/" + (game.Id == "top" ? "top12" : game.Id) + "/archive.txt";
    }

    private static string SharedText(IEnumerable<Draw> rows)
    {
        var builder = new StringBuilder();
        var culture = CultureInfo.InvariantCulture;
        foreach (var draw in rows.OrderBy(r => r.id))
        {
            builder.Append(draw.id.ToString(culture)).Append(',')
                .Append(draw.date, 8, 2).Append('.').Append(draw.date, 5, 2).Append('.').Append(draw.date, 0, 4);
            foreach (var field in draw.fields)
                foreach (var number in field) builder.Append(',').Append(number.ToString("D2", culture));
            builder.Append('\n');
        }
        return builder.ToString();
    }

    private static void CheckOverlap(Dictionary<int, Draw> baseline, Dictionary<int, Draw> incoming, bool requireAll)
    {
        bool overlap = false;
        foreach (var entry in baseline)
        {
            Draw row;
            if (incoming.TryGetValue(entry.Key, out row))
            {
                if (!SameDraw(entry.Value, row))
                    throw new InvalidDataException("Расхождение общего архива по тиражу №" + entry.Key + ".");
                overlap = true;
            }
            else if (requireAll)
                throw new InvalidDataException("На сервере отсутствует ранее полученный тираж №" + entry.Key + ".");
        }
        if (baseline.Count > 0 && !overlap)
            throw new InvalidDataException("Общий архив не совпадает с игрой из установщика.");
    }

    // Reject invalid files before replacing the last good cache. This also protects against
    // stale CDN responses after a successful writer has already advanced the archive.
    private async Task AcceptSharedAsync(Game game, LotterySharedState session, RemoteArchive remote,
        CancellationToken token)
    {
        if (remote == null) return;
        if (session.Rows != null && remote.Sha == session.Sha)
        {
            session.ETag = remote.ETag;
            return;
        }
        var incoming = ParseArchiveText(game, remote.Text);
        var path = Path.Combine(directory, game.Id + "-shared.txt");
        var current = await LoadBaseArchiveAsync(game, token).ConfigureAwait(false);
        CheckOverlap(current.Rows, incoming.Rows, false);
        if (session.Rows != null) CheckOverlap(session.Rows, incoming.Rows, true);
        else if (File.Exists(path) && current.Warnings.Count == 0)
            CheckOverlap(ParseArchiveFile(game, path).Rows, incoming.Rows, true);

        token.ThrowIfCancellationRequested();
        if (incoming.Rows.Keys.Any(id => !current.Rows.ContainsKey(id)) || !File.Exists(path) || current.Warnings.Count != 0)
        {
            AtomicWrite(path, remote.Text);
            InvalidateSharedArchive(game.Id);
            session.Revision++;
        }
        session.Rows = incoming.Rows;
        session.Latest = incoming.Latest;
        session.Sha = remote.Sha;
        session.ETag = remote.ETag;
    }

    private List<Draw> NewOfficialRows(Game game, LotterySharedState session)
    {
        // INI sources, standalone calculators, ticket selections, prices, payout metadata,
        // personal paths and credentials are deliberately excluded from the public archive.
        var path = NativeCachePath(game);
        var pending = new Dictionary<int, Draw>();
        if (File.Exists(path))
        {
            var stored = ArchiveSerializer().Deserialize<StoredArchive>(ReadLocalText(path, MaxArchiveBytes));
            if (stored == null || stored.version != 1 || stored.rows == null)
                throw new InvalidDataException("Не удалось проверить кэш НЛОТО.");
            foreach (var row in stored.rows)
            {
                if (row == null || !row.confirmedOnline) continue;
                if (!ValidDraw(row, game)) throw new InvalidDataException("Некорректная запись НЛОТО.");
                Draw previous;
                if (session.Rows.TryGetValue(row.id, out previous) || pending.TryGetValue(row.id, out previous))
                {
                    if (!SameDraw(row, previous))
                        throw new InvalidDataException("Результат НЛОТО расходится с архивом по тиражу №" + row.id + ".");
                }
                else pending.Add(row.id, row);
            }
        }
        return pending.Values.ToList();
    }

    internal async Task<string> SyncSharedAsync(string key, LotterySharedState session, GitHubArchive github,
        Func<string> readToken, CancellationToken token)
    {
        var game = games[key];
        string path = PublicArchivePath(game);
        var remote = await github.ReadPublicAsync(path, session.ETag, token).ConfigureAwait(false);
        token.ThrowIfCancellationRequested();
        if (remote != null && session.Rows != null && remote.Sha != session.Sha &&
            DateTime.UtcNow < session.NextUpload)
        {
            // The raw endpoint may still show the pre-upload revision. Do not lose later
            // changes from another publisher; use the authoritative endpoint if possible.
            string credential = readToken == null ? null : readToken();
            if (!String.IsNullOrEmpty(credential))
                remote = await github.ReadForPublishAsync(path, credential, token).ConfigureAwait(false);
        }
        await AcceptSharedAsync(game, session, remote, token).ConfigureAwait(false);
        if (session.Rows == null) throw new InvalidDataException("На сервере нет данных этой игры.");
        string access = readToken == null ? null : readToken();
        string status = "GitHub · по №" + session.Latest.ToString("D6", CultureInfo.InvariantCulture);
        if (String.IsNullOrEmpty(access)) return status + " · чтение";
        if (DateTime.UtcNow < session.NextUpload) return status;

        for (int attempt = 0; attempt < 3; attempt++)
        {
            var additions = NewOfficialRows(game, session);
            if (additions.Count == 0) return "GitHub · по №" + session.Latest.ToString("D6", CultureInfo.InvariantCulture);
            int latest = Math.Max(session.Latest, additions.Max(row => row.id));
            string text = SharedText(session.Rows.Values.Concat(additions));
            token.ThrowIfCancellationRequested();
            if (!String.Equals(access, readToken(), StringComparison.Ordinal)) return "GitHub · публикация остановлена";
            if (await github.TryPublishAsync(path, access, session.Sha, text, latest, token).ConfigureAwait(false))
            {
                // Commit only the canonical, sorted union. A successful response includes the blob hash.
                session.NextUpload = DateTime.UtcNow.AddMinutes(3);
                session.ETag = null;
                var published = new RemoteArchive { Text = text, Sha = GitHubArchive.ComputeBlobSha(Utf8.GetBytes(text)) };
                await AcceptSharedAsync(game, session, published, token).ConfigureAwait(false);
                return "GitHub · по №" + latest.ToString("D6", CultureInfo.InvariantCulture)
                    + " · добавлено " + additions.Count.ToString(CultureInfo.InvariantCulture);
            }
            token.ThrowIfCancellationRequested();
            if (!String.Equals(access, readToken(), StringComparison.Ordinal)) return "GitHub · публикация остановлена";
            remote = await github.ReadForPublishAsync(path, access, token).ConfigureAwait(false);
            await AcceptSharedAsync(game, session, remote, token).ConfigureAwait(false);
        }
        throw new IOException("Общий архив изменился во время публикации. Повторим сверку.");
    }
}
