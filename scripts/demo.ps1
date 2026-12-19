# ==============================================================================
# Kautilya — Authenticated Forensic Workbench Launcher (Windows PowerShell)
# Launches the supported FastAPI backend + React/Vite frontend.
# The legacy streamlit_fallback route is retired and no longer launched.
#
# Usage:
#   .\scripts\demo.ps1                 # Start backend + frontend (reuses state)
#   .\scripts\demo.ps1 -FreshState     # Start with a clean isolated .demo-state
#   .\scripts\demo.ps1 -RunTests       # Run backend + frontend unit tests first
#   .\scripts\demo.ps1 -FullPipeline   # Regenerate data, research ML models, PDFs & test
#   .\scripts\demo.ps1 -NoBrowser      # Do not auto-open the browser
# ==============================================================================
param(
    [switch]$FullPipeline,
    [switch]$RunTests,
    [switch]$FreshState,
    [switch]$NoBrowser,
    [int]$BackendPort = 8000,
    [int]$FrontendPort = 5173,
    [string]$PythonExe = "python"
)

$ErrorActionPreference = "Stop"

function Invoke-Checked {
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [Parameter(Mandatory = $false)][string[]]$Arguments = @(),
        [Parameter(Mandatory = $true)][string]$Label
    )
    & $FilePath @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$Label failed with exit code $LASTEXITCODE."
    }
}

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $ScriptDir
$BackendDir = Join-Path $RepoRoot "backend"
$FrontendDir = Join-Path $RepoRoot "frontend"
$OrigLocation = Get-Location
$BackendProc = $null

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "     KAUTILYA — AUTHENTICATED FORENSIC WORKBENCH DEMO     " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# Verify required runtimes
if (-not (Get-Command $PythonExe -ErrorAction SilentlyContinue)) {
    throw "Python executable '$PythonExe' not found on PATH."
}
if (-not (Get-Command "npm" -ErrorAction SilentlyContinue)) {
    throw "npm not found on PATH. Install Node.js 22+ to run the frontend."
}
if (-not (Test-Path (Join-Path $FrontendDir "node_modules"))) {
    throw "frontend\node_modules is missing. Run 'npm --prefix frontend ci' first."
}

$env:PYTHONPATH = if ($env:PYTHONPATH) { "$BackendDir;$env:PYTHONPATH" } else { $BackendDir }
$env:PYTHONUNBUFFERED = "1"

Invoke-Checked -FilePath $PythonExe -Arguments @("-c", "import uvicorn, fastapi") -Label "Python backend dependency check"

