import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { Findings, LocalBrief } from "../components/copilot/LocalBrief";
import { CopilotPanel } from "../components/copilot/CopilotPanel";
import { apiHttp } from "../api/client";

vi.mock("../api/client", () => ({ apiHttp: { get: vi.fn(), post: vi.fn() } }));

it("opens the cited record and inspects its account", async () => {
  const inspect = vi.fn();
  render(<Findings inspect={inspect} result={{mode:"colab", elapsed_ms:1000, text:"", reason:"",
    metrics:{requests:1,generated:1,fallbacks:0,elapsed_ms:1000},
    sections:[{source:1,text:"Check the transfer."}],
    sources:[{label:"Ledger",detail:"Transfer TX-1",account:"Z"}]}}/>);
  await userEvent.click(screen.getByText("E1 · Ledger", {selector:"summary"}));
  await userEvent.click(screen.getByText("Inspect Z in graph"));
  expect(inspect).toHaveBeenCalledWith("Z");
});

it("supports manual exchange without notebook network access", async () => {
  const user = userEvent.setup();
  vi.mocked(apiHttp.get).mockResolvedValue({data:{state:"ready"}});
  vi.mocked(apiHttp.post).mockResolvedValueOnce({data:{cell:"demo cell"}})
    .mockResolvedValueOnce({data:{text:"Test answer",sources:[{label:"Ledger",detail:"Test source"}]}});
  render(<CopilotPanel caseId="demo" role="investigator" loading={false} result={null}
    onHighlightInGraph={vi.fn()} onRunQuery={vi.fn()}/>);
  await user.click(screen.getByText(/Connect Colab/));
  await user.click(screen.getByText("Manual transfer"));
  await user.click(screen.getByText("Prepare notebook cell"));
  expect(await screen.findByLabelText("Prepared notebook cell")).toHaveValue("demo cell");
  await user.type(screen.getByLabelText("Colab JSON output"), "reply");
  await user.click(screen.getByText("Check answer"));
  expect(await screen.findByText("Test answer")).toBeVisible();
});

it("uses a connected pairing for guided briefs and shows the responding model", async () => {
  const user = userEvent.setup();
  vi.mocked(apiHttp.get).mockResolvedValue({data: {state: "ready"}});
  vi.mocked(apiHttp.post)
    .mockResolvedValueOnce({data: {key:"temporary",cell:"demo"}})
    .mockResolvedValueOnce({data: {state:"connected",gpu:"A100"}})
    .mockResolvedValueOnce({data: {mode:"colab",elapsed_ms:3500,text:"Pending.",sources:[],
      performance:{gpu:"A100",tps:20,tokens:60,seconds:3}}});
  render(<CopilotPanel caseId="demo" role="investigator" loading={false} result={null}
    onHighlightInGraph={vi.fn()} onRunQuery={vi.fn()}/>);
  await user.click(screen.getByText(/Connect Colab/));
  await user.click(screen.getByText("Create pairing code"));
  expect(await screen.findByText(/Colab connected/)).toBeVisible();
  await user.click(screen.getByText(/10 guided tools/));
  await user.click(screen.getByText("Generate brief"));
  expect(await screen.findByText(/20 tokens\/s/)).toBeVisible();
  expect(apiHttp.post).toHaveBeenCalledWith("/cases/demo/copilot/brief",
    expect.objectContaining({colab_key:"temporary"}),expect.anything());
});

it("keeps guided tools inside Copilot and explains a free-form question", async () => {
  const user = userEvent.setup();
  vi.mocked(apiHttp.get).mockResolvedValue({data:{state:"ready"}});
  vi.mocked(apiHttp.post).mockResolvedValue({data:{
    mode:"qwen", text:"Z received the funds.", sources:[{label:"Ledger", detail:"Transfer to Z"}],
  }});
  render(<CopilotPanel caseId="demo" role="investigator" loading={false} result={null}
    onHighlightInGraph={vi.fn()} onRunQuery={vi.fn().mockResolvedValue({accepted:false})}/>);
  const tools = screen.getByText(/10 guided tools/);
  expect(tools.closest("details")).not.toHaveAttribute("open");
  const input = screen.getByRole("textbox", {name: /Ask a read-only graph question/});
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
