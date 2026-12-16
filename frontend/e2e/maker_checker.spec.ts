import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const PYTHON_BIN = process.env.KAUTILYA_PYTHON?.trim() || "python";

function buildBackendEnv(backendDir: string): NodeJS.ProcessEnv {
  const existing = process.env.PYTHONPATH
    ? process.env.PYTHONPATH.split(path.delimiter).filter(Boolean)
    : [];
  const merged = existing.includes(backendDir)
    ? existing.join(path.delimiter)
    : [backendDir, ...existing].join(path.delimiter);
  return { ...process.env, PYTHONPATH: merged };
}

function runBackendPython(backendDir: string, args: string[]): Buffer {
  return execFileSync(PYTHON_BIN, args, {
    cwd: backendDir,
    env: buildBackendEnv(backendDir),
  });
}

function provisionUsers(
  backendDir: string,
  users: ReadonlyArray<readonly [string, string, string, string]>,
  password: string
): void {
  const env = buildBackendEnv(backendDir);
  execFileSync(PYTHON_BIN, ["-m", "kautilya.auth.cli", "init-keys"], {
    cwd: backendDir,
    env,
    stdio: "inherit",
  });
  for (const [username, role, displayName, badgeId] of users) {
    execFileSync(
      PYTHON_BIN,
      [
        "-m",
        "kautilya.auth.cli",
        "create-user",
        "--username",
        username,
        "--role",
        role,
        "--display-name",
        displayName,
        "--badge-id",
        badgeId,
        "--password",
        password,
      ],
      { cwd: backendDir, env, stdio: "inherit" }
    );
  }
}

function generateStableTotp(backendDir: string, secret: string): string {
  const script = [
    "import sys, time, pyotp",
    "totp = pyotp.TOTP(sys.argv[1])",
    "remaining = totp.interval - (time.time() % totp.interval)",
    "if remaining < 2.5:",
    "    time.sleep(remaining + 0.5)",
    "print(totp.now())",
  ].join("\n");
  return runBackendPython(backendDir, ["-c", script, secret]).toString().trim();
}

function buildSyntheticAckPdf(backendDir: string): Buffer {
  const script = [
    "import io, sys",
    "from reportlab.pdfgen.canvas import Canvas",
    "buf = io.BytesIO()",
    "c = Canvas(buf)",
    "c.drawString(50, 750, 'SYNTHETIC E2E BANK ACK')",
    "c.save()",
    "sys.stdout.buffer.write(buf.getvalue())",
  ].join("\n");
  return runBackendPython(backendDir, ["-c", script]);
}

async function signInWithTotpEnrollment(
  page: Page,
  backendDir: string,
  username: string,
  password: string,
  expectedRole: string
): Promise<void> {
  await page.getByTestId("login-username-input").fill(username);
  await page.getByTestId("login-password-input").fill(password);
  await page.getByTestId("login-password-submit").click();

  await expect(page.getByTestId("totp-qr-image")).toBeVisible({timeout: 20_000});
  await page.getByTestId("totp-manual-key-btn").click();
  const secret = (await page.getByTestId("totp-manual-key").innerText()).trim();
  const otp = generateStableTotp(backendDir, secret);
  await page.getByTestId("totp-code-input").fill(otp);
  await expect(page.getByTestId("signed-in-role-badge")).toHaveText(
    expectedRole,
    { timeout: 15_000 }
  );
}

