import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AdminAudit } from "../components/auth/AdminAudit";
import { fetchAccessPage } from "../api/client";

vi.mock("../api/client", () => ({
  fetchAccessPage: vi.fn(),
  extractApiError: () => "Could not load audit",
}));

it("shows blocked activity, pages, filters and signs out", async () => {
  const load = vi.mocked(fetchAccessPage);
  const logout = vi.fn();
  load.mockResolvedValueOnce({ before: 5, events: [
    {id: 5, actor: "officer", role: "investigator", occurred_at: "2026-12-19T08:30:00Z",
      resource: "case-abcd", action: "GET /cases/{case_id}/graph", status: 403},
  ]}).mockResolvedValue({ before: null, events: [] });
  render(<AdminAudit name="Auditor" onLogout={logout} />);
  expect(await screen.findByText("403 · Denied")).toBeInTheDocument();
  fireEvent.click(screen.getByText("Older"));
  await waitFor(() => expect(load).toHaveBeenCalledWith("all", 5));
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "limited" } });
  await waitFor(() => expect(load).toHaveBeenCalledWith("limited", undefined));
  expect(await screen.findByText("No matching activity.")).toBeInTheDocument();
  fireEvent.click(screen.getByText("Sign out"));
  expect(logout).toHaveBeenCalledOnce();
});
