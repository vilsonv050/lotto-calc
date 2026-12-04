using System;
using System.IO;
using System.Threading;
using System.Threading.Tasks;

internal sealed class SharedArchiveResult
{
    internal int RemoteLast;
    internal int Published;
    internal string ETag;
    internal DrawRow OfficialLast;
}

internal sealed class ArchiveSynchronization
{
    private readonly GitHubArchive github;

    internal ArchiveSynchronization(GitHubArchive github)
    {
        this.github = github;
    }

    internal async Task<SharedArchiveResult> ReadSharedAsync(
        ArchiveStore store, string archivePath, string etag, CancellationToken token)
    {
        var remote = await github.ReadPublicAsync(archivePath, etag, token);
        token.ThrowIfCancellationRequested();
        if (remote == null) return new SharedArchiveResult { ETag = etag };
        var merge = store.MergeRemoteTxt(remote.Text);
        return new SharedArchiveResult { RemoteLast = merge.Last, ETag = remote.ETag };
    }

    internal async Task<SharedArchiveResult> PublishAsync(
        ArchiveStore store,
        string archivePath,
        string accessToken,
        Func<string> readAccessToken,
        Func<int, CancellationToken, Task<ArchiveReply>> readOfficial,
        CancellationToken token)
    {
        var remote = await github.ReadForPublishAsync(archivePath, accessToken, token);
        token.ThrowIfCancellationRequested();
        var merge = store.MergeRemoteTxt(remote.Text);
        var result = new SharedArchiveResult { RemoteLast = merge.Last };
        int checkpoint = merge.Last;
        var reply = await readOfficial(checkpoint, token);
        token.ThrowIfCancellationRequested();
        ApplyOfficialReply(store, checkpoint, reply);
        result.OfficialLast = reply.rows.Count == 0 ? reply.anchor : reply.rows[reply.rows.Count - 1];

        for (int attempt = 0; attempt < 3; attempt++)
        {
            token.ThrowIfCancellationRequested();
            int current = store.GetLastDraw().Number;
            if (current <= result.RemoteLast) return result;
            if (current > result.OfficialLast.Number || result.RemoteLast < checkpoint)
                throw new IOException("Сборщик сверит изменившийся диапазон с сайтом перед публикацией.");
            if (!string.Equals(accessToken, readAccessToken(), StringComparison.Ordinal)) return result;
            if (await github.TryPublishAsync(archivePath, accessToken, remote.Sha, store.GetCalculatorTxt(), current, token))
            {
                result.Published = current - result.RemoteLast;
                result.RemoteLast = current;
                return result;
            }
            if (attempt == 2) throw new IOException("Архив GitHub изменился во время публикации. Сборщик повторит проверку.");

            remote = await github.ReadForPublishAsync(archivePath, accessToken, token);
            token.ThrowIfCancellationRequested();
            result.RemoteLast = store.MergeRemoteTxt(remote.Text).Last;
        }
        return result;
    }

    internal static void ApplyOfficialReply(ArchiveStore store, int checkpoint, ArchiveReply reply)
    {
        if (reply == null || reply.anchor == null || reply.anchor.Number != checkpoint || reply.rows == null
            || (reply.rows.Count == 0 ? checkpoint : reply.rows[reply.rows.Count - 1].Number) != reply.latestDraw)
            throw new InvalidDataException("Архив оператора не подтвердил непрерывный диапазон.");
        store.ApplyBatch(reply.anchor, reply.rows);
    }
}
