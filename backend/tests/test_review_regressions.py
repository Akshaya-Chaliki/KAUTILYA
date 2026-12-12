from math import exp

import pytest

from kautilya.features.behaviour import compute_account_features
from kautilya.ingestion.extractor import extract_from_complaint
from kautilya.ingestion.parsers import exact_rupees
from kautilya.ingestion.validator import Transaction
from kautilya.recovery.attribution import attribute_victim_funds
from kautilya.recovery.balances import recovery_summary
from kautilya.scoring.logistic_core import logistic_risk


def txn(key, source, target, amount, minute=0):
    return Transaction(txn_id=key, from_account=source, to_account=target,
                       amount=amount, timestamp=f"2026-01-01T10:{minute:02}:00", channel="UPI")


def test_labels_never_change_features_or_score():
    ledger = [txn("1", "V", "A", 100), txn("2", "A", "B", 90, 1)]
    unknown = compute_account_features("A", ledger, {"A": "unknown"})
    for label in ("mule", "company", "victim", "control"):
        actual = compute_account_features("A", ledger, {"A": label})
        assert actual == unknown
        assert logistic_risk(actual) == logistic_risk(unknown)


def test_novelty_requires_previous_observation_not_future_data():
    ledger = [txn("2", "V", "A", 100, 2)]
    assert compute_account_features("A", ledger, {}).new_counterparty == 0
    assert compute_account_features("A", ledger, {}, [txn("1", "V", "B", 10)]).new_counterparty == 1
    assert compute_account_features("A", ledger, {}, [txn("3", "V", "B", 10, 3)]).new_counterparty == 0


@pytest.mark.parametrize("method", ["traced", "loss_pro_rata"])
def test_unrelated_money_cannot_inflate_refunds(method):
    ledger = [txn("1", "V", "A", 100), txn("2", "B", "C", 1000, 1)]
    result = attribute_victim_funds(ledger, {"V"}, set(), method)
    assert result.victims[0].proposed_share == 100
    assert result.unattributed_amount == 1000
    assert result.victims[0].proposed_share + result.unattributed_amount == result.total_held
    recovery = recovery_summary(ledger, {"V"}, set())
    assert recovery.total_recoverable == 100
    assert recovery.recovery_share == 1
    assert recovery.attributed_balances == {"A": 100}


def test_returned_money_is_not_counted_as_fresh_loss():
    ledger = [txn("1", "V", "A", 100), txn("2", "A", "V", 100, 1), txn("3", "V", "B", 100, 2)]
    result = attribute_victim_funds(ledger, {"V"}, set())
    assert result.total_victim_loss == 100
    assert result.victims[0].proposed_share == 100


def test_missing_narrative_fields_are_not_fabricated():
    result = extract_from_complaint("I sent Rs.100 from my account V1 to account A1.")
    assert result.transactions
    item = result.transactions[0]
    assert item.timestamp is None and item.channel is None
    assert item.flagged_for_human
    assert {"timestamp", "channel"} <= set(item.unclear_fields)


def test_fractional_currency_never_silently_truncates():
    assert exact_rupees("1,000.00") == 1000
    with pytest.raises(ValueError):
        exact_rupees("100.99")


def test_explanation_reconstructs_deployed_score():
    from kautilya.api.main import _compute_shap_for_case
    from kautilya.config import LOGISTIC_BIAS
    ledger = [txn("1", "V", "A", 100), txn("2", "A", "B", 90, 1)]
    feature = compute_account_features("A", ledger, {})
    reasons = _compute_shap_for_case(ledger, {}, {"A": feature})["A"]
    score = 100 / (1 + exp(-(LOGISTIC_BIAS + sum(r.shap_value for r in reasons))))
    assert score == pytest.approx(logistic_risk(feature), abs=.002)
    assert all(r.method == "logistic_weighted_term" for r in reasons)


def test_legacy_approval_cannot_bypass_maker_checker():
    from tests.auth_helpers import create_and_login_client
    client = create_and_login_client(role="supervisor")
    case_id = client.post("/cases/demo/load").json()["case_id"]
    assert client.post("/freeze/approve", json={"case_id": case_id, "account_id": "A1", "investigator": "spoof"}).status_code == 410
    assert client.post(f"/cases/{case_id}/freeze/approve-all", json={}).status_code == 410


def test_original_upload_evidence_survives_and_detects_tampering():
    from kautilya.ingestion.evidence import archive_sources, list_sources, read_source
    from kautilya.db.sqlite_store import _connect, ensure_schema
    content = b"original complaint bytes\r\n"
    archive_sources("case", {"complaint.txt": content})
    assert read_source("case", "complaint.txt") == content
    assert list_sources("case")[0]["size_bytes"] == len(content)
    with _connect(ensure_schema()) as conn:
        conn.execute("UPDATE source_documents SET content=? WHERE case_id=?", (b"tampered", "case"))
    with pytest.raises(ValueError):
        read_source("case", "complaint.txt")
