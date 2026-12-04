using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;

internal sealed class PublisherSettings
{
    private const string DialogTitle = "Публикация на GitHub";
    private const string TokenPage = "https://github.com/settings/personal-access-tokens/new";
    private static readonly byte[] Entropy = Encoding.UTF8.GetBytes("FortuneCollector.GitHubPublisher.v1");
    private static readonly Regex TokenFormat = new Regex(@"\Agithub_pat_[A-Za-z0-9_]{20,250}\z", RegexOptions.CultureInvariant);
    private readonly string credentialFile;
    private readonly object gate = new object();

    internal PublisherSettings(string dataDirectory)
    {
        credentialFile = Path.Combine(dataDirectory, "github-publisher.dat");
    }

    internal bool HasSavedToken { get { return File.Exists(credentialFile); } }

    internal string GetToken()
    {
        lock (gate)
        {
            try
            {
                byte[] encrypted;
                using (var stream = new FileStream(credentialFile, FileMode.Open, FileAccess.Read, FileShare.Read))
                using (var reader = new BinaryReader(stream))
                {
                    if (stream.Length == 0 || stream.Length > 16384) throw CredentialError();
                    encrypted = reader.ReadBytes((int)stream.Length);
                }

                byte[] clear = ProtectedData.Unprotect(encrypted, Entropy, DataProtectionScope.CurrentUser);
                try
                {
                    string token = Encoding.UTF8.GetString(clear);
                    if (!TokenFormat.IsMatch(token)) throw CredentialError();
                    return token;
                }
                finally
                {
                    Array.Clear(clear, 0, clear.Length);
                }
            }
            catch (FileNotFoundException) { return null; }
            catch (DirectoryNotFoundException) { return null; }
            catch (CryptographicException) { throw CredentialError(); }
        }
    }

    private static InvalidDataException CredentialError()
    {
        return new InvalidDataException("Сохранённый токен GitHub недоступен. Добавьте токен заново через настройки публикации.");
    }

    private void SaveToken(string token)
    {
        byte[] clear = Encoding.UTF8.GetBytes(token);
        byte[] encrypted;
        try { encrypted = ProtectedData.Protect(clear, Entropy, DataProtectionScope.CurrentUser); }
        finally { Array.Clear(clear, 0, clear.Length); }

        lock (gate)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(credentialFile));
            string staged = credentialFile + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                using (var stream = new FileStream(staged, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                {
                    stream.Write(encrypted, 0, encrypted.Length);
                    stream.Flush(true);
                }
                if (File.Exists(credentialFile)) File.Replace(staged, credentialFile, null);
                else File.Move(staged, credentialFile);
            }
            finally
            {
                if (File.Exists(staged)) File.Delete(staged);
            }
        }
    }

    private void Disable()
    {
        lock (gate) File.Delete(credentialFile);
    }

    internal void ShowDialog(IWin32Window owner)
    {
        bool configured = HasSavedToken;
        using (var dialog = new Form
        {
            Text = DialogTitle,
            ClientSize = new Size(550, 265),
            AutoScaleMode = AutoScaleMode.Font,
            FormBorderStyle = FormBorderStyle.FixedDialog,
            ShowInTaskbar = false,
            StartPosition = FormStartPosition.CenterScreen,
            MinimizeBox = false,
            MaximizeBox = false
        })
        using (var tokenBox = new TextBox { Dock = DockStyle.Top, UseSystemPasswordChar = true, MaxLength = 261 })
        {
            var table = new TableLayoutPanel
            {
                ColumnCount = 1,
                RowCount = 6,
                Dock = DockStyle.Fill,
                Padding = new Padding(12)
            };
            table.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            table.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            table.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            table.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            table.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            table.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            table.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            dialog.Controls.Add(table);

            var status = new Label
            {
                AutoSize = true,
                Text = configured
                    ? "На этом компьютере сохранён токен для публикации."
                    : "Этот компьютер обновляет локальный архив без публикации."
            };
            var guide = new Label
            {
                AutoSize = true,
                MaximumSize = new Size(500, 0),
                Margin = new Padding(3, 10, 3, 0),
                Text = "Для публикации на этом компьютере создайте fine-grained токен. Укажите владельца "
                    + "vilsonv050, выберите только lotto-calc и установите для Contents право Read and write."
            };
            var open = new LinkLabel { AutoSize = true, Text = "Создать токен на GitHub", Margin = new Padding(3, 6, 3, 8) };
            open.LinkClicked += (sender, args) =>
            {
                try
                {
                    using (Process.Start(new ProcessStartInfo(TokenPage) { UseShellExecute = true })) { }
                }
                catch (Exception)
                {
                    MessageBox.Show(dialog, "Откройте " + TokenPage + " в браузере.", DialogTitle,
                        MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
            };
            var tokenLabel = new Label { AutoSize = true, Text = configured ? "Новый токен GitHub" : "Токен GitHub" };
            table.Controls.Add(status, 0, 0);
            table.Controls.Add(guide, 0, 1);
            table.Controls.Add(open, 0, 2);
            table.Controls.Add(tokenLabel, 0, 3);
            table.Controls.Add(tokenBox, 0, 4);

            var buttons = new FlowLayoutPanel { Dock = DockStyle.Bottom, FlowDirection = FlowDirection.RightToLeft, AutoSize = true };
            var cancel = new Button { AutoSize = true, Text = "Отмена", DialogResult = DialogResult.Cancel };
            var save = new Button { AutoSize = true, Text = "Сохранить токен" };
            var disable = new Button { AutoSize = true, Text = "Отключить публикацию", Enabled = configured };
            buttons.Controls.Add(cancel);
            buttons.Controls.Add(save);
            buttons.Controls.Add(disable);
            table.Controls.Add(buttons, 0, 5);
            dialog.AcceptButton = save;
            dialog.CancelButton = cancel;

            save.Click += (sender, args) =>
            {
                string token = tokenBox.Text.Trim();
                if (!TokenFormat.IsMatch(token))
                {
                    MessageBox.Show(dialog, "Вставьте fine-grained токен, начинающийся с github_pat_.", DialogTitle,
                        MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    tokenBox.Focus();
                    return;
                }
                try
                {
                    SaveToken(token);
                    dialog.DialogResult = DialogResult.OK;
                }
                catch (Exception)
                {
                    MessageBox.Show(dialog, "Не удалось сохранить токен в профиле Windows.", DialogTitle,
                        MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
            };
            disable.Click += (sender, args) =>
            {
                try
                {
                    Disable();
                    dialog.DialogResult = DialogResult.OK;
                }
                catch (Exception)
                {
                    MessageBox.Show(dialog, "Не удалось удалить токен из профиля Windows.", DialogTitle,
                        MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
            };
            dialog.Shown += (sender, args) => tokenBox.Focus();
            try { dialog.ShowDialog(owner); }
            finally { tokenBox.Clear(); }
        }
    }
}
