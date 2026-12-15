import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { LocalBrief } from "../components/copilot/LocalBrief";
import { CopilotPanel } from "../components/copilot/CopilotPanel";
import { apiHttp } from "../api/client";

vi.mock("../api/client", () => ({ apiHttp: { get: vi.fn(), post: vi.fn() } }));

it("keeps guided tools inside Copilot and explains a free-form question", async () => {
  const user = userEvent.setup();
  vi.mocked(apiHttp.get).mockResolvedValue({data:{state:"ready"}});
  vi.mocked(apiHttp.post).mockResolvedValue({data:{
    mode:"qwen", text:"Z received the funds.", sources:[{label:"Ledger", detail:"Transfer to Z"}],
  }});
  render(<CopilotPanel caseId="demo" role="investigator" loading={false} result={null}
    onHighlightInGraph={vi.fn()} onRunQuery={vi.fn().mockResolvedValue({accepted:false})}/>);
  const tools = screen.getByText(/Six guided tools/);
  expect(tools.closest("details")).not.toHaveAttribute("open");
  const input = screen.getByRole("textbox");
  await user.clear(input);
  await user.type(input, "Explain Z");
  await user.click(screen.getByText("Run Query"));
  expect(await screen.findByText("Z received the funds.")).toBeVisible();
  expect(apiHttp.post).toHaveBeenCalledWith("/cases/demo/copilot/brief",
    {task:"ask",question:"Explain Z"},expect.anything());
  await user.click(tools);
  expect(screen.getByText("Generate brief")).toBeVisible();
});

it("explains an outdated API and recovers on refresh", async () => {
  vi.mocked(apiHttp.get)
    .mockRejectedValueOnce({isAxiosError: true, response: {status: 404}})
    .mockResolvedValueOnce({data: {state: "ready"}});
  render(<LocalBrief caseId="demo" accounts={[]} targets={[]} inspect={vi.fn()} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Restart the Kautilya backend");
  await userEvent.click(screen.getByTitle("Refresh local model status"));
  expect(await screen.findByText(/Qwen3 4B · Installed/)).toBeInTheDocument();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("scopes freeze drafts to candidates and shows fallback records", async () => {
  const user = userEvent.setup();
  vi.mocked(apiHttp.get).mockResolvedValue({ data: { state: "offline" } });
  vi.mocked(apiHttp.post).mockResolvedValue({data: {
    mode:"template", reason:"Local Qwen unavailable", elapsed_ms:24,
    sources:[{label:"Freeze review", detail:"Z pending"}],
  }});
  render(<LocalBrief caseId="demo" accounts={["A", "Z"]} targets={["Z"]} inspect={vi.fn()} />);
  await user.click(screen.getByText("Freeze rationale"));
  expect(screen.getByRole("combobox")).toHaveValue("Z");
  await user.click(screen.getByText("Generate brief"));
  expect(await screen.findByText(/Z pending/)).toBeInTheDocument();
  expect(apiHttp.post).toHaveBeenCalledWith("/cases/demo/copilot/brief",
    {task:"freeze",account:"Z",question:""},expect.anything());
  await user.click(screen.getByText("Legal search"));
  expect(screen.queryByText(/Z pending/)).toBeNull();
  expect(screen.getByText("Generate brief")).toBeDisabled();
});
