# Runs every local check. Three independent groups run side by side.
# Usage: .\scripts\check.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$python = Join-Path $root ".venv\Scripts\python.exe"
if (-not (Test-Path $python)) { throw "Missing .venv. Follow 'Start locally' in README.md." }
if (-not (Test-Path (Join-Path $root "frontend\node_modules"))) {
    throw "Missing frontend packages. Run 'npm ci' in the frontend folder."
}

$groups = [ordered]@{
    "tests" = @(
        @("pytest", "backend", $python, @("-m", "pytest", "-q", "-n", "4")),
        @("brand spelling", ".", $python, @("scripts\check_brand.py"))
    )
    "static" = @(
        @("ruff check", "backend", $python, @("-m", "ruff", "check", ".", "..\scripts")),
        @("ruff format", "backend", $python, @("-m", "ruff", "format", "--check", ".", "..\scripts")),
        @("mypy", "backend", $python, @("-m", "mypy")),
        @("eslint", "frontend", "npm.cmd", @("run", "--silent", "lint")),
        @("tsc", "frontend", "npm.cmd", @("run", "--silent", "typecheck"))
    )
    "web" = @(
        @("vitest", "frontend", "npm.cmd", @("run", "--silent", "test")),
        @("build", "frontend", "npm.cmd", @("run", "--silent", "build"))
    )
}

$runner = {
    param($root, $checks)
    # Inside a job, native stderr becomes error records; the exit code is what counts.
    $ErrorActionPreference = "Continue"
    foreach ($check in $checks) {
        $name, $folder, $exe, $arguments = $check
        Set-Location (Join-Path $root $folder)
        $global:LASTEXITCODE = 1
        $output = & $exe @arguments 2>&1 | ForEach-Object { "$_" } | Out-String
        [pscustomobject]@{ Name = $name; Passed = ($LASTEXITCODE -eq 0); Output = $output }
    }
}

$jobs = foreach ($checks in $groups.Values) { Start-Job $runner -ArgumentList $root, $checks }
$results = @($jobs | Wait-Job | Receive-Job)
$jobs | Remove-Job

$expected = ($groups.Values | ForEach-Object { $_.Count } | Measure-Object -Sum).Sum
$failed = @($results | Where-Object { -not $_.Passed })
foreach ($result in $results) {
    if ($result.Passed) { Write-Host "PASS  $($result.Name)" -ForegroundColor Green }
    else { Write-Host "FAIL  $($result.Name)" -ForegroundColor Red; Write-Host $result.Output }
}
if ($failed.Count -gt 0 -or $results.Count -ne $expected) {
    Write-Host "$($failed.Count) failed; $($results.Count) of $expected checks ran." -ForegroundColor Red
    exit 1
}
Write-Host "All $expected checks passed." -ForegroundColor Green
exit 0
