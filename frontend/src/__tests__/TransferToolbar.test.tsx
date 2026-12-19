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
