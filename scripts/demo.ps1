# ==============================================================================
# Kautilya — End-to-End Forensic Copilot Demo Execution Script (Windows PowerShell)
# ==============================================================================
$ErrorActionPreference = "Stop"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "         KAUTILYA — END-TO-END FORENSIC DEMO              " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = Split-Path -Parent $ScriptDir
$env:PYTHONPATH = "$RepoRoot\backend;$env:PYTHONPATH"

Set-Location $RepoRoot

# 1. Generate synthetic data (seed 42, 2000 accounts, realistic typologies & noise)
Write-Host "`n[1/6] Generating synthetic accounts and transactions (seed=42, 2000 accounts)..." -ForegroundColor Yellow
python -m kautilya.datagen.generator --seed 42 --accounts 2000

# 2. Train ML models (XGBoost, Isolation Forest, calibrated Logistic Regression)
Write-Host "`n[2/6] Training ML scoring models and calibrating blend weights..." -ForegroundColor Yellow
python "$RepoRoot\backend\scripts\train_models.py"

# 3. Evaluate models across multiple seeds with bootstrap confidence intervals
Write-Host "`n[3/6] Running cross-seed evaluation and generating metrics.json..." -ForegroundColor Yellow
Set-Location "$RepoRoot\backend"
python -m evaluation.evaluate
Set-Location $RepoRoot

# 4. Generate sample PDF statements
Write-Host "`n[4/6] Generating sample PDF bank statements..." -ForegroundColor Yellow
python "$RepoRoot\backend\scripts\generate_sample_pdfs.py"

# 5. Run full test suite
Write-Host "`n[5/6] Running full test suite..." -ForegroundColor Yellow
python -m pytest "$RepoRoot\backend\tests" -v

# 6. Launch Streamlit Forensic Dashboard
Write-Host "`n[6/6] Launching Kautilya Forensic Dashboard..." -ForegroundColor Green
Set-Location "$RepoRoot\streamlit_fallback"
streamlit run app.py
