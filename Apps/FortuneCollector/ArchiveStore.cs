using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;

internal sealed class DrawRow
{
    public int Number { get; set; }
    public string DrawDate { get; set; }
    public int[] Dice { get; set; }
    public int Sum { get; set; }
}

internal sealed class ArchiveMergeResult
{
    internal int Last;
    internal int Added;
}

internal sealed class ArchiveStore : IDisposable
{
    private const int ArchiveTextLimit = 8 * 1024 * 1024;
    private const int RemoteLineLimit = 80;
    private const int SqliteOk = 0;
    private const int SqliteRow = 100;
    private const int SqliteDone = 101;
    private static readonly IntPtr SqliteTransient = new IntPtr(-1);
    private static readonly CultureInfo Invariant = CultureInfo.InvariantCulture;
    private static readonly string[] IsoFormats = { "yyyy-MM-dd", "yyyy-MM-dd'T'HH:mm:ss" };
    private const string Columns = "number, draw_date, die1, die2, die3, die4, die5, die6, total";
    private const string FindDraw = "SELECT " + Columns + " FROM draws WHERE number = ?1";
    private const string InsertDraw = "INSERT INTO draws (" + Columns + ") VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)";

    private readonly object gate = new object();
    private readonly int firstDraw;
    private IntPtr db;

    internal ArchiveStore(string path, int firstDraw)
    {
        if (firstDraw <= 0)
            throw new ArgumentOutOfRangeException("firstDraw");

        this.firstDraw = firstDraw;
        string fullPath = Path.GetFullPath(path);
        Directory.CreateDirectory(Path.GetDirectoryName(fullPath));

        try
        {
            Check(Native.Open(Utf8Z(fullPath), out db));
            Check(Native.BusyTimeout(db, 5000));
            Execute("CREATE TABLE IF NOT EXISTS draws (number INTEGER PRIMARY KEY, " +
                "draw_date TEXT NOT NULL, die1 INTEGER NOT NULL, die2 INTEGER NOT NULL, " +
                "die3 INTEGER NOT NULL, die4 INTEGER NOT NULL, die5 INTEGER NOT NULL, " +
                "die6 INTEGER NOT NULL, total INTEGER NOT NULL)");
        }
        catch
        {
            Dispose();
            throw;
        }
    }

    internal void Initialize(string seedPath)
    {
        lock (gate)
        {
            Execute("BEGIN IMMEDIATE");
            try
            {
                var existing = GetLastDraw();
                if (existing == null)
                    ImportSeed(seedPath);
                else if (GetCount() != (long)existing.Number - firstDraw + 1 || ReadFirstNumber() != firstDraw)
                    throw new InvalidDataException("Локальный архив содержит пропуски или начинается с другого тиража.");

                Execute("COMMIT");
            }
            catch
            {
                Rollback();
                throw;
            }
        }
    }

    internal DrawRow GetLastDraw()
    {
        lock (gate)
        {
            using (var statement = Prepare("SELECT " + Columns + " FROM draws ORDER BY number DESC LIMIT 1"))
                return statement.Read() ? ReadDraw(statement) : null;
        }
    }

    internal int GetCount()
    {
        lock (gate)
        {
            using (var statement = Prepare("SELECT COUNT(*) FROM draws"))
            {
                statement.Read();
                return statement.Int(0);
            }
        }
    }

    internal int ApplyBatch(DrawRow anchor, IList<DrawRow> rows)
    {
        if (rows == null)
            throw new ArgumentNullException("rows");

        lock (gate)
        {
            ValidateDraw(anchor);
            Execute("BEGIN IMMEDIATE");
            try
            {
                DrawRow last = GetLastDraw();
                if (last == null)
                    throw new InvalidOperationException("Локальный архив ещё не загружен.");

                int inserted = 0;
                using (var find = Prepare(FindDraw))
                using (var insert = Prepare(InsertDraw))
                {
                    DrawRow previous = GetStored(find, anchor.Number);
                    if (previous == null)
                        throw new InvalidDataException("В локальном архиве отсутствует контрольный тираж №" + anchor.Number + ".");
                    RequireSameDraw(previous, anchor);
                    // The website supplies the time of the anchor even when the seed supplied only its date.
                    previous = anchor;

                    foreach (DrawRow row in rows)
                    {
                        ValidateDraw(row);
                        RequireNext(previous, row);
                        if (row.Number <= last.Number)
                        {
                            DrawRow stored = GetStored(find, row.Number);
                            if (stored == null)
                                throw new InvalidDataException("В локальном архиве пропущен тираж №" + row.Number + ".");
                            RequireSameDraw(stored, row);
                        }
                        else
                        {
                            Insert(insert, row);
                            inserted++;
                        }
                        previous = row;
                    }
                }

                Execute("COMMIT");
                return inserted;
            }
            catch
            {
                Rollback();
                throw;
            }
        }
    }

