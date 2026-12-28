using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Text;

internal static class InstallerRepairTests
{
    private const string Marker = ".fortune-collector-installed";
    private const string Executable = "FortuneCollector.exe";
    private const string Previous = ".FortuneCollector-previous";
    private const string Recovery = ".FortuneCollector-recovery-";
    private static readonly BindingFlags Flags = BindingFlags.NonPublic | BindingFlags.Static;
    private static readonly MethodInfo InstallMethod = typeof(Setup).GetMethod("Install", Flags);
    private static int passed;

    private static int Main(string[] args)
    {
        try
        {
            if (args.Length != 1 && args.Length != 3)
                throw new ArgumentException("Expected a test directory, optionally a package and version.");
            string root = Path.GetFullPath(args[0]);
            if (!Directory.Exists(root) || !Path.GetFileName(root).StartsWith("FortuneCollector-InstallerTests-", StringComparison.Ordinal))
                throw new ArgumentException("A dedicated test directory is required.");

            byte[] package = CreatePackage(false);
            TestFresh(root, package);
            TestRepair(root, package);
            TestRepairWithoutPrevious(root, package);
            TestUpgrade(root, package);
            TestForeign(root, package, false);
            TestForeign(root, package, true);
            TestBadPackage(root, CreatePackage(true));
            TestRollback(root, package);
            TestLog(root);
            if (args.Length == 3)
                TestRealPackage(root, File.ReadAllBytes(args[1]), new Version(args[2] + ".0"));
            Console.WriteLine("Installer repair tests passed: " + passed);
            return 0;
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(error);
            return 1;
        }
    }

    private static byte[] CreatePackage(bool omitExecutable)
    {
        var required = (string[])typeof(Setup).GetField("RequiredFiles", Flags).GetValue(null);
        using (var memory = new MemoryStream())
        {
            using (var zip = new ZipArchive(memory, ZipArchiveMode.Create, true))
            {
                foreach (string name in required)
                {
                    if (omitExecutable && name == Executable) continue;
                    var entry = zip.CreateEntry(name.Replace('\\', '/'));
                    using (var output = entry.Open())
                    {
                        byte[] bytes = Encoding.UTF8.GetBytes("new:" + name);
                        output.Write(bytes, 0, bytes.Length);
                    }
                }
            }
            return memory.ToArray();
        }
    }

    private static string Install(string path, byte[] package, Version version, Action complete)
    {
        using (var stream = new MemoryStream(package, false))
        {
            try { return (string)InstallMethod.Invoke(null, new object[] { path, stream, version, complete }); }
            catch (TargetInvocationException error) { throw error.InnerException; }
        }
    }

    private static string InstallPath(string root, string name)
    {
        return Path.Combine(root, name, "Programs", "FortuneCollector");
    }

