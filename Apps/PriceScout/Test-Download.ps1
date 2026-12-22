$ErrorActionPreference='Stop'
# Compile the shipping method against an in-memory HTTP handler. Never contact GitHub.
$setup=Get-Content (Join-Path $PSScriptRoot 'Setup.cs') -Raw -Encoding UTF8
$start=$setup.IndexOf('  static async Task Download(')
$end=$setup.IndexOf('  static bool Running(',$start)
if($start -lt 0 -or $end -le $start){throw 'Cannot locate the downloader'}
$factory='new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false}'
$method=$setup.Substring($start,$end-$start)
if(!$method.Contains($factory)){throw 'Cannot substitute HTTP handler'}
$method=$method.Replace($factory,'new TestHandler()')
$src=@'
using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Threading;
using System.Threading.Tasks;
using System.Diagnostics;
using System.Linq;
namespace PriceScout {
 internal static class DownloadTest {
  static string mode;
  static int calls;
  static byte[] data=new byte[8*1024*1024+256];
  static void Log(string text){}
  class TestHandler:HttpMessageHandler {
   protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage msg,CancellationToken token){
    calls++;
    var range=msg.Headers.Range.Ranges.Single();
    int from=(int)range.From.Value,to=(int)range.To.Value;
    if(calls==2&&mode.StartsWith("cut")&&from!=73)throw new Exception("Wrong resume position");
    bool full=mode=="cut-full"&&calls==2;
    var response=new HttpResponseMessage(full?HttpStatusCode.OK:HttpStatusCode.PartialContent);
    if(full){from=0;to=data.Length-1;}
    bool cut=mode.StartsWith("cut")&&calls==1;
    response.Content=new ByteArrayContent(data,from,cut?73:to-from+1);
    response.Content.Headers.ContentLength=to-from+1;
    if(!full)response.Content.Headers.ContentRange=new ContentRangeHeaderValue(mode=="wrong-offset"?from+1:from,to,data.Length);
    if(mode=="redirect"){
     response.StatusCode=HttpStatusCode.Redirect;
     response.Headers.Location=new Uri("https://example.invalid/other");
    }
    return Task.FromResult(response);
   }
  }
  static void Check(string scenario,int count,bool invalid){
   mode=scenario;calls=0;
   var file=Path.Combine(Path.GetTempPath(),"PriceScout-Test-"+Guid.NewGuid().ToString("N")+".tmp");
   try{
    var asset=new ReleaseFeed.Asset{url=ReleaseFeed.Package("0.9.8"),size=data.Length};
    bool rejected=false;
    try{Download(asset,file,(msg,pct)=>{}).GetAwaiter().GetResult();}
    catch(InvalidDataException){rejected=true;}
    if(rejected!=invalid||calls!=count||(!invalid&&!data.SequenceEqual(File.ReadAllBytes(file))))throw new Exception("Failed "+mode);
    Console.WriteLine("PASS "+mode+", requests "+calls);
   }finally{if(File.Exists(file))File.Delete(file);}
  }
  public static void Main(){
   new Random(7).NextBytes(data);
   Check("complete",2,false);
   Check("cut-resume",3,false);
   Check("cut-full",2,false);
   Check("wrong-offset",1,true);
   Check("redirect",1,true);
  }
'@
$src+=[Environment]::NewLine+$method+[Environment]::NewLine+'}}'
$test=Join-Path ([IO.Path]::GetTempPath()) ('PriceScout-Test-'+[Guid]::NewGuid().ToString('N'))
try{
 Set-Content -LiteralPath "$test.cs" -Value $src -Encoding UTF8
 & "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /r:System.Net.Http.dll /r:System.Web.Extensions.dll "/out:$test.exe" "$test.cs" (Join-Path $PSScriptRoot 'ReleaseFeed.cs')
 if($LASTEXITCODE){throw 'Cannot compile the test'}
 & "$test.exe"
 if($LASTEXITCODE){throw 'Download test failed'}
}finally{
 foreach($item in "$test.exe","$test.cs"){if(Test-Path -LiteralPath $item){Remove-Item -LiteralPath $item}}
}
