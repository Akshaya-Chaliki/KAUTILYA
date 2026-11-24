"""Evaluation wrapper."""

import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from kautilya.evaluation.evaluate import compute_binary_metrics, evaluate_all

if __name__ == "__main__":
    evaluate_all()
