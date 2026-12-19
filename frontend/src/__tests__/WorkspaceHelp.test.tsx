import { GuidedDemoOverlay } from "../components/common/GuidedDemoOverlay";
import { afterEach, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WorkspaceHelp, speakLocal } from "../components/layout/WorkspaceHelp";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("scopes guide completion to an operator", async () => {
  const user = userEvent.setup();
  const first = render(<WorkspaceHelp username="one" count={0}/>);
  expect(screen.getByTestId("first-guide")).toHaveTextContent("Cases & intake");
  await user.click(screen.getByText("Skip"));
  first.unmount();
  const second = render(<WorkspaceHelp username="one" count={0}/>);
  expect(screen.queryByTestId("first-guide")).toBeNull();
  await user.click(screen.getByText("Help"));
  expect(screen.getByTestId("first-guide")).toBeVisible();
  second.unmount();
  render(<WorkspaceHelp username="two" count={0}/>);
  expect(screen.getByTestId("first-guide")).toBeVisible();
});

it("speaks only generic counts via local voices and respects mute and replay", async () => {
  const user = userEvent.setup();
  const speak = vi.fn();
  vi.stubGlobal("speechSynthesis", {speak, cancel:vi.fn(), getVoices:()=>[
    {lang:"en-IN",localService:false},{lang:"en-IN",localService:true}
  ]});
  vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text:string) {} });
  const view = render(<WorkspaceHelp username="one" count={2} caseId="private-case"/>);
  expect(speak.mock.calls[0][0].voice.localService).toBe(true);
  expect(speak.mock.calls[0][0].text).toContain("High-risk accounts");
  expect(speak.mock.calls[0][0].text).not.toContain("private-case");
  await user.click(screen.getByLabelText("Replay alert"));
  await user.click(screen.getByLabelText("Mute alerts"));
  view.rerender(<WorkspaceHelp username="one" count={4} caseId="private-case"/>);
  expect(speak).toHaveBeenCalledTimes(2);
  expect(screen.getByLabelText("Replay alert")).toBeDisabled();
  vi.stubGlobal("speechSynthesis", {speak, getVoices:()=>[{lang:"en-IN",localService:false}]});
  speakLocal("test");
  expect(speak).toHaveBeenCalledTimes(2);
});

it("keeps case audio playing when the inactive tour receives case data", () => {
  const cancel = vi.fn();
  vi.stubGlobal("speechSynthesis", { cancel });
  vi.stubGlobal("SpeechSynthesisUtterance", class {});
  render(<GuidedDemoOverlay open={false} hasCaseLoaded onClose={vi.fn()}
    onLoadDemo={vi.fn()} onNavigateTab={vi.fn()} totalRecoverable={1300000} recoveryShare={0.42}/>);
  expect(cancel).not.toHaveBeenCalled();
});
