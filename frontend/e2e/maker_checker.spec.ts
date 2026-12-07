import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect, test } from "@playwright/test";

test("maker-checker freeze approval flow: investigator submits -> supervisor approves -> signed letters downloaded -> dispatch & logout", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const backendDir = path.resolve(process.cwd(), "..", "backend");
  const stamp = Date.now();
  const invUser = `e2e_inv_${stamp}`;
  const supUser = `e2e_sup_mc_${stamp}`;
  const pass = "StrongE2EPass#2026";

  execFileSync("python", ["-m", "kautilya.auth.cli", "init-keys"], {
    cwd: backendDir,
    stdio: "inherit",
  });
  for (const [u, r, name, badge] of [
    [invUser, "investigator", "Insp. Kavita Rao", "INV-MC-01"],
    [supUser, "supervisor", "SP. Devendra Kulkarni", "SUP-MC-01"],
  ]) {
    execFileSync(
      "python",
      [
        "-m",
        "kautilya.auth.cli",
        "create-user",
        "--username",
        u,
        "--role",
        r,
        "--display-name",
        name,
        "--badge-id",
        badge,
        "--password",
        pass,
      ],
      { cwd: backendDir, stdio: "inherit" }
    );
  }

  await page.setViewportSize({ width: 1440, height: 900 });

  // ── 1. Investigator signs in & submits freeze request ──
  await page.goto("/?view=login");
  await page.getByTestId("login-username-input").fill(invUser);
  await page.getByTestId("login-password-input").fill(pass);
  await page.getByTestId("login-password-submit").click();

  await expect(page.getByTestId("totp-qr-image")).toBeVisible();
  await page.getByTestId("totp-manual-key-btn").click();
  const invSecret = (
    await page.getByTestId("totp-manual-key").innerText()
  ).trim();
  const invOtp = execFileSync(
    "python",
    ["-c", `import pyotp; print(pyotp.TOTP("${invSecret}").now())`],
    { cwd: backendDir }
  )
    .toString()
    .trim();
  await page.getByTestId("totp-code-input").fill(invOtp);
  await expect(page.getByTestId("signed-in-role-badge")).toHaveText(
    "investigator"
  );

  // Load Demo Case & open Freeze & What-If
  await page.getByRole("button", { name: /^Case$/i }).click();
  await page.getByRole("menuitem", { name: /Open Demo Case/i }).click();
  await expect(page.getByTestId("kpi-recoverable")).toHaveText("₹13,00,000", {
    timeout: 15_000,
  });

  await page.getByRole("tab", { name: /Freeze & What-If/i }).click();
  await expect(page.getByTestId("maker-checker-panel")).toBeVisible();
  await expect(page.getByTestId("mc-submit-form")).toBeVisible();

  // Fill investigator note & submit
  const noteText = `E2E Maker-Checker submission ${stamp}: 4 mules into Collector Z.`;
  await page.getByTestId("mc-note-input").fill(noteText);
  await page.getByTestId("mc-submit-btn").click();

  await expect(page.getByTestId("mc-selected-status")).toHaveText("SUBMITTED", {
    timeout: 10_000,
  });
  await expect(page.getByTestId("mc-snapshot-hash")).toBeVisible();
  await expect(page.getByTestId("mc-signed-letters-list")).toBeHidden();
  await page.screenshot({
    path: "C:/Users/danni/.gemini/antigravity/brain/25c4fa07-008d-4b9c-b1a5-b6d13f78e49a/mc-investigator-dark.png",
  });

  const cardTestId = await page
    .locator('[data-testid^="mc-request-card-"]')
    .first()
    .getAttribute("data-testid");
  const requestId = (cardTestId ?? "").replace(/^mc-request-card-/, "");

  // Investigator signs out
  await page.getByTestId("user-menu-trigger").click();
  await page.getByRole("button", { name: /Sign Out/i }).click();
  await expect(page.getByTestId("login-page")).toBeVisible();

  // ── 2. Supervisor signs in, reviews snapshot, approves, downloads signed PDF & logs out ──
  await page.getByTestId("login-username-input").fill(supUser);
  await page.getByTestId("login-password-input").fill(pass);
  await page.getByTestId("login-password-submit").click();

  await expect(page.getByTestId("totp-qr-image")).toBeVisible();
  await page.getByTestId("totp-manual-key-btn").click();
  const supSecret = (
    await page.getByTestId("totp-manual-key").innerText()
  ).trim();
  const supOtp = execFileSync(
    "python",
    ["-c", `import pyotp; print(pyotp.TOTP("${supSecret}").now())`],
    { cwd: backendDir }
  )
    .toString()
    .trim();
  await page.getByTestId("totp-code-input").fill(supOtp);
  await expect(page.getByTestId("signed-in-role-badge")).toHaveText(
    "supervisor"
  );

  await page.getByRole("button", { name: /^Case$/i }).click();
  await page.getByRole("menuitem", { name: /Open Demo Case/i }).click();
  await expect(page.getByTestId("kpi-recoverable")).toHaveText("₹13,00,000", {
    timeout: 15_000,
  });

  await page.getByRole("tab", { name: /Freeze & What-If/i }).click();
  await expect(page.getByTestId("mc-approval-queue")).toBeVisible();

  await page.getByTestId(`mc-request-card-${requestId}`).click();
  await expect(page.getByTestId("mc-review-panel")).toContainText(noteText);
  await expect(page.getByTestId("mc-snapshot-box")).toBeVisible();

  await page
    .getByTestId("mc-review-reason-input")
    .fill("Snapshot hash, conservation, and Merkle root verified.");
  await page.getByTestId("mc-approve-btn").click();

  await expect(page.getByTestId("mc-selected-status")).toHaveText(
    "LETTERS_SIGNED",
    { timeout: 45_000 }
  );
  await expect(page.getByTestId("mc-signed-letters-list")).toBeVisible();
  await page.screenshot({
    path: "C:/Users/danni/.gemini/antigravity/brain/25c4fa07-008d-4b9c-b1a5-b6d13f78e49a/mc-supervisor-dark.png",
  });

  // Verify Light theme appearance on the Supervisor Review Dossier, then restore Dark
  await page.getByTestId("user-menu-trigger").click();
  await page.getByTestId("theme-option-light").click();
  await page.keyboard.press("Escape");
  await page.screenshot({
    path: "C:/Users/danni/.gemini/antigravity/brain/25c4fa07-008d-4b9c-b1a5-b6d13f78e49a/mc-supervisor-light.png",
  });
  await page.getByTestId("user-menu-trigger").click();
  await page.getByTestId("theme-option-dark").click();
  await page.keyboard.press("Escape");

  const [signedLetterDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.locator('[data-testid^="mc-download-letter-"]').first().click(),
  ]);
  expect(signedLetterDownload.suggestedFilename()).toContain("_signed.pdf");

  // Supervisor marks letters dispatched -> HOLD_ACTIVE
  await page.getByTestId("mc-dispatch-btn").click();
  await expect(page.getByTestId("mc-selected-status")).toHaveText(
    "HOLD_ACTIVE",
    { timeout: 10_000 }
  );

  // Supervisor logs out
  await page.getByTestId("user-menu-trigger").click();
  await page.getByRole("button", { name: /Sign Out/i }).click();
  await expect(page.getByTestId("login-page")).toBeVisible();
});
