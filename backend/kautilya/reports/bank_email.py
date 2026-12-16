"""Professional bank correspondence, rendered from shared plain and HTML paragraphs."""
from html import escape

from kautilya.reports.formatting import format_inr


def portal_link(url):
    return (f'<p><a href="{escape(url)}">Open demo bank portal</a> '
            '(single use, valid for 24 hours on the demo computer).</p>')


def bank_letter(bank, case_id, pdf, actor, accounts, total, note, proof):
    plain = []
    html = ['<html lang="en"><body style="font:15px/1.55 Arial,sans-serif;color:#202124">']

    def paragraph(value, *, bold=False):
        plain.append(value)
        content = escape(value).replace("\n", "<br>")
        html.append("<p>" + (f"<strong>{content}</strong>" if bold else content) + "</p>")

    paragraph("Training simulation only. Do not freeze funds or take real banking action.", bold=True)
    paragraph(f"To the Nodal Compliance Officer\n{bank}")
    paragraph(f"Re: Debit freeze request {pdf.report_number}\nCase ID: {case_id}\nDate: {pdf.generated_at_ist}")
    paragraph("Dear Compliance Officer,")
    count = len(accounts)
    description = "signed request" if pdf.signed else "unsigned draft"
    paragraph(f"Please review the attached {description} concerning {count} "
              f"{'account' if count == 1 else 'accounts'} at your bank. "
              f"The total amount under review is {format_inr(total)}. "
              "The traced balances below are estimates pending verification.")
    paragraph("Accounts", bold=True)
    for item, entity, status in accounts:
        paragraph(f"{entity['display_name']} ({entity['account_id']})\n"
                  f"Account {entity['masked_account']} · IFSC {entity['ifsc_code']}\n"
                  f"Traced balance {format_inr(int(item.balance))} · Risk score {item.risk:.1f}\n"
                  f"Status: {status.capitalize()}")
    if note.strip():
        paragraph("Supervisor note\n" + note.strip())
    if proof:
        paragraph("For this exercise, please record a full hold, partial hold or rejection in the demo portal. "
                  "Include the simulated amount and bank reference where applicable.")
        html.append("<!--BANK_RESPONSE-->")
    paragraph(f"Yours faithfully,\n{actor}\nKautilya Cyber Investigation Unit")
    documents = f"Attachments\n1. Debit freeze request ({description}, PDF)"
    if proof:
        documents += ("\n2. Supporting evidence (signed PDF)\n3. Money flow graph (PNG)")
    paragraph(documents)
    if proof:
        paragraph("Verify both PDF signatures and compare the letter and graph SHA-256 hashes with "
                  "the values in Supporting_Evidence.pdf. The graph illustrates ledger transfers only.")
    else:
        paragraph(f"Letter SHA-256: {pdf.pdf_sha256}\nCustody hash: {pdf.evidence_hash}")
    html.append("</body></html>")
    return "\n\n".join(plain), "".join(html)
