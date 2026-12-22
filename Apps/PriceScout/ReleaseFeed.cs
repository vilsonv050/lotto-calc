using System;
using System.IO;
using System.Net.Http;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace PriceScout {
 internal sealed class ReleaseFeed {
  public sealed class Asset {
   public string url{get;set;}
   public long size{get;set;}
   public string sha256{get;set;}
  }
  public string version{get;set;}
  public Asset update{get;set;}
  public const string Repository="vilsonv050/lotto-calc";
  public const string Source="https://raw.githubusercontent.com/"+Repository+"/main/Apps/PriceScout/latest.json";
  public static string Package(string v){
   return "https://github.com/"+Repository+"/releases/download/pricescout-v"+v+"/PriceScout-update.zip";
  }
  public static Version Parse(string s){
   Version v;
   if(s==null||!Version.TryParse(s,out v)||v.Build<0||v.Revision>=0||v.ToString(3)!=s)throw new InvalidDataException("Неверный номер выпуска.");
   return v;
  }
  public void Validate(){
   Parse(version);
   if(update==null||update.url!=Package(version)||update.size<1024||update.size>1000000000||
     !System.Text.RegularExpressions.Regex.IsMatch(update.sha256??"",@"\A[A-Fa-f0-9]{64}\z"))
     throw new InvalidDataException("Описание пакета PriceScout не прошло проверку.");
  }
  public static async Task<ReleaseFeed> ReadAsync(){
   using(var h=new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false})
   using(var c=new HttpClient(h)){
    c.Timeout=TimeSpan.FromSeconds(25);
    c.MaxResponseContentBufferSize=32768;
    c.DefaultRequestHeaders.UserAgent.ParseAdd("PriceScout-Update/1.0");
    c.DefaultRequestHeaders.CacheControl=new System.Net.Http.Headers.CacheControlHeaderValue{NoCache=true};
    var raw=await c.GetStringAsync(Source+"?check="+DateTime.UtcNow.Ticks).ConfigureAwait(false);
    var release=new JavaScriptSerializer{MaxJsonLength=32768}.Deserialize<ReleaseFeed>(raw);
    if(release==null)throw new InvalidDataException("Нет описания выпуска.");
    release.Validate();
    return release;
   }
  }
  public static async Task<Version> LatestAsync(){return Parse((await ReadAsync().ConfigureAwait(false)).version);}
 }
}