    internal ArchiveMergeResult MergeRemoteTxt(string txt)
    {
        if (string.IsNullOrEmpty(txt) || txt.Length > ArchiveTextLimit)
            throw new InvalidDataException("Архив GitHub пуст или превышает допустимый размер.");
        return MergeRows(ReadTxtRows(txt), "Архив GitHub", false);
    }

    internal ArchiveMergeResult ImportFile(string path)
    {
        string txt;
        using (var stream = File.OpenRead(path))
        {
            if (stream.Length == 0 || stream.Length > ArchiveTextLimit)
                throw new InvalidDataException("Файл архива пуст или превышает 8 МБ.");
            using (var reader = new StreamReader(stream, new UTF8Encoding(false, true), true))
                txt = reader.ReadToEnd();
        }

        bool ini = string.Equals(Path.GetExtension(path), ".ini", StringComparison.OrdinalIgnoreCase)
            || Regex.IsMatch(txt, @"(?m)^[ \t]*\[Data\][ \t]*\r?$", RegexOptions.IgnoreCase);
        var ordered = new SortedDictionary<int, DrawRow>();
        foreach (DrawRow row in ReadManualRows(txt, ini))
        {
            DrawRow existing;
            if (ordered.TryGetValue(row.Number, out existing))
                RequireSameDraw(existing, row);
            else
                ordered.Add(row.Number, row);
        }
        return MergeRows(ordered.Values, "Файл архива", true);
    }

    private static IEnumerable<DrawRow> ReadTxtRows(string txt)
    {
        using (var input = new StringReader(txt))
        {
            string line;
            int lineNumber = 0;
            while ((line = input.ReadLine()) != null)
            {
                lineNumber++;
                if (lineNumber == 1 && line.Length > 0 && line[0] == '\uFEFF')
                    line = line.Substring(1);
                if (line.Length > RemoteLineLimit)
                    throw new InvalidDataException("Строка " + lineNumber + " архива GitHub слишком длинная.");
                yield return ParseSeedRow(line, lineNumber, "архива GitHub");
            }
        }
    }

    private static IEnumerable<DrawRow> ReadManualRows(string txt, bool ini)
    {
        using (var input = new StringReader(txt))
        {
            string line;
            int lineNumber = 0;
            bool inData = false;
            while ((line = input.ReadLine()) != null)
            {
                lineNumber++;
                line = line.Trim();
                if (line.Length == 0) continue;
                if (ini)
                {
                    if (line[0] == '[' && line[line.Length - 1] == ']')
                    {
                        if (inData) break;
                        inData = string.Equals(line, "[Data]", StringComparison.OrdinalIgnoreCase);
                        continue;
                    }
                    if (!inData || line[0] == ';' || line[0] == '#') continue;
                    int separator = line.IndexOf('=');
                    string date = separator > 0 ? Regex.Replace(line.Substring(0, separator), @"[^0-9]", "") : "";
                    var values = separator > 0 ? line.Substring(separator + 1).Split(',') : new string[0];
                    if (date.Length < 8 || values.Length < 7)
                        throw new InvalidDataException("Неверный формат строки " + lineNumber + " раздела [Data].");
                    line = values[0] + "," + date.Substring(6, 2) + "." + date.Substring(4, 2)
                        + "." + date.Substring(0, 4) + "," + string.Join(",", values, 1, 6);
                }
                yield return ParseSeedRow(line, lineNumber, "файла архива", true);
            }
        }
    }

