import { useState } from "react";
import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TransferToolbar } from "../components/graph/TransferToolbar";
import { emptyFilters } from "../components/graph/trailFilters";

it("focuses the first field, describes validation and returns focus on Escape", async () => {
  const user = userEvent.setup();
  render(<TransferToolbar filters={{...emptyFilters, minimum: "20", maximum: "10"}}
    visible={0} total={14} exits={[]} onChange={vi.fn()} onSelectExit={vi.fn()}/>);
  const button = screen.getByRole("button", {name: "Amount"});
  button.focus();
  await user.keyboard("{Enter}");
  const field = screen.getByRole("spinbutton", {name: /Minimum/});
  expect(document.activeElement).toBe(field);
  expect(field.getAttribute("aria-invalid")).toBe("true");
  expect(field.getAttribute("aria-describedby")?.split(" ")).toContain(screen.getByRole("alert").id);
  await user.keyboard("{Escape}");
  expect(document.activeElement).toBe(button);
  await user.click(screen.getByRole("button", {name: "Hops"}));
  expect(screen.getByLabelText(/Max hops/).getAttribute("aria-invalid")).toBe("false");
});

function FilterExample() {
  const [filters, setFilters] = useState({
    ...emptyFilters, start: "2026-12-10", end: "2026-12-01", hops: "0",
  });
  return <TransferToolbar filters={filters} onChange={setFilters}
    visible={14} total={14} exits={[]} onSelectExit={vi.fn()}/>;
}

it("keeps validation and keyboard focus with the active date and hop controls", async () => {
  const user = userEvent.setup();
  render(<FilterExample/>);
  for (const [name, label, message] of [
    ["Date", "From date", "Start date is after end date."],
    ["Hops", "Max hops from victim", "Choose at least one hop."],
  ]) {
    const button = screen.getByRole("button", {name});
    button.focus();
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(screen.getByLabelText(label));
    expect(screen.getByRole("alert").textContent).toBe(message);
    await user.keyboard("{Escape}");
    expect(document.activeElement).toBe(button);
    screen.getByRole("button", {name: "Remove " + label}).focus();
    await user.keyboard("{Enter}");
    expect(document.activeElement).toBe(button);
  }
  expect(screen.queryByRole("alert")).toBeNull();
});

it("returns focus to Amount after clearing filters before opening a panel", async () => {
  const user = userEvent.setup();
  render(<FilterExample/>);
  screen.getByRole("button", {name: "Clear all"}).focus();
  await user.keyboard("{Enter}");
  expect(document.activeElement).toBe(screen.getByRole("button", {name: "Amount"}));
  expect(screen.queryByRole("alert")).toBeNull();
});
