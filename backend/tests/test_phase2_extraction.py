"""R1 acceptance checks over fixed statement files and the live upload route."""
import base64
from scripts.evaluate_extraction import DATA, evaluate
from tests.auth_helpers import create_and_login_client


def test_ten_digital_statements():
    report = evaluate()
    assert report["passed"] and report["matched"] == 150
    rows = {r["file"]: r for r in report["files"]}
    assert rows["duplicates.csv"]["duplicates"] == 1
    assert rows["invalid.csv"]["review_items"] == rows["noisy.pdf"]["review_items"] == 1
    assert rows["multipage.pdf"]["matched"] == 60


def test_upload_tracks_three_exit_channels():
    client = create_and_login_client("investigator")
    for body in [
        {"statement_pdf_base64": base64.b64encode((DATA / "exits.pdf").read_bytes()).decode()},
        {"transactions_csv_text": (DATA / "layered.csv").read_text()},
    ]:
        response = client.post("/cases/upload", json={**body, "case_name": "Synthetic exits",
                                                       "auto_generate_accounts": True})
        assert response.status_code == 200, response.text[:200]
        case_id = response.json()["case_id"]
        graph = client.get(f"/cases/{case_id}/graph").json()
        assert len(graph["edges"]) == 10
        assert {tuple(p) for p in graph["victim_offramp_paths"]} == {
            ("V", "A", "B", target) for target in ("OFF_ATM", "OFF_CRYPTO", "OFF_SHOP")
        }
        assert {"ATM", "MERCHANT", "CRYPTO"} <= {e["data"]["channel"] for e in graph["edges"]}


def test_scan_requires_review_without_ocr():
    from kautilya.ingestion.parsers import parse_statement_pdf
    parsed = parse_statement_pdf(DATA / "scan.pdf")
    assert not parsed.records
    assert any("enable OCR" in error.message for error in parsed.errors)


def test_conflicting_references_require_review():
    client = create_and_login_client("investigator")
    row = "D1,V,A,1000,2026-12-01T10:00:00,UPI"
    ledger = "\n".join(["txn_id,from_account,to_account,amount,timestamp,channel",
                         row, row.replace("1000", "2000")])
    response = client.post("/cases/upload", json={"transactions_csv_text": ledger})
    assert response.status_code == 422
    assert "Conflicting rows" in response.json()["detail"]


def test_unreadable_scan_requires_rescan(monkeypatch):
    from kautilya.ingestion import parsers
    monkeypatch.setattr(parsers, "_scan_rows", lambda image: [])
    result = parsers.parse_statement_pdf(DATA / "scan.pdf", use_ocr=True)
    assert not result.records
    assert any("Rescan upright" in e.message for e in result.errors)


def test_oversize_scan_skips_rendering(tmp_path, monkeypatch):
    import pdfplumber
    from reportlab.pdfgen.canvas import Canvas
    from kautilya.ingestion.parsers import parse_statement_pdf
    path = tmp_path / "large.pdf"
    canvas = Canvas(str(path), pagesize=(3000, 3000))
    canvas.showPage()
    canvas.save()
    def unexpected_render(*args, **kwargs):
        raise AssertionError("Oversized page should never be rendered")
    monkeypatch.setattr(pdfplumber.page.Page, "to_image", unexpected_render)
    result = parse_statement_pdf(path, use_ocr=True)
    assert not result.records
    assert any("OCR size limit" in e.message for e in result.errors)


def test_missing_ocr_amount_cannot_shift_balance_into_transfer(monkeypatch):
    """Exercise the PDF parser with simulated OCR cells, including a numeric balance."""
    from kautilya.ingestion import parsers

    rows = [
        ["txn_id", "from_account", "to_account", "timestamp", "channel", "amount", "balance"],
        # OCR missed the amount. A positional parser could silently accept 90000.
        ["BAD1", "V", "A", "2026-12-01T10:00:00", "UPI", "90000"],
        ["GOOD2", "A", "B", "2026-12-01T10:05:00", "UPI", "2500", "87500"],
    ]
    monkeypatch.setattr(parsers, "_scan_rows", lambda image: rows)
    result = parsers.parse_statement_pdf(DATA / "scan.pdf", use_ocr=True)

    assert [(t.txn_id, t.from_account, t.to_account, t.amount) for t in result.records] == [
        ("GOOD2", "A", "B", 2500)
    ]
    flagged = [e for e in result.errors if "Unaligned OCR cells" in e.message]
    assert len(flagged) == 1
    assert flagged[0].line_number == 2
    assert flagged[0].raw_data == {"page": 1}
    assert "manual review" in flagged[0].message
