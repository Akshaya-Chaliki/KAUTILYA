# Demo bank email

Run `python backend/demo_gmail.py` from the repository root in a terminal in place of the usual backend command. Stop any existing server on port 8000 first. Keep the usual signing certificate configuration and start the frontend as usual.

The launcher reads the supervisor's Gmail address from `backend/demo_sender.local` or asks for it if missing. This local file holds only the address. Enter a fresh app password at the hidden prompt for the displayed account. The password stays in the server process for this session. The two banks receive messages and need no passwords. Replies go to the supervisor's Gmail inbox.

1. Load a fresh sample case and submit the intended bank accounts for review as investigator.
2. Click **Approve** as an independent supervisor. Approval signs the letters and automatically emails each targeted demo bank its letter and signed supporting evidence PDF. Each proof includes that bank's approved transaction legs, the letter digest, the sealed snapshot digest, audit tip and Merkle root. The full case stays in Kautilya.
3. Check each letter's dispatch status. Other banks use the local outbox. If Gmail fails, check the inbox before using **Retry dispatch**. Previously recorded successful deliveries are skipped. A lost server response after acceptance can still cause a duplicate.
4. Open the email link on the demo PC with the frontend running on port 5173. Anyone with this link can submit one response for that bank within 24 hours. Use synthetic data only. Ordinary email replies stay in Gmail.
5. Select Full, Partial or Rejected. Enter a reference and explain any shortfall. Submit and download the PDF receipt. Officers see replies in the request within 15 seconds. Rejections remain visible under the dispatched request and never create a hold.
6. After all invited banks reply, the supervisor selects **Load bank amounts and PDF**, verifies the receipts and records the hold. Check local outbox accounts separately. The imported date is the earliest response date. Confirm the actual date before saving.
7. Open Victim Refunds to compare the ledger estimate with active confirmed funds and each victim’s share. Any unmatched amount remains separate for reconciliation. Recording a hold does not transfer funds.

Restart with the standard backend command to return to local approval dispatch.