test("maker-checker freeze approval flow: investigator submits -> supervisor approves -> dispatch sync -> bank confirmation -> agents closed -> SoD enforced", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const backendDir = path.resolve(process.cwd(), "..", "backend");
  const stamp = Date.now();
  const invUser = `e2e_inv_${stamp}`;
  const supUser = `e2e_sup_mc_${stamp}`;
  const pass = "StrongE2EPass#2026";

  provisionUsers(
    backendDir,
    [
      [invUser, "investigator", "Insp. Kavita Rao", "INV-MC-01"],
      [supUser, "supervisor", "SP. Devendra Kulkarni", "SUP-MC-01"],
    ],
    pass
  );

  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1440, height: 900 });

  // ── 1. Investigator signs in & submits freeze request ──
  await page.goto("/?view=login");
  await signInWithTotpEnrollment(page, backendDir, invUser, pass, "investigator");

  await page.getByRole("button", { name: /^Case$/i }).click();
  await page.getByRole("menuitem", { name: /Open Demo Case/i }).click();
  await expect(page.getByTestId("kpi-recoverable")).toHaveText("₹13,00,000", {
    timeout: 15_000,
  });

  await page.getByRole("tab", { name: /Freeze & What-If/i }).click();
  await expect(page.getByTestId("maker-checker-panel")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByTestId("mc-submit-form")).toBeVisible();

  const noteText = `E2E Maker-Checker submission ${stamp}: 4 mules into Collector Z.`;
  await page.getByTestId("mc-note-input").fill(noteText);
  await page.getByTestId("mc-submit-btn").click();

  await expect(page.getByTestId("mc-selected-status")).toHaveText("SUBMITTED", {
    timeout: 10_000,
  });
  await expect(page.getByTestId("mc-snapshot-hash")).toBeVisible();
  await expect(page.getByTestId("mc-signed-letters-list")).toBeHidden();
  await page.screenshot({
    path: "test-results/review/mc-investigator-dark.png",
  });

  const cardTestId = await page
    .locator('[data-testid^="mc-request-card-"]')
    .first()
    .getAttribute("data-testid");
  const requestId = (cardTestId ?? "").replace(/^mc-request-card-/, "");
  expect(requestId).toBeTruthy();

  await page.getByTestId("user-menu-trigger").click();
  await page.getByRole("button", { name: /Sign Out/i }).click();
  await expect(page.getByTestId("login-page")).toBeVisible();

  // ── 2. Supervisor signs in, reviews snapshot, approves, confirms hold & downloads signed PDF ──
  await signInWithTotpEnrollment(page, backendDir, supUser, pass, "supervisor");

  await expect(page.getByTestId("supervisor-dashboard")).toBeVisible();
  await expect(page.getByTestId("supervisor-pending-queue")).toBeVisible();

  await page.getByRole("button", { name: /^Case$/i }).click();
  await page.getByRole("menuitem", { name: /Open Demo Case/i }).click();
  await expect(page.getByTestId("kpi-recoverable")).toHaveText("₹13,00,000", {
    timeout: 15_000,
  });

  await page.getByRole("tab", { name: /Freeze & What-If/i }).click();
  await expect(page.getByTestId("mc-approval-queue")).toBeVisible({
    timeout: 15_000,
  });

  await page.getByTestId(`mc-request-card-${requestId}`).click();
  await expect(page.getByTestId("mc-review-panel")).toContainText(noteText);
  await expect(page.getByTestId("mc-snapshot-box")).toBeVisible();

  const approveButtons = page.getByRole("button", { name: /Verify & approve/i });
  await expect(approveButtons).toHaveCount(1);
  await approveButtons.click();

  await expect(page.getByTestId("mc-selected-status")).toHaveText(
    "DISPATCHED",
    { timeout: 45_000 }
  );
  await expect(page.getByTestId("mc-dispatched-badge")).toHaveText(
    "Queued in local outbox"
  );
  await expect(page.getByTestId("mc-dispatched-pending-banner")).toContainText(
    "Dispatched to local outbox, bank confirmation pending"
  );
  await expect(page.getByTestId("mc-hold-confirmed-banner")).toBeHidden();
  for (let i = 0; i < 7; i += 1) {
    await expect(page.getByTestId(`mc-verification-check-${i}`)).toHaveAttribute(
      "data-state",
      "pass"
    );
  }
  await expect(page.getByTestId("mc-signed-letters-list")).toBeVisible();

  // Outbox & FreezeLetterModal must sync immediately even across Investigator/Supervisor demo UUIDs
  await expect(page.getByTestId("bank-dispatch-outbox-card")).toContainText(
    "4 dispatched",
    { timeout: 15_000 }
  );
  await page.getByTestId("open-dispatch-Bharat Nagarik Bank").click();
  const letterModal = page.getByTestId("freeze-letter-modal");
  await expect(letterModal).toBeVisible();
  await expect(letterModal).toContainText("PKCS#7 Digital Seal Attached");
  await expect(letterModal).toContainText("Bharat Nagarik Bank");
  await expect(page.getByTestId("dispatch-freeze-email-btn")).toBeEnabled();
  await page.getByRole("button", { name: /^Close$/i }).click();
  await expect(letterModal).toBeHidden();

  await page.screenshot({
    path: "test-results/review/mc-supervisor-dark.png",
  });

  // Record verified bank acknowledgment -> transitions DISPATCHED to HOLD_ACTIVE
  const samplePdfBytes = buildSyntheticAckPdf(backendDir);
  await page
    .getByTestId("bank-confirm-reference-input")
    .fill(`BNB-E2E-ACK-${stamp}`);
  await page.getByTestId("bank-confirm-amount-Z").fill("350000");
  await page.getByTestId("bank-confirm-pdf-input").setInputFiles({
    name: "bank-ack-e2e.pdf",
    mimeType: "application/pdf",
    buffer: samplePdfBytes,
  });
  await page.getByTestId("bank-confirm-submit-btn").click();
  await expect(page.getByTestId("mc-selected-status")).toHaveText(
    "HOLD_ACTIVE",
    { timeout: 15_000 }
  );
  await expect(page.getByTestId("mc-hold-confirmed-banner")).toContainText(
    `BNB-E2E-ACK-${stamp}`
  );

  // Verify Light theme appearance on the Supervisor Review Dossier, then restore Dark
  await page.getByTestId("user-menu-trigger").click();
  await page.getByTestId("theme-option-light").click();
  await page.keyboard.press("Escape");
  await page.screenshot({
    path: "test-results/review/mc-supervisor-light.png",
  });
  await page.getByTestId("user-menu-trigger").click();
  await page.getByTestId("theme-option-dark").click();
  await page.keyboard.press("Escape");

  const [signedLetterDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.locator('[data-testid^="mc-download-letter-"]').first().click(),
  ]);
  expect(signedLetterDownload.suggestedFilename()).toContain("_signed.pdf");

  // ── 3. Supervisor cannot approve their own submission ──
  await page.getByTestId("mc-toggle-supervisor-create").click();
  await page
    .getByTestId("mc-note-input")
    .fill(`Supervisor self-submission E2E ${stamp}`);
  await page.getByTestId("mc-submit-btn").click();
  await expect(page.getByTestId("mc-sod-warning")).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByTestId("mc-approve-btn")).toBeHidden();
  await expect(page.getByTestId("mc-verification-check-0")).toHaveAttribute(
    "data-state",
    "fail"
  );
  const ownCardTestId = await page
    .locator('[data-testid^="mc-request-card-"]')
    .filter({ hasText: /submitted/i })
    .first()
    .getAttribute("data-testid");
  const ownReqId = (ownCardTestId ?? "").replace(/^mc-request-card-/, "");
  expect(ownReqId).toBeTruthy();

  const selfApproveResult = await page.evaluate(async (rid) => {
    const csrfMatch = document.cookie
      .split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith("kautilya_csrf="));
    const csrfToken = csrfMatch
      ? decodeURIComponent(csrfMatch.slice("kautilya_csrf=".length))
      : "";
    const res = await fetch(`/api/freeze-requests/${rid}/approve`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrfToken,
      },
      body: JSON.stringify({ reason: "Bypass attempt", auto_dispatch: true }),
    });
    return { status: res.status, data: await res.json() };
  }, ownReqId);
  expect(selfApproveResult.status).toBe(403);
  expect(String(selfApproveResult.data.detail).toLowerCase()).toContain(
    "separation of duties"
  );
  expect(selfApproveResult.data.verification[0].passed).toBe(false);

  // ── 4. Active workspace's Checks & approvals reflects confirmed bank closure ──
  await page.getByRole("tab", { name: /Checks & approvals/i }).click();
  await expect(page.getByTestId("agent-pipeline-grid")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByTestId("human-approval-gate-card")).toContainText(
    "Bank holds confirmed"
  );
  await expect(page.getByTestId("agent-card-LegalAgent")).toContainText(
    "Completed"
  );
  await expect(page.getByTestId("agent-card-ReportAgent")).toContainText(
    "Completed"
  );

  // Supervisor logs out
  await page.getByTestId("user-menu-trigger").click();
  await page.getByRole("button", { name: /Sign Out/i }).click();
  await expect(page.getByTestId("login-page")).toBeVisible();

  expect(pageErrors).toEqual([]);
});

