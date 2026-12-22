param(
 [Parameter(Mandatory)][string]$Package,
 [Parameter(Mandatory)][string]$Output,
 [string]$Version = (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'VERSION') -Raw).Trim()
)
$ErrorActionPreference='Stop'
if($Version -notmatch '^\d{1,5}\.\d{1,5}\.\d{1,5}$' -or [version]::Parse($Version).ToString(3) -ne $Version){ throw 'Invalid version' }
$zip=Get-Item -LiteralPath $Package
$hash=(Get-FileHash -Algorithm SHA256 -LiteralPath $zip.FullName).Hash
$feed=Join-Path $PSScriptRoot 'ReleaseFeed.cs'
$assets=$PSScriptRoot
if(!(Test-Path $feed)){
 $assets=(Resolve-Path (Join-Path $PSScriptRoot '../src')).Path
 $feed=Join-Path $assets 'ReleaseFeed.cs'
}
$cfg=Join-Path ([IO.Path]::GetTempPath()) ('PriceScout-'+[guid]::NewGuid().ToString('N')+'.cs')
$dest=[IO.Path]::GetFullPath($Output)
[void][IO.Directory]::CreateDirectory((Split-Path -Parent $dest))
try{
 @"
using System.Reflection;
[assembly:AssemblyTitle("PriceScout Setup")]
[assembly:AssemblyProduct("PriceScout")]
[assembly:AssemblyVersion("$Version.0")]
namespace PriceScout {
 internal static class Build {
  public const string Version="$Version";
  public const string Hash="$hash";
  public const long Size=$($zip.Length)L;
 }
}
"@ |Set-Content -Encoding UTF8 -LiteralPath $cfg
 $compiler="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
 $opts=@('/nologo','/target:winexe','/optimize+','/platform:x64','/codepage:65001',"/out:$dest","/win32icon:$assets\scout.ico","/win32manifest:$assets\app.manifest")
 $refs=@('System.Core','System.Drawing','System.Windows.Forms','Microsoft.CSharp','System.IO.Compression','System.IO.Compression.FileSystem','System.Net.Http','System.Web.Extensions')|ForEach-Object {"/r:$_.dll"}
 & $compiler @opts @refs $cfg $feed (Join-Path $PSScriptRoot 'Setup.cs')
 if($LASTEXITCODE -ne 0){throw 'Cannot compile PriceScout setup'}
 if([Reflection.AssemblyName]::GetAssemblyName($dest).Version.ToString(3) -ne $Version){throw 'Unexpected setup version'}
 Write-Host "Setup $Version $hash $($zip.Length)"
}finally{if(Test-Path -LiteralPath $cfg){Remove-Item -LiteralPath $cfg}}
