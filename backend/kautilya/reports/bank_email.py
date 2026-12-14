"""Inline styles and table layout for email clients. No remote assets."""
from html import escape

from kautilya.reports.formatting import format_inr


def response_button(url):
    return f"""<tr><td style="padding:0 24px 20px">
    <a href="{escape(url)}" style="display:inline-block;background:#08665f;color:white;font-weight:bold;
    text-decoration:none;padding:13px 21px;border-radius:7px">Open demo bank portal &rarr;</a>
    <p style="margin:10px 0 0;font-size:13px;color:#475569">Use once within 24 hours on the demo computer.
    Report a full hold, a partial hold or a rejection.</p></td></tr>"""


def render_bank_email(bank, case_id, pdf, actor, accounts, total, note, proof):
    count = len(accounts)
    caption = "account" if count == 1 else "accounts"
    status = "Signed request" if pdf.signed else "Unsigned draft"
    documents = "Freeze request letter and supporting evidence" if proof else "Freeze request letter"
    rows = []
    for item, entity, state in accounts:
        rows.append(f"""
        <tr><td style="padding:14px 0;border-top:1px solid #dde5ec;word-break:break-word">
          <strong>{escape(entity['display_name'])}</strong> &middot; {escape(entity['account_id'])}<br>
          <span style="font-size:12px;color:#52647a">{escape(entity['masked_account'])} &middot; IFSC {escape(entity['ifsc_code'])}</span><br>
          <span style="font-size:12px;color:#52647a">{escape(state.capitalize())}</span></td>
        <td align="right" style="padding:14px 0 14px 8px;border-top:1px solid #dde5ec;vertical-align:top">
          <strong>{format_inr(int(item.balance))}</strong><br>
          <span style="font-size:12px;color:#52647a">Risk {item.risk:.1f}</span></td></tr>""")
    details = [
        ("Reference", pdf.report_number), ("Case ID", case_id),
        ("Generated", pdf.generated_at_ist), ("Prepared by", actor),
        ("Signature", "PKCS#7 · " + (pdf.signed_by or actor) if pdf.signed else "Unsigned draft"),
        ("Letter SHA-256", pdf.pdf_sha256), ("Custody hash", pdf.evidence_hash),
    ]
    metadata = "".join(
        f'<div style="margin-top:10px"><b>{label}</b><br><span style="word-break:break-all">{escape(str(value))}</span></div>'
        for label, value in details
    )
    memo = ""
    if note.strip():
        memo = f'<p style="border-left:3px solid #0d9488;padding-left:12px;overflow-wrap:anywhere"><b>Supervisor note</b><br>{escape(note.strip())}</p>'
    return f"""<!doctype html><html lang="en"><body style="margin:0;background:#eef3f7">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:16px 6px">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0"
      style="max-width:640px;table-layout:fixed;background:white;color:#142c45;font:14px/1.5 Arial,sans-serif;text-align:left;border-radius:12px">
    <tr><td style="background:#102c46;color:white;padding:19px 24px;border-radius:12px 12px 0 0">
      <strong style="letter-spacing:3px;font-size:17px">KAUTILYA</strong>
      <span style="color:#b9d9ec"> &nbsp; / &nbsp; Bank liaison</span></td></tr>
    <tr><td style="background:#fff3d8;color:#754405;padding:12px 24px;font-size:13px">
      <b>Training simulation only.</b> Do not freeze funds or take real banking action.</td></tr>
    <tr><td style="padding:22px 24px 16px">
      <div style="color:#08665f;font-weight:bold">{escape(bank)}</div>
      <h1 style="margin:4px 0 12px;font-size:23px;line-height:1.25">Debit freeze request</h1>
      <div style="font-size:13px;color:#52647a">{status} &middot; {escape(pdf.report_number)}</div>
      <div style="margin:18px 0 0;padding:14px 16px;background:#edf8f6;border-radius:8px;color:#075e58">
        Requested amount across {count} {caption}<br><strong style="font-size:28px">{format_inr(total)}</strong>
      </div></td></tr>
    <!--BANK_RESPONSE-->
    <tr><td style="padding:0 24px 12px">
      <table width="100%" cellspacing="0" cellpadding="0" style="font:14px/1.5 Arial,sans-serif;color:#142c45">
        <tr><th align="left" style="padding-bottom:8px">Account</th>
        <th align="right" style="padding-bottom:8px">Traced balance</th></tr>{''.join(rows)}</table>
      {memo}
      <p><b>PDF attachments</b><br>{documents}</p>
      <div style="color:#52647a;font-size:12px">References in the letter &middot; BNSS §106 and §94 / PMLA</div>
    </td></tr>
    <tr><td style="background:#f8fafc;padding:18px 24px 24px;color:#475569;font-size:12px;border-radius:0 0 12px 12px">
      <strong style="font-size:14px;color:#142c45">Verification details</strong>{metadata}</td></tr>
    </table></td></tr></table></body></html>"""