test("all Recover and Governance tabs render non-blank without runtime errors before and after opening a case", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const backendDir = path.resolve(process.cwd(), "..", "backend");
  const stamp = Date.now();
  const supUser = `e2e_rg_${stamp}`;
  const pass = "StrongE2EPass#2026";

  provisionUsers(
    backendDir,
    [[supUser, "supervisor", "SP. Kavita Iyer", "SUP-RG-01"]],
    pass
  );

  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?view=login");
  await signInWithTotpEnrollment(page, backendDir, supUser, pass, "supervisor");
  await expect(page.getByTestId("supervisor-dashboard")).toBeVisible();

  // Clicking Recover & Governance before a case loads must fall back cleanly, never blank
  await page.getByRole("tab", { name: /Freeze & What-If/i }).click();
  await expect(page.getByTestId("ingestion-studio")).toBeVisible();

  // Open canonical demo case
  await page.getByRole("button", { name: /^Case$/i }).click();
  await page.getByRole("menuitem", { name: /Open Demo Case/i }).click();
  await expect(page.getByTestId("kpi-recoverable")).toHaveText("₹13,00,000", {
    timeout: 15_000,
  });

  // Every Recover tab renders non-blank under on-demand loading
  await page.getByRole("tab", { name: /Freeze & What-If/i }).click();
  await expect(page.getByTestId("maker-checker-panel")).toBeVisible({
    timeout: 15_000,
  });

  await page.getByRole("tab", { name: /Refund shares/i }).click();
  await expect(page.getByTestId("attribution-total-held")).toBeVisible({
    timeout: 15_000,
  });

  await page.getByRole("tab", { name: /Crypto watchlist/i }).click();
  await expect(page.getByTestId("synthetic-watchlist-badge")).toBeVisible({
    timeout: 15_000,
  });

  await page.getByRole("tab", { name: /Copilot/i }).click();
  await expect(page.getByLabel("Ask a read-only graph question")).toBeVisible({
    timeout: 15_000,
  });

  const tools = page.locator("summary").filter({hasText:"Case briefing"}).first();
  await tools.focus();
  await page.keyboard.press("Enter");
  const panel = page.getByRole("region", {name:"Local case briefing"});
  await expect(panel).toBeVisible();
  const risk = panel.getByRole("button", {name:"Risk factors"});
  await risk.focus();
  await page.keyboard.press("Space");
  await expect(risk).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Tab");
  await expect(panel.locator(":focus")).toHaveCount(1);
  for (const width of [720, 390]) {
    await page.setViewportSize({width, height:840});
    await expect(panel.getByLabel("Account", {exact:true})).toBeVisible();
    expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    expect(await panel.evaluate(el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(width+1);
  }
  await page.setViewportSize({width:1440,height:900});

  // Every Governance tab renders non-blank under on-demand loading
  await page.getByRole("tab", { name: /Checks & approvals/i }).click();
  await expect(page.getByTestId("agent-pipeline-grid")).toBeVisible({
    timeout: 15_000,
  });

  await page.getByRole("tab", { name: /Legal (RAG|references)/i }).click();
  await expect(
    page.getByRole("heading", { name: /Statutory|Legal/i }).first()
  ).toBeVisible({ timeout: 15_000 });

  await page.getByRole("tab", { name: /Evidence & audit/i }).click();
  await expect(page.getByTestId("evidence-chain-status")).toBeVisible({
    timeout: 15_000,
  });

  expect(pageErrors).toEqual([]);
});