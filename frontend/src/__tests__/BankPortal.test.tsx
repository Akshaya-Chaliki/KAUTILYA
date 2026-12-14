import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { apiHttp } from "../api/client";
import { BankPortal } from "../components/freeze/BankPortal";

it("sends only the partial amount and shows the receipt after bank acceptance", async () => {
  const user = userEvent.setup();
  const post = vi.spyOn(apiHttp, "post")
    .mockResolvedValueOnce({data: {bank:"Kaveri", request_id:"R1", targets:{A1:500}}})
    .mockResolvedValueOnce({data: {decision:"Partial", total:250, receipt:"AA=="}});
  try {
    render(<BankPortal token="test" />);
    await user.type(await screen.findByRole("spinbutton"), "250");
    await user.type(screen.getByLabelText("Bank reference"), "REF_001");
    await user.type(screen.getByLabelText("Reason"), "Available balance");
    await user.click(screen.getByRole("button", {name:/Submit response/}));
    expect(await screen.findByText(/Download acknowledgment PDF/)).toBeInTheDocument();
    expect(post).toHaveBeenLastCalledWith("/freeze-requests/bank/respond", {
      token:"test", amounts:{A1:250}, reference:"REF_001", reason:"Available balance"
    });
  } finally { post.mockRestore(); }
});