    private ArchiveMergeResult MergeRows(IEnumerable<DrawRow> rows, string archiveName, bool allowPartial)
    {
        lock (gate)
        {
            Execute("BEGIN IMMEDIATE");
            try
            {
                var local = GetLastDraw();
                if (local != null && (ReadFirstNumber() != firstDraw || GetCount() != (long)local.Number - firstDraw + 1))
                    throw new InvalidDataException("Локальный архив содержит пропуски или начинается с другого тиража.");

                int added = 0;
                DrawRow previous = null;
                using (var find = Prepare(FindDraw))
                using (var insert = Prepare(InsertDraw))
                {
                    foreach (DrawRow row in rows)
                    {
                        if (previous != null)
                            RequireNext(previous, row);
                        else if (!allowPartial || local == null)
                        {
                            if (row.Number != firstDraw)
                                throw new InvalidDataException(archiveName + " должен начинаться с тиража №" + firstDraw + ".");
                        }
                        else if (row.Number < firstDraw)
                            throw new InvalidDataException("Архив этой серии начинается с тиража №" + firstDraw + ".");
                        else if (row.Number > local.Number)
                            RequireNext(local, row);

                        if (local != null && row.Number <= local.Number)
                        {
                            var stored = GetStored(find, row.Number);
                            if (stored == null)
                                throw new InvalidDataException("В локальном архиве пропущен тираж №" + row.Number + ".");
                            RequireSameDraw(stored, row);
                        }
                        else
                        {
                            Insert(insert, row);
                            added++;
                        }
                        previous = row;
                    }
                }

                if (previous == null)
                    throw new InvalidDataException(archiveName + " не содержит тиражей.");
                Execute("COMMIT");
                return new ArchiveMergeResult { Last = previous.Number, Added = added };
            }
            catch
            {
                Rollback();
                throw;
            }
        }
    }

    internal string GetCalculatorTxt()
    {
        lock (gate)
        {
            var output = new StringBuilder();
            using (var statement = Prepare("SELECT " + Columns + " FROM draws ORDER BY number"))
            {
                while (statement.Read())
                {
                    DrawRow row = ReadDraw(statement);
                    output.Append(row.Number.ToString(Invariant)).Append(',');
                    output.Append(row.DrawDate, 8, 2).Append('.').Append(row.DrawDate, 5, 2)
                        .Append('.').Append(row.DrawDate, 0, 4);
                    foreach (int die in row.Dice)
                        output.Append(',').Append(die.ToString("00", Invariant));
                    output.Append("\r\n");
                }
            }
            return output.ToString();
        }
    }

    private void ImportSeed(string seedPath)
    {
        if (!File.Exists(seedPath))
            throw new InvalidDataException("Стартовый архив не найден: " + seedPath);

        DrawRow previous = null;
        int lineNumber = 0;
        using (var insert = Prepare(InsertDraw))
        {
            foreach (string line in File.ReadLines(seedPath, new UTF8Encoding(false, true)))
            {
                lineNumber++;
                if (string.IsNullOrWhiteSpace(line))
                    continue;

                DrawRow row = ParseSeedRow(line, lineNumber, "стартового архива");
                if (previous != null)
                    RequireNext(previous, row);
                else if (row.Number != firstDraw)
                    throw new InvalidDataException("Стартовый архив должен начинаться с тиража №" + firstDraw + ".");

                Insert(insert, row);
                previous = row;
            }
        }
        if (previous == null)
            throw new InvalidDataException("Стартовый архив пуст.");
    }

    private static DrawRow ParseSeedRow(string line, int lineNumber, string archiveName, bool trimFields = false)
    {
        string[] fields = line.Split(',');
        if (trimFields)
            fields = Array.ConvertAll(fields, value => value.Trim());
        int number;
        DateTime date;
        if (fields.Length != 8 || !int.TryParse(fields[0], NumberStyles.None, Invariant, out number) || number <= 0 ||
            !DateTime.TryParseExact(fields[1], "dd.MM.yyyy", Invariant, DateTimeStyles.None, out date))
            throw new InvalidDataException("Неверный формат строки " + lineNumber + " " + archiveName + ".");

        var row = new DrawRow { Number = number, DrawDate = date.ToString("yyyy-MM-dd", Invariant), Dice = new int[6] };
        for (int i = 0; i < row.Dice.Length; i++)
        {
            int die;
            if (!int.TryParse(fields[i + 2], NumberStyles.None, Invariant, out die) || die < 1 || die > 6)
                throw new InvalidDataException("Некорректное число в строке " + lineNumber + " " + archiveName + ".");
            row.Dice[i] = die;
            row.Sum += die;
        }
        return row;
    }

