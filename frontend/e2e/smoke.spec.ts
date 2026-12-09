import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect, test } from "@playwright/test";

test("end-to-end hackathon flow across 1280/1440/1920 viewports: login -> upload -> demo -> drawer -> copilot -> freeze -> evidence", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const backendDir = path.resolve(process.cwd(), "..", "backend");
  const uname = `e2e_sup_${Date.now()}`;
  const upass = "StrongE2EPass#2026";
  execFileSync("python", ["-m", "kautilya.auth.cli", "init-keys"], {
    cwd: backendDir,
    stdio: "inherit",
  });
  execFileSync(
    "python",
    [
      "-m",
      "kautilya.auth.cli",
      "create-user",
      "--username",
      uname,
      "--role",
      "supervisor",
      "--display-name",
      "SP. Arjun Verma",
      "--badge-id",
      "SUP-IN-01",
      "--password",
      upass,
    ],
    { cwd: backendDir, stdio: "inherit" }
  );

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  await expect(page.getByTestId("hero-page")).toBeVisible();
  await expect(page.getByRole("img", { name: "Kautilya logo" })).toBeVisible();
  await page.getByTestId("hero-enter-btn").click();

  await expect(page.getByTestId("login-page")).toBeVisible();
  await expect(page.getByTestId("login-card")).toBeVisible();
  await expect(page.getByTestId("role-segmented-control")).toBeHidden();
  await expect(page.getByTestId("kautilya-logo")).toBeVisible();

  await page.getByTestId("login-username-input").fill(uname);
  await page.getByTestId("login-password-input").fill(upass);
  await page.getByTestId("login-password-submit").click();

  await expect(page.getByTestId("totp-qr-image")).toBeVisible();
  await page.getByTestId("totp-manual-key-btn").click();
  const manualSecret = (await page.getByTestId("totp-manual-key").innerText()).trim();
  const otp = execFileSync(
    "python",
    ["-c", `import pyotp; print(pyotp.TOTP("${manualSecret}").now())`],
    { cwd: backendDir }
  )
    .toString()
    .trim();

  await page.getByTestId("totp-code-input").fill(otp);
  await expect(page.getByTestId("signed-in-role-badge")).toHaveText("supervisor");

  // 1. Open Ingestion via Case dropdown menu, verify Demo Cases & upload custom CSV
  await page.getByRole("button", { name: /^Case$/i }).click();
  await page.getByRole("menuitem", { name: /Cases & Intake/i }).click();
  await expect(page.getByTestId("ingestion-studio")).toBeVisible();
  await expect(page.getByTestId("preset-card-demo_case")).toContainText(
    "Canonical Demo"
  );

  await page.getByTestId("import-case-tile").click();
  await page.getByRole("button", { name: /Fill Sample CSV Ledger/i }).click();
  await page.getByRole("button", { name: /Analyze & Launch Case/i }).click();
  await expect(page.getByTestId("ingestion-report-banner")).toContainText(
    "₹6,30,000",
    { timeout: 15_000 }
  );
  await expect(page.getByTestId("kpi-top-collector")).toHaveText("COL_APEX");

  // 2. Load Canonical Demo Case from Case menu -> lands on Alert Queue (4 KPI cards + High Risk default)
  await page.getByRole("button", { name: /^Case$/i }).click();
  await page.getByRole("menuitem", { name: /Open Demo Case/i }).click();

  await expect(page.getByTestId("kpi-row")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("kpi-recoverable")).toHaveText("₹13,00,000");
  await expect(page.getByTestId("kpi-share")).toHaveText("41.9%");
  await expect(page.getByTestId("kpi-top-collector")).toHaveText("Z");
  await expect(page.getByTestId("kpi-topology")).toContainText(
    "13 accounts · 14 transactions"
  );
  await expect(page.getByTestId("alert-score-A1")).toHaveText("96.1");
  await expect(page.getByTestId("alert-card-A1")).toContainText(
    "Rohit K. Yadav"
  );
  await expect(page.getByTestId("nav-badge-alerts")).toHaveText("6");
  await expect(
    page.getByTestId("synthetic-disclaimer-footer")
  ).toContainText(/Synthetic demo data[.\s\u2014-]+no real persons or institutions/i);

  // 3. Navigate to Money-Flow Graph (Slim Summary Bar) -> Slide-in 440px Drawer + ESC close
  await page.getByRole("tab", { name: /Money-Flow Graph/i }).click();
  await expect(page.getByTestId("slim-summary-bar")).toBeVisible();
  await expect(page.getByTestId("cytoscape-canvas")).toBeVisible();
  await expect(
    page.getByText(/Investigation Graph • 13 Entities, 14 Links/i)
  ).toBeVisible();

  await page.getByRole("button", { name: /★ Bluepeak Enterprises/i }).first().click();
  await expect(page.getByTestId("node-inspector-panel")).toContainText(
    "Bluepeak Enterprises"
  );
  await expect(page.getByTestId("node-inspector-panel")).toContainText(
    "Bharat Nagarik Bank"
  );
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("node-inspector-panel")).toBeHidden();

  // 4. Copilot 12-column page at 1440px accepting friendly entity name "Bluepeak Enterprises"
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("tab", { name: /Copilot/i }).click();
  const copilotInput = page.getByLabel("Ask a read-only graph question");
  await copilotInput.fill("Who sent money to Bluepeak Enterprises in 24 hours?");
  await page.getByRole("button", { name: /Run Query/i }).click();
  await expect(page.getByTestId("copilot-result-card")).toContainText(
    "Sri Venkata Traders"
  );

  // 5. Freeze Prioritization at 1920px: Manual vs Kautilya hero, Group by bank + letter, What-If capped at ₹13,00,000, Approve All Freezes
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(page.getByTestId("golden-hour-clock")).toContainText(
    "Estimated leakage if unfrozen:"
  );
  await page.getByRole("tab", { name: /Freeze & What-If/i }).click();
  await expect(page.getByTestId("kpi-row")).toBeVisible();
  await expect(page.getByTestId("kpi-recoverable")).toHaveText("₹13,00,000");
  await page.getByRole("tab", { name: /^What-if$/i }).click();
  await expect(page.getByTestId("manual-vs-kautilya-card")).toBeVisible();
  await expect(page.getByTestId("whatif-immediate")).toHaveText("₹13,00,000");
  await expect(page.getByTestId("whatif-peak-chart")).toBeVisible();
  await expect(page.getByTestId("whatif-decay-chart")).toBeVisible();

  await page.getByRole("tab", { name: /^Requests$/i }).click();
  await page.getByRole("switch", { name: /Group by bank/i }).click();
  await expect(page.getByTestId("freeze-bank-table")).toContainText(
    "Bharat Nagarik Bank"
  );
  await page
    .getByRole("button", { name: /Generate freeze request letter/i })
    .first()
    .click();
  await expect(page.getByTestId("freeze-letter-modal")).toBeVisible();
  const [freezeDraftDl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTestId("download-freeze-letter-pdf-btn").click(),
  ]);
  expect(freezeDraftDl.suggestedFilename()).toContain(".pdf");
  const [freezeSignedDl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTestId("approve-sign-pdf-freeze_letter").click(),
  ]);
  expect(freezeSignedDl.suggestedFilename()).toContain("_signed.pdf");
  await expect(page.getByTestId("signed-pdf-status-freeze_letter")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("freeze-letter-modal")).toBeHidden();
  await page.getByRole("switch", { name: /Group by bank/i }).click();

  await page.getByRole("button", { name: /Approve All Freezes/i }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: /Confirm & Record Approval/i }).click();

  await expect(page.getByTestId("freeze-approval-confirmation")).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByTestId("hash-chain-badge")).toContainText(
    "Hash Chain Verified"
  );

  // 5b. Victim Refunds: verify Traced & Loss pro-rata tables + Officer's Report audit log
  await page.getByRole("tab", { name: /Victim Refunds/i }).click();
  await expect(page.getByTestId("attribution-total-held")).toHaveText("₹13,00,000");
  await expect(page.getByTestId("victim-share-V1")).toHaveText("₹3,24,397");
  await page.getByTestId("method-btn-loss").click();
  await expect(page.getByTestId("victim-share-V1")).toHaveText("₹3,35,484");
  await page.getByTestId("method-btn-traced").click();
  await page.getByTestId("victim-report-btn-V1").click();
  await expect(page.getByTestId("victim-officer-report-modal")).toBeVisible();
  const [victimPdfDl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTestId("print-officer-report-btn").click(),
  ]);
  expect(victimPdfDl.suggestedFilename()).toContain(".pdf");
  await page.getByTestId("victim-report-consolidated-toggle").click();
  const [consolidatedPdfDl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTestId("print-officer-report-btn").click(),
  ]);
  expect(consolidatedPdfDl.suggestedFilename()).toContain("consolidated");
  await page.getByRole("button", { name: /^Close$/i }).click();
  await expect(page.getByTestId("victim-officer-report-modal")).toBeHidden();

  // 5c. Crypto Watchlist: verify fictional VASP names and Draft STR PDF download
  await page.getByRole("tab", { name: /Crypto Watchlist/i }).click();
  await expect(page.getByTestId("synthetic-watchlist-badge")).toBeVisible();
  await expect(page.getByTestId("crypto-match-OFFRAMP")).toContainText("CoinHaven");
  const [strPdfDl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTestId("print-str-btn").click(),
  ]);
  expect(strPdfDl.suggestedFilename()).toContain("draft_str");

  // 6. Evidence & Audit: KPI cards hidden, Simulate tampering -> Restore -> Verify chain & Dossier PDF
  await page.getByRole("tab", { name: /Evidence & Audit/i }).click();
  await expect(page.getByTestId("kpi-row")).toBeHidden();
  await expect(page.getByTestId("slim-summary-bar")).toBeHidden();
  await expect(page.getByTestId("evidence-chain-status")).toContainText("INTACT");
  await page.getByTestId("export-dossier-btn").click();
  await expect(page.getByTestId("evidence-dossier-modal")).toBeVisible();
  const [dossierPdfDl] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTestId("print-dossier-btn").click(),
  ]);
  expect(dossierPdfDl.suggestedFilename()).toContain("evidence_dossier");
  await page.getByRole("button", { name: /^Close$/i }).click();
  await expect(page.getByTestId("evidence-dossier-modal")).toBeHidden();
  await page.getByTestId("simulate-tampering-btn").click();
  await expect(page.getByTestId("evidence-chain-status")).toContainText("TAMPERED");
  await page.getByTestId("restore-chain-btn").click();
  await expect(page.getByTestId("evidence-chain-status")).toContainText("INTACT");
  await page.getByRole("button", { name: /Verify chain/i }).click();

  // 7. Toggle Performance mode inside Case menu -> verifies solid fallback & backdrop toggle
  await page.getByRole("button", { name: /^Case$/i }).click();
  await page.getByTestId("performance-mode-toggle").click();
  await expect(page.locator("html")).toHaveClass(/k-perf-mode/);
  await page.getByRole("button", { name: /^Case$/i }).click();
  await page.getByTestId("performance-mode-toggle").click();
  await expect(page.locator("html")).not.toHaveClass(/k-perf-mode/);

  // 8. Launch Guided Demo overlay from Header, then Sign Out
  await page.getByTestId("user-menu-trigger").click();
  await page.getByRole("button", { name: /Guided Demo/i }).click();
  await expect(page.getByTestId("guided-demo-overlay")).toBeVisible();
  await page.getByRole("button", { name: /Close Guided Demo/i }).click();
  await expect(page.getByTestId("guided-demo-overlay")).toBeHidden();
  await page.getByTestId("user-menu-trigger").click();
  await page.getByRole("button", { name: /Sign Out/i }).click();
  await expect(page.getByTestId("login-page")).toBeVisible();
});
