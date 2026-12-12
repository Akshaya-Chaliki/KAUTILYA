import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import cytoscape, { type Core } from "cytoscape";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Cpu,
  Download,
  FileText,
  Fingerprint,
  Link2,
  Maximize2,
  Network,
  Phone,
  Printer,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  extractApiError,
  getNexusPresets,
  runNexusScan,
} from "../../api/client";
import type {
  NexusGraphNode,
  NexusPresetNode,
  NexusScanResponse,
  Role,
} from "../../api/types";
import { formatINR } from "../../utils/format";
import {
  Callout,
  HashChip,
  Money,
  RiskPill,
} from "../forensic/primitives";

interface NexusPanelProps {
  role: Role;
  actorName: string;
}

const STATE_TOKEN: Record<string, string> = {
  TG: "--violet",
  KA: "--high-text",
  MH: "--info-text",
  TN: "--verified-text",
  DL: "--critical-text",
  GJ: "--violet",
  RJ: "--high-text",
  UP: "--info-text",
  WB: "--verified-text",
};

function getStateColorCss(stateCode: string): string {
  const token = STATE_TOKEN[stateCode] ?? "--ink-muted";
  return `var(${token})`;
}

function getIdentifierMeta(type: string): {
  label: string;
  badgeClass: string;
  Icon: React.FC<{ className?: string }>;
} {
  const norm = type.toLowerCase();
  if (norm === "phone") {
    return {
      label: "Phone",
      badgeClass:
        "bg-[var(--info-tint)] text-[var(--info-text)] border-[var(--info-rule,var(--hairline))]",
      Icon: Phone,
    };
  }
  if (norm === "vpa") {
    return {
      label: "UPI VPA",
      badgeClass:
        "bg-[var(--violet-tint)] text-[var(--violet)] border-[var(--violet-border-30,var(--hairline))]",
      Icon: Wallet,
    };
  }
  if (norm === "sim_id") {
    return {
      label: "SIM ID",
      badgeClass:
        "bg-[var(--high-tint)] text-[var(--high-text)] border-[var(--high-rule)]",
      Icon: Cpu,
    };
  }
  if (norm === "device_id") {
    return {
      label: "Device IMEI",
      badgeClass:
        "bg-[var(--critical-tint)] text-[var(--critical-text)] border-[var(--critical-rule)]",
      Icon: Smartphone,
    };
  }
  return {
    label: type.toUpperCase(),
    badgeClass:
      "bg-[var(--surface-subtle)] text-[var(--ink-muted)] border-[var(--hairline)]",
    Icon: Fingerprint,
  };
}

function formatRoleLabel(role: string): string {
  const norm = role.toLowerCase();
  if (norm === "victim") return "Victim";
  if (norm === "mule") return "Mule";
  if (norm === "company") return "Shell co.";
  if (norm === "control") return "Collector";
  if (norm === "offramp") return "Off-ramp";
  return role.charAt(0).toUpperCase() + role.slice(1);
}

function plainIdentifierWord(type: string): string {
  const norm = type.toLowerCase();
  if (norm === "phone") return "phone number";
  if (norm === "vpa") return "UPI ID";
  if (norm === "sim_id") return "SIM card";
  if (norm === "device_id") return "device";
  return type.toLowerCase().replace(/_/g, " ");
}

function joinWithAnd(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

interface PlainFinding {
  id: string;
  headline: string;
  statesLine: string;
  accounts: { case_id: string; state_code: string; account_id: string }[];
  inflow: number;
  tokenCount: number;
  firstMatchId: string;
}

function buildPlainFindings(scanResult: NexusScanResponse): PlainFinding[] {
  const groups = new Map<
    string,
    {
      idTypes: Set<string>;
      stateNames: Set<string>;
      accounts: Map<
        string,
        { case_id: string; state_code: string; account_id: string }
      >;
      inflow: number;
      tokenCount: number;
      firstMatchId: string;
    }
  >();

  const stateNameByCode = new Map<string, string>();
  for (const s of scanResult.state_nodes) {
    stateNameByCode.set(s.state_code, s.state_name);
  }

  for (const m of scanResult.matches) {
    const key = m.accounts
      .map((a) => `${a.state_code}:${a.account_id}`)
      .sort()
      .join("|");

    let g = groups.get(key);
    if (!g) {
      g = {
        idTypes: new Set<string>(),
        stateNames: new Set<string>(),
        accounts: new Map(),
        inflow: 0,
        tokenCount: 0,
        firstMatchId: m.match_id,
      };
      groups.set(key, g);
    }

    g.idTypes.add(plainIdentifierWord(m.identifier_type));
    g.inflow = Math.max(g.inflow, m.combined_inflow);
    g.tokenCount += 1;

    for (const a of m.accounts) {
      g.stateNames.add(stateNameByCode.get(a.state_code) ?? a.state_code);
      g.accounts.set(`${a.case_id}:${a.account_id}`, {
        case_id: a.case_id,
        state_code: a.state_code,
        account_id: a.account_id,
      });
    }
  }

  return Array.from(groups.entries())
    .map(([id, g]) => {
      const things = joinWithAnd(Array.from(g.idTypes));
      const statesList = Array.from(g.stateNames);
      const stateCount = statesList.length;
      return {
        id,
        headline: `Same ${things} used across ${stateCount} ${stateCount === 1 ? "state" : "states"
          }`,
        statesLine: statesList.join(" ↔ "),
        accounts: Array.from(g.accounts.values()),
        inflow: g.inflow,
        tokenCount: g.tokenCount,
        firstMatchId: g.firstMatchId,
      };
    })
    .sort((a, b) => b.inflow - a.inflow || b.tokenCount - a.tokenCount);
}

function simplifyEnforcementAction(raw: string): {
  title: string;
  summary: string;
  tag?: string;
} {
  const cleaned = raw.replace(/^\s*\d+[.)]\s*/, "").trim();
  const lower = cleaned.toLowerCase();

  if (lower.includes("freeze") || lower.includes("106")) {
    return {
      title: "Freeze linked accounts together",
      summary:
        "Place a joint bank freeze across all linked state FIRs before the money moves out.",
      tag: "BNSS Sec. 106",
    };
  }
  if (lower.includes("94") || lower.includes("kyc")) {
    return {
      title: "Request bank KYC and device logs",
      summary:
        "Send one joint notice to banks and UPI apps for account-holder and login details.",
      tag: "BNSS Sec. 94",
    };
  }
  if (
    lower.includes("dot") ||
    lower.includes("i4c") ||
    lower.includes("blocklist") ||
    lower.includes("imei")
  ) {
    return {
      title: "Block shared SIMs, phones, and UPI IDs",
      summary:
        "Report the matched SIM, device, and UPI tokens to DoT / I4C for nationwide blocking.",
      tag: "DoT / I4C",
    };
  }
  if (
    lower.includes("audit") ||
    lower.includes("sha-256") ||
    lower.includes("pii")
  ) {
    return {
      title: "Keep each state's audit log separate",
      summary:
        "Preserve source evidence locally. This single-process demo does not establish a distributed privacy boundary.",
      tag: "Privacy",
    };
  }
  return {
    title: cleaned,
    summary: "",
  };
}

