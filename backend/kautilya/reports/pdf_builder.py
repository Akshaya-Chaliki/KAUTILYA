from __future__ import annotations

import html
import io
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.pdfmetrics import registerFontFamily
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import (
    Image,
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from kautilya.reports.formatting import make_qr_png_bytes

FONTS_DIR = Path(__file__).resolve().parent / "fonts"
PAGE_WIDTH, PAGE_HEIGHT = A4
MARGIN_X = 18 * mm
CONTENT_WIDTH = PAGE_WIDTH - 2 * MARGIN_X

_FONTS_REGISTERED = False


def register_report_fonts() -> None:
    global _FONTS_REGISTERED
    if _FONTS_REGISTERED:
        return
    pdfmetrics.registerFont(TTFont("DejaVuSans", str(FONTS_DIR / "DejaVuSans.ttf")))
    pdfmetrics.registerFont(
        TTFont("DejaVuSans-Bold", str(FONTS_DIR / "DejaVuSans-Bold.ttf"))
    )
    pdfmetrics.registerFont(
        TTFont("DejaVuSansMono", str(FONTS_DIR / "DejaVuSansMono.ttf"))
    )
    pdfmetrics.registerFont(
        TTFont("DejaVuSansMono-Bold", str(FONTS_DIR / "DejaVuSansMono-Bold.ttf"))
    )
    registerFontFamily(
        "DejaVuSans",
        normal="DejaVuSans",
        bold="DejaVuSans-Bold",
        italic="DejaVuSans",
        boldItalic="DejaVuSans-Bold",
    )
    registerFontFamily(
        "DejaVuSansMono",
        normal="DejaVuSansMono",
        bold="DejaVuSansMono-Bold",
        italic="DejaVuSansMono",
        boldItalic="DejaVuSansMono-Bold",
    )
    _FONTS_REGISTERED = True


@dataclass
class PdfTableSpec:
    heading: str
    headers: List[str]
    rows: List[List[str]]
    col_widths_mm: List[float]
    mono_cols: Sequence[int] = field(default_factory=list)
    right_cols: Sequence[int] = field(default_factory=list)


@dataclass
class PdfReportPayload:
    title: str
    issuer_subtitle: str
    report_number: str
    case_id: str
    generated_at_ist: str
    prepared_by: str
    classification: str
    summary_pairs: List[Tuple[str, str]]
    narrative_paragraphs: List[str]
    tables: List[PdfTableSpec]
    legal_basis: str
    warnings: List[str]
    evidence_hash: str
    qr_payload: str
    is_draft: bool = True
    signed_by: Optional[str] = None
    signed_at_ist: Optional[str] = None
    signer_role: Optional[str] = None
    cert_fingerprint: Optional[str] = None


class _NumberedCanvas(canvas.Canvas):
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        self._report_meta: Dict[str, Any] = kwargs.pop("report_meta")
        super().__init__(*args, **kwargs)
        self._saved_page_states: List[Dict[str, Any]] = []

    def showPage(self) -> None:
        self._saved_page_states.append(dict(self.__dict__))
        self._startPage()

    def save(self) -> None:
        total_pages = len(self._saved_page_states)
        for state in self._saved_page_states:
            self.__dict__.update(state)
            self._draw_chrome(total_pages)
            super().showPage()
        super().save()

    def _fit_text(
        self, text: str, font_name: str, font_size: float, max_width: float
    ) -> str:
        if self.stringWidth(text, font_name, font_size) <= max_width:
            return text
        ellipsis = "..."
        trimmed = text
        while trimmed and self.stringWidth(trimmed + ellipsis, font_name, font_size) > max_width:
            trimmed = trimmed[:-1]
        return (trimmed.rstrip() + ellipsis) if trimmed else ellipsis

    def _draw_chrome(self, total_pages: int) -> None:
        page_num = self._pageNumber
        meta = self._report_meta

        self.saveState()

        if meta["is_draft"]:
            self.saveState()
            self.translate(PAGE_WIDTH / 2.0, PAGE_HEIGHT / 2.0)
            self.rotate(42)
            self.setFont("DejaVuSans-Bold", 44)
            self.setFillColor(colors.Color(0.84, 0.86, 0.90))
            if hasattr(self, "setFillAlpha"):
                self.setFillAlpha(0.32)
            self.drawCentredString(0, 0, "DRAFT - UNSIGNED")
            self.restoreState()

        top_y = PAGE_HEIGHT - 14 * mm
        badge_text = "SYNTHETIC DEMO DATA"
        self.setFont("DejaVuSans-Bold", 7.5)
        badge_w = self.stringWidth(badge_text, "DejaVuSans-Bold", 7.5) + 6 * mm
        self.setStrokeColor(colors.black)
        self.setLineWidth(0.6)
        self.rect(PAGE_WIDTH - MARGIN_X - badge_w, top_y - 1.5 * mm, badge_w, 5 * mm, stroke=1, fill=0)
        self.drawCentredString(
            PAGE_WIDTH - MARGIN_X - badge_w / 2.0,
            top_y,
            badge_text,
        )

        title_max_w = CONTENT_WIDTH - badge_w - 6 * mm
        self.setFont("DejaVuSans-Bold", 9.5)
        self.setFillColor(colors.black)
        safe_title = self._fit_text(meta["title"], "DejaVuSans-Bold", 9.5, title_max_w)
        self.drawString(MARGIN_X, top_y, safe_title)

        line2_y = top_y - 4.8 * mm
        status_label = "STATUS: DRAFT (UNSIGNED)" if meta["is_draft"] else "STATUS: APPROVED & SIGNED"
        self.setFont("DejaVuSans-Bold", 7.2)
        status_w = self.stringWidth(status_label, "DejaVuSans-Bold", 7.2)
        self.setFillColor(colors.HexColor("#1E293B"))
        self.drawRightString(PAGE_WIDTH - MARGIN_X, line2_y, status_label)

        self.setFont("DejaVuSans", 7.2)
        short_case = meta["case_id"][:14] + ("..." if len(meta["case_id"]) > 14 else "")
        line2_left = f"Report No: {meta['report_number']}   |   Case: {short_case}"
        line2_max_w = CONTENT_WIDTH - status_w - 6 * mm
        self.drawString(
            MARGIN_X,
            line2_y,
            self._fit_text(line2_left, "DejaVuSans", 7.2, line2_max_w),
        )

        rule_y = line2_y - 2.4 * mm
        self.setStrokeColor(colors.HexColor("#334155"))
        self.setLineWidth(0.6)
        self.line(MARGIN_X, rule_y, PAGE_WIDTH - MARGIN_X, rule_y)

        foot_rule_y = 17.5 * mm
        self.setStrokeColor(colors.HexColor("#94A3B8"))
        self.setLineWidth(0.5)
        self.line(MARGIN_X, foot_rule_y, PAGE_WIDTH - MARGIN_X, foot_rule_y)

        foot_y = 12.5 * mm
        page_label = f"Page {page_num} of {total_pages}"
        self.setFont("DejaVuSans-Bold", 8)
        page_w = self.stringWidth(page_label, "DejaVuSans-Bold", 8)
        self.setFillColor(colors.black)
        self.drawRightString(PAGE_WIDTH - MARGIN_X, foot_y, page_label)

        self.setFont("DejaVuSans", 7.0)
        self.setFillColor(colors.HexColor("#334155"))
        foot_left = f"SYNTHETIC DEMO DATA  |  KAUTILYA Offline Record  |  Generated: {meta['generated_at_ist']}"
        foot_max_w = CONTENT_WIDTH - page_w - 6 * mm
        self.drawString(
            MARGIN_X,
            foot_y,
            self._fit_text(foot_left, "DejaVuSans", 7.0, foot_max_w),
        )

        self.restoreState()


def _styles() -> Dict[str, ParagraphStyle]:
    base = getSampleStyleSheet()
    return {
        "h1": ParagraphStyle(
            "KHeading1",
            parent=base["Normal"],
            fontName="DejaVuSans-Bold",
            fontSize=12.5,
            leading=16,
            textColor=colors.black,
            spaceBefore=2,
            spaceAfter=4,
        ),
        "h2": ParagraphStyle(
            "KHeading2",
            parent=base["Normal"],
            fontName="DejaVuSans-Bold",
            fontSize=9.5,
            leading=13,
            textColor=colors.black,
            spaceBefore=6,
            spaceAfter=3,
        ),
        "body": ParagraphStyle(
            "KBody",
            parent=base["Normal"],
            fontName="DejaVuSans",
            fontSize=8.5,
            leading=12,
            textColor=colors.black,
        ),
        "small": ParagraphStyle(
            "KSmall",
            parent=base["Normal"],
            fontName="DejaVuSans",
            fontSize=7.8,
            leading=10.5,
            textColor=colors.HexColor("#1E293B"),
        ),
        "label": ParagraphStyle(
            "KLabel",
            parent=base["Normal"],
            fontName="DejaVuSans-Bold",
            fontSize=7.8,
            leading=10.5,
            textColor=colors.HexColor("#1E293B"),
        ),
        "th": ParagraphStyle(
            "KTableHeader",
            parent=base["Normal"],
            fontName="DejaVuSans-Bold",
            fontSize=7.8,
            leading=10,
            textColor=colors.black,
        ),
        "th_right": ParagraphStyle(
            "KTableHeaderRight",
            parent=base["Normal"],
            fontName="DejaVuSans-Bold",
            fontSize=7.8,
            leading=10,
            alignment=2,
            textColor=colors.black,
        ),
        "td": ParagraphStyle(
            "KTableCell",
            parent=base["Normal"],
            fontName="DejaVuSans",
            fontSize=7.8,
            leading=10.5,
            textColor=colors.black,
        ),
        "td_mono": ParagraphStyle(
            "KTableCellMono",
            parent=base["Normal"],
            fontName="DejaVuSansMono",
            fontSize=7.2,
            leading=9.8,
            textColor=colors.black,
            wordWrap="CJK",
        ),
        "td_right": ParagraphStyle(
            "KTableCellRight",
            parent=base["Normal"],
            fontName="DejaVuSansMono",
            fontSize=7.8,
            leading=10.5,
            alignment=2,
            textColor=colors.black,
            wordWrap="CJK",
        ),
    }


def _esc(text: Any) -> str:
    return html.escape("" if text is None else str(text))


def _normalize_widths(widths_mm: List[float]) -> List[float]:
    total = sum(widths_mm)
    if total <= 0:
        return [CONTENT_WIDTH]
    scale = CONTENT_WIDTH / total
    return [w * scale for w in widths_mm]


def render_pdf_bytes(payload: PdfReportPayload) -> bytes:
    register_report_fonts()
    st = _styles()
    buf = io.BytesIO()

    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=MARGIN_X,
        rightMargin=MARGIN_X,
        topMargin=25 * mm,
        bottomMargin=21 * mm,
        title=payload.title,
        author="KAUTILYA Cyber-Fraud Investigation Workbench",
    )

    story: List[Any] = []

    story.append(Paragraph(_esc(payload.issuer_subtitle), st["label"]))
    story.append(Paragraph(_esc(payload.title), st["h1"]))
    story.append(Spacer(1, 2 * mm))

    meta_rows = [
        [
            Paragraph("<b>Report Number</b>", st["label"]),
            Paragraph(_esc(payload.report_number), st["td_mono"]),
            Paragraph("<b>Case ID</b>", st["label"]),
            Paragraph(_esc(payload.case_id), st["td_mono"]),
        ],
        [
            Paragraph("<b>Generation Time (IST)</b>", st["label"]),
            Paragraph(_esc(payload.generated_at_ist), st["td"]),
            Paragraph("<b>Prepared By</b>", st["label"]),
            Paragraph(_esc(payload.prepared_by), st["td"]),
        ],
        [
            Paragraph("<b>Classification</b>", st["label"]),
            Paragraph(_esc(payload.classification), st["td"]),
            Paragraph("<b>Dataset Notice</b>", st["label"]),
            Paragraph("SYNTHETIC DEMO DATA", st["label"]),
        ],
    ]
    meta_table = Table(
        meta_rows,
        colWidths=_normalize_widths([32.0, 55.0, 32.0, 55.0]),
        splitByRow=1,
    )
    meta_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F1F5F9")),
                ("BACKGROUND", (2, 0), (2, -1), colors.HexColor("#F1F5F9")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#94A3B8")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(meta_table)
    story.append(Spacer(1, 4 * mm))

    if payload.summary_pairs or payload.narrative_paragraphs:
        story.append(Paragraph("Summary", st["h2"]))
        if payload.summary_pairs:
            sum_rows: List[List[Any]] = []
            pairs = list(payload.summary_pairs)
            for idx in range(0, len(pairs), 2):
                k1, v1 = pairs[idx]
                if idx + 1 < len(pairs):
                    k2, v2 = pairs[idx + 1]
                else:
                    k2, v2 = "", ""
                sum_rows.append(
                    [
                        Paragraph(f"<b>{_esc(k1)}</b>", st["label"]),
                        Paragraph(_esc(v1), st["td"]),
                        Paragraph(f"<b>{_esc(k2)}</b>" if k2 else "", st["label"]),
                        Paragraph(_esc(v2) if k2 else "", st["td"]),
                    ]
                )
            sum_table = Table(
                sum_rows,
                colWidths=_normalize_widths([34.0, 53.0, 34.0, 53.0]),
                splitByRow=1,
            )
            sum_table.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#F8FAFC")),
                        ("BACKGROUND", (2, 0), (2, -1), colors.HexColor("#F8FAFC")),
                        ("GRID", (0, 0), (-1, -1), 0.45, colors.HexColor("#CBD5E1")),
                        ("VALIGN", (0, 0), (-1, -1), "TOP"),
                        ("TOPPADDING", (0, 0), (-1, -1), 4),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                        ("LEFTPADDING", (0, 0), (-1, -1), 5),
                        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                    ]
                )
            )
            story.append(sum_table)
            story.append(Spacer(1, 2.5 * mm))

        for para in payload.narrative_paragraphs:
            story.append(Paragraph(_esc(para), st["body"]))
            story.append(Spacer(1, 1.5 * mm))

    for tbl_spec in payload.tables:
        story.append(Spacer(1, 2 * mm))
        story.append(Paragraph(_esc(tbl_spec.heading), st["h2"]))
        mono_set = set(tbl_spec.mono_cols)
        right_set = set(tbl_spec.right_cols)

        header_row = [
            Paragraph(_esc(h), st["th_right"] if c_idx in right_set else st["th"])
            for c_idx, h in enumerate(tbl_spec.headers)
        ]
        table_data: List[List[Any]] = [header_row]
        if not tbl_spec.rows:
            empty_cells = [Paragraph("No records", st["small"])] + [
                Paragraph("", st["small"]) for _ in range(len(tbl_spec.headers) - 1)
            ]
            table_data.append(empty_cells)
        else:
            for row in tbl_spec.rows:
                styled_row = []
                for c_idx, cell in enumerate(row):
                    if c_idx in right_set:
                        cell_style = st["td_right"]
                    elif c_idx in mono_set:
                        cell_style = st["td_mono"]
                    else:
                        cell_style = st["td"]
                    styled_row.append(Paragraph(_esc(cell), cell_style))
                table_data.append(styled_row)

        t = Table(
            table_data,
            colWidths=_normalize_widths(tbl_spec.col_widths_mm),
            repeatRows=1,
            splitByRow=1,
        )
        t_style = [
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E2E8F0")),
            ("GRID", (0, 0), (-1, -1), 0.45, colors.HexColor("#94A3B8")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ("LEFTPADDING", (0, 0), (-1, -1), 4),
            ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ]
        for r_idx in range(1, len(table_data)):
            t_style.append(("NOSPLIT", (0, r_idx), (-1, r_idx)))
            if r_idx % 2 == 0:
                t_style.append(("BACKGROUND", (0, r_idx), (-1, r_idx), colors.HexColor("#F8FAFC")))
        t.setStyle(TableStyle(t_style))
        story.append(t)

    if payload.legal_basis:
        story.append(Spacer(1, 3 * mm))
        story.append(Paragraph("Method &amp; Legal Basis", st["h2"]))
        story.append(Paragraph(_esc(payload.legal_basis), st["body"]))

    if payload.warnings:
        story.append(Spacer(1, 2.5 * mm))
        story.append(Paragraph("Warnings &amp; Review Notes", st["h2"]))
        for w in payload.warnings:
            story.append(Paragraph(f"• {_esc(w)}", st["body"]))

    qr_png = make_qr_png_bytes(payload.qr_payload, box_size=10)
    qr_img = Image(io.BytesIO(qr_png), width=26 * mm, height=26 * mm)

    sig_status = (
        "DRAFT — UNSIGNED (Requires Supervisor Approval &amp; Cryptographic Signature)"
        if payload.is_draft
        else f"APPROVED &amp; DIGITALLY SIGNED BY { _esc(payload.signed_by or payload.prepared_by) }"
    )
    sig_meta_line = (
        f"Supervisor Role: {_esc(payload.signer_role or 'supervisor')}  |  "
        f"Signed At: {_esc(payload.signed_at_ist or 'Pending')}  |  "
        f"Cert SHA-256: {_esc(payload.cert_fingerprint or 'Pending')}"
        if not payload.is_draft
        else "Signature Slot: Unexecuted draft. Supervisor must review and execute pyHanko PKCS#7 signature prior to official dispatch."
    )

    verify_rows = [
        [
            qr_img,
            [
                Paragraph("<b>Verification &amp; Evidence Seal</b>", st["h2"]),
                Paragraph(f"<b>Evidence Hash (SHA-256):</b> {_esc(payload.evidence_hash)}", st["td_mono"]),
                Spacer(1, 1.5 * mm),
                Paragraph(f"<b>QR Payload:</b> {_esc(payload.qr_payload)}", st["td_mono"]),
                Spacer(1, 2 * mm),
                Paragraph("<b>Authorization &amp; Cryptographic Signature Block</b>", st["label"]),
                Paragraph(sig_status, st["body"]),
                Paragraph(sig_meta_line, st["small"]),
            ],
        ]
    ]
    verify_table = Table(
        verify_rows,
        colWidths=_normalize_widths([31.0, 143.0]),
    )
    verify_table.setStyle(
        TableStyle(
            [
                ("BOX", (0, 0), (-1, -1), 0.75, colors.black),
                ("INNERGRID", (0, 0), (-1, -1), 0.45, colors.HexColor("#94A3B8")),
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F8FAFC")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )

    signature_context_block = KeepTogether(
        [
            Spacer(1, 4 * mm),
            Paragraph("Verification Seal &amp; Official Signature Block", st["h2"]),
            verify_table,
        ]
    )
    story.append(signature_context_block)

    chrome_meta = {
        "title": payload.title,
        "issuer_subtitle": payload.issuer_subtitle,
        "report_number": payload.report_number,
        "case_id": payload.case_id,
        "generated_at_ist": payload.generated_at_ist,
        "classification": payload.classification,
        "is_draft": payload.is_draft,
    }

    doc.build(
        story,
        canvasmaker=lambda *args, **kwargs: _NumberedCanvas(
            *args, report_meta=chrome_meta, **kwargs
        ),
    )
    return buf.getvalue()
