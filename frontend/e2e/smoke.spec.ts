import { expect, test } from "@playwright/test";

test("end-to-end hackathon flow: login -> custom upload -> demo graph 13 nodes -> copilot -> freeze ₹13,00,000 -> approve & guided tour", async ({
  page,
}) => {
  await page.goto("/");

  // 0. Quick demo sign in via Operator Login Gate
  await expect(page.getByTestId("login-page")).toBeVisible();
  await page.getByTestId("quick-login-supervisor").click();

  // 1. Open Ingestion via Case dropdown menu, verify Case Vault & upload custom CSV
  await page.getByRole("button", { name: /^Case$/i }).click();
  await page.getByRole("menuitem", { name: /Upload \/ Cases/i }).click();
  await expect(page.getByTestId("ingestion-studio")).toBeVisible();
  await expect(page.getByTestId("preset-card-demo_case")).toContainText(
    "Recommended"
  );

  await page.getByRole("tab", { name: /Custom File Upload/i }).click();
  await page.getByRole("button", { name: /Fill Sample CSV Ledger/i }).click();
  await page.getByRole("button", { name: /Analyze & Launch Case/i }).click();
  await expect(page.getByTestId("ingestion-report-banner")).toContainText(
    "₹6,30,000",
    { timeout: 15_000 }
  );
  await expect(page.getByTestId("kpi-top-collector")).toHaveText("COL_APEX");

  // 2. Load Canonical Demo Case from Case menu
  await page.getByRole("button", { name: /^Case$/i }).click();
  await page.getByRole("menuitem", { name: /Load Demo Case/i }).click();

  await expect(page.getByTestId("kpi-recoverable")).toHaveText("₹13,00,000", {
    timeout: 15_000,
  });
  await expect(page.getByTestId("kpi-share")).toHaveText("41.9%");
  await expect(page.getByTestId("kpi-top-collector")).toHaveText("Z");
  await expect(page.getByTestId("kpi-topology")).toContainText(
    "13 nodes · 14 edges"
  );
  await expect(page.getByTestId("alert-score-A1")).toHaveText("96.1");

  // 3. Navigate to Money-Flow Graph and verify 13 entities + Z inspector
  await page.getByRole("tab", { name: /Money-Flow Graph/i }).click();
  await expect(page.getByTestId("cytoscape-canvas")).toBeVisible();
  await expect(
    page.getByText(/Investigation Graph • 13 Entities, 14 Links/i)
  ).toBeVisible();

  await page.getByRole("button", { name: "★ Z" }).first().click();
  await expect(page.getByTestId("node-inspector-panel")).toContainText(
    "Top Collector"
  );

  // 4. Copilot question "Who sent money to Z in 24 hours?"
  await page.getByRole("tab", { name: /Copilot/i }).click();
  const copilotInput = page.getByLabel("Ask a read-only graph question");
  await copilotInput.fill("Who sent money to Z in 24 hours?");
  await page.getByRole("button", { name: /Run Query/i }).click();
  await expect(page.getByTestId("copilot-result-card")).toContainText("CO_X");

  // 5. Freeze Prioritization shows ₹13,00,000 & What-If capped at ₹13,00,000
  await page.getByRole("tab", { name: /Freeze & What-If/i }).click();
  await expect(page.getByTestId("freeze-total-recoverable")).toHaveText(
    "₹13,00,000"
  );
  await expect(page.getByTestId("whatif-immediate")).toHaveText("₹13,00,000");

  await page.getByRole("button", { name: /Approve All Freezes/i }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: /Confirm & Record Approval/i }).click();

  await expect(page.getByTestId("freeze-approval-confirmation")).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByTestId("hash-chain-badge")).toContainText(
    "Hash Chain Verified"
  );

  // 6. Launch Guided 30-second Demo overlay from Header
  await page.getByRole("button", { name: /Guided Demo/i }).click();
  await expect(page.getByTestId("guided-demo-overlay")).toBeVisible();
});
