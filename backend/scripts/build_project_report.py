"""Build the reviewable project PDF from the maintained engineering document."""
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer

ROOT = Path(__file__).resolve().parents[2]
styles = getSampleStyleSheet()
styles["BodyText"].leading = 14
styles["Title"].textColor = colors.HexColor("#153b49")
story = [Paragraph("KAUTILYA — Project Engineering Report", styles["Title"]), Spacer(1, 15)]
for block in (ROOT / "docs/ENGINEERING_UPDATE.md").read_text(encoding="utf-8").split("\n\n"):
    if not block.strip():
        continue
    style = styles["Heading2"] if block.startswith("## ") else styles["BodyText"]
    clean = block.lstrip("# ").replace("`", "")
    story.append(Paragraph(escape(clean).replace("\n", "<br/>"), style))
    story.append(Spacer(1, 8))
SimpleDocTemplate(str(ROOT / "docs/Kautilya_Project_Report.pdf"), pagesize=A4,
                  title="Kautilya Project Engineering Report", author="Kautilya Project",
                  rightMargin=42, leftMargin=42, topMargin=42, bottomMargin=42).build(story)
print("Created docs/Kautilya_Project_Report.pdf")
