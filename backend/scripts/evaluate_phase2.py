"""Evaluate the live scorer on independent synthetic networks. No fitting."""
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
from kautilya.config import classify_risk, get_risk_policy, round_risk_score
from kautilya.datagen.generator import generate_dataset
from kautilya.ingestion.validator import Transaction
from kautilya.pipeline import run_case
from kautilya.scoring.hybrid import VERSION, WEIGHTS
from kautilya.scoring.rules import ALL_RULES
from kautilya.scoring.ml_models import MODELS_DIR

SEEDS = (260019, 260020, 260021)


def evaluate(seed):
    accounts, rows, labels, _ = generate_dataset(seed=seed)
    prefix = f"test-{seed}-"
    transactions = [Transaction(txn_id=t, from_account=prefix+a, to_account=prefix+b,
                                amount=v, timestamp=d, channel=c) for t,a,b,v,d,c in rows]
    result = run_case(transactions, {prefix+a: role for a,role in accounts})
    if result["scoring_mode"] != "hybrid":
        raise RuntimeError("Benchmark requires all components")
    truth = {prefix+r["account_id"]: int(r["is_mule"]) for r in labels}
    counts = dict(tp=0, fp=0, tn=0, fn=0)
    baseline = counts.copy()
    for aid, score in result["scores"].items():
        rules = 100 * len(result["rule_flags"].get(aid, [])) / len(ALL_RULES)
        for values, prediction in ((counts, score), (baseline, rules)):
            positive = classify_risk(round_risk_score(prediction)) == "HIGH"
            label = ("tp" if truth[aid] else "fp") if positive else ("fn" if truth[aid] else "tn")
            values[label] += 1
    if not counts["tp"] + counts["fn"] or not counts["tn"] + counts["fp"]:
        raise RuntimeError("Both classes required")
    return dict(seed=seed, transactions=len(rows), scored=len(result["scores"]),
                inactive_labels=len(truth.keys()-result["scores"].keys()), rules_only=baseline, **counts)


def summarize(counts):
    """Compute pooled account metrics, with zero for undefined ratios."""
    tp, tn, fp, fn = (counts[key] for key in ("tp", "tn", "fp", "fn"))
    return dict(totals=counts,
                precision=tp / max(1, tp + fp),
                recall=tp / max(1, tp + fn),
                f1=2 * tp / max(1, 2 * tp + fp + fn),
                accuracy=(tp + tn) / max(1, tp + tn + fp + fn),
                false_positive_rate=fp / max(1, fp + tn))


def main():
    runs = [evaluate(s) for s in SEEDS]
    keys = ("tp", "tn", "fp", "fn")
    hybrid = summarize({k: sum(r[k] for r in runs) for k in keys})
    baseline = summarize({k: sum(r["rules_only"][k] for r in runs) for k in keys})
    passed = hybrid["precision"] >= .85 and hybrid["recall"] >= .80
    report = dict(version=VERSION, weights=WEIGHTS, policy=get_risk_policy(),
                  artifacts={p.name: hashlib.sha256(p.read_bytes()).hexdigest()
                             for p in sorted(MODELS_DIR.glob("*.joblib"))},
                  scope="Synthetic, medium noise, all active accounts, same generator family as training",
                  rules_only=dict(method="100 * fired rules / rule count, same HIGH threshold",
                                  **baseline),
                  runs=runs, passed=passed, **hybrid)
    out = ROOT / "evaluation/phase2/mule-metrics.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    print(report)
    return 0 if passed else 1


if __name__ == "__main__":
    sys.exit(main())
