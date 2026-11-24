"""Generate synthetic PDF bank statements for testing tabular extraction.

Generates:
1. data/sample/statement_demo.pdf: Clean statement with the 14 demo case transactions.
2. data/sample/statement_noisy.pdf: Statement with transactions plus malformed rows for error testing.
"""

from __future__ import annotations

import csv
import sys
from pathlib import Path

# Add backend directory to path
backend_dir = Path(__file__).resolve().parent.parent
if str(backend_dir) not in sys.path:
    sys.path.insert(0, str(backend_dir))

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
from reportlab.lib.styles import getSampleStyleSheet

from kautilya.config import DATA_DIR, SAMPLE_DIR


def create_statement_pdf(
    output_path: Path,
    title: str,
    table_data: list[list[str]],
) -> Path:
    """Generate a formatted bank statement PDF with grid lines."""
    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    doc = SimpleDocTemplate(
        str(output_path),
        pagesize=letter,
        rightMargin=36,
        leftMargin=36,
        topMargin=36,
        bottomMargin=36,
    )
    styles = getSampleStyleSheet()
    elements = []

    # Title header
    elements.append(Paragraph(f"<b>{title}</b>", styles["Heading2"]))
    elements.append(Paragraph("Account Statement & Transaction Activity Log", styles["Normal"]))
    elements.append(Spacer(1, 14))

    # Table
    t = Table(table_data, repeatRows=1)
    t.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.whitesmoke),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, 0), 6),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 1), (-1, -1), 4),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#94a3b8")),
            ]
        )
    )
    elements.append(t)
    doc.build(elements)
    return output_path


def generate_sample_pdfs():
    """Read demo transactions CSV and build demo & noisy statement PDFs."""
    csv_path = SAMPLE_DIR / "transactions.csv"
    if not csv_path.exists():
        raise FileNotFoundError(f"Source transactions not found at {csv_path}")

    with open(csv_path, "r", encoding="utf-8") as f:
        reader = csv.reader(f)
        header = next(reader)
        demo_rows = [header] + list(reader)

    # 1. Clean demo statement
    demo_pdf_path = SAMPLE_DIR / "statement_demo.pdf"
    create_statement_pdf(
        demo_pdf_path,
        "NATIONAL COOPERATIVE BANK — OFFICIAL ACCOUNT STATEMENT",
        demo_rows,
    )
    print(f"Generated clean demo PDF: {demo_pdf_path}")

    # 2. Noisy statement with intentional errors
    noisy_rows = [list(r) for r in demo_rows[:6]]
    # Add malformed rows
    noisy_rows.append(["TX_ERR_1", "V1", "A1", "INVALID_AMT", "2024-01-01T10:05:00", "UPI"])
    noisy_rows.append(["", "V2", "A2", "500000", "2024-01-01T10:10:00", "UPI"])
    noisy_rows.extend(demo_rows[6:])

    noisy_pdf_path = SAMPLE_DIR / "statement_noisy.pdf"
    create_statement_pdf(
        noisy_pdf_path,
        "STATE FORENSIC BANK STATEMENT — AUDIT LOG WITH ROW ERRORS",
        noisy_rows,
    )
    print(f"Generated noisy demo PDF: {noisy_pdf_path}")


if __name__ == "__main__":
    generate_sample_pdfs()
