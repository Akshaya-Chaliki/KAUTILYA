import { expect, test } from "@playwright/test";

test("5-minute end-to-end demo flow: load -> graph 13 nodes -> copilot -> freeze ₹13,00,000 -> approve as supervisor", async ({
  page,
}) => {
  await page.goto("/");

  // Ensure supervisor role is active
  await page.getByLabel("Active Role").selectOption("supervisor");

  // 1. Load demo case
  await page.getByRole("button", { name: /Load Demo Case/i }).first().click();

  // Wait for case data & Alert Queue (A1 96.1 / 0.968)
  await expect(page.getByTestId("kpi-recoverable")).toHaveText("₹13,00,000", {
    timeout: 15_000,
  });
  await expect(page.getByTestId("kpi-share")).toHaveText("41.9%");
  await expect(page.getByTestId("kpi-top-collector")).toHaveText("Z");
  await expect(page.getByTestId("kpi-topology")).toContainText(
    "13 nodes · 14 edges"
  );
  await expect(page.getByTestId("alert-score-A1")).toHaveText("96.1");

  // 2. Navigate to Money-Flow Graph and verify 13 entity buttons + Z inspector
  await page.getByRole("tab", { name: /Money-Flow Graph/i }).click();
  await expect(page.getByTestId("cytoscape-canvas")).toBeVisible();
  await expect(page.getByText(/Investigation Graph • 13 Entities, 14 Links/i)).toBeVisible();

  await page.getByRole("button", { name: "★ Z" }).first().click();
  await expect(page.getByTestId("node-inspector-panel")).toContainText("Top Collector");

  // 3. Copilot question "Who sent money to Z in 24 hours?"
  await page.getByRole("tab", { name: /Copilot/i }).click();
  const copilotInput = page.getByLabel("Ask a read-only graph question");
  await copilotInput.fill("Who sent money to Z in 24 hours?");
  await page.getByRole("button", { name: /Run Query/i }).click();
  await expect(page.getByTestId("copilot-result-card")).toContainText("CO_X");

  // 4. Freeze List shows ₹13,00,000 & approve as supervisor
  await page.getByRole("tab", { name: /Freeze & What-If/i }).click();
  await expect(page.getByTestId("freeze-total-recoverable")).toHaveText(
    "₹13,00,000"
  );

  await page.getByRole("button", { name: /Approve Freezes/i }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: /Confirm & Record Approval/i }).click();

  await expect(page.getByTestId("freeze-approval-confirmation")).toBeVisible({
    timeout: 10_000,
  });
  await expect(page.getByTestId("hash-chain-badge")).toContainText(
    "Hash Chain Verified"
  );
});
