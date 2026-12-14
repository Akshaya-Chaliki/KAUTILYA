# Demo bank email

Use the standard backend. In the repository root, open the local `.env` file. If missing, create it with the three settings below. Set the supervisor address and paste a fresh Gmail app password after the final equals sign. Keep the file private and out of Git.

```dotenv
KAUTILYA_DEMO_GMAIL=1
KAUTILYA_SMTP_USER=your-sender@gmail.com
KAUTILYA_SMTP_PASS=
```

The backend reads these mail settings when checking delivery. Explicit process configuration for `KAUTILYA_DEMO_GMAIL` takes precedence. Use **Check again** or refresh the dashboard after saving. No password is entered in the application. Gmail authentication happens at dispatch. Approval sends real mail for eligible targets. Existing local dispatches stay local.

1. Load a fresh Operation Golden Hour case using the built-in demo or canonical preset. Submit the intended bank accounts as investigator. Check that the supervisor approval screen names the targeted Gmail banks before approving. A previous local dispatch stays local even if the server restarts in Gmail mode.
2. Click **Approve** as an independent supervisor. Approval signs the letters and automatically emails each targeted demo bank its letter and signed supporting evidence PDF. Each proof includes that bank's approved transaction legs, the letter digest, the sealed snapshot digest, audit tip and Merkle root. The full case stays in Kautilya.
3. Check each letter's dispatch status. Other banks use the local outbox. If Gmail fails, check the inbox before using **Retry dispatch**. Previously recorded successful deliveries are skipped. A lost server response after acceptance can still cause a duplicate.
4. Open the email link on the demo PC with the frontend running on port 5173. Anyone with this link can submit one response for that bank within 24 hours. Use synthetic data only. Ordinary email replies stay in Gmail.
5. Select Full, Partial or Rejected. Enter a reference and explain any shortfall. Submit and download the PDF receipt. Officers see replies in the request within 15 seconds. Rejections remain visible under the dispatched request and never create a hold.
6. After all invited banks reply, the supervisor selects **Load bank amounts and PDF**, verifies the receipts and records the hold. Check local outbox accounts separately. The imported date is the earliest response date. Confirm the actual date before saving.
7. Open Victim Refunds to compare the ledger estimate with active confirmed funds and each victim’s share. Any unmatched amount remains separate for reconciliation. Recording a hold does not transfer funds.

Restart with the standard backend command to return to local approval dispatch.
