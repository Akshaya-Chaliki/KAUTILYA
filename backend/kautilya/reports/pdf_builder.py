from __future__ import annotations

import html
import io
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Tuple

from reportlab.graphics.shapes import (
    Circle,
    Drawing,
    Line,
    PolyLine,
    Polygon,
    Rect,
    String,
)
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.pdfmetrics import registerFontFamily
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
from reportlab.platypus import (
    HRFlowable,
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
MARGIN_X = 16 * mm
CONTENT_WIDTH = PAGE_WIDTH - 2 * MARGIN_X

# Authoritative Government / Forensic Palette
NAVY_DARK = colors.HexColor("#0F172A")
NAVY_MID = colors.HexColor("#1E293B")
ACCENT_VIOLET = colors.HexColor("#4F46E5")
SLATE_MUTED = colors.HexColor("#475569")
RULE_COLOR = colors.HexColor("#94A3B8")
RULE_LIGHT = colors.HexColor("#CBD5E1")
TINT_BG = colors.HexColor("#F8FAFC")
TINT_HEADER = colors.HexColor("#F1F5F9")
TINT_VIOLET = colors.HexColor("#EEF2FF")
CRIMSON = colors.HexColor("#B91C1C")
CRIMSON_TINT = colors.HexColor("#FEF2F2")
VERIFIED_GREEN = colors.HexColor("#166534")
VERIFIED_TINT = colors.HexColor("#F0FDF4")

_FONTS_REGISTERED = False


def register_report_fonts() -> None:
    """Register bundled offline DejaVu fonts once per process."""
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
    """Custom canvas adding running official header/footer chrome and draft watermark."""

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
        while (
            trimmed
            and self.stringWidth(trimmed + ellipsis, font_name, font_size) > max_width
        ):
            trimmed = trimmed[:-1]
        return (trimmed.rstrip() + ellipsis) if trimmed else ellipsis

    def _draw_chrome(self, total_pages: int) -> None:
        page_num = self._pageNumber
        meta = self._report_meta

        self.saveState()

        # Subtle diagonal DRAFT watermark only when unsigned
        if meta["is_draft"]:
            self.saveState()
            self.translate(PAGE_WIDTH / 2.0, PAGE_HEIGHT / 2.0)
            self.rotate(38)
            self.setFont("DejaVuSans-Bold", 42)
            self.setFillColor(colors.Color(0.84, 0.86, 0.91))
            if hasattr(self, "setFillAlpha"):
                self.setFillAlpha(0.24)
            self.drawCentredString(0, 0, "DRAFT - UNSIGNED")
            self.restoreState()

        # Top Running Bar (subtle on page 1 so letterhead shines, full on pages 2+)
        top_y = PAGE_HEIGHT - 11.5 * mm
        badge_text = "SYNTHETIC DEMO DATA"
        self.setFont("DejaVuSans-Bold", 6.8)
        badge_w = self.stringWidth(badge_text, "DejaVuSans-Bold", 6.8) + 4.5 * mm
        self.setStrokeColor(SLATE_MUTED)
        self.setLineWidth(0.5)
        self.rect(
            PAGE_WIDTH - MARGIN_X - badge_w,
            top_y - 1.3 * mm,
            badge_w,
            4.2 * mm,
            stroke=1,
            fill=0,
        )
        self.setFillColor(SLATE_MUTED)
        self.drawCentredString(
            PAGE_WIDTH - MARGIN_X - badge_w / 2.0,
            top_y,
            badge_text,
        )

        status_label = (
            "STATUS: DRAFT (UNSIGNED)"
            if meta["is_draft"]
            else "STATUS: APPROVED & DIGITALLY SIGNED"
        )
        self.setFont("DejaVuSans-Bold", 6.8)
        self.setFillColor(CRIMSON if meta["is_draft"] else VERIFIED_GREEN)
        self.drawString(MARGIN_X, top_y, status_label)

        if page_num > 1:
            short_case = meta["case_id"][:14] + (
                "..." if len(meta["case_id"]) > 14 else ""
            )
            mid_label = f"{meta['title']}  |  Ref: {meta['report_number']}  |  Case: {short_case}"
            self.setFont("DejaVuSans", 6.8)
            self.setFillColor(NAVY_MID)
            self.drawCentredString(
                PAGE_WIDTH / 2.0,
                top_y - 4.2 * mm,
                self._fit_text(mid_label, "DejaVuSans", 6.8, CONTENT_WIDTH),
            )
            self.setStrokeColor(RULE_LIGHT)
            self.setLineWidth(0.5)
            self.line(MARGIN_X, top_y - 6 * mm, PAGE_WIDTH - MARGIN_X, top_y - 6 * mm)

        # Bottom Running Footer
        foot_rule_y = 15.5 * mm
        self.setStrokeColor(NAVY_DARK)
        self.setLineWidth(0.6)
        self.line(MARGIN_X, foot_rule_y, PAGE_WIDTH - MARGIN_X, foot_rule_y)

        foot_y = 10.8 * mm
        page_label = f"Page {page_num} of {total_pages}"
        self.setFont("DejaVuSans-Bold", 7.5)
        page_w = self.stringWidth(page_label, "DejaVuSans-Bold", 7.5)
        self.setFillColor(NAVY_DARK)
        self.drawRightString(PAGE_WIDTH - MARGIN_X, foot_y, page_label)

        self.setFont("DejaVuSans", 6.8)
        self.setFillColor(SLATE_MUTED)
        foot_left = (
            f"OFFICIAL CYBER CRIME CELL RECORD  |  SYNTHETIC DEMO DATA  |  "
            f"Ref: {meta['report_number']}  |  Logged: {meta['generated_at_ist']}"
        )
        foot_max_w = CONTENT_WIDTH - page_w - 6 * mm
        self.drawString(
            MARGIN_X,
            foot_y,
            self._fit_text(foot_left, "DejaVuSans", 6.8, foot_max_w),
        )

        self.restoreState()


def _styles() -> Dict[str, ParagraphStyle]:
    base = getSampleStyleSheet()
    return {
        "masthead_top": ParagraphStyle(
            "KMastheadTop",
            parent=base["Normal"],
            fontName="DejaVuSans-Bold",
            fontSize=8.0,
            leading=10.5,
            alignment=1,
            textColor=SLATE_MUTED,
        ),
        "masthead_title": ParagraphStyle(
            "KMastheadTitle",
            parent=base["Normal"],
            fontName="DejaVuSans-Bold",
            fontSize=12.5,
            leading=15.5,
            alignment=1,
            textColor=NAVY_DARK,
        ),
        "masthead_sub": ParagraphStyle(
            "KMastheadSub",
            parent=base["Normal"],
            fontName="DejaVuSans",
            fontSize=7.8,
            leading=10.5,
            alignment=1,
            textColor=NAVY_MID,
        ),
        "h1": ParagraphStyle(
            "KHeading1",
            parent=base["Normal"],
            fontName="DejaVuSans-Bold",
            fontSize=11.0,
            leading=14.5,
            textColor=NAVY_DARK,
            spaceBefore=2,
            spaceAfter=3,
        ),
        "h2": ParagraphStyle(
            "KHeading2",
            parent=base["Normal"],
            fontName="DejaVuSans-Bold",
            fontSize=9.0,
            leading=12.5,
            textColor=NAVY_DARK,
            spaceBefore=5,
            spaceAfter=2.5,
        ),
        "subject": ParagraphStyle(
            "KSubject",
            parent=base["Normal"],
            fontName="DejaVuSans-Bold",
            fontSize=8.6,
            leading=12.0,
            textColor=NAVY_DARK,
        ),
        "body": ParagraphStyle(
            "KBody",
            parent=base["Normal"],
            fontName="DejaVuSans",
            fontSize=8.3,
            leading=12.0,
            textColor=NAVY_DARK,
        ),
        "small": ParagraphStyle(
            "KSmall",
            parent=base["Normal"],
            fontName="DejaVuSans",
            fontSize=7.4,
            leading=10.0,
            textColor=SLATE_MUTED,
        ),
        "label": ParagraphStyle(
            "KLabel",
            parent=base["Normal"],
            fontName="DejaVuSans-Bold",
            fontSize=7.6,
            leading=10.2,
            textColor=NAVY_MID,
        ),
        "th": ParagraphStyle(
            "KTableHeader",
            parent=base["Normal"],
            fontName="DejaVuSans-Bold",
            fontSize=7.6,
            leading=9.8,
            textColor=colors.white,
        ),
        "th_right": ParagraphStyle(
            "KTableHeaderRight",
            parent=base["Normal"],
            fontName="DejaVuSans-Bold",
            fontSize=7.6,
            leading=9.8,
            alignment=2,
            textColor=colors.white,
        ),
        "td": ParagraphStyle(
            "KTableCell",
            parent=base["Normal"],
            fontName="DejaVuSans",
            fontSize=7.7,
            leading=10.4,
            textColor=NAVY_DARK,
        ),
        "td_mono": ParagraphStyle(
            "KTableCellMono",
            parent=base["Normal"],
            fontName="DejaVuSansMono",
            fontSize=7.0,
            leading=9.6,
            textColor=NAVY_DARK,
            wordWrap="CJK",
        ),
        "td_right": ParagraphStyle(
            "KTableCellRight",
            parent=base["Normal"],
            fontName="DejaVuSansMono",
            fontSize=7.6,
            leading=10.4,
            alignment=2,
            textColor=NAVY_DARK,
            wordWrap="CJK",
        ),
    }


def _esc(text: Any) -> str:
    """Escape HTML while preserving the bundled DejaVuSans rupee glyph (₹)."""
    raw = "" if text is None else str(text)
    return html.escape(raw)


def _normalize_widths(widths_mm: List[float]) -> List[float]:
    total = sum(widths_mm)
    if total <= 0:
        return [CONTENT_WIDTH]
    scale = CONTENT_WIDTH / total
    return [w * scale for w in widths_mm]


def _build_emblem_drawing(size_pt: float = 38.0) -> Drawing:
    """Offline vector crest emblem for the official Cyber Crime Cell letterhead."""
    d = Drawing(size_pt, size_pt)
    cx = size_pt / 2.0
    cy = size_pt / 2.0
    r_outer = size_pt * 0.46
    r_inner = size_pt * 0.36

    d.add(
        Circle(
            cx,
            cy,
            r_outer,
            fillColor=TINT_HEADER,
            strokeColor=NAVY_DARK,
            strokeWidth=1.2,
        )
    )
    d.add(
        Circle(
            cx,
            cy,
            r_inner,
            fillColor=colors.white,
            strokeColor=ACCENT_VIOLET,
            strokeWidth=0.7,
        )
    )
    # Stylized geometric shield inside crest
    shield_pts = [
        cx,
        cy + r_inner * 0.65,
        cx + r_inner * 0.52,
        cy + r_inner * 0.35,
        cx + r_inner * 0.42,
        cy - r_inner * 0.25,
        cx,
        cy - r_inner * 0.65,
        cx - r_inner * 0.42,
        cy - r_inner * 0.25,
        cx - r_inner * 0.52,
        cy + r_inner * 0.35,
    ]
    d.add(
        Polygon(
            shield_pts,
            fillColor=NAVY_DARK,
            strokeColor=NAVY_DARK,
            strokeWidth=0.5,
        )
    )
    d.add(
        String(
            cx,
            cy - 2.6,
            "K",
            fontName="DejaVuSans-Bold",
            fontSize=9.5,
            fillColor=colors.white,
            textAnchor="middle",
        )
    )
    return d


def _build_flow_proof_drawing(bank_name: str, acct_count: str, amount_label: str) -> Drawing:
    """
    Pure-vector traced money-flow diagram embedded inside official Freeze Request Letters
    so bank nodal officers can verify victim-to-account linkage in 10 seconds.
    """
    w = CONTENT_WIDTH
    h = 58.0
    d = Drawing(w, h)

    # Subtle outer frame
    d.add(
        Rect(
            0,
            0,
            w,
            h,
            rx=4,
            ry=4,
            fillColor=TINT_BG,
            strokeColor=RULE_LIGHT,
            strokeWidth=0.6,
        )
    )

    # Box geometry across CONTENT_WIDTH (~493 pt)
    pad = 8.0
    gap = 18.0
    box_h = 38.0
    box_y = 10.0
    box_w = (w - 2 * pad - 3 * gap) / 4.0

    safe_bank = (bank_name[:20] + "...") if len(bank_name) > 22 else bank_name
    stages = [
        ("1. VICTIM ORIGIN", "FIR Complaints", "Verified debit trail", colors.white, RULE_COLOR, NAVY_DARK),
        ("2. LAYERING HOPS", "Mules & Shells", "Rapid pass-through", colors.white, RULE_COLOR, NAVY_DARK),
        ("3. FREEZE TARGET", safe_bank, f"{acct_count} acct(s) | {amount_label}", TINT_VIOLET, ACCENT_VIOLET, ACCENT_VIOLET),
        ("4. EXIT RISK", "Crypto Off-Ramp", "Urgent lien needed", CRIMSON_TINT, CRIMSON, CRIMSON),
    ]

    for idx, (top_lbl, mid_lbl, bot_lbl, bg, border_c, title_c) in enumerate(stages):
        x = pad + idx * (box_w + gap)
        d.add(
            Rect(
                x,
                box_y,
                box_w,
                box_h,
                rx=3,
                ry=3,
                fillColor=bg,
                strokeColor=border_c,
                strokeWidth=1.1 if idx == 2 else 0.7,
            )
        )
        cx = x + box_w / 2.0
        d.add(
            String(
                cx,
                box_y + box_h - 11.0,
                top_lbl,
                fontName="DejaVuSans-Bold",
                fontSize=6.2,
                fillColor=title_c,
                textAnchor="middle",
            )
        )
        d.add(
            String(
                cx,
                box_y + box_h - 21.5,
                mid_lbl,
                fontName="DejaVuSans-Bold",
                fontSize=7.2,
                fillColor=NAVY_DARK,
                textAnchor="middle",
            )
        )
        d.add(
            String(
                cx,
                box_y + 6.5,
                bot_lbl,
                fontName="DejaVuSans",
                fontSize=6.0,
                fillColor=SLATE_MUTED,
                textAnchor="middle",
            )
        )

        # Arrow to next stage
        if idx < 3:
            ax1 = x + box_w + 2.0
            ax2 = x + box_w + gap - 5.0
            ay = box_y + box_h / 2.0
            arrow_color = ACCENT_VIOLET if idx == 1 else (CRIMSON if idx == 2 else SLATE_MUTED)
            d.add(
                Line(
                    ax1,
                    ay,
                    ax2,
                    ay,
                    strokeColor=arrow_color,
                    strokeWidth=1.1 if idx == 1 else 0.8,
                    strokeDashArray=[3, 2] if idx == 2 else None,
                )
            )
            d.add(
                Polygon(
                    [ax2, ay + 2.8, ax2 + 4.5, ay, ax2, ay - 2.8],
                    fillColor=arrow_color,
                    strokeColor=arrow_color,
                )
            )

    return d


def _build_signature_drawing(is_draft: bool) -> Drawing:
    """Vector supervisor signature stroke & official round Cyber Crime Cell seal."""
    d = Drawing(195.0, 36.0)

    # Signature line
    d.add(
        Line(
            2,
            6,
            135,
            6,
            strokeColor=RULE_COLOR,
            strokeWidth=0.6,
            strokeDashArray=[2, 2],
        )
    )

    if not is_draft:
        # Crisp vector calligraphic signature stroke
        sig_pts = [
            8, 12, 16, 26, 22, 14, 30, 22, 38, 13, 48, 25,
            56, 15, 68, 21, 80, 14, 92, 20, 108, 15, 124, 18,
        ]
        d.add(
            PolyLine(
                sig_pts,
                strokeColor=NAVY_DARK,
                strokeWidth=1.35,
            )
        )
    else:
        d.add(
            String(
                68,
                14,
                "[ Awaiting Supervisor Sign-Off ]",
                fontName="DejaVuSans",
                fontSize=7.0,
                fillColor=SLATE_MUTED,
                textAnchor="middle",
            )
        )

    # Official round Cyber Crime Cell stamp on the right
    sx, sy, sr = 168.0, 18.0, 15.5
    stamp_color = SLATE_MUTED if is_draft else VERIFIED_GREEN
    d.add(
        Circle(
            sx,
            sy,
            sr,
            fillColor=colors.white,
            strokeColor=stamp_color,
            strokeWidth=1.1,
        )
    )
    d.add(
        Circle(
            sx,
            sy,
            sr - 2.5,
            fillColor=None,
            strokeColor=stamp_color,
            strokeWidth=0.5,
        )
    )
    d.add(
        String(
            sx,
            sy + 4.0,
            "CYBER CELL",
            fontName="DejaVuSans-Bold",
            fontSize=4.6,
            fillColor=stamp_color,
            textAnchor="middle",
        )
    )
    d.add(
        String(
            sx,
            sy - 1.5,
            "DRAFT" if is_draft else "VERIFIED",
            fontName="DejaVuSans-Bold",
            fontSize=5.2,
            fillColor=stamp_color,
            textAnchor="middle",
        )
    )
    d.add(
        String(
            sx,
            sy - 7.0,
            "KAUTILYA",
            fontName="DejaVuSans",
            fontSize=4.2,
            fillColor=stamp_color,
            textAnchor="middle",
        )
    )

    return d


def _lookup_summary(pairs: List[Tuple[str, str]], *keys: str) -> Optional[str]:
    lower_keys = {k.lower() for k in keys}
    for k, v in pairs:
        if k.strip().lower() in lower_keys and str(v).strip():
            return str(v).strip()
    return None


def render_pdf_bytes(payload: PdfReportPayload) -> bytes:
    """Render an authoritative A4 Government Official Letter PDF from a PdfReportPayload."""
    register_report_fonts()
    st = _styles()
    buf = io.BytesIO()

    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=MARGIN_X,
        rightMargin=MARGIN_X,
        topMargin=18 * mm,
        bottomMargin=19 * mm,
        title=payload.title,
        author="KAUTILYA Cyber-Fraud Investigation Workbench",
    )

    story: List[Any] = []
    is_freeze_letter = "freeze" in payload.title.lower()

    # ------------------------------------------------------------------
    # 1. OFFICIAL GOVERNMENT CYBER CRIME CELL LETTERHEAD
    # ------------------------------------------------------------------
    emblem = _build_emblem_drawing(36.0)
    masthead_center = [
        Paragraph("GOVERNMENT CYBER CRIME INVESTIGATION WING", st["masthead_top"]),
        Paragraph(
            "OFFICE OF THE SUPERINTENDENT OF POLICE — CYBER CRIME CELL",
            st["masthead_title"],
        ),
        Paragraph(
            "Financial Cyber-Forensics &amp; Golden-Hour Recovery Unit (KAUTILYA Offline Workbench)",
            st["masthead_sub"],
        ),
    ]
    letterhead_tbl = Table(
        [[emblem, masthead_center, Spacer(36.0, 36.0)]],
        colWidths=[40.0, CONTENT_WIDTH - 80.0, 40.0],
    )
    letterhead_tbl.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("TOPPADDING", (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
            ]
        )
    )
    story.append(letterhead_tbl)
    story.append(HRFlowable(width="100%", thickness=1.4, color=NAVY_DARK, spaceBefore=2, spaceAfter=1))
    story.append(HRFlowable(width="100%", thickness=0.5, color=ACCENT_VIOLET, spaceBefore=0, spaceAfter=5))

    # ------------------------------------------------------------------
    # 2. OFFICIAL DISPATCH REFERENCE & DATE LINE
    # ------------------------------------------------------------------
    ref_row = Table(
        [
            [
                Paragraph(
                    f"<b>Ref. No.:</b> <font face='DejaVuSansMono'>{_esc(payload.report_number)}</font>",
                    st["td"],
                ),
                Paragraph(
                    f"<b>Date &amp; Time (IST):</b> {_esc(payload.generated_at_ist)}",
                    ParagraphStyle("KRefRight", parent=st["td"], alignment=2),
                ),
            ]
        ],
        colWidths=[CONTENT_WIDTH * 0.56, CONTENT_WIDTH * 0.44],
    )
    ref_row.setStyle(
        TableStyle(
            [
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                ("TOPPADDING", (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(ref_row)

    # ------------------------------------------------------------------
    # 3. FORMAL LETTER HEADER (From / To / Subject) OR CASE METADATA BLOCK
    # ------------------------------------------------------------------
    addressed_to = _lookup_summary(payload.summary_pairs, "Addressed To", "Bank")
    total_freeze_raw = _lookup_summary(
        payload.summary_pairs, "Total Freeze Amount", "Total Held"
    )
    target_accts_count = _lookup_summary(payload.summary_pairs, "Target Accounts") or "—"
    bank_short = (
        addressed_to.replace("Nodal Officer,", "").strip()
        if addressed_to
        else "Target Bank"
    )

    if is_freeze_letter:
        story.append(Paragraph(_esc(payload.issuer_subtitle), st["small"]))
        from_to_rows = [
            [
                Paragraph("<b>From:</b>", st["label"]),
                Paragraph(
                    f"Authorising Supervisor &amp; Investigating Officer ({_esc(payload.prepared_by)}), Cyber Crime Cell",
                    st["td"],
                ),
                Paragraph("<b>Case ID:</b>", st["label"]),
                Paragraph(_esc(payload.case_id), st["td_mono"]),
            ],
            [
                Paragraph("<b>To:</b>", st["label"]),
                Paragraph(
                    f"<b>{_esc(addressed_to or 'The Nodal Officer (Cyber Fraud Compliance)')}</b>",
                    st["td"],
                ),
                Paragraph("<b>Classification:</b>", st["label"]),
                Paragraph(_esc(payload.classification), st["td"]),
            ],
        ]
        from_to_table = Table(
            from_to_rows,
            colWidths=_normalize_widths([18.0, 74.0, 26.0, 56.0]),
        )
        from_to_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, -1), TINT_BG),
                    ("BOX", (0, 0), (-1, -1), 0.6, RULE_COLOR),
                    ("INNERGRID", (0, 0), (-1, -1), 0.35, RULE_LIGHT),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                    ("LEFTPADDING", (0, 0), (-1, -1), 5),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(from_to_table)
        story.append(Spacer(1, 3.5 * mm))

        amt_clause = f" ({_esc(total_freeze_raw)})" if total_freeze_raw else ""
        subject_text = (
            f"<u>SUBJECT: URGENT STATUTORY REQUISITION FOR IMMEDIATE DEBIT FREEZE / LIEN MARKING "
            f"U/S 106 &amp; 94 BNSS, 2023 — { _esc(bank_short).upper() }{amt_clause}</u>"
        )
        story.append(Paragraph(subject_text, st["subject"]))
        story.append(Spacer(1, 2.5 * mm))
        story.append(
            Paragraph(
                "Sir / Madam,",
                st["body"],
            )
        )
        story.append(Spacer(1, 1.5 * mm))
    else:
        story.append(Paragraph(_esc(payload.issuer_subtitle), st["small"]))
        story.append(Paragraph(_esc(payload.title), st["h1"]))
        meta_rows = [
            [
                Paragraph("<b>Report Number</b>", st["label"]),
                Paragraph(_esc(payload.report_number), st["td_mono"]),
                Paragraph("<b>Case ID</b>", st["label"]),
                Paragraph(_esc(payload.case_id), st["td_mono"]),
            ],
            [
                Paragraph("<b>Generated (IST)</b>", st["label"]),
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
            colWidths=_normalize_widths([30.0, 57.0, 30.0, 57.0]),
            splitByRow=1,
        )
        meta_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (0, -1), TINT_HEADER),
                    ("BACKGROUND", (2, 0), (2, -1), TINT_HEADER),
                    ("GRID", (0, 0), (-1, -1), 0.45, RULE_COLOR),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                    ("LEFTPADDING", (0, 0), (-1, -1), 5),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(meta_table)
        story.append(Spacer(1, 3.5 * mm))

    # ------------------------------------------------------------------
    # 4. SUMMARY & NARRATIVE
    # ------------------------------------------------------------------
    if payload.narrative_paragraphs:
        for para in payload.narrative_paragraphs:
            story.append(Paragraph(_esc(para), st["body"]))
            story.append(Spacer(1, 1.5 * mm))

    if payload.summary_pairs:
        if not is_freeze_letter:
            story.append(Paragraph("Executive Summary", st["h2"]))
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
                    ("BACKGROUND", (0, 0), (0, -1), TINT_HEADER),
                    ("BACKGROUND", (2, 0), (2, -1), TINT_HEADER),
                    ("GRID", (0, 0), (-1, -1), 0.4, RULE_LIGHT),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 3.5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5),
                    ("LEFTPADDING", (0, 0), (-1, -1), 5),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(sum_table)
        story.append(Spacer(1, 2.5 * mm))

    # ------------------------------------------------------------------
    # 5. INLINE VECTOR FUND-TRAIL PROOF DIAGRAM (Freeze Letters)
    # ------------------------------------------------------------------
    if is_freeze_letter:
        story.append(Paragraph("Traced Fund-Trail Proof Summary", st["h2"]))
        flow_amount = total_freeze_raw if total_freeze_raw else "Held funds"
        story.append(_build_flow_proof_drawing(bank_short, target_accts_count, flow_amount))
        story.append(Spacer(1, 2.5 * mm))

    # ------------------------------------------------------------------
    # 6. DATA TABLES (Deep Navy Official Headers + Fixed Rs. Formatting)
    # ------------------------------------------------------------------
    for tbl_spec in payload.tables:
        story.append(Spacer(1, 1.5 * mm))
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
            ("BACKGROUND", (0, 0), (-1, 0), NAVY_DARK),
            ("GRID", (0, 0), (-1, -1), 0.4, RULE_COLOR),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ("LEFTPADDING", (0, 0), (-1, -1), 4.5),
            ("RIGHTPADDING", (0, 0), (-1, -1), 4.5),
        ]
        for r_idx in range(1, len(table_data)):
            t_style.append(("NOSPLIT", (0, r_idx), (-1, r_idx)))
            if r_idx % 2 == 0:
                t_style.append(("BACKGROUND", (0, r_idx), (-1, r_idx), TINT_BG))
        t.setStyle(TableStyle(t_style))
        story.append(t)

    # ------------------------------------------------------------------
    # 7. STATUTORY AUTHORITY & COMPLIANCE NOTES
    # ------------------------------------------------------------------
    if payload.legal_basis:
        story.append(Spacer(1, 3 * mm))
        story.append(Paragraph("Statutory Authority &amp; Legal Basis", st["h2"]))
        story.append(Paragraph(_esc(payload.legal_basis), st["body"]))

    if payload.warnings:
        story.append(Spacer(1, 2.5 * mm))
        story.append(Paragraph("Mandatory Compliance &amp; Review Notes", st["h2"]))
        for w in payload.warnings:
            story.append(Paragraph(f"• {_esc(w)}", st["small"]))

    # ------------------------------------------------------------------
    # 8. OFFICIAL SIGNATURE, CYBER CELL SEAL & CRYPTOGRAPHIC QR BLOCK
    # ------------------------------------------------------------------
    qr_png = make_qr_png_bytes(payload.qr_payload, box_size=10)
    qr_img = Image(io.BytesIO(qr_png), width=24 * mm, height=24 * mm)
    sig_drawing = _build_signature_drawing(payload.is_draft)

    signer_name = payload.signed_by or payload.prepared_by
    sig_heading = (
        "DRAFT — UNSIGNED (Requires Supervisor Approval &amp; Cryptographic Signature)"
        if payload.is_draft
        else f"APPROVED &amp; DIGITALLY SIGNED BY {_esc(signer_name).upper()}"
    )
    sig_role_line = (
        f"Designation: Authorising Supervisor ({_esc(payload.signer_role or 'supervisor')})  |  Cyber Crime Cell"
        if not payload.is_draft
        else "Signature Slot: Unexecuted draft. Supervisor must verify snapshot and execute PKCS#7 sign-off."
    )
    sig_time_line = (
        f"Signed At (IST): {_esc(payload.signed_at_ist or payload.generated_at_ist)}  |  Cert SHA-256: {_esc((payload.cert_fingerprint or 'KTY-DSC-DEMO')[:20])}..."
        if not payload.is_draft
        else "Certificate: Pending pyHanko PKCS#7 execution (Synthetic Demo Certificate)."
    )

    verify_rows = [
        [
            [
                qr_img,
                Spacer(1, 1 * mm),
                Paragraph("<b>Scan to Verify</b>", ParagraphStyle("KQrCap", parent=st["small"], alignment=1)),
            ],
            [
                Paragraph("<b>Cryptographic Evidence Seal</b>", st["label"]),
                Paragraph(
                    f"<b>SHA-256 Digest:</b> {_esc(payload.evidence_hash)}",
                    st["td_mono"],
                ),
                Spacer(1, 1.5 * mm),
                Paragraph(
                    f"<b>QR Payload:</b> {_esc(payload.qr_payload)}",
                    ParagraphStyle("KQrPay", parent=st["td_mono"], fontSize=6.3, leading=8.4),
                ),
            ],
            [
                Paragraph("<b>Authorization &amp; Cryptographic Signature Block</b>", st["label"]),
                Paragraph(f"<b>{sig_heading}</b>", st["small"]),
                Spacer(1, 1 * mm),
                sig_drawing,
                Spacer(1, 1 * mm),
                Paragraph(sig_role_line, st["small"]),
                Paragraph(sig_time_line, st["small"]),
            ],
        ]
    ]
    verify_table = Table(
        verify_rows,
        colWidths=_normalize_widths([28.0, 74.0, 72.0]),
    )
    verify_table.setStyle(
        TableStyle(
            [
                ("BOX", (0, 0), (-1, -1), 0.85, NAVY_DARK),
                ("INNERGRID", (0, 0), (-1, -1), 0.45, RULE_COLOR),
                ("BACKGROUND", (0, 0), (-1, -1), TINT_BG),
                ("BACKGROUND", (2, 0), (2, 0), VERIFIED_TINT if not payload.is_draft else colors.white),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("ALIGN", (0, 0), (0, 0), "CENTER"),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("LEFTPADDING", (0, 0), (-1, -1), 5),
                ("RIGHTPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )

    signature_context_block = KeepTogether(
        [
            Spacer(1, 3.5 * mm),
            Paragraph("Authorization &amp; Cryptographic Signature Block", st["h2"]),
            Paragraph("Verification &amp; Evidence Seal", st["h2"]),
            Spacer(1, 3 * mm),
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