    private static void ValidateDraw(DrawRow row)
    {
        if (row == null || row.Number <= 0)
            throw new InvalidDataException("В архиве сайта отсутствует корректный номер тиража.");

        DateTime date;
        if (!DateTime.TryParseExact(row.DrawDate, IsoFormats, Invariant, DateTimeStyles.None, out date))
            throw new InvalidDataException("В архиве сайта указана некорректная дата тиража №" + row.Number + ".");

        if (row.Dice == null || row.Dice.Length != 6)
            throw new InvalidDataException("Для тиража №" + row.Number + " требуется шесть чисел.");

        int sum = 0;
        foreach (int die in row.Dice)
        {
            if (die < 1 || die > 6)
                throw new InvalidDataException("Некорректное число в тираже №" + row.Number + ".");
            sum += die;
        }
        if (row.Sum != sum)
            throw new InvalidDataException("Сумма шести чисел тиража №" + row.Number + " не совпадает с опубликованной.");
    }

    private static void RequireNext(DrawRow previous, DrawRow row)
    {
        if (row.Number != (long)previous.Number + 1)
            throw new InvalidDataException("После тиража №" + previous.Number + " ожидался №" +
                ((long)previous.Number + 1) + ", получен №" + row.Number + ".");
        if (CompareDates(previous, row) > 0)
            throw new InvalidDataException("Дата тиража №" + row.Number + " раньше даты предыдущего тиража.");
    }

    private static void RequireSameDraw(DrawRow stored, DrawRow published)
    {
        if (CompareDates(stored, published) != 0 || stored.Sum != published.Sum)
            throw DrawConflict(stored.Number);
        for (int i = 0; i < stored.Dice.Length; i++)
        {
            if (stored.Dice[i] != published.Dice[i])
                throw DrawConflict(stored.Number);
        }
    }

    private static InvalidDataException DrawConflict(int number)
    {
        return new InvalidDataException("Данные тиража №" + number + " отличаются от локального архива.");
    }

    private static int CompareDates(DrawRow left, DrawRow right)
    {
        int length = Math.Min(left.DrawDate.Length, right.DrawDate.Length);
        return string.CompareOrdinal(left.DrawDate, 0, right.DrawDate, 0, length);
    }

    private int ReadFirstNumber()
    {
        using (var statement = Prepare("SELECT number FROM draws ORDER BY number LIMIT 1"))
            return statement.Read() ? statement.Int(0) : 0;
    }

    private static DrawRow GetStored(Statement statement, int number)
    {
        statement.Bind(1, number);
        DrawRow result = statement.Read() ? ReadDraw(statement) : null;
        statement.Reset();
        return result;
    }

    private static DrawRow ReadDraw(Statement statement)
    {
        var row = new DrawRow { Number = statement.Int(0), DrawDate = statement.Text(1), Dice = new int[6], Sum = statement.Int(8) };
        for (int i = 0; i < row.Dice.Length; i++)
            row.Dice[i] = statement.Int(i + 2);
        return row;
    }

    private static void Insert(Statement statement, DrawRow row)
    {
        statement.Bind(1, row.Number);
        statement.Bind(2, row.DrawDate);
        for (int i = 0; i < row.Dice.Length; i++)
            statement.Bind(i + 3, row.Dice[i]);
        statement.Bind(9, row.Sum);
        statement.Execute();
        statement.Reset();
    }

    private Statement Prepare(string sql)
    {
        if (db == IntPtr.Zero)
            throw new ObjectDisposedException("ArchiveStore");
        IntPtr statement;
        Check(Native.Prepare(db, Utf8Z(sql), -1, out statement, IntPtr.Zero));
        return new Statement(this, statement);
    }

    private void Execute(string sql)
    {
        using (var statement = Prepare(sql))
            statement.Execute();
    }

    private void Rollback()
    {
        try { Execute("ROLLBACK"); }
        catch (InvalidOperationException) { }
    }

    private void Check(int result)
    {
        if (result != SqliteOk)
        {
            string detail = db == IntPtr.Zero ? "код " + result : ReadUtf8(Native.ErrorMessage(db));
            throw new InvalidOperationException("Ошибка локального архива SQLite: " + detail + ".");
        }
    }

    private static byte[] Utf8Z(string value)
    {
        return Encoding.UTF8.GetBytes(value + '\0');
    }

