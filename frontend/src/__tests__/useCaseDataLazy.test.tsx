import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
    AccountDetailResponse,
    AgentsTraceResponse,
    AlertsResponse,
    CryptoWatchlistResponse,
    FreezeListResponse,
    GraphResponse,
    LegalRagResponse,
} from "../api/types";
import { useCaseData } from "../hooks/useCaseData";

const apiMocks = vi.hoisted(() => ({
    loadDemoCase: vi.fn(),
    getCaseSummary: vi.fn(),
    getAlerts: vi.fn(),
    getGraph: vi.fn(),
    getFreezeList: vi.fn(),
    getAttribution: vi.fn(),
    getReplay: vi.fn(),
    getWhatIf: vi.fn(),
    verifyAudit: vi.fn(),
    getAgentsTrace: vi.fn(),
    getEvidenceAudit: vi.fn(),
    getCryptoWatchlist: vi.fn(),
    getLegalRag: vi.fn(),
    getAccountDetail: vi.fn(),
    listPresets: vi.fn(),
    fetchSupervisorStats: vi.fn(),
    runCopilotQuery: vi.fn(),
    loadPresetCase: vi.fn(),
    uploadCustomCase: vi.fn(),
    generateSyntheticCase: vi.fn(),
    getPresetFiles: vi.fn(),
    extendCaseHold: vi.fn(),
    coverHoldLegalDirection: vi.fn(),
    generateAttributionReport: vi.fn(),
}));

vi.mock("../api/client", () => ({
    ...apiMocks,
    extractApiError: (err: unknown) =>
        err instanceof Error ? err.message : "API error",
}));

const ALERTS_OK: AlertsResponse = {
    case_id: "case-1",
    alerts: [
        {
            account_id: "Z",
            risk_score: 96.1,
            rules: [],
            role: "control",
            inflow: 100000,
            outflow: 10000,
            ptr: 0.1,
            dwell_minutes: 12,
            risk_level: "HIGH",
            alert_text: "HIGH RISK — Z",
            shap_reasons: [],
        },
    ],
};

const GRAPH_OK: GraphResponse = {
    case_id: "case-1",
    nodes: [{ data: { id: "Z", type: "control", risk_score: 96.1, inflow: 100000, outflow: 10000 } }],
    edges: [],
    top_collector: "Z",
    victim_offramp_paths: [],
};

const FREEZE_OK: FreezeListResponse = {
    case_id: "case-1",
    total_recoverable: 90000,
    recovery_share: 0.9,
    freeze_list: [{ account_id: "Z", balance: 90000, risk: 96.1, priority: 100 }],
    approved_accounts: [],
    holds: [],
};

const CRYPTO_OK: CryptoWatchlistResponse = {
    case_id: "case-1",
    is_synthetic: true,
    matched_count: 0,
    matches: [],
};

const AGENTS_OK: AgentsTraceResponse = {
    case_id: "case-1",
    case_status: "AWAITING_APPROVAL",
    approval_granted: false,
    approved_by: null,
    approval_timestamp: null,
    approved_accounts: [],
    agents: [],
    step_logs: [],
    legal_notices: [],
    final_report: null,
};

function deferred<T>() {
    let resolve!: (val: T) => void;
    let reject!: (err: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
}

beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.loadDemoCase.mockResolvedValue({
        case_id: "case-1",
        num_transactions: 14,
        num_accounts: 13,
    });
    apiMocks.listPresets.mockResolvedValue({ presets: [] });
    apiMocks.fetchSupervisorStats.mockResolvedValue({
        cases_total: 1,
        cases_solved: 0,
        active_holds_count: 0,
        total_recoverable_inr: 90000,
        total_frozen_inr: 0,
        pending_approvals_count: 0,
        signed_letters_count: 0,
        dispatched_packets_count: 0,
        audit_records_count: 1,
        audit_chain_valid: true,
        staff_counts: { total: 1, supervisors: 1, investigators: 0, viewers: 0 },
        staff_roster: [],
        pending_requests: [],
        masked: false,
    });
    apiMocks.verifyAudit.mockResolvedValue({
        valid: true,
        tampered_index: null,
        total_records: 1,
        latest_hash: "abc",
    });
    apiMocks.getAlerts.mockResolvedValue(ALERTS_OK);
    apiMocks.getGraph.mockResolvedValue(GRAPH_OK);
    apiMocks.getFreezeList.mockResolvedValue(FREEZE_OK);
    apiMocks.getCryptoWatchlist.mockResolvedValue(CRYPTO_OK);
    apiMocks.getAgentsTrace.mockResolvedValue(AGENTS_OK);
});

