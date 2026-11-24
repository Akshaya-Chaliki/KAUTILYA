"""Feedback store capturing confirmed and rejected alerts with feature snapshots.

Allows investigators to provide ground-truth feedback that feeds into the active learning
and model retraining pipeline.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
import numpy as np


@dataclass
class FeedbackEntry:
    """Reviewer decision on an alert or account."""

    feedback_id: str
    case_id: str
    account_id: str
    is_fraud: int  # 1 for confirmed mule/fraud, 0 for false positive
    investigator: str
    feature_snapshot: Dict[str, float]
    timestamp: str  # ISO-8601
    notes: Optional[str] = None


class FeedbackStore:
    """In-memory and file-backed store for active learning feedback."""

    def __init__(self) -> None:
        self.entries: List[FeedbackEntry] = []

    def record_feedback(
        self,
        case_id: str,
        account_id: str,
        is_fraud: int,
        feature_snapshot: Dict[str, float],
        investigator: str,
        notes: Optional[str] = None,
        timestamp: Optional[str] = None,
    ) -> FeedbackEntry:
        """Record reviewer validation decision."""
        fid = f"FB_{len(self.entries) + 1:05d}"
        ts = timestamp or datetime.now(timezone.utc).isoformat()
        entry = FeedbackEntry(
            feedback_id=fid,
            case_id=case_id,
            account_id=account_id,
            is_fraud=int(is_fraud),
            investigator=investigator,
            feature_snapshot=feature_snapshot,
            timestamp=ts,
            notes=notes,
        )
        self.entries.append(entry)
        return entry

    def get_feedback(
        self,
        case_id: Optional[str] = None,
        is_fraud: Optional[int] = None,
    ) -> List[FeedbackEntry]:
        """Query feedback entries."""
        res = self.entries
        if case_id is not None:
            res = [e for e in res if e.case_id == case_id]
        if is_fraud is not None:
            res = [e for e in res if e.is_fraud == is_fraud]
        return res

    def to_training_data(
        self, feature_order: Optional[List[str]] = None
    ) -> Tuple[np.ndarray, np.ndarray, List[str]]:
        """Convert feedback entries to NumPy arrays (X, y, feature_names) for retraining."""
        if not self.entries:
            return np.empty((0, 0)), np.empty(0, dtype=int), []

        keys = feature_order or sorted(list(self.entries[0].feature_snapshot.keys()))
        X_rows = []
        y_vals = []
        for e in self.entries:
            row = [float(e.feature_snapshot.get(k, 0.0)) for k in keys]
            X_rows.append(row)
            y_vals.append(e.is_fraud)

        return np.array(X_rows, dtype=float), np.array(y_vals, dtype=int), keys

    def clear(self) -> None:
        """Clear all entries."""
        self.entries.clear()


# Global feedback store singleton
feedback_store = FeedbackStore()
