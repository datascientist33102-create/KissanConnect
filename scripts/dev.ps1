# Starts everything a developer needs: database, API, background worker and website.
# Usage: .\scripts\dev.ps1 [-NoWorker]
# Ctrl+C stops the API, the worker and the website. The database keeps running;
# stop it with .\scripts\db.ps1 stop
param([switch]$NoWorker)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $root "backend"
$frontend = Join-Path $root "frontend"
$python = Join-Path $root ".venv\Scripts\python.exe"
$vite = Join-Path $frontend "node_modules\vite\bin\vite.js"
$apiPort = 8000
$webPort = 5173

function Assert-Free([int]$Port, [string]$Name) {
    $owner = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($owner) { throw "Port $Port is needed for the $Name, but process $($owner.OwningProcess) is using it. Stop that process first." }
}

if (-not (Test-Path $python)) { throw "Missing .venv. Follow 'Start locally' in README.md." }
if (-not (Test-Path $vite)) { throw "Missing frontend packages. Run 'npm ci' in the frontend folder." }
if (-not (Test-Path (Join-Path $root ".env"))) { throw "Missing .env. Run: Copy-Item .env.example .env" }
$node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
if (-not $node) { throw "Node.js is not installed or not on PATH." }
Assert-Free $apiPort "API"
Assert-Free $webPort "website"

Write-Host "1/3 Database" -ForegroundColor Cyan
& (Join-Path $PSScriptRoot "db.ps1") start
Push-Location $backend
try {
    & $python -m app.db.bootstrap
    if ($LASTEXITCODE -ne 0) { throw "The database could not be prepared. Run .\scripts\db.ps1 setup if this is a new PC." }
} finally { Pop-Location }

$started = [ordered]@{}
function Start-Part([string]$Name, [string]$Program, [string]$Folder, [string[]]$Arguments) {
    # -NoNewWindow: all output appears here, and Ctrl+C reaches every part.
    $process = Start-Process $Program $Arguments -WorkingDirectory $Folder -NoNewWindow -PassThru
    $null = $process.Handle  # keeps the exit code readable after the process ends
    $started[$Name] = $process
}

try {
    Write-Host "2/3 API, worker and website" -ForegroundColor Cyan
    Start-Part "API" $python $backend @("-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", $apiPort, "--reload", "--reload-dir", "app")
    if (-not $NoWorker) { Start-Part "worker" $python $backend @("-m", "app.jobs.worker") }
    Start-Part "website" $node $frontend @("`"$vite`"", "--host", "127.0.0.1", "--port", $webPort, "--strictPort")

    $ready = $false
    for ($i = 0; $i -lt 60 -and -not $ready; $i++) {
        Start-Sleep -Milliseconds 500
        if ($started.Values | Where-Object { $_.HasExited }) { break }
        try { $ready = (Invoke-WebRequest "http://127.0.0.1:$apiPort/api/ready" -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200 } catch { }
    }
    if ($ready) {
        Write-Host "3/3 Ready. Website: http://127.0.0.1:$webPort   API docs: http://127.0.0.1:$apiPort/docs" -ForegroundColor Green
        Write-Host "Press Ctrl+C to stop."
    } else {
        Write-Host "The API is not ready. Look at the messages above." -ForegroundColor Yellow
    }

    while (-not ($started.Values | Where-Object { $_.HasExited })) { Start-Sleep -Milliseconds 500 }
    foreach ($name in $started.Keys) {
        if ($started[$name].HasExited) { Write-Host "The $name stopped (exit code $($started[$name].ExitCode)). Stopping the rest." -ForegroundColor Red }
    }
} finally {
    # Ctrl+C already asked them to stop. Give them a moment, then end what is left.
    $deadline = (Get-Date).AddSeconds(5)
    foreach ($process in $started.Values) {
        $left = [Math]::Max(0, [int]($deadline - (Get-Date)).TotalMilliseconds)
        if (-not $process.WaitForExit($left)) { & "$env:SystemRoot\System32\taskkill.exe" /PID $process.Id /T /F | Out-Null }
    }
    Write-Host "Stopped. The database is still running (.\scripts\db.ps1 stop)."
}
