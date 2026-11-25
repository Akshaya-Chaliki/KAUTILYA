#!/usr/bin/env bash
# ==============================================================================
# Kautilya — End-to-End Forensic Copilot Demo Execution Script (Linux/macOS)
# ==============================================================================
set -e

echo "=========================================================="
echo "         KAUTILYA — END-TO-END FORENSIC DEMO              "
echo "=========================================================="

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PYTHONPATH="$REPO_ROOT/backend:$PYTHONPATH"

cd "$REPO_ROOT"

# 1. Generate synthetic data (seed 42, 2000 accounts, realistic typologies & noise)
echo ""
echo "[1/6] Generating synthetic accounts and transactions (seed=42, 2000 accounts)..."
python -m kautilya.datagen.generator --seed 42 --accounts 2000

# 2. Train ML models (XGBoost, Isolation Forest, calibrated Logistic Regression)
echo ""
echo "[2/6] Training ML scoring models and calibrating blend weights..."
python backend/scripts/train_models.py

# 3. Evaluate models across multiple seeds with bootstrap confidence intervals
echo ""
echo "[3/6] Running cross-seed evaluation and generating metrics.json..."
cd backend && python -m evaluation.evaluate && cd "$REPO_ROOT"

# 4. Generate sample PDF statements
echo ""
echo "[4/6] Generating sample PDF bank statements..."
python backend/scripts/generate_sample_pdfs.py

# 5. Run full test suite (116 tests)
echo ""
echo "[5/6] Running full test suite (116 tests)..."
pytest backend/tests/ -v

# 6. Launch Streamlit Forensic Dashboard
echo ""
echo "[6/6] Launching Kautilya Forensic Dashboard..."
cd streamlit_fallback && streamlit run app.py
