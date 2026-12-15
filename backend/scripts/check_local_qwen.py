"""Run a fictional case through the local Kautilya drafter."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from kautilya.llm.base import NotConfigured, NumericViolation, OllamaDrafter


def main():
    case = dict(case_id="DEMO", victim_loss=500000, recoverable=499999,
                recovery_share="pending confirmation", top_collector="Z",
                flagged_count=2, freeze_count=0, additional_notes="Bank confirmation pending.")
    try:
        draft = OllamaDrafter().draft("case_summary", case, {"500000", "499999", "2", "0"})
    except (NotConfigured, NumericViolation) as exc:
        sys.exit(str(exc))
    print("Fictional case | AI draft for human review")
    print(draft)


if __name__ == "__main__":
    main()
