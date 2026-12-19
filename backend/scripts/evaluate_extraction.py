"""R1. Compare accepted transactions with fixed, synthetic source rows."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))
from kautilya.ingestion.parsers import parse_statement_pdf, parse_transactions_csv
from kautilya.ingestion.validator import remove_duplicates

DATA = ROOT / "data/phase2/statements"


def compare(name, expected, scan=False):
    path = DATA / name
    result = (parse_statement_pdf(path, use_ocr=scan) if path.suffix == ".pdf"
              else parse_transactions_csv(path))
    unique = remove_duplicates(result.records)
    actual = Counter((t.txn_id, t.from_account, t.to_account, t.amount, t.timestamp, t.channel)
                     for t in unique)
    truth = Counter((a, b, c, int(v), ts, ch) for a, b, c, v, ts, ch in expected)
    matches = (actual & truth).total()
    extras = list((actual - truth).elements())
    return dict(file=name, sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                expected=len(expected), matched=matches, missing=list((truth-actual).elements()),
                extra=extras, duplicates=len(result.records)-len(unique),
                review_items=len(result.errors), accuracy=matches/(len(expected)+len(extras)))


def evaluate(scan=False):
    if scan:
        samples = {"scan.pdf": json.loads((DATA / "scan_truth.json").read_text())}
    else:
        samples = json.loads((DATA / "ground_truth.json").read_text())
        if len(samples) != 10:
            raise ValueError("Exactly ten statements required")
    runs = [compare(name, rows, scan) for name, rows in samples.items()]
    matched = sum(r["matched"] for r in runs)
    denominator = sum(r["expected"] + len(r["extra"]) for r in runs)
    return dict(files=runs, matched=matched, denominator=denominator,
                accuracy=matched/denominator, passed=all(r["accuracy"] >= .90 for r in runs))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--scan", action="store_true", help="Run the separate OCR check")
    scan = parser.parse_args().scan
    report = evaluate(scan)
    target = ROOT / "evaluation/phase2" / ("ocr.json" if scan else "extraction.json")
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    for r in report["files"]:
        print(r["file"], r["matched"], "/", r["expected"], "reviews", r["review_items"])
    print(f"Exact-match accuracy {report['accuracy']:.2%}")
    sys.exit(0 if report["passed"] else 1)