export const NexusPanel: React.FC<NexusPanelProps> = ({ role }) => {
  const [presets, setPresets] = useState<NexusPresetNode[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([
    "demo_case",
    "upi_digital_arrest",
    "upi_vpa_churn",
  ]);
  const [loadingPresets, setLoadingPresets] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<NexusScanResponse | null>(null);
  const [selectedNode, setSelectedNode] = useState<NexusGraphNode | null>(null);
  const [highlightedMatchId, setHighlightedMatchId] = useState<string | null>(
    null
  );
  const [graphScope, setGraphScope] = useState<"bridges" | "all">("bridges");

  const graphContainerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingPresets(true);
    void getNexusPresets()
      .then((res) => {
        if (!active) return;
        setPresets(res.nodes);
        if (res.default_selected.length >= 2) {
          setSelectedIds(res.default_selected);
        } else if (res.nodes.length >= 2) {
          setSelectedIds(res.nodes.slice(0, 3).map((n) => n.preset_id));
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(extractApiError(err));
      })
      .finally(() => {
        if (active) setLoadingPresets(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleTogglePreset = (presetId: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(presetId)) {
        return prev.filter((id) => id !== presetId);
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), presetId];
      }
      return [...prev, presetId];
    });
  };

  const handleRunScan = async (idsToScan: string[] = selectedIds) => {
    if (idsToScan.length < 2) {
      setError("Select at least 2 state cyber-cell cases to correlate.");
      return;
    }
    setScanning(true);
    setError(null);
    setSelectedNode(null);
    setHighlightedMatchId(null);
    try {
      const res = await runNexusScan(idsToScan);
      setScanResult(res);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    if (!loadingPresets && presets.length >= 2 && !scanResult && !scanning) {
      void handleRunScan(selectedIds);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingPresets, presets.length]);

  const nodeMap = useMemo(() => {
    const map = new Map<string, NexusGraphNode>();
    for (const n of scanResult?.graph_nodes ?? []) {
      map.set(n.id, n);
    }
    return map;
  }, [scanResult]);

  const rankedBridges = useMemo(() => {
    if (!scanResult) return [];
    return [...scanResult.bridge_accounts].sort(
      (a, b) => b.risk_score - a.risk_score || b.inflow - a.inflow
    );
  }, [scanResult]);

  const plainFindings = useMemo(
    () => (scanResult ? buildPlainFindings(scanResult) : []),
    [scanResult]
  );

  const selectedNodeMatches = useMemo(() => {
    if (!selectedNode || !scanResult) return [];
    return scanResult.matches.filter((m) =>
      m.accounts.some(
        (a) =>
          a.case_id === selectedNode.case_id &&
          a.account_id === selectedNode.account_id
      )
    );
  }, [selectedNode, scanResult]);

  const applyGraphFocus = useCallback((focusNodeIds: string[] | null) => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.batch(() => {
      cy.elements().removeClass("nexus-dimmed nexus-focused");
      if (!focusNodeIds || focusNodeIds.length === 0) return;

      let collection = cy.collection();
      for (const id of focusNodeIds) {
        const el = cy.getElementById(id);
        if (el.length > 0) {
          collection = collection.union(el).union(el.closedNeighborhood());
        }
      }
      if (collection.length > 0) {
        cy.elements().not(collection).addClass("nexus-dimmed");
        collection.addClass("nexus-focused");
      }
    });
  }, []);

  useEffect(() => {
    if (selectedNode) {
      applyGraphFocus([selectedNode.id]);
      return;
    }
    if (highlightedMatchId && scanResult) {
      const match = scanResult.matches.find(
        (m) => m.match_id === highlightedMatchId
      );
      if (match) {
        const ids = scanResult.graph_nodes
          .filter((gn) =>
            match.accounts.some(
              (a) => a.case_id === gn.case_id && a.account_id === gn.account_id
            )
          )
          .map((gn) => gn.id);
        applyGraphFocus(ids);
        return;
      }
    }
    applyGraphFocus(null);
  }, [selectedNode, highlightedMatchId, scanResult, applyGraphFocus]);

  useEffect(() => {
    const container = graphContainerRef.current;
    if (!container || !scanResult) return;

    if (cyRef.current) {
      cyRef.current.destroy();
      cyRef.current = null;
    }

    const bridgeIds = new Set(
      scanResult.graph_nodes.filter((n) => n.is_bridge).map((n) => n.id)
    );
    const visibleIds = new Set<string>(bridgeIds);
    if (graphScope === "all" || bridgeIds.size === 0) {
      for (const n of scanResult.graph_nodes) visibleIds.add(n.id);
    } else {
      for (const e of scanResult.graph_edges) {
        if (bridgeIds.has(e.source)) visibleIds.add(e.target);
        if (bridgeIds.has(e.target)) visibleIds.add(e.source);
      }
    }

    const visibleNodes = scanResult.graph_nodes.filter((n) =>
      visibleIds.has(n.id)
    );
    const visibleEdges = scanResult.graph_edges.filter(
      (e) => visibleIds.has(e.source) && visibleIds.has(e.target)
    );

    const consolidatedCrossLinks = new Map<
      string,
      { id: string; source: string; target: string; types: string[] }
    >();
    const moneyEdges: typeof visibleEdges = [];
    for (const e of visibleEdges) {
      if (e.edge_kind === "cross_state_link") {
        const pair = [e.source, e.target].sort();
        const key = `${pair[0]}|${pair[1]}`;
        const existing = consolidatedCrossLinks.get(key);
        const idType = getIdentifierMeta(e.identifier_type ?? "ID").label;
        if (existing) {
          if (!existing.types.includes(idType)) existing.types.push(idType);
        } else {
          consolidatedCrossLinks.set(key, {
            id: e.id,
            source: e.source,
            target: e.target,
            types: [idType],
          });
        }
      } else {
        moneyEdges.push(e);
      }
    }

    const roleOrder: Record<string, number> = {
      victim: 0,
      mule: 1,
      company: 2,
      control: 3,
      offramp: 4,
    };
    const stateOrder = scanResult.state_nodes.map((s) => s.case_id);
    const positions = new Map<string, { x: number; y: number }>();

    stateOrder.forEach((cid, colIdx) => {
      const colNodes = visibleNodes
        .filter((n) => n.case_id === cid)
        .sort((a, b) => {
          if (a.is_bridge !== b.is_bridge) return a.is_bridge ? -1 : 1;
          return (roleOrder[a.role] ?? 9) - (roleOrder[b.role] ?? 9);
        });

      const baseX = colIdx * 340;
      colNodes.forEach((n, rowIdx) => {
        const xOffset = colNodes.length > 5 ? (rowIdx % 2 === 0 ? -52 : 52) : 0;
        positions.set(n.id, {
          x: baseX + xOffset,
          y: rowIdx * 82,
        });
      });
    });

    try {
      const cs =
        typeof window !== "undefined"
          ? getComputedStyle(document.documentElement)
          : null;
      const tok = (name: string, fallback: string) =>
        cs?.getPropertyValue(name).trim() || fallback;

      const ink = tok("--ink", tok("--text", "#EEF2F9"));
      const surface = tok("--surface", "#0F1420");
      const hairlineStrong = tok("--hairline-strong", "#334155");
      const critical = tok("--critical-text", tok("--critical", "#FB7185"));
      const criticalTint = tok("--critical-tint", "rgba(225, 29, 72, 0.15)");

      const resolveStateHex = (stateCode: string) => {
        const tokenName = STATE_TOKEN[stateCode] ?? "--ink-muted";
        return tok(tokenName, hairlineStrong);
      };

      const cy = cytoscape({
        container,
        elements: [
          ...visibleNodes.map((n) => ({
            data: {
              id: n.id,
              label: `${n.account_id}\n${formatRoleLabel(n.role)}`,
              stateColor: resolveStateHex(n.state_code),
              isBridge: n.is_bridge ? "yes" : "no",
              role: n.role,
              risk: n.risk_score,
            },
            position: positions.get(n.id) ?? { x: 0, y: 0 },
          })),
          ...moneyEdges.map((e) => ({
            data: {
              id: e.id,
              source: e.source,
              target: e.target,
              edgeKind: "money_flow",
              label: e.amount > 0 ? formatINR(e.amount) : "",
            },
          })),
          ...Array.from(consolidatedCrossLinks.values()).map((cl) => ({
            data: {
              id: cl.id,
              source: cl.source,
              target: cl.target,
              edgeKind: "cross_state_link",
              label: cl.types.join(" + "),
            },
          })),
        ],
        style: [
          {
            selector: "node",
            style: {
              shape: "round-rectangle",
              width: 128,
              height: 42,
              "background-color": surface,
              "border-width": 1.5,
              "border-color": "data(stateColor)",
              label: "data(label)",
              color: ink,
              "font-size": "11px",
              "font-family":
                '"IBM Plex Sans", system-ui, -apple-system, sans-serif',
              "text-wrap": "wrap",
              "text-valign": "center",
              "text-halign": "center",
              "line-height": 1.25,
            },
          },
          {
            selector: 'node[isBridge = "yes"]',
            style: {
              width: 136,
              height: 46,
              "background-color": criticalTint,
              "border-width": 2.5,
              "border-color": critical,
              "font-weight": "bold",
              color: ink,
            },
          },
          {
            selector: "edge",
            style: {
              width: 1.5,
              "line-color": hairlineStrong,
              "target-arrow-color": hairlineStrong,
              "target-arrow-shape": "triangle",
              "curve-style": "bezier",
              opacity: 0.55,
            },
          },
          {
            selector: 'edge[edgeKind = "cross_state_link"]',
            style: {
              width: 2.5,
              "line-color": critical,
              "line-style": "dashed",
              "target-arrow-shape": "none",
              "curve-style": "unbundled-bezier",
              "control-point-distances": [-48],
              "control-point-weights": [0.5],
              label: "data(label)",
              color: critical,
              "font-size": "11px",
              "font-weight": "bold",
              "text-background-color": surface,
              "text-background-opacity": 0.96,
              "text-background-padding": "4px",
              "text-border-color": critical,
              "text-border-width": 1,
              "text-border-opacity": 0.35,
              opacity: 1,
            },
          },
          {
            selector: ".nexus-dimmed",
            style: {
              opacity: 0.16,
            },
          },
          {
            selector: ".nexus-focused",
            style: {
              opacity: 1,
            },
          },
        ],
        layout: {
          name: "preset",
          fit: true,
          padding: 40,
        },
      });

      cy.on("tap", "node", (evt) => {
        const nid = String(evt.target.id());
        const found = nodeMap.get(nid) ?? null;
        setHighlightedMatchId(null);
        setSelectedNode(found);
      });

      cy.on("tap", (evt) => {
        if (evt.target === cy) {
          setSelectedNode(null);
          setHighlightedMatchId(null);
        }
      });

      cyRef.current = cy;
    } catch {
      // Headless / jsdom test environment without canvas measurement
    }

    return () => {
      if (cyRef.current) {
        cyRef.current.destroy();
        cyRef.current = null;
      }
    };
  }, [scanResult, nodeMap, graphScope]);

  const handleFocusBridgeAccount = (caseId: string, accountId: string) => {
    if (!scanResult) return;
    const found =
      scanResult.graph_nodes.find(
        (n) => n.case_id === caseId && n.account_id === accountId
      ) ?? null;
    setHighlightedMatchId(null);
    setSelectedNode(found);
  };

  const handleDownloadAdvisory = () => {
    if (!scanResult) return;
    const blob = new Blob([scanResult.advisory.markdown_text], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${scanResult.advisory.advisory_id}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  return (
    <div data-testid="nexus-panel" className="w-full space-y-5 tabular-nums">
      {/* 1. Page Header + Primary Action */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--info-rule)] bg-[var(--info-tint)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--info-text)]">
            <Network className="w-3 h-3" aria-hidden="true" />
            <span>Intelligence · Cross-State Federation</span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-sans text-[22px] font-semibold leading-7 tracking-tight text-[var(--ink)]">
              Kautilya Nexus
            </h1>
            {role === "viewer" && (
              <span className="rounded-[4px] border border-[var(--high-rule)] bg-[var(--high-tint)] px-2 py-0.5 font-sans text-[11px] font-medium text-[var(--high-text)]">
                Viewer PII masked
              </span>
            )}
            {scanResult && (
              <HashChip
                hash={scanResult.salt_fingerprint}
                prefixChars={8}
                suffixChars={4}
                verified
                label="Salt FP"
              />
            )}
          </div>
          <p className="font-sans text-[13px] text-[var(--ink-muted)]">
            Correlate separate state cyber-cell cases to expose shared mule
            accounts and devices—without sharing raw citizen PII.
          </p>
        </div>

        <button
          type="button"
          data-testid="nexus-run-scan-btn"
          disabled={scanning || selectedIds.length < 2}
          onClick={() => void handleRunScan()}
          className="btn-glass-primary inline-flex h-9 shrink-0 items-center gap-2 px-4 font-sans text-[13px] font-semibold disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--paper)]"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${scanning ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          <span>
            {scanning
              ? "Correlating state nodes…"
              : `Correlate ${selectedIds.length} state cases`}
          </span>
        </button>
      </header>

      {/* Privacy Guarantee Callout */}
      <Callout variant="info">
        <span className="font-semibold text-[var(--ink)]">
          Synthetic federation demonstration.
        </span>{" "}
        Preset cases are correlated in one local process using keyed tokens.
        This demonstrates matching, not a deployed inter-state privacy boundary.
        Shared identifiers are masked; matches require investigator verification.
      </Callout>

      {/* 2. Compact State Cyber-Cell Selector Grid */}
      <section aria-label="Select state cases to correlate" className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 font-sans text-[12px] text-[var(--ink-muted)]">
          <span>
            Select 2 to 4 state cases ({selectedIds.length} of 4 selected).
            Selecting a 5th replaces the oldest.
          </span>
          {scanResult && (
            <nav
              aria-label="Jump to section"
              className="hidden items-center gap-3 sm:inline-flex text-[12px]"
            >
              <button
                type="button"
                onClick={() => scrollToSection("nexus-band-graph")}
                className="font-medium text-[var(--ink-muted)] hover:text-[var(--violet)] transition-colors"
              >
                1. Syndicate map
              </button>
              <button
                type="button"
                onClick={() => scrollToSection("nexus-band-proof")}
                className="font-medium text-[var(--ink-muted)] hover:text-[var(--violet)] transition-colors"
              >
                2. Hash proof ({scanResult.matches.length})
              </button>
              <button
                type="button"
                onClick={() => scrollToSection("nexus-band-advisory")}
                className="font-medium text-[var(--ink-muted)] hover:text-[var(--violet)] transition-colors"
              >
                3. Joint advisory
              </button>
            </nav>
          )}
        </div>

        {loadingPresets ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-24 rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] p-3.5 animate-pulse"
              >
                <div className="h-3.5 w-24 rounded bg-[var(--surface-subtle)]" />
                <div className="mt-2.5 h-4 w-3/4 rounded bg-[var(--surface-subtle)]" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {presets.map((node) => {
              const isSelected = selectedIds.includes(node.preset_id);
              return (
                <button
                  key={node.preset_id}
                  type="button"
                  data-testid={`nexus-preset-${node.preset_id}`}
                  aria-pressed={isSelected}
                  onClick={() => handleTogglePreset(node.preset_id)}
                  className={`flex flex-col justify-between gap-2.5 rounded-[var(--r-panel)] border p-3.5 text-left shadow-[var(--card-shadow)] transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)] ${isSelected
                    ? "border-[var(--violet)] bg-[var(--violet-tint)]/55"
                    : "border-[var(--hairline)] bg-[var(--surface)] hover:border-[var(--hairline-strong)] hover:bg-[var(--surface-subtle)]/50"
                    }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor: getStateColorCss(node.state_code),
                        }}
                      />
                      <span className="truncate font-sans text-[13px] font-semibold text-[var(--ink)]">
                        {node.state_name}
                      </span>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors ${isSelected
                        ? "border-[var(--violet)] bg-[var(--violet)] text-[var(--on-violet)]"
                        : "border-[var(--hairline-strong)] bg-[var(--surface)]"
                        }`}
                    >
                      {isSelected && <Check className="h-3 w-3" />}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="truncate font-sans text-[12px] font-medium text-[var(--ink)]">
                      {node.title}
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <code className="truncate font-mono text-[var(--ink-muted)]">
                        {node.fir_ref}
                      </code>
                      <Money
                        amount={node.recoverable_amount}
                        className="shrink-0 font-mono font-semibold text-[var(--ink)]"
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-[var(--r-panel)] border border-[var(--critical-rule)] bg-[var(--critical-tint)] px-4 py-3 font-sans text-[13px] text-[var(--critical-text)]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {scanResult && (
        <>
          {/* 3. Executive Verdict Strip */}
          <div className="grid grid-cols-2 divide-y divide-[var(--hairline)] rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--card-shadow)] lg:grid-cols-4 lg:divide-x lg:divide-y-0">
            <div className="space-y-0.5 px-4 py-3">
              <div className="font-sans text-[11px] font-medium text-[var(--ink-muted)]">
                Federated state nodes
              </div>
              <div
                data-testid="nexus-kpi-states"
                className="font-mono text-[22px] font-semibold text-[var(--ink)]"
              >
                {scanResult.states_count}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[var(--ink-muted)]">
                {scanResult.state_nodes.map((s) => (
                  <span
                    key={s.case_id}
                    className="inline-flex items-center gap-1"
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor: getStateColorCss(s.state_code),
                      }}
                    />
                    {s.state_code}
                  </span>
                ))}
              </div>
            </div>

            <div className="space-y-0.5 px-4 py-3">
              <div className="font-sans text-[11px] font-medium text-[var(--ink-muted)]">
                Shared hash tokens
              </div>
              <div
                data-testid="nexus-kpi-matches"
                className="font-mono text-[22px] font-semibold text-[var(--violet)]"
              >
                {scanResult.shared_entities_count}
              </div>
              <div className="font-sans text-[11px] text-[var(--ink-muted)]">
                Phone, VPA, SIM &amp; device hits
              </div>
            </div>

            <div className="space-y-0.5 px-4 py-3">
              <div className="font-sans text-[11px] font-medium text-[var(--ink-muted)]">
                Cross-state bridge accounts
              </div>
              <div
                data-testid="nexus-kpi-bridges"
                className="font-mono text-[22px] font-semibold text-[var(--critical-text)]"
              >
                {scanResult.bridge_accounts_count}
              </div>
              <div className="font-sans text-[11px] text-[var(--ink-muted)]">
                Operating across multiple FIRs
              </div>
            </div>

            <div className="space-y-0.5 px-4 py-3">
              <div className="font-sans text-[11px] font-medium text-[var(--ink-muted)]">
                Linked syndicate exposure
              </div>
              <div
                data-testid="nexus-kpi-exposure"
                className="font-mono text-[22px] font-semibold text-[var(--verified-text)]"
              >
                {formatINR(scanResult.total_linked_exposure)}
              </div>
              <div className="font-sans text-[11px] text-[var(--ink-muted)]">
                Recoverable pool:{" "}
                <Money
                  amount={scanResult.total_combined_recoverable}
                  className="font-mono font-medium text-[var(--ink)]"
                />
              </div>
            </div>
          </div>

          {/* BAND 1: Cross-State Syndicate Graph + Ranked Bridge Inspector */}
          <section
            id="nexus-band-graph"
            aria-label="Cross-state syndicate map and bridge accounts"
            className="grid grid-cols-1 overflow-hidden rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--card-shadow)] lg:grid-cols-12"
          >
            {/* Left 8 cols: Swim-lane Syndicate Graph */}
            <div className="flex flex-col border-b border-[var(--hairline)] lg:col-span-8 lg:border-b-0 lg:border-r">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hairline)] bg-[var(--surface-subtle)]/45 px-4 py-3">
                <div className="min-w-0">
                  <h2 className="flex items-center gap-2 font-sans text-[14px] font-semibold text-[var(--ink)]">
                    <Link2
                      className="h-4 w-4 text-[var(--critical-text)]"
                      aria-hidden="true"
                    />
                    <span>Cross-state syndicate map</span>
                  </h2>
                  <p className="font-sans text-[12px] text-[var(--ink-muted)]">
                    Click any account pill or bridge row to isolate its
                    cross-state links.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="group"
                    aria-label="Graph scope"
                    className="inline-flex h-8 items-center rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface-subtle)] p-0.5"
                  >
                    <button
                      type="button"
                      aria-pressed={graphScope === "bridges"}
                      onClick={() => setGraphScope("bridges")}
                      className={`h-7 rounded-[4px] px-2.5 font-sans text-[12px] font-medium transition-colors ${graphScope === "bridges"
                        ? "bg-[var(--surface)] text-[var(--violet)] shadow-sm"
                        : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                        }`}
                    >
                      Bridges &amp; neighbors
                    </button>
                    <button
                      type="button"
                      aria-pressed={graphScope === "all"}
                      onClick={() => setGraphScope("all")}
                      className={`h-7 rounded-[4px] px-2.5 font-sans text-[12px] font-medium transition-colors ${graphScope === "all"
                        ? "bg-[var(--surface)] text-[var(--violet)] shadow-sm"
                        : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                        }`}
                    >
                      All nodes
                    </button>
                  </div>

                  <div className="inline-flex items-center rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] p-0.5">
                    <button
                      type="button"
                      aria-label="Zoom in"
                      onClick={() =>
                        cyRef.current?.zoom(cyRef.current.zoom() * 1.2)
                      }
                      className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Zoom out"
                      onClick={() =>
                        cyRef.current?.zoom(cyRef.current.zoom() * 0.85)
                      }
                      className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Fit graph"
                      onClick={() => cyRef.current?.fit(undefined, 40)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] text-[var(--ink-muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* State Column Swim-lane Headers */}
              <div
                className="grid divide-x divide-[var(--hairline)] border-b border-[var(--hairline)] bg-[var(--paper)]"
                style={{
                  gridTemplateColumns: `repeat(${Math.max(
                    scanResult.state_nodes.length,
                    1
                  )}, minmax(0, 1fr))`,
                }}
              >
                {scanResult.state_nodes.map((s) => (
                  <div
                    key={s.case_id}
                    className="flex items-center justify-center gap-2 px-3 py-2 font-sans text-[12px]"
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{
                        backgroundColor: getStateColorCss(s.state_code),
                      }}
                    />
                    <span className="truncate font-semibold text-[var(--ink)]">
                      {s.state_name}
                    </span>
                    <code className="hidden font-mono text-[11px] text-[var(--ink-muted)] xl:inline">
                      {s.state_code}
                    </code>
                  </div>
                ))}
              </div>

              {/* Dot-Grid Cytoscape Canvas */}
              <div
                className="relative flex-1 bg-[var(--paper)]"
                style={{
                  backgroundImage:
                    "radial-gradient(circle, var(--hairline) 1px, transparent 1px)",
                  backgroundSize: "24px 24px",
                }}
              >
                <div
                  ref={graphContainerRef}
                  data-testid="nexus-syndicate-graph"
                  className="h-[430px] w-full"
                />

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hairline)] bg-[var(--surface)] px-4 py-2 font-sans text-[11px] text-[var(--ink-muted)]">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-4 rounded-[2px] border-2 border-[var(--critical-text)] bg-[var(--critical-tint)]" />
                      <span>Cross-state bridge account</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-4 border-t-2 border-dashed border-[var(--critical-text)]" />
                      <span>Shared HMAC-SHA256 link</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-4 border-t border-[var(--hairline-strong)]" />
                      <span>Intra-state money transfer</span>
                    </span>
                  </div>

                  {(selectedNode || highlightedMatchId) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedNode(null);
                        setHighlightedMatchId(null);
                      }}
                      className="inline-flex items-center gap-1 font-medium text-[var(--violet)] hover:underline"
                    >
                      <X className="h-3 w-3" />
                      <span>Reset focus</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Right 4 cols: Ranked Bridge Accounts OR Selected Node Inspector */}
            <aside className="flex flex-col lg:col-span-4">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--hairline)] bg-[var(--surface-subtle)]/45 px-4 py-3">
                <h2 className="flex items-center gap-2 font-sans text-[14px] font-semibold text-[var(--ink)]">
                  <Fingerprint
                    className="h-4 w-4 text-[var(--violet)]"
                    aria-hidden="true"
                  />
                  <span>
                    {selectedNode
                      ? "Account inspector"
                      : `Bridge accounts (${rankedBridges.length})`}
                  </span>
                </h2>
                {selectedNode && (
                  <button
                    type="button"
                    onClick={() => setSelectedNode(null)}
                    className="inline-flex h-7 items-center gap-1 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--surface)] px-2 font-sans text-[12px] text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  >
                    <span>All bridges</span>
                  </button>
                )}
              </div>

              {selectedNode ? (
                <div className="flex-1 space-y-4 p-4 text-[13px]">
                  <div className="space-y-2 border-b border-[var(--hairline)] pb-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-mono text-[14px] font-semibold text-[var(--ink)]">
                          {selectedNode.account_id}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 font-sans text-[12px] text-[var(--ink-muted)]">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{
                              backgroundColor: getStateColorCss(
                                selectedNode.state_code
                              ),
                            }}
                          />
                          <span>{selectedNode.state_name}</span>
                          <span>·</span>
                          <span>{formatRoleLabel(selectedNode.role)}</span>
                        </div>
                      </div>
                      <RiskPill score={selectedNode.risk_score} />
                    </div>

                    {selectedNode.is_bridge && (
                      <div className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--critical-rule)] bg-[var(--critical-tint)] px-2 py-1 font-sans text-[12px] font-medium text-[var(--critical-text)]">
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                        <span>Active cross-state bridge account</span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-3 py-2">
                      <div className="font-sans text-[11px] text-[var(--ink-muted)]">
                        Account inflow
                      </div>
                      <Money
                        amount={selectedNode.inflow}
                        className="mt-0.5 font-mono text-[15px] font-semibold text-[var(--verified-text)]"
                      />
                    </div>
                    <div className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] px-3 py-2">
                      <div className="font-sans text-[11px] text-[var(--ink-muted)]">
                        Shared hash hits
                      </div>
                      <div className="mt-0.5 font-mono text-[15px] font-semibold text-[var(--ink)]">
                        {selectedNodeMatches.length}
                      </div>
                    </div>
                  </div>

                  {selectedNodeMatches.length > 0 && (
                    <div className="space-y-2">
                      <div className="font-sans text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)]">
                        Linked via HMAC-SHA256 tokens
                      </div>
                      <div className="space-y-2">
                        {selectedNodeMatches.map((m) => {
                          const meta = getIdentifierMeta(m.identifier_type);
                          const Icon = meta.Icon;
                          return (
                            <div
                              key={m.match_id}
                              className="space-y-1.5 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] p-2.5 text-[12px]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 text-[11px] font-medium ${meta.badgeClass}`}
                                >
                                  <Icon className="h-3 w-3" />
                                  <span>{meta.label}</span>
                                </span>
                                <code className="font-mono text-[11px] text-[var(--ink-muted)]">
                                  {m.display_value}
                                </code>
                              </div>
                              <HashChip
                                hash={m.token_preview}
                                prefixChars={10}
                                suffixChars={4}
                                verified
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex-1 divide-y divide-[var(--hairline)] overflow-y-auto max-h-[470px] glass-sidebar-scroll">
                  {rankedBridges.length === 0 ? (
                    <div className="p-6 text-center font-sans text-[13px] text-[var(--ink-muted)]">
                      No shared bridge accounts detected across the selected
                      state cases.
                    </div>
                  ) : (
                    rankedBridges.map((b, idx) => (
                      <button
                        key={`${b.case_id}-${b.account_id}`}
                        type="button"
                        onClick={() =>
                          handleFocusBridgeAccount(b.case_id, b.account_id)
                        }
                        className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-[var(--surface-subtle)]/65 focus:outline-none focus-visible:bg-[var(--violet-tint)]"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                              {idx + 1}.
                            </span>
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{
                                backgroundColor: getStateColorCss(b.state_code),
                              }}
                            />
                            <code className="truncate font-mono text-[13px] font-semibold text-[var(--ink)]">
                              {b.account_id}
                            </code>
                          </div>
                          <div className="pl-5 font-sans text-[12px] text-[var(--ink-muted)]">
                            {b.state_name} · {formatRoleLabel(b.role)}
                          </div>
                        </div>

                        <div className="shrink-0 space-y-1 text-right">
                          <RiskPill score={b.risk_score} />
                          <div>
                            <Money
                              amount={b.inflow}
                              className="font-mono text-[12px] font-medium text-[var(--ink)]"
                            />
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </aside>
          </section>

          {/* BAND 2: Cryptographic Proof — HMAC-SHA256 Entity Matches */}
          <section
            id="nexus-band-proof"
            aria-label="Cross-state HMAC-SHA256 entity matches"
            className="overflow-hidden rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--card-shadow)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hairline)] bg-[var(--surface-subtle)]/45 px-4 py-3">
              <div>
                <h2 className="font-sans text-[14px] font-semibold text-[var(--ink)]">
                  Correlation evidence: shared keyed tokens (
                  {scanResult.matches.length})
                </h2>
                <p className="font-sans text-[12px] text-[var(--ink-muted)]">
                  Select a match row to highlight the linked accounts in the
                  syndicate map above.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--verified-rule)] bg-[var(--verified-tint)] px-2.5 py-0.5 font-sans text-[11px] font-medium text-[var(--verified-text)]">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Zero raw PII transmitted</span>
              </span>
            </div>

            {scanResult.matches.length === 0 ? (
              <div className="p-6 text-center font-sans text-[13px] text-[var(--ink-muted)]">
                No overlapping SHA-256 tokens found between these cases. Select
                Telangana, Karnataka, and Maharashtra cases to inspect live
                cross-state syndicate links.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table
                  data-testid="nexus-matches-table"
                  className="w-full border-collapse text-left font-sans text-[13px]"
                >
                  <thead>
                    <tr className="border-b border-[var(--hairline)] bg-[var(--surface-subtle)]/75 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                      <th scope="col" className="px-4 py-2.5">
                        Match ID
                      </th>
                      <th scope="col" className="px-3 py-2.5">
                        Shared identifier
                      </th>
                      <th scope="col" className="px-3 py-2.5">
                        HMAC-SHA256 token
                      </th>
                      <th scope="col" className="px-3 py-2.5">
                        Connected state accounts
                      </th>
                      <th scope="col" className="px-4 py-2.5 text-right">
                        Bridge inflow
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hairline)]">
                    {scanResult.matches.map((m) => {
                      const meta = getIdentifierMeta(m.identifier_type);
                      const Icon = meta.Icon;
                      const isActive = highlightedMatchId === m.match_id;
                      return (
                        <tr
                          key={m.match_id}
                          onClick={() => {
                            setSelectedNode(null);
                            setHighlightedMatchId((prev) =>
                              prev === m.match_id ? null : m.match_id
                            );
                          }}
                          className={`cursor-pointer transition-colors ${isActive
                            ? "bg-[var(--violet-tint)] shadow-[inset_3px_0_0_var(--violet)]"
                            : "hover:bg-[var(--surface-subtle)]/55"
                            }`}
                        >
                          <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[12px] font-semibold text-[var(--ink)]">
                            {m.match_id}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 text-[11px] font-medium ${meta.badgeClass}`}
                              >
                                <Icon className="h-3 w-3" />
                                <span>{meta.label}</span>
                              </span>
                              <code className="font-mono text-[12px] text-[var(--ink-muted)]">
                                {m.display_value}
                              </code>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            <HashChip
                              hash={m.token_preview}
                              prefixChars={10}
                              suffixChars={4}
                              verified
                            />
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {m.accounts.map((a, idx) => (
                                <React.Fragment
                                  key={`${m.match_id}-${a.case_id}-${a.account_id}`}
                                >
                                  <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--hairline)] bg-[var(--paper)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink)]">
                                    <span
                                      className="h-2 w-2 rounded-full"
                                      style={{
                                        backgroundColor: getStateColorCss(
                                          a.state_code
                                        ),
                                      }}
                                    />
                                    <span>
                                      {a.state_code}:{a.account_id}
                                    </span>
                                    <span className="font-sans text-[var(--ink-muted)]">
                                      ({formatRoleLabel(a.role)})
                                    </span>
                                  </span>
                                  {idx < m.accounts.length - 1 && (
                                    <ArrowRight
                                      className="h-3 w-3 text-[var(--critical-text)]"
                                      aria-hidden="true"
                                    />
                                  )}
                                </React.Fragment>
                              ))}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-4 py-2.5 text-right">
                            <Money
                              amount={m.combined_inflow}
                              className="font-mono font-semibold text-[var(--verified-text)]"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* BAND 3: Joint Investigation Advisory */}
          <section
            id="nexus-band-advisory"
            data-testid="nexus-advisory-card"
            aria-label="Joint investigation advisory"
            className="relative overflow-hidden rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--card-shadow)]"
          >
            <div
              aria-hidden="true"
              className="h-[3px] w-full bg-gradient-to-r from-[var(--violet)] via-[var(--info-text)] to-[var(--verified-text)]"
            />

            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--hairline)] px-5 py-4">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-[12px]">
                  <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--verified-rule)] bg-[var(--verified-tint)] px-2 py-0.5 font-medium text-[var(--verified-text)]">
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Joint investigation advisory</span>
                  </span>
                  <code className="font-mono font-semibold text-[var(--violet)]">
                    {scanResult.advisory.advisory_id}
                  </code>
                  <span className="rounded-[4px] border border-[var(--hairline)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] text-[var(--ink-muted)]">
                    {scanResult.advisory.classification}
                  </span>
                </div>
                <h2 className="font-sans text-[16px] font-semibold text-[var(--ink)]">
                  {scanResult.advisory.summary_headline}
                </h2>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 font-sans text-[12px] font-medium text-[var(--ink)] transition-colors hover:border-[var(--violet)]"
                >
                  <Printer className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                  <span>Print advisory</span>
                </button>
                <button
                  type="button"
                  data-testid="nexus-download-advisory-btn"
                  onClick={handleDownloadAdvisory}
                  className="btn-glass-primary inline-flex h-8 items-center gap-1.5 px-3.5 font-sans text-[12px] font-semibold"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download full report (.md)</span>
                </button>
              </div>
            </div>

            {/* Linked State Cyber Cells Breakdown Table */}
            <div className="border-b border-[var(--hairline)]">
              <div className="bg-[var(--surface-subtle)]/55 px-5 py-2 font-sans text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)]">
                Linked state cyber-cell cases (
                {scanResult.advisory.linked_state_cases?.length ??
                  scanResult.state_nodes.length}
                )
              </div>
              <div className="overflow-x-auto">
                <table
                  data-testid="nexus-advisory-states-table"
                  className="w-full border-collapse text-left font-sans text-[13px]"
                >
                  <thead>
                    <tr className="border-y border-[var(--hairline)] bg-[var(--paper)] text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--ink-muted)]">
                      <th scope="col" className="px-5 py-2.5">
                        State cyber cell
                      </th>
                      <th scope="col" className="px-3 py-2.5">
                        FIR &amp; case ID
                      </th>
                      <th scope="col" className="px-3 py-2.5">
                        Case title
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right">
                        Volume
                      </th>
                      <th scope="col" className="px-3 py-2.5 text-right">
                        Recoverable
                      </th>
                      <th scope="col" className="px-5 py-2.5">
                        Bridge accounts
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hairline)]">
                    {(scanResult.advisory.linked_state_cases ?? []).map(
                      (sc) => (
                        <tr
                          key={sc.case_id}
                          className="hover:bg-[var(--surface-subtle)]/50 transition-colors"
                        >
                          <td className="whitespace-nowrap px-5 py-2.5">
                            <div className="flex items-center gap-2 font-medium text-[var(--ink)]">
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{
                                  backgroundColor: getStateColorCss(
                                    sc.state_code
                                  ),
                                }}
                              />
                              <span>
                                {sc.state_name} ({sc.state_code})
                              </span>
                            </div>
                            <div className="pl-4 text-[11px] text-[var(--ink-muted)]">
                              {sc.city}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
                            <div className="font-mono text-[12px] font-semibold text-[var(--violet)]">
                              {sc.fir_ref}
                            </div>
                            <div className="text-[11px] text-[var(--ink-muted)]">
                              <code className="font-mono">
                                {sc.case_id.slice(0, 10)}…
                              </code>{" "}
                              · {sc.num_accounts} accts / {sc.num_transactions}{" "}
                              txns
                            </div>
                          </td>
                          <td className="max-w-[240px] px-3 py-2.5 text-[var(--ink)]">
                            {sc.case_name}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right">
                            <Money
                              amount={sc.total_volume}
                              className="font-mono text-[var(--ink-muted)]"
                            />
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right">
                            <Money
                              amount={sc.recoverable_amount}
                              className="font-mono font-semibold text-[var(--verified-text)]"
                            />
                          </td>
                          <td className="px-5 py-2.5">
                            {sc.bridge_account_ids.length > 0 ? (
                              <div className="space-y-1">
                                <div className="flex flex-wrap gap-1">
                                  {sc.bridge_account_ids.map((b) => (
                                    <button
                                      key={b}
                                      type="button"
                                      onClick={() => {
                                        handleFocusBridgeAccount(sc.case_id, b);
                                        scrollToSection("nexus-band-graph");
                                      }}
                                      className="rounded-[4px] border border-[var(--critical-rule)] bg-[var(--critical-tint)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--critical-text)] hover:underline"
                                    >
                                      {b}
                                    </button>
                                  ))}
                                </div>
                                {sc.linked_peer_states.length > 0 && (
                                  <div className="text-[11px] text-[var(--ink-muted)]">
                                    Linked to:{" "}
                                    {sc.linked_peer_states.join(", ")}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-[12px] text-[var(--ink-muted)]">
                                No shared bridge
                              </span>
                            )}
                          </td>
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Findings & Recommended Actions */}
            <div className="grid grid-cols-1 divide-y divide-[var(--hairline)] lg:grid-cols-2 lg:divide-x lg:divide-y-0">
              <div className="space-y-3 p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-sans text-[13px] font-semibold text-[var(--ink)]">
                    What Nexus found (plain summary)
                  </h3>
                  {plainFindings.length > 0 && (
                    <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                      {plainFindings.length} linked{" "}
                      {plainFindings.length === 1 ? "group" : "groups"}
                    </span>
                  )}
                </div>

                {plainFindings.length > 0 ? (
                  <ul className="space-y-2.5">
                    {plainFindings.map((item) => (
                      <li
                        key={item.id}
                        className="rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] p-3 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2 min-w-0">
                            <CheckCircle2
                              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--violet)]"
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <div className="font-sans text-[13px] font-medium text-[var(--ink)]">
                                {item.headline}
                              </div>
                              <div className="font-sans text-[12px] text-[var(--ink-muted)]">
                                {item.statesLine} · {item.tokenCount}{" "}
                                {item.tokenCount === 1
                                  ? "hash match"
                                  : "hash matches"}
                              </div>
                            </div>
                          </div>
                          <Money
                            amount={item.inflow}
                            className="shrink-0 font-mono text-[13px] font-semibold text-[var(--verified-text)]"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pl-6">
                          {item.accounts.map((acc) => (
                            <button
                              key={`${acc.case_id}-${acc.account_id}`}
                              type="button"
                              onClick={() => {
                                setSelectedNode(null);
                                setHighlightedMatchId(item.firstMatchId);
                                scrollToSection("nexus-band-graph");
                              }}
                              className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--hairline)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ink)] hover:border-[var(--violet)]"
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{
                                  backgroundColor: getStateColorCss(
                                    acc.state_code
                                  ),
                                }}
                              />
                              <span>
                                {acc.state_code}:{acc.account_id}
                              </span>
                            </button>
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <ul className="space-y-2 font-sans text-[13px] leading-relaxed text-[var(--ink)]">
                    {scanResult.advisory.key_findings.map((f, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--violet)]"
                          aria-hidden="true"
                        />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-3 p-5">
                <h3 className="font-sans text-[13px] font-semibold text-[var(--ink)]">
                  Next steps for officers
                </h3>
                <ol className="space-y-2.5">
                  {scanResult.advisory.recommended_actions.map((act, idx) => {
                    const step = simplifyEnforcementAction(act);
                    return (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 rounded-[var(--r-input)] border border-[var(--hairline)] bg-[var(--paper)] p-3"
                      >
                        <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--violet-border-30)] bg-[var(--violet-tint)] font-mono text-[11px] font-semibold text-[var(--violet)]">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-sans text-[13px] font-medium text-[var(--ink)]">
                              {step.title}
                            </span>
                            {step.tag && (
                              <span className="rounded-[4px] border border-[var(--hairline)] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--ink-muted)]">
                                {step.tag}
                              </span>
                            )}
                          </div>
                          {step.summary && (
                            <p className="font-sans text-[12px] leading-relaxed text-[var(--ink-muted)]">
                              {step.summary}
                            </p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>

            {/* Quiet Audit Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hairline)] bg-[var(--paper)] px-5 py-2.5 font-sans text-[12px] text-[var(--ink-muted)]">
              <span>
                Prepared by{" "}
                <span className="font-medium text-[var(--ink)]">
                  {scanResult.advisory.prepared_by}
                </span>{" "}
                · Logged at {scanResult.advisory.generated_at_ist}
              </span>
              <HashChip
                hash={scanResult.advisory.advisory_hash}
                prefixChars={10}
                suffixChars={6}
                verified
                label="Advisory SHA-256"
              />
            </div>
          </section>
        </>
      )}
    </div>
  );
};