    private static void CreateInstallation(string path, string label, bool executable)
    {
        Directory.CreateDirectory(path);
        File.WriteAllText(Path.Combine(path, Marker), "FortuneCollector");
        File.WriteAllText(Path.Combine(path, "note.txt"), label);
        if (executable) File.WriteAllText(Path.Combine(path, Executable), label);
    }

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new Exception(message);
    }

    private static void CheckNoStage(string path)
    {
        Check(Directory.GetDirectories(Path.GetDirectoryName(path), ".FortuneCollector-stage-*").Length == 0,
            "Temporary staging folder remains.");
    }

    private static void TestFresh(string root, byte[] package)
    {
        string path = InstallPath(root, "fresh");
        int calls = 0;
        Check(Install(path, package, null, () => calls++) == null, "Fresh install reported recovery.");
        Check(calls == 1 && File.Exists(Path.Combine(path, Executable)), "Fresh install failed.");
        Check(File.ReadAllText(Path.Combine(path, Marker)) == "FortuneCollector", "Missing marker.");
        CheckNoStage(path);
        passed++;
    }

    private static void TestRepair(string root, byte[] package)
    {
        string path = InstallPath(root, "repair");
        string parent = Path.GetDirectoryName(path);
        string previous = Path.Combine(parent, Previous);
        string data = Path.Combine(root, "repair", "data");
        CreateInstallation(path, "incomplete", false);
        CreateInstallation(previous, "older", true);
        Directory.CreateDirectory(data);
        File.WriteAllText(Path.Combine(data, "archive.txt"), "keep");
        int calls = 0;
        string recovery = Install(path, package, null, () => calls++);
        Check(calls == 1 && File.Exists(Path.Combine(path, Executable)), "Repair did not install the program.");
        Check(recovery != null && Path.GetFileName(recovery).StartsWith(Recovery, StringComparison.Ordinal),
            "Recovery location was not reported.");
        Check(File.ReadAllText(Path.Combine(recovery, "note.txt")) == "incomplete", "Incomplete folder was lost.");
        Check(File.ReadAllText(Path.Combine(previous, "note.txt")) == "older", "Previous backup was changed.");
        Check(File.ReadAllText(Path.Combine(data, "archive.txt")) == "keep", "User data was changed.");
        CheckNoStage(path);
        passed++;
    }

    private static void TestUpgrade(string root, byte[] package)
    {
        string path = InstallPath(root, "upgrade");
        string previous = Path.Combine(Path.GetDirectoryName(path), Previous);
        CreateInstallation(path, "current", true);
        CreateInstallation(previous, "older", true);
        Check(Install(path, package, null, () => { }) == null, "Upgrade reported recovery.");
        Check(File.ReadAllText(Path.Combine(previous, "note.txt")) == "current", "Upgrade backup is incorrect.");
        Check(File.Exists(Path.Combine(path, Executable)), "Upgrade executable missing.");
        CheckNoStage(path);
        passed++;
    }

    private static void TestRepairWithoutPrevious(string root, byte[] package)
    {
        string path = InstallPath(root, "repair-no-previous");
        CreateInstallation(path, "incomplete", false);
        string recovery = Install(path, package, null, () => { });
        Check(File.Exists(Path.Combine(path, Executable)), "Repair without a previous version failed.");
        Check(recovery != null && File.ReadAllText(Path.Combine(recovery, "note.txt")) == "incomplete",
            "The incomplete folder was not preserved.");
        CheckNoStage(path);
        passed++;
    }

    private static void TestForeign(string root, byte[] package, bool wrongMarker)
    {
        string path = InstallPath(root, wrongMarker ? "wrong-marker" : "foreign");
        Directory.CreateDirectory(path);
        File.WriteAllText(Path.Combine(path, "note.txt"), "foreign");
        if (wrongMarker) File.WriteAllText(Path.Combine(path, Marker), "OtherApp");
        bool failed = false;
        try { Install(path, package, null, () => { throw new Exception("Unexpected callback."); }); }
        catch (IOException) { failed = true; }
        Check(failed && File.ReadAllText(Path.Combine(path, "note.txt")) == "foreign", "Foreign folder was changed.");
        CheckNoStage(path);
        passed++;
    }

    private static void TestBadPackage(string root, byte[] package)
    {
        string path = InstallPath(root, "bad-package");
        CreateInstallation(path, "incomplete", false);
        bool failed = false;
        try { Install(path, package, null, () => { throw new Exception("Unexpected callback."); }); }
        catch (IOException) { failed = true; }
        Check(failed && File.ReadAllText(Path.Combine(path, "note.txt")) == "incomplete", "Bad package changed the folder.");
        Check(Directory.GetDirectories(Path.GetDirectoryName(path), Recovery + "*").Length == 0, "Unexpected recovery folder.");
        CheckNoStage(path);
        passed++;
    }

    private static void TestRollback(string root, byte[] package)
    {
        string path = InstallPath(root, "rollback");
        string parent = Path.GetDirectoryName(path);
        string previous = Path.Combine(parent, Previous);
        CreateInstallation(path, "incomplete", false);
        CreateInstallation(previous, "older", true);
        bool failed = false;
        try { Install(path, package, null, () => { throw new InvalidOperationException("Test failure."); }); }
        catch (InvalidOperationException) { failed = true; }
        Check(failed && File.ReadAllText(Path.Combine(path, "note.txt")) == "incomplete", "Repair rollback failed.");
        Check(!File.Exists(Path.Combine(path, Executable)), "Rollback left the new executable.");
        Check(File.ReadAllText(Path.Combine(previous, "note.txt")) == "older", "Rollback changed the older backup.");
        Check(Directory.GetDirectories(parent, Recovery + "*").Length == 0, "Rollback left a recovery folder.");
        CheckNoStage(path);
        passed++;
    }

    private static void TestLog(string root)
    {
        string data = Path.Combine(root, "log-data");
        MethodInfo log = typeof(Setup).GetMethod("TryLogInstallation", Flags);
        Check((bool)log.Invoke(null, new object[] { data, "test error" }), "Log was not written.");
        Check(File.ReadAllText(Path.Combine(data, "installer.log")).Contains("test error"), "Log message missing.");
        File.WriteAllText(Path.Combine(data, "installer.log"), new string('x', 128 * 1024 + 1));
        Check((bool)log.Invoke(null, new object[] { data, "after rotation" }), "Log rotation failed.");
        int rotated = 0;
        foreach (string file in Directory.GetFiles(data))
            if (Path.GetFileName(file).StartsWith("installer.log.", StringComparison.Ordinal)) rotated++;
        Check(rotated == 1, "Old log was not preserved.");
        string invalid = Path.Combine(root, "log-file");
        File.WriteAllText(invalid, "not a directory");
        Check(!(bool)log.Invoke(null, new object[] { invalid, "cannot write" }), "Log failure was not handled.");
        passed++;
    }

    private static void TestRealPackage(string root, byte[] package, Version version)
    {
        string path = InstallPath(root, "real-package");
        CreateInstallation(path, "incomplete", false);
        string recovery = Install(path, package, version, () => { });
        Check(recovery != null && Directory.Exists(recovery), "Real package repair did not preserve the old folder.");
        Check(AssemblyName.GetAssemblyName(Path.Combine(path, Executable)).Version == version, "Real executable version differs.");
        CheckNoStage(path);
        passed++;

        string wrongVersion = InstallPath(root, "wrong-version");
        CreateInstallation(wrongVersion, "incomplete", false);
        bool failed = false;
        try { Install(wrongVersion, package, new Version(0, 0, 0, 0), () => { }); }
        catch (IOException) { failed = true; }
        Check(failed && File.ReadAllText(Path.Combine(wrongVersion, "note.txt")) == "incomplete",
            "Version mismatch changed the installation.");
        CheckNoStage(wrongVersion);
        passed++;
    }
}