    private static string ReadUtf8(IntPtr pointer)
    {
        if (pointer == IntPtr.Zero)
            return string.Empty;
        int length = 0;
        while (Marshal.ReadByte(pointer, length) != 0)
            length++;
        var bytes = new byte[length];
        Marshal.Copy(pointer, bytes, 0, length);
        return Encoding.UTF8.GetString(bytes);
    }

    public void Dispose()
    {
        lock (gate)
        {
            if (db != IntPtr.Zero)
            {
                Native.Close(db);
                db = IntPtr.Zero;
            }
        }
    }

    private sealed class Statement : IDisposable
    {
        private readonly ArchiveStore store;
        private readonly IntPtr handle;

        internal Statement(ArchiveStore store, IntPtr handle)
        {
            this.store = store;
            this.handle = handle;
        }

        internal void Bind(int parameter, int value)
        {
            store.Check(Native.BindInt(handle, parameter, value));
        }

        internal void Bind(int parameter, string value)
        {
            byte[] bytes = Utf8Z(value);
            store.Check(Native.BindText(handle, parameter, bytes, bytes.Length - 1, SqliteTransient));
        }

        internal int Int(int column)
        {
            return Native.ColumnInt(handle, column);
        }

        internal string Text(int column)
        {
            return ReadUtf8(Native.ColumnText(handle, column));
        }

        internal bool Read()
        {
            int result = Native.Step(handle);
            if (result == SqliteRow)
                return true;
            if (result == SqliteDone)
                return false;
            store.Check(result);
            throw new InvalidOperationException("SQLite не вернул результат чтения.");
        }

        internal void Execute()
        {
            int result = Native.Step(handle);
            if (result != SqliteDone)
                store.Check(result);
        }

        internal void Reset()
        {
            store.Check(Native.Reset(handle));
        }

        public void Dispose()
        {
            Native.Finalize(handle);
        }
    }

    private static class Native
    {
        private const string Library = "winsqlite3.dll";

        [DllImport(Library, EntryPoint = "sqlite3_open", CallingConvention = CallingConvention.Cdecl)]
        internal static extern int Open(byte[] filename, out IntPtr database);

        [DllImport(Library, EntryPoint = "sqlite3_close", CallingConvention = CallingConvention.Cdecl)]
        internal static extern int Close(IntPtr database);

        [DllImport(Library, EntryPoint = "sqlite3_busy_timeout", CallingConvention = CallingConvention.Cdecl)]
        internal static extern int BusyTimeout(IntPtr database, int milliseconds);

        [DllImport(Library, EntryPoint = "sqlite3_errmsg", CallingConvention = CallingConvention.Cdecl)]
        internal static extern IntPtr ErrorMessage(IntPtr database);

        [DllImport(Library, EntryPoint = "sqlite3_prepare_v2", CallingConvention = CallingConvention.Cdecl)]
        internal static extern int Prepare(IntPtr database, byte[] sql, int length, out IntPtr statement, IntPtr tail);

        [DllImport(Library, EntryPoint = "sqlite3_bind_int", CallingConvention = CallingConvention.Cdecl)]
        internal static extern int BindInt(IntPtr statement, int parameter, int value);

        [DllImport(Library, EntryPoint = "sqlite3_bind_text", CallingConvention = CallingConvention.Cdecl)]
        internal static extern int BindText(IntPtr statement, int parameter, byte[] value, int length, IntPtr destructor);

        [DllImport(Library, EntryPoint = "sqlite3_step", CallingConvention = CallingConvention.Cdecl)]
        internal static extern int Step(IntPtr statement);

        [DllImport(Library, EntryPoint = "sqlite3_reset", CallingConvention = CallingConvention.Cdecl)]
        internal static extern int Reset(IntPtr statement);

        [DllImport(Library, EntryPoint = "sqlite3_finalize", CallingConvention = CallingConvention.Cdecl)]
        internal static extern int Finalize(IntPtr statement);

        [DllImport(Library, EntryPoint = "sqlite3_column_int", CallingConvention = CallingConvention.Cdecl)]
        internal static extern int ColumnInt(IntPtr statement, int column);

        [DllImport(Library, EntryPoint = "sqlite3_column_text", CallingConvention = CallingConvention.Cdecl)]
        internal static extern IntPtr ColumnText(IntPtr statement, int column);
    }
}