describe("useCaseData on-demand loading and staleness guards", () => {
    it("loads only alerts-tab dependencies on demo open and reuses cache across tab hops", async () => {
        const { result } = renderHook(() => useCaseData("investigator", true));
        await waitFor(() => expect(apiMocks.listPresets).toHaveBeenCalledTimes(1));

        await act(async () => {
            await result.current.loadDemo("alerts");
        });

        expect(apiMocks.getAlerts).toHaveBeenCalledTimes(1);
        expect(apiMocks.getGraph).toHaveBeenCalledTimes(1);
        expect(apiMocks.getFreezeList).toHaveBeenCalledTimes(1);
        expect(apiMocks.getAttribution).not.toHaveBeenCalled();
        expect(apiMocks.getReplay).not.toHaveBeenCalled();
        expect(apiMocks.getWhatIf).not.toHaveBeenCalled();
        expect(apiMocks.getAgentsTrace).not.toHaveBeenCalled();
        expect(apiMocks.getEvidenceAudit).not.toHaveBeenCalled();
        expect(apiMocks.getCryptoWatchlist).not.toHaveBeenCalled();
        expect(apiMocks.getLegalRag).not.toHaveBeenCalled();

        // Switching away and returning to alerts uses the cached entry
        act(() => result.current.setActiveTab("copilot"));
        act(() => result.current.setActiveTab("alerts"));
        await waitFor(() => expect(result.current.activeTab).toBe("alerts"));
        expect(apiMocks.getAlerts).toHaveBeenCalledTimes(1);
    });

    it("isolates a failed lazy panel into an error state with working retry", async () => {
        apiMocks.getCryptoWatchlist.mockRejectedValueOnce(
            new Error("Watchlist offline")
        );
        const { result } = renderHook(() => useCaseData("investigator", true));

        await act(async () => {
            await result.current.loadDemo("alerts");
        });
        expect(result.current.panelStates.alerts.status).toBe("success");

        act(() => result.current.setActiveTab("crypto"));
        await waitFor(() =>
            expect(result.current.panelStates.crypto.status).toBe("error")
        );
        expect(result.current.panelStates.crypto.error).toBe("Watchlist offline");
        expect(result.current.panelStates.alerts.status).toBe("success");

        apiMocks.getCryptoWatchlist.mockResolvedValueOnce(CRYPTO_OK);
        await act(async () => {
            await result.current.retryPanel("crypto");
        });
        expect(result.current.panelStates.crypto.status).toBe("empty");
        expect(result.current.cryptoWatchlist).toEqual(CRYPTO_OK);
    });

    it("aborts and ignores stale selectAccount and searchLegalQuery responses", async () => {
        const firstAcct = deferred<AccountDetailResponse>();
        const secondAcct = deferred<AccountDetailResponse>();
        const signals: Array<AbortSignal | undefined> = [];

        apiMocks.getAccountDetail.mockImplementation(
            (_cid: string, aid: string, opts?: { signal?: AbortSignal }) => {
                signals.push(opts?.signal);
                return aid === "A1" ? firstAcct.promise : secondAcct.promise;
            }
        );

        const firstLegal = deferred<LegalRagResponse>();
        const secondLegal = deferred<LegalRagResponse>();
        apiMocks.getLegalRag.mockImplementation(
            (_cid: string, opts?: { query?: string }) =>
                opts?.query === "old" ? firstLegal.promise : secondLegal.promise
        );

        const { result } = renderHook(() => useCaseData("investigator", true));
        await act(async () => {
            await result.current.loadDemo("graph");
        });

        void act(() => {
            void result.current.selectAccount("A1");
        });
        void act(() => {
            void result.current.selectAccount("Z");
        });
        expect(signals[0]?.aborted).toBe(true);
        expect(signals[1]?.aborted).toBe(false);

        await act(async () => {
            secondAcct.resolve({
                case_id: "case-1",
                account_id: "Z",
                role: "control",
                balance: 90000,
                inflow: 100000,
                outflow: 10000,
                ptr: 0.1,
                retention: 0.9,
                dwell_minutes: 12,
                speed: 0.8,
                unrelated_senders: 2,
                fan_in: 2,
                risk_score: 96.1,
                risk_level: "HIGH",
                rules: [],
                shap_reasons: [],
                legal_citations: [],
                crypto_match: null,
            });
            await secondAcct.promise;
        });
        await act(async () => {
            firstAcct.resolve({
                case_id: "case-1",
                account_id: "A1",
                role: "mule",
                balance: 0,
                inflow: 10000,
                outflow: 10000,
                ptr: 1,
                retention: 0,
                dwell_minutes: 1,
                speed: 1,
                unrelated_senders: 1,
                fan_in: 1,
                risk_score: 60,
                risk_level: "HIGH",
                rules: [],
                shap_reasons: [],
                legal_citations: [],
                crypto_match: null,
            });
            await firstAcct.promise;
        });
        expect(result.current.selectedAccountDetail?.account_id).toBe("Z");

        void act(() => {
            void result.current.searchLegalQuery("old");
        });
        void act(() => {
            void result.current.searchLegalQuery("new");
        });
        await act(async () => {
            secondLegal.resolve({
                case_id: "case-1",
                account_id: null,
                query_used: "new",
                total_chunks_indexed: 5,
                citations: [],
            });
            firstLegal.resolve({
                case_id: "case-1",
                account_id: null,
                query_used: "old",
                total_chunks_indexed: 5,
                citations: [],
            });
            await Promise.all([firstLegal.promise, secondLegal.promise]);
        });
        expect(result.current.legalRag?.query_used).toBe("new");
    });

    it("increments revision on refreshAudit so loaded agents trace refreshes cleanly", async () => {
        const { result } = renderHook(() => useCaseData("supervisor", true));
        await act(async () => {
            await result.current.loadDemo("agents");
        });
        expect(apiMocks.getAgentsTrace).toHaveBeenCalledTimes(1);
        const revBefore = result.current.caseRevision;

        await act(async () => {
            await result.current.refreshAudit();
        });
        expect(result.current.caseRevision).toBe(revBefore + 1);
        expect(apiMocks.getAgentsTrace).toHaveBeenCalledTimes(2);
        expect(apiMocks.getFreezeList).toHaveBeenCalledTimes(1);
    });
});