try {
    Set-Location $RepoRoot

    if ($FullPipeline) {
        Write-Host "`n[Pipeline 1/4] Generating synthetic dataset (seed=42, 2000 accounts)..." -ForegroundColor Yellow
        Invoke-Checked -FilePath $PythonExe -Arguments @("-m", "kautilya.datagen.generator", "--seed", "42", "--accounts", "2000") -Label "Synthetic data generation"

        Write-Host "`n[Pipeline 2/4] Training synthetic research ML comparison models (deployed API defaults to logistic baseline)..." -ForegroundColor Yellow
        Invoke-Checked -FilePath $PythonExe -Arguments @((Join-Path $BackendDir "scripts\train_models.py")) -Label "Model training"

        Write-Host "`n[Pipeline 3/4] Running evaluation suite..." -ForegroundColor Yellow
        Set-Location $BackendDir
        Invoke-Checked -FilePath $PythonExe -Arguments @("-m", "evaluation.evaluate") -Label "Evaluation"
        Set-Location $RepoRoot

        Write-Host "`n[Pipeline 4/4] Generating sample PDF bank statements..." -ForegroundColor Yellow
        Invoke-Checked -FilePath $PythonExe -Arguments @((Join-Path $BackendDir "scripts\generate_sample_pdfs.py")) -Label "Sample PDF generation"
    }

    if ($FullPipeline -or $RunTests) {
        Write-Host "`n[Checks 1/2] Running backend pytest suite..." -ForegroundColor Yellow
        Invoke-Checked -FilePath $PythonExe -Arguments @("-m", "pytest", (Join-Path $BackendDir "tests"), "-q") -Label "Backend tests"

        Write-Host "`n[Checks 2/2] Running frontend Vitest suite..." -ForegroundColor Yellow
        Invoke-Checked -FilePath "npm" -Arguments @("--prefix", $FrontendDir, "test", "--", "--run") -Label "Frontend tests"
    }

    $LogDir = Join-Path $RepoRoot ".demo-logs"
    if ($FreshState) {
        $DemoStateDir = Join-Path $RepoRoot ".demo-state"
        if (Test-Path $DemoStateDir) {
            Remove-Item -Recurse -Force $DemoStateDir
        }
        New-Item -ItemType Directory -Force (Join-Path $DemoStateDir "certs") | Out-Null
        $env:KAUTILYA_AUTH_DIR = $DemoStateDir
        $env:KAUTILYA_CERT_DIR = Join-Path $DemoStateDir "certs"
        $env:KAUTILYA_STATE_DB = Join-Path $DemoStateDir "state.sqlite3"
        $env:KAUTILYA_FREEZE_DB = Join-Path $DemoStateDir "freeze.sqlite3"
        Write-Host "`n[State] Using clean isolated state directory: $DemoStateDir" -ForegroundColor DarkCyan
    }

    New-Item -ItemType Directory -Force $LogDir | Out-Null
    $StdOutLog = Join-Path $LogDir "backend.stdout.log"
    $StdErrLog = Join-Path $LogDir "backend.stderr.log"

    $BackendUrl = "http://127.0.0.1:$BackendPort"
    $FrontendUrl = "http://127.0.0.1:$FrontendPort"
    $HealthUrl = "$BackendUrl/health"

    Write-Host "`n[1/2] Starting authenticated FastAPI backend at $BackendUrl..." -ForegroundColor Green
    $BackendArgs = @("-m", "uvicorn", "kautilya.api.main:app", "--host", "127.0.0.1", "--port", "$BackendPort", "--no-access-log")
    $BackendProc = Start-Process -FilePath $PythonExe `
        -ArgumentList $BackendArgs `
        -WorkingDirectory $BackendDir `
        -NoNewWindow `
        -PassThru `
        -RedirectStandardOutput $StdOutLog `
        -RedirectStandardError $StdErrLog

    $Deadline = (Get-Date).AddSeconds(45)
    $Healthy = $false
    while ((Get-Date) -lt $Deadline) {
        if ($BackendProc.HasExited) {
            $ErrTail = if (Test-Path $StdErrLog) { (Get-Content $StdErrLog -Tail 30) -join "`n" } else { "No stderr output captured." }
            throw "Backend exited prematurely (code $($BackendProc.ExitCode)):`n$ErrTail"
        }
        try {
            $Resp = Invoke-RestMethod -Uri $HealthUrl -TimeoutSec 2 -ErrorAction Stop
            if ($Resp.status -eq "ok") {
                $Healthy = $true
                break
            }
        } catch {
            Start-Sleep -Milliseconds 400
        }
    }

    if (-not $Healthy) {
        throw "Backend did not respond with status=ok at $HealthUrl within 45 seconds. Check $StdErrLog."
    }

    Write-Host "[1/2] Backend healthy at $HealthUrl (logs: $LogDir)" -ForegroundColor Green
    Write-Host "[2/2] Starting React/Vite frontend at $FrontendUrl (Ctrl+C stops both)..." -ForegroundColor Green
    Write-Host "      Note: Legacy streamlit_fallback is retired; all approvals enforce Maker-Checker API auth." -ForegroundColor DarkGray

    $env:KAUTILYA_DEV_API = $BackendUrl
    $ViteArgs = @("run", "dev", "--", "--host", "127.0.0.1", "--port", "$FrontendPort", "--strictPort")
    if (-not $NoBrowser) {
        $ViteArgs += "--open"
    }

    Set-Location $FrontendDir
    & npm @ViteArgs
}
finally {
    if ($null -ne $BackendProc -and -not $BackendProc.HasExited) {
        Write-Host "`nStopping FastAPI backend (PID $($BackendProc.Id))..." -ForegroundColor Yellow
        Stop-Process -Id $BackendProc.Id -Force -ErrorAction SilentlyContinue
    }
    Set-Location $OrigLocation
}