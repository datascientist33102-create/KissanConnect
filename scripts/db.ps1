# Local PostgreSQL + PostGIS without admin rights or Docker.
# Usage: .\scripts\db.ps1 setup | start | stop | status
# Files live outside the repository (and OneDrive) in %LOCALAPPDATA%\KissanConnect.
param([Parameter(Mandatory)][ValidateSet("setup", "start", "stop", "status")][string]$Action)
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
$root = Split-Path -Parent $PSScriptRoot
$base = Join-Path $env:LOCALAPPDATA "KissanConnect"
$bin = Join-Path $base "pgsql\bin"
$data = Join-Path $base "pgdata"
$port = 5432
$pgVersion = "17.10-1"
$postgis = "postgis-bundle-pg17-3.7.0x64"

function Invoke-Tool([string]$Name, [string[]]$Arguments) {
    & (Join-Path $bin $Name) @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Name failed with exit code $LASTEXITCODE" }
}

function Test-Running {
    & (Join-Path $bin "pg_isready.exe") -q -h 127.0.0.1 -p $port
    return $LASTEXITCODE -eq 0
}

function Start-Database {
    if (Test-Running) { Write-Host "PostgreSQL is already running on port $port."; return }
    # Start-Process detaches the server, so it outlives this window.
    $arguments = "start -w -D `"$data`" -l `"$base\postgres.log`""
    $process = Start-Process (Join-Path $bin "pg_ctl.exe") $arguments -WindowStyle Hidden -PassThru
    $process.WaitForExit(60000) | Out-Null
    if (-not (Test-Running)) { throw "PostgreSQL did not start. See $base\postgres.log" }
    Write-Host "PostgreSQL is running on 127.0.0.1:$port."
}

function Install-Database {
    New-Item -ItemType Directory -Force $base | Out-Null
    $downloads = Join-Path $base "downloads"
    New-Item -ItemType Directory -Force $downloads | Out-Null
    if (-not (Test-Path (Join-Path $bin "postgres.exe"))) {
        $archive = Join-Path $downloads "postgresql.zip"
        if (-not (Test-Path $archive)) {
            Write-Host "Downloading PostgreSQL $pgVersion (about 300 MB)..."
            & curl.exe -fsSL -o "$archive.part" "https://get.enterprisedb.com/postgresql/postgresql-$pgVersion-windows-x64-binaries.zip"
            if ($LASTEXITCODE -ne 0) { throw "Download failed" }
            Move-Item "$archive.part" $archive
        }
        & "$env:SystemRoot\System32\tar.exe" -xf $archive -C $base --exclude "pgsql/pgAdmin 4" --exclude "pgsql/doc" --exclude "pgsql/symbols"
        if ($LASTEXITCODE -ne 0) { throw "Could not unpack PostgreSQL" }
    }
    if (-not (Test-Path (Join-Path $base "pgsql\share\extension\postgis.control"))) {
        $archive = Join-Path $downloads "$postgis.zip"
        $url = "https://download.osgeo.org/postgis/windows/pg17/$postgis.zip"
        if (-not (Test-Path $archive)) {
            Write-Host "Downloading PostGIS..."
            & curl.exe -fsSL -o "$archive.part" $url
            if ($LASTEXITCODE -ne 0) { throw "Download failed" }
            Move-Item "$archive.part" $archive
        }
        $expected = ((& curl.exe -fsSL "$url.md5") -join " " | Select-String "[0-9a-fA-F]{32}").Matches[0].Value
        if ((Get-FileHash $archive -Algorithm MD5).Hash -ne $expected) { throw "PostGIS checksum mismatch" }
        & "$env:SystemRoot\System32\tar.exe" -xf $archive -C $downloads
        if ($LASTEXITCODE -ne 0) { throw "Could not unpack PostGIS" }
        Copy-Item (Join-Path $downloads "$postgis\*") (Join-Path $base "pgsql") -Recurse -Force
        # Its libcurl.dll needs two files that the bundle lacks, so PostGIS would only load where Git is
        # on PATH. PostgreSQL brings a complete one: put that back.
        & "$env:SystemRoot\System32\tar.exe" -xf (Join-Path $downloads "postgresql.zip") -C $base "pgsql/bin/libcurl.dll"
        if ($LASTEXITCODE -ne 0) { throw "Could not restore libcurl.dll" }
    }

    $envFile = Join-Path $root ".env"
    if (-not (Test-Path $envFile)) { throw "Create .env first: Copy-Item .env.example .env" }
    if (-not (Test-Path (Join-Path $data "PG_VERSION"))) {
        $bytes = New-Object byte[] 24
        [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
        $password = ($bytes | ForEach-Object { $_.ToString("x2") }) -join ""
        $passwordFile = Join-Path $base "initial-password.tmp"
        [IO.File]::WriteAllText($passwordFile, $password)
        try {
            Invoke-Tool "initdb.exe" @("-D", $data, "-U", "kissanconnect", "-E", "UTF8", "--locale=C", "-A", "scram-sha-256", "--pwfile=$passwordFile") | Out-Null
        } finally { Remove-Item $passwordFile -Force }
        Add-Content (Join-Path $data "postgresql.conf") "listen_addresses = '127.0.0.1'`nport = $port" -Encoding ascii
        if (Select-String -Path $envFile -Pattern "^DATABASE_URL=" -Quiet) {
            throw "A new database was created, but .env already has DATABASE_URL. Remove that line and delete $data, then run setup again."
        }
        $line = "`n# Local PostgreSQL (created by scripts/db.ps1)`nDATABASE_URL=postgresql+psycopg://kissanconnect:$password@127.0.0.1:$port/kissanconnect`n"
        [IO.File]::AppendAllText($envFile, $line)
        Write-Host "DATABASE_URL was added to .env."
    }
    Start-Database
    Push-Location (Join-Path $root "backend")
    try {
        & (Join-Path $root ".venv\Scripts\python.exe") -m app.db.bootstrap
        if ($LASTEXITCODE -ne 0) { throw "Database bootstrap failed" }
    } finally { Pop-Location }
}

switch ($Action) {
    "setup" { Install-Database }
    "start" { Start-Database }
    "stop" { Invoke-Tool "pg_ctl.exe" @("stop", "-D", $data, "-m", "fast") }
    "status" { if (Test-Running) { "running" } else { "stopped" } }
}
