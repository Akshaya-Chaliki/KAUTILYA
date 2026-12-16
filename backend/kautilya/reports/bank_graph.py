"""Bank-specific transfer diagram. Counterparties outside the letter stay anonymous."""
from collections import defaultdict
from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from kautilya.reports.formatting import format_inr


def bank_flow_png(transactions, letter, reference):
    approved = set(letter["account_ids"])
    edges = defaultdict(lambda: [0, 0])
    for txn in transactions:
        src, dst = txn.from_account, txn.to_account
        if src not in approved and dst not in approved:
            continue
        totals = edges[src if src in approved else None, dst if dst in approved else None]
        totals[0] += txn.amount
        totals[1] += 1

    # Bound the raster size even when the underlying ledger is large.
    ordered = sorted(edges.items(), key=lambda pair: (-pair[1][0], str(pair[0])))
    visible = ordered[:50]
    height = 338 + 112 * max(1, len(visible))
    image = Image.new("RGB", (1600, height), "white")
    draw = ImageDraw.Draw(image)
    fonts = Path(__file__).parent / "fonts"
    ink, muted, accent = "#142d47", "#415368", "#11665e"
    regular = ImageFont.truetype(str(fonts / "DejaVuSans.ttf"), 22)
    bold = ImageFont.truetype(str(fonts / "DejaVuSans-Bold.ttf"), 26)
    title = ImageFont.truetype(str(fonts / "DejaVuSans-Bold.ttf"), 40)

    def label(x, y, value, font=regular, color=ink, width=1480):
        if draw.textlength(value, font=font) > width:
            value = value[:128]
            while draw.textlength(value + "…", font=font) > width:
                value = value[:-1]
            value += "…"
        draw.text((x, y), value, font=font, fill=color, anchor="lm")

    label(60, 58, "Money flow graph", title)
    label(1100, 58, "DEMO ONLY  /  NO ACTION", bold, "#863515")
    label(60, 115, f"{letter['bank_name']}   |   {reference}", bold)
    for x, heading in [(60, "FROM"), (580, "TRANSFERRED AMOUNT"), (1100, "TO")]:
        label(x, 182, heading, regular, muted)
    if not visible:
        label(60, 264, "No matching ledger transfers for the accounts in this letter.")
    for i, ((src, dst), (amount, count)) in enumerate(visible):
        y = 264 + i * 112
        draw.line((60, y - 57, 1540, y - 57), fill="#d9e0e6", width=2)
        for x, account in [(60, src), (1100, dst)]:
            label(x, y - 10, account or "Other parties", bold, ink, 436)
            label(x, y + 22, "Listed account" if account else "Identities withheld", regular, muted)
        label(580, y - 24, format_inr(amount), bold, accent, 435)
        draw.line((530, y + 3, 1045, y + 3), fill=accent, width=4)
        draw.polygon([(1035, y - 8), (1055, y + 3), (1035, y + 14)], fill=accent)
        label(580, y + 30, f"{count} transfer{'s' if count != 1 else ''}", regular, muted)
    label(60, height - 85, f"Showing {len(visible)} of {len(edges)} grouped flows by amount. "
          "Transfers involving unlisted parties are grouped by direction.", regular, muted)
    label(60, height - 44, "Arrows show ledger movement, not available balances or confirmed holds. "
          "Verify the PNG hash against the signed evidence PDF.", regular, muted)
    output = BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()
