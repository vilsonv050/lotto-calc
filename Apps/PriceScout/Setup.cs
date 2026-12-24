using System;
using System.IO;
using System.IO.Compression;
using System.Collections.Generic;
using System.Net;
using System.Net.Http;
using System.Diagnostics;
using System.Drawing;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Text;
using Microsoft.Win32;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

namespace PriceScout {
 internal static class Setup {
  static readonly string Source=Application.ExecutablePath;
  static readonly bool Test=Environment.GetEnvironmentVariable("PRICESCOUT_TEST")=="1";
  static readonly string Home=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs",Test?"PriceScout-SetupTest":"PriceScout");
  static readonly string Launcher=Path.Combine(Home,"PriceScout.Launcher.exe"), Current=Path.Combine(Home,"current.txt");
  static readonly bool Installed=String.Equals(Source,Launcher,StringComparison.OrdinalIgnoreCase);
  static readonly string Suffix=Test?".Test":"";
  const string RunPath=@"Software\Microsoft\Windows\CurrentVersion\Run";
  const string UninstallPath=@"Software\Microsoft\Windows\CurrentVersion\Uninstall\PriceScout";
  static bool Quiet;
  static string Folder(string v){return Path.Combine(Home,"versions",ReleaseFeed.Parse(v).ToString(3));}
  static string Exe(string v){return Path.Combine(Folder(v),"PriceScout.exe");}
  static void Log(string text){
   try{File.AppendAllText(Path.Combine(Home,"setup.log"),DateTime.Now.ToString("s")+" "+text+Environment.NewLine);}catch{}
  }
  static void Message(string s,bool error){
   if(!Quiet)MessageBox.Show(s,"PriceScout",MessageBoxButtons.OK,error?MessageBoxIcon.Warning:MessageBoxIcon.Information);
  }
  static void WriteFile(string dest,string value){
   var temp=dest+"."+Guid.NewGuid().ToString("N");
   File.WriteAllText(temp,value,new UTF8Encoding(false));
   if(File.Exists(dest))File.Replace(temp,dest,null);else File.Move(temp,dest);
  }
  static string Active(){
   if(!File.Exists(Current))return null;
   string v=File.ReadAllText(Current).Trim();ReleaseFeed.Parse(v);
   return File.Exists(Exe(v))?v:null;
  }
  static string Hash(string path){
   using(var f=File.OpenRead(path))using(var h=SHA256.Create())return BitConverter.ToString(h.ComputeHash(f)).Replace("-","");
  }
  static bool Matches(string path,ReleaseFeed.Asset asset){
   return File.Exists(path)&&new FileInfo(path).Length==asset.size&&String.Equals(Hash(path),asset.sha256,StringComparison.OrdinalIgnoreCase);
  }
  static void CheckDir(string path){
   if(Directory.Exists(path)&&(File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)throw new IOException("Недопустимый каталог.");
  }
  // Only remove a version, an installation staging tree, or a download made by this launcher.
  static void RemoveTree(string path){
   string prefix=Path.GetFullPath(Path.Combine(Home,"versions"))+Path.DirectorySeparatorChar;
   if(!Path.GetFullPath(path).StartsWith(prefix,StringComparison.OrdinalIgnoreCase))throw new IOException();
   if(!Directory.Exists(path))return;
   CheckDir(Home);CheckDir(Path.Combine(Home,"versions"));CheckDir(path);
   foreach(var d in Directory.GetDirectories(path))RemoveTree(d);
   foreach(var f in Directory.GetFiles(path))File.Delete(f);
   Directory.Delete(path,false);
  }
  static void Unpack(string path,string dir,string version,Action<string,int> progress){
   string root=Path.GetFullPath(dir)+Path.DirectorySeparatorChar, prefix="PriceScout-"+version+"/";
   Directory.CreateDirectory(root);
   var names=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
   using(var zip=ZipFile.OpenRead(path)){
    long size=0;int n=0;
    if(zip.Entries.Count<5||zip.Entries.Count>30000)throw new InvalidDataException();
    foreach(var entry in zip.Entries){
     if(!entry.FullName.StartsWith(prefix,StringComparison.Ordinal))throw new InvalidDataException("Неверная структура пакета.");
     string rel=entry.FullName.Substring(prefix.Length);
     if(rel.Length==0||rel.Contains("\\")||rel.Contains(":")||rel.StartsWith("/")||rel.EndsWith("/")||!names.Add(rel))throw new InvalidDataException();
     foreach(var part in rel.Split('/'))if(part==""||part.EndsWith(".")||part.EndsWith(" "))throw new InvalidDataException();
     string file=Path.GetFullPath(Path.Combine(root,rel.Replace('/','\\')));
     if(!file.StartsWith(root,StringComparison.OrdinalIgnoreCase)||entry.Length<0||entry.Length>1000000000||size>2000000000-entry.Length)throw new InvalidDataException();
     size+=entry.Length;
     Directory.CreateDirectory(Path.GetDirectoryName(file));
     entry.ExtractToFile(file,false);
     if(++n%60==0)progress("Установка файлов",60+35*n/zip.Entries.Count);
    }
   }
   foreach(string p in new[]{"PriceScout.exe","web/index.html","MCP/worker.py","MCP/python/python.exe","WebView2Loader.dll"})
    if(!File.Exists(Path.Combine(root,p)))throw new InvalidDataException("Неполный пакет.");
   if(AssemblyName.GetAssemblyName(Path.Combine(root,"PriceScout.exe")).Version.ToString(3)!=version)
    throw new InvalidDataException("Номер версии в программе и пакете не совпадает.");
  }
  static async Task Download(ReleaseFeed.Asset a,string file,Action<string,int> progress){
   using(var h=new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false})
   using(var c=new HttpClient(h))
   using(var output=new FileStream(file,FileMode.CreateNew,FileAccess.Write,FileShare.None,131072)){
    c.Timeout=TimeSpan.FromMinutes(15);
    c.DefaultRequestHeaders.UserAgent.ParseAdd("PriceScout-Windows/1.0");
    var uri=new Uri(a.url);
    var timer=Stopwatch.StartNew();
    int redirects=0,failures=0,last=-1;
    byte[] buffer=new byte[131072];
    while(output.Position<a.size){
     if(timer.Elapsed>TimeSpan.FromMinutes(30))throw new IOException("Время скачивания истекло.");
     if(uri.Scheme!="https"||!uri.IsDefaultPort||uri.UserInfo!=""||
       !(uri.Host=="github.com"||uri.Host=="release-assets.githubusercontent.com"||uri.Host=="objects.githubusercontent.com"))
       throw new InvalidDataException("Недопустимый адрес обновления.");
     bool retry=false;
     try{
     long start=output.Position,end=Math.Min(a.size-1,start+8L*1024*1024-1);
     using(var request=new HttpRequestMessage(HttpMethod.Get,uri)){
     request.Headers.Range=new System.Net.Http.Headers.RangeHeaderValue(start,end);
     using(var response=await c.SendAsync(request,HttpCompletionOption.ResponseHeadersRead).ConfigureAwait(false)){
      if((int)response.StatusCode>=300&&(int)response.StatusCode<400&&response.Headers.Location!=null){
       if(++redirects>5)throw new InvalidDataException("Слишком много перенаправлений.");
       uri=new Uri(uri,response.Headers.Location);continue;
      }
      response.EnsureSuccessStatusCode();
      if(response.StatusCode==HttpStatusCode.PartialContent){
       var range=response.Content.Headers.ContentRange;
       if(range==null||range.Unit!="bytes"||range.From!=start||range.To!=end||range.Length!=a.size)
        throw new InvalidDataException("Сервер вернул другую часть файла.");
      }else if(response.StatusCode==HttpStatusCode.OK){
       // A server may ignore Range. A full response must replace any partial bytes.
       start=0;end=a.size-1;output.SetLength(0);output.Position=0;
      }else throw new InvalidDataException("Неожиданный ответ сервера.");
      if(response.Content.Headers.ContentLength.HasValue&&response.Content.Headers.ContentLength.Value!=end-start+1)
       throw new InvalidDataException("Размер пакета не совпадает.");
      using(var source=await response.Content.ReadAsStreamAsync().ConfigureAwait(false)){
       if(source.CanTimeout)source.ReadTimeout=90000;
       while(output.Position<=end){
        int read=source.Read(buffer,0,buffer.Length);
        if(read==0)throw new EndOfStreamException("Загрузка прервана.");
        if(output.Position+read>end+1)throw new InvalidDataException("Лишние данные пакета.");
        output.Write(buffer,0,read);
        long total=output.Position;
        int pc=(int)(total*59/a.size);
        if(pc!=last){last=pc;progress("Загрузка PriceScout  ·  "+(total/1048576)+" из "+((a.size+1048575)/1048576)+" МБ",pc);}
       }
       Log("DOWNLOAD "+output.Position+"/"+a.size);
      }
     }
     }
     }catch(InvalidDataException){throw;}
     catch(Exception ex){
      if(!(ex is IOException||ex is HttpRequestException||ex is WebException||ex is TaskCanceledException)||++failures>3)throw;
      Log("RESUME "+output.Position+" "+ex.GetType().Name);
      progress("Продолжаем загрузку  ·  попытка "+failures+" из 3",Math.Max(0,last));
      uri=new Uri(a.url);redirects=0;
      retry=true;
     }
     if(retry)await Task.Delay(1000*failures).ConfigureAwait(false);
    }
   }
  }
  static bool Running(bool activate){
   try{using(var signal=EventWaitHandle.OpenExisting(@"Local\PriceScout.Show"+Suffix)){if(activate)signal.Set();return true;}}
   catch(WaitHandleCannotBeOpenedException){return false;}
  }
  static bool Start(string version,bool tray,bool wait){
   using(var ready=new EventWaitHandle(false,EventResetMode.ManualReset,@"Local\PriceScout.Ready"+Suffix)){
    ready.Reset();
    var info=new ProcessStartInfo(Exe(version),tray?"--tray":""){UseShellExecute=false,WorkingDirectory=Folder(version)};
    info.EnvironmentVariables["PRICESCOUT_INSTALLED"]="1";
    info.EnvironmentVariables["PRICESCOUT_HOME"]=Home;
    using(var p=Process.Start(info)){
     if(!wait)return true;
     for(int k=0;k<180;k++){
      if(p.HasExited)return false;
      if(ready.WaitOne(500)&&!p.HasExited)return true;
     }
     if(!p.HasExited){p.Kill();p.WaitForExit(10000);}
     return false;
    }
   }
  }
  static string Quote(string s){return "\""+s+"\"";}
  static void SetShortcut(string directory,string launcher,bool remove){
   if(String.IsNullOrWhiteSpace(directory))throw new IOException("Не найдена папка ярлыков.");
   string path=Path.Combine(directory,"PriceScout.lnk");
   if(remove&&!File.Exists(path))return;
   if(!remove){
    if(!File.Exists(launcher))throw new IOException("Программа запуска не найдена.");
    Directory.CreateDirectory(directory);
   }
   dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));
   dynamic link=null,check=null;
   try{
    link=shell.CreateShortcut(path);
    if(File.Exists(path)&&(!String.Equals((string)link.TargetPath,launcher,StringComparison.OrdinalIgnoreCase)||
        !String.IsNullOrEmpty((string)link.Arguments))){
     if(remove)return;
     throw new IOException("Имя PriceScout занято другим ярлыком.");
    }
    if(remove){File.Delete(path);return;}
    link.TargetPath=launcher;
    link.WorkingDirectory=Path.GetDirectoryName(launcher);
    link.IconLocation=launcher+",0";
    link.Arguments="";
    link.WindowStyle=1;
    link.Save();
    check=shell.CreateShortcut(path);
    if(!File.Exists(path)||!String.Equals((string)check.TargetPath,launcher,StringComparison.OrdinalIgnoreCase)||
       !String.IsNullOrEmpty((string)check.Arguments))throw new IOException("Ярлык не прошёл проверку.");
   }finally{
    if(check!=null)Marshal.FinalReleaseComObject((object)check);
    if(link!=null)Marshal.FinalReleaseComObject((object)link);
    Marshal.FinalReleaseComObject((object)shell);
   }
  }
  static void Shortcuts(bool remove){
   var errors=new List<string>();
   foreach(var folder in new[]{Environment.SpecialFolder.Programs,Environment.SpecialFolder.DesktopDirectory}){
    try{SetShortcut(Environment.GetFolderPath(folder),Launcher,remove);}
    catch(Exception e){
     errors.Add((folder==Environment.SpecialFolder.Programs?"Меню «Пуск»":"Рабочий стол")+" — "+e.Message);
    }
   }
   if(errors.Count==0)return;
   if(remove){Message("Не удалось убрать некоторые ярлыки.\n"+String.Join("\n",errors),true);return;}
   throw new IOException(String.Join("\n",errors));
  }
  // Startup is a user choice in the tray menu. A repair never resets that choice.
  static void Register(string version){
   if(Test){Log("TEST no Windows registration");return;}
   Log("REGISTER "+version);
   using(var k=Registry.CurrentUser.CreateSubKey(UninstallPath)){
    k.SetValue("DisplayName","PriceScout");
    k.SetValue("DisplayVersion",version);
    k.SetValue("DisplayIcon",Launcher);
    k.SetValue("InstallLocation",Home);
    k.SetValue("UninstallString",Quote(Launcher)+" --remove");
    k.SetValue("NoModify",1);k.SetValue("NoRepair",1);
   }
   using(var check=Registry.CurrentUser.OpenSubKey(UninstallPath)){
    if(check==null||(check.GetValue("DisplayVersion") as string)!=version||
       (check.GetValue("InstallLocation") as string)!=Home)throw new IOException("Не удалось зарегистрировать программу.");
   }
   Log("SHORTCUT "+version);
   Shortcuts(false);
   Log("REGISTERED "+version);
  }
  static void InstallLauncher(){
   if(Installed)return;
   string temp=Launcher+"."+Guid.NewGuid().ToString("N");
   try{
    File.Copy(Source,temp);
    if(Hash(temp)!=Hash(Source))throw new InvalidDataException("Ошибка копирования программы запуска.");
    if(File.Exists(Launcher))File.Replace(temp,Launcher,null);else File.Move(temp,Launcher);
   }finally{if(File.Exists(temp))File.Delete(temp);}
  }
  static int Repair(){
   CheckDir(Home);CheckDir(Path.Combine(Home,"versions"));CheckDir(Folder(Build.Version));
   if(Active()!=Build.Version||!File.Exists(Launcher)||Hash(Exe(Build.Version))!=Build.AppHash)
    throw new InvalidDataException("Восстановление требует установленной версии "+Build.Version+" с проверенным исполняемым файлом.");
   if(!Quiet&&MessageBox.Show("Восстановить ярлыки на рабочем столе и в меню «Пуск», программу запуска и регистрацию PriceScout "+Build.Version+
      "?\n\nПоиски, данные и выбор автозапуска сохранятся.","PriceScout",MessageBoxButtons.OKCancel,MessageBoxIcon.Information)!=DialogResult.OK)return 2;
   Log("REPAIR "+Build.Version);
   InstallLauncher();
   Register(Build.Version);
   Log("REPAIRED "+Build.Version);
   Message("Ярлыки и регистрация PriceScout восстановлены.",false);
   return 0;
  }
  static void WaitFor(int id){
   try{using(var p=Process.GetProcessById(id))if(!p.WaitForExit(45000))throw new IOException("Программа ещё не закрылась.");}
   catch(ArgumentException){}
  }
  static void Remove(){
   if(Running(false))throw new IOException("Сначала выберите «Выход» в трее PriceScout.");
   if(MessageBox.Show("Удалить PriceScout? Настройки и история останутся в профиле Windows.","PriceScout",MessageBoxButtons.YesNo,
      MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
   var copy=Path.Combine(Path.GetTempPath(),"PriceScout-Uninstall-"+Guid.NewGuid().ToString("N")+".exe");
   File.Copy(Launcher,copy);
   Process.Start(new ProcessStartInfo(copy,"--complete-remove "+Process.GetCurrentProcess().Id){UseShellExecute=false});
  }
  static void FinishRemoval(int id){
   WaitFor(id);
   if(!File.Exists(Launcher)||Hash(Launcher)!=Hash(Source)||Running(false))throw new IOException("Не удалось подтвердить удаление.");
   if(!Test){
    using(var k=Registry.CurrentUser.CreateSubKey(RunPath))
     if((k.GetValue("PriceScout") as string)==Quote(Launcher)+" --tray")k.DeleteValue("PriceScout",false);
    Registry.CurrentUser.DeleteSubKeyTree(UninstallPath,false);Shortcuts(true);
   }
   var versions=Path.Combine(Home,"versions");CheckDir(versions);
   if(Directory.Exists(versions)){
    foreach(string d in Directory.GetDirectories(versions)){
     if(Regex.IsMatch(Path.GetFileName(d),@"^\d+\.\d+\.\d+$")&&File.Exists(Path.Combine(d,"PriceScout.exe")))RemoveTree(d);
    }
    if(Directory.GetFileSystemEntries(versions).Length==0)Directory.Delete(versions);
   }
   File.Delete(Current);File.Delete(Launcher);File.Delete(Path.Combine(Home,"setup.log"));
   if(Directory.GetFileSystemEntries(Home).Length==0)Directory.Delete(Home);
   Message("PriceScout удалён.",false);
  }
  static async Task Install(string target,bool update,string previous,Action<string,int> progress){
   progress("Проверка выпуска",0);
   ReleaseFeed feed;
   if(update){
    feed=await ReleaseFeed.ReadAsync().ConfigureAwait(false);
    if(feed.version!=target||previous==null||ReleaseFeed.Parse(target)<=ReleaseFeed.Parse(previous))
      throw new InvalidDataException("Доступная версия изменилась. Повторите проверку.");
   }else{
    feed=new ReleaseFeed{version=Build.Version,update=new ReleaseFeed.Asset{url=ReleaseFeed.Package(Build.Version),size=Build.Size,sha256=Build.Hash}};
    feed.Validate();
    if(previous!=null&&ReleaseFeed.Parse(previous)>ReleaseFeed.Parse(target))throw new IOException("Установлена более новая версия PriceScout.");
   }
   string staging=Path.Combine(Home,"versions",".install-"+Guid.NewGuid().ToString("N"));
   string zip=Path.Combine(Home,"download-"+Guid.NewGuid().ToString("N")+".tmp");
   string local=Path.Combine(Path.GetDirectoryName(Source),"PriceScout-update.zip");
   string dest=Folder(target);
   CheckDir(Home);CheckDir(Path.Combine(Home,"versions"));CheckDir(dest);
   string backup=null;
   bool activated=false;
   try{
    {
     string path=zip;
     if(!update&&File.Exists(local))path=local;
     else await Download(feed.update,zip,progress).ConfigureAwait(false);
     progress("Проверка SHA-256",60);
     if(!Matches(path,feed.update))throw new InvalidDataException("Проверка целостности не пройдена.");
     Unpack(path,staging,target,progress);
     if(Directory.Exists(dest)){
      if(!File.Exists(Path.Combine(dest,"PriceScout.exe"))&&!File.Exists(Path.Combine(dest,"web","index.html")))throw new IOException("Папка версии занята.");
      backup=staging+".previous";
      Directory.Move(dest,backup);
     }
     Directory.Move(staging,dest);
    }
    InstallLauncher();
    progress("Запуск в трее",96);
    WriteFile(Current,target);activated=true;
    if(!Start(target,true,true))throw new IOException("PriceScout не запустился. Проверьте наличие Microsoft Edge WebView2.");
    try{Register(target);}
    catch(Exception e){Log("REGISTRATION FAILED "+e.GetType().Name);RegistrationFailed=true;Message("PriceScout запущен. Регистрация или создание ярлыков не завершены.\n"+e.Message+"\nДля восстановления откройте Setup.exe ещё раз при работающей программе.",true);}
    Log("READY "+target+(update?" updated":" installed"));
    if(backup!=null)try{RemoveTree(backup);}catch{Log("Previous installation kept");}
    progress("PriceScout "+target+" работает в трее",100);
   }catch{
    if(activated){
     if(previous!=null)WriteFile(Current,previous);else File.Delete(Current);
     Log("ROLLBACK "+(previous??"none"));
    }
    if(backup!=null&&Directory.Exists(backup)){
     if(Directory.Exists(dest))RemoveTree(dest);
     Directory.Move(backup,dest);
    }
    throw;
   }finally{
    try{File.Delete(zip);if(Directory.Exists(staging))RemoveTree(staging);}catch{}
   }
  }
  static bool RegistrationFailed;
  static int Run(string[] args){
   Quiet=Test||Array.IndexOf(args,"--quiet")>=0;
   bool update=Installed&&args.Length==3&&args[0]=="--update";
   if(Installed&&args.Length==1&&args[0]=="--remove"){Remove();return 0;}
   if(!Installed&&args.Length==2&&args[0]=="--complete-remove"&&Path.GetFileName(Source).StartsWith("PriceScout-Uninstall-")){
    FinishRemoval(Int32.Parse(args[1]));return 0;
   }
   if(!Installed&&(Array.IndexOf(args,"--repair")>=0||(!Quiet&&Running(false)&&Active()==Build.Version)))return Repair();
   if(update)WaitFor(Int32.Parse(args[1]));
   if(Running(!update&&Array.IndexOf(args,"--tray")<0)){
    if(Installed&&!update)return 0;
    throw new IOException("Закройте PriceScout через меню трея перед установкой.");
   }
   CheckDir(Home);
   string old;
   try{old=Active();}catch(InvalidDataException){if(Installed)throw;old=null;}
   if(Installed&&!update){
    if(old==null)throw new IOException("Установка повреждена. Запустите Setup.exe заново.");
    Start(old,Array.IndexOf(args,"--tray")>=0,false);return 0;
   }
   Directory.CreateDirectory(Home);
   string v=update?ReleaseFeed.Parse(args[2]).ToString(3):Build.Version;
   Log((update?"UPDATE ":"SETUP ")+v);
   if(!Quiet&&!update&&MessageBox.Show("Установить PriceScout "+v+" для текущего пользователя Windows?\n\nПрограмма запустится в трее. Ярлыки появятся на рабочем столе и в меню «Пуск». Автозапуск можно включить в меню значка.\n\n"+Home,
       "Установка PriceScout",MessageBoxButtons.OKCancel,MessageBoxIcon.Information)!=DialogResult.OK)return 2;
   try{
    if(Quiet)Install(v,update,old,(msg,pct)=>{}).GetAwaiter().GetResult();
    else{
     using(var f=new Form()){
      f.Text="PriceScout  ·  "+v;f.Icon=Icon.ExtractAssociatedIcon(Source);
      f.StartPosition=FormStartPosition.CenterScreen;f.FormBorderStyle=FormBorderStyle.FixedDialog;f.ControlBox=false;
      f.Font=new Font("Segoe UI",10);f.ClientSize=new Size(430,112);
      var label=new Label{Left=20,Top=17,Width=398,Height=34,Text="Подготовка…"};
      var bar=new ProgressBar{Left=20,Width=390,Top=61,Height=22};
      f.Controls.Add(label);f.Controls.Add(bar);
      Exception failure=null;bool complete=false;
      f.FormClosing+=(s,e)=>{if(!complete)e.Cancel=true;};
      f.Shown+=async (s,e)=>{
       try{await Task.Run(()=>Install(v,update,old,(msg,pct)=>f.BeginInvoke(new Action(()=>{label.Text=msg;bar.Value=pct;}))));await Task.Delay(850);}
       catch(Exception ex){failure=ex;}
       finally{complete=true;f.Close();}
      };
      Application.Run(f);if(failure!=null)throw failure;
     }
    }
    return RegistrationFailed?4:0;
   }catch{
    if(update&&old!=null&&!Running(false))try{Start(old,true,false);}catch{}
    throw;
   }
  }
  [STAThread] static int Main(string[] args){
   ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
   Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
   using(var gate=new Mutex(false,@"Local\PriceScout.Install"+Suffix)){
    try{try{if(!gate.WaitOne(60000))return 3;}catch(AbandonedMutexException){}
     return Run(args);
    }catch(Exception e){
     Log("ERROR "+e.GetType().Name+" "+e.HResult);
     Message((e is HttpRequestException||e is WebException)?"Не удалось скачать PriceScout. Проверьте подключение к GitHub.":e.Message,true);
     return 1;
    }finally{try{gate.ReleaseMutex();}catch{}}
   }
  }
 }
}
