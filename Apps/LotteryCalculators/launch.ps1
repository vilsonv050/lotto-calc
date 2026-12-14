param([switch]$NoBrowser)

$ErrorActionPreference = 'Stop'
$address = 'http://127.0.0.1:8765'
$node = (Get-Command node.exe -ErrorAction Stop).Source
$serverPath = Join-Path $PSScriptRoot 'server.mjs'

function Test-CalculatorServer {
    try {
        $response = Invoke-WebRequest -Uri "$address/top.html" -UseBasicParsing -TimeoutSec 2
        return $response.StatusCode -eq 200 -and $response.Content.Contains('data-game="top"')
    } catch {
        return $false
    }
}

if (-not (Test-CalculatorServer)) {
    $calculatorProcess = Start-Process -FilePath $node -WorkingDirectory $PSScriptRoot `
        -ArgumentList @('"' + $serverPath + '"', '--port=8765') -WindowStyle Hidden -PassThru
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        if (Test-CalculatorServer) { break }
        if ($calculatorProcess.HasExited) { throw 'Could not start the calculator server on port 8765.' }
        Start-Sleep -Milliseconds 250
    }
    if (-not (Test-CalculatorServer)) { throw 'The calculator server did not respond.' }
}

if ($NoBrowser) {
    Write-Output "$address/top.html"
    Write-Output "$address/trilogy.html"
} else {
    Start-Process "$address/top.html"
}
