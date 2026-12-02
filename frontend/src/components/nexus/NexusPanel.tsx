import React, { useEffect, useMemo, useRef, useState } from "react";
import cytoscape, { type Core } from "cytoscape";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Fingerprint,
  Link2,
  Lock,
  Maximize2,
  Network,
  RefreshCw,
  ShieldAlert,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { extractApiError, getNexusPresets, runNexusScan } from "../../api/client";
import type {
  NexusGraphNode,
  NexusPresetNode,
  NexusScanResponse,
  Role,
} from "../../api/types";
import { formatINR } from "../../utils/format";

interface NexusPanelProps {
  role: Role;
  actorName: string;
}

const STATE_COLOR: Record<string, string> = {
  TG: "#22D3EE",
  KA: "#F59E0B",
  MH: "#A78BFA",
  TN: "#10B981",
  DL: "#F43F5E",
  GJ: "#38BDF8",
  RJ: "#FB923C",
  UP: "#818CF8",
  WB: "#2DD4BF",
};

const ID_BADGE_CLASS: Record<string, string> = {
  phone: "bg-[#22D3EE]/15 text-[#22D3EE] border-[#22D3EE]/40",
  vpa: "bg-[#A78BFA]/15 text-[#C4B5FD] border-[#A78BFA]/40",
  sim_id: "bg-[#F59E0B]/15 text-[#FCD34D] border-[#F59E0B]/40",
  device_id: "bg-[#F43F5E]/15 text-[#FDA4AF] border-[#F43F5E]/40",
};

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
      setError("Select at least 2 state cyber-cell presets to correlate.");
      return;
    }
    setScanning(true);
    setError(null);
    setSelectedNode(null);
    try {
      const res = await runNexusScan(idsToScan);
      setScanResult(res);
    } catch (err) {
      setError(extractApiError(err));
    } finally {
      setScanning(false);
    }
  };

  // Auto-run initial federation scan once presets are loaded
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

  useEffect(() => {
    const container = graphContainerRef.current;
    if (!container || !scanResult) return;

    if (cyRef.current) {
      cyRef.current.destroy();
      cyRef.current = null;
    }

    // 1. Filter nodes/edges based on scope ("bridges" focuses on bridge nodes + 1-hop neighbors)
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

    const visibleNodes = scanResult.graph_nodes.filter((n) => visibleIds.has(n.id));
    const visibleEdges = scanResult.graph_edges.filter(
      (e) => visibleIds.has(e.source) && visibleIds.has(e.target)
    );

    // 2. Consolidate parallel cross-state links between the same two accounts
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
        const idType = (e.identifier_type ?? "ID").toUpperCase();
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

    // 3. Deterministic State-Column Swimlane positioning (zero overlap!)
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

      const baseX = colIdx * 360;
      colNodes.forEach((n, rowIdx) => {
        const xOffset = colNodes.length > 4 ? (rowIdx % 2 === 0 ? -55 : 55) : 0;
        positions.set(n.id, {
          x: baseX + xOffset,
          y: rowIdx * 92,
        });
      });
    });

    try {
      const cy = cytoscape({
        container,
        elements: [
          ...visibleNodes.map((n) => ({
            data: {
              id: n.id,
              label: `${n.account_id} (${n.role})`,
              stateColor: STATE_COLOR[n.state_code] ?? "#94A3B8",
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
              label: cl.types.join(" · "),
            },
          })),
        ],
        style: [
          {
            selector: "node",
            style: {
              "background-color": "data(stateColor)",
              label: "data(label)",
              color: "#E2E8F0",
              "font-size": "11px",
              "font-family": "ui-monospace, monospace",
              "text-valign": "bottom",
              "text-margin-y": 6,
              "text-background-color": "#080C14",
              "text-background-opacity": 0.85,
              "text-background-padding": "2px",
              width: 26,
              height: 26,
              "border-width": 2,
              "border-color": "#0F1624",
            },
          },
          {
            selector: 'node[isBridge = "yes"]',
            style: {
              width: 36,
              height: 36,
              "border-width": 4,
              "border-color": "#F43F5E",
              "font-weight": "bold",
              color: "#FFFFFF",
            },
          },
          {
            selector: "edge",
            style: {
              width: 1.6,
              "line-color": "#475569",
              "target-arrow-color": "#475569",
              "target-arrow-shape": "triangle",
              "curve-style": "bezier",
              opacity: 0.65,
            },
          },
          {
            selector: 'edge[edgeKind = "cross_state_link"]',
            style: {
              width: 3,
              "line-color": "#F43F5E",
              "line-style": "dashed",
              "target-arrow-shape": "none",
              "curve-style": "unbundled-bezier",
              "control-point-distances": [-45],
              "control-point-weights": [0.5],
              label: "data(label)",
              color: "#FDA4AF",
              "font-size": "10px",
              "font-weight": "bold",
              "text-background-color": "#080C14",
              "text-background-opacity": 0.92,
              "text-background-padding": "3px",
              opacity: 1,
            },
          },
        ],
        layout: {
          name: "preset",
          fit: true,
          padding: 36,
        },
      });

      cy.on("tap", "node", (evt) => {
        const nid = String(evt.target.id());
        const found = nodeMap.get(nid) ?? null;
        setSelectedNode(found);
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

  return (
    <div data-testid="nexus-panel" className="space-y-6 k-page-enter">
      {/* Header Banner */}
      <div className="k-card-spotlight space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full k-chip-accent">
                <Network className="w-3.5 h-3.5" />
                <span>Kautilya Nexus · Central Head</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full k-chip-success">
                <Lock className="w-3 h-3" />
                <span>
                  Salted SHA-256 Token Correlation · Zero Raw PII Leaves State Nodes
                </span>
              </span>
              {role === "viewer" && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-[#F59E0B]/15 text-[#FCD34D] border border-[#F59E0B]/35">
                  Viewer PII Masked
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#F1F5F9]">
              Multi-State Cyber-Cell Federation &amp; Syndicate Linker
            </h1>
            <p className="text-xs sm:text-sm text-[#8A9BB3] max-w-3xl">
              Load 2–4 state cyber-cell cases simultaneously, correlate salted SHA-256
              hashes of <code className="text-[#22D3EE]">phone</code>,{" "}
              <code className="text-[#C4B5FD]">vpa</code>,{" "}
              <code className="text-[#FCD34D]">sim_id</code>, and{" "}
              <code className="text-[#FDA4AF]">device_id</code>, visualize the combined
              cross-state syndicate graph, and issue a Joint Investigation Advisory.
            </p>
          </div>

          <button
            type="button"
            data-testid="nexus-run-scan-btn"
            disabled={scanning || selectedIds.length < 2}
            onClick={() => void handleRunScan()}
            className="k-btn-primary h-11 px-5 shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${scanning ? "animate-spin" : ""}`} />
            <span>
              {scanning
                ? "Correlating State Nodes..."
                : `Correlate ${selectedIds.length} State Cases`}
            </span>
          </button>
        </div>

        {/* State Preset Selector */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-[#8A9BB3]">
            <span>
              Select 2–4 State Cyber-Cell Cases to Federate ({selectedIds.length}/4
              selected)
            </span>
            {scanResult && (
              <span className="font-mono text-[11px] text-[#22D3EE]">
                Salt FP: {scanResult.salt_fingerprint}
              </span>
            )}
          </div>

          {loadingPresets ? (
            <div className="text-xs text-[#8A9BB3] py-2">
              Loading state cyber-cell nodes...
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {presets.map((node) => {
                const isSelected = selectedIds.includes(node.preset_id);
                const stateColor = STATE_COLOR[node.state_code] ?? "#94A3B8";
                return (
                  <button
                    key={node.preset_id}
                    type="button"
                    data-testid={`nexus-preset-${node.preset_id}`}
                    onClick={() => handleTogglePreset(node.preset_id)}
                    className={`text-left p-3 rounded-xl border transition-all ${
                      isSelected
                        ? "bg-[#22D3EE]/10 border-[#22D3EE]/55 text-[#F1F5F9]"
                        : "bg-[#080C14]/60 border-white/[0.08] text-[#B6C4D8] hover:border-white/[0.2]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: stateColor }}
                        />
                        <span>{node.state_name}</span>
                      </span>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/[0.07] text-[#B6C4D8]">
                        {node.fir_ref}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-medium truncate text-[#F1F5F9]">
                      {node.title}
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-[#8A9BB3] font-mono">
                      <span>
                        {node.num_accounts} accts · {node.num_transactions} txns
                      </span>
                      <span className="text-[#10B981]">
                        {formatINR(node.recoverable_amount)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-[#EF4444]/15 border border-[#EF4444]/45 px-4 py-3 text-sm text-[#FCA5A5] flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 text-[#EF4444]" />
          <span>{error}</span>
        </div>
      )}

      {scanResult && (
        <>
          {/* KPI Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums">
            <div className="k-kpi-card space-y-1">
              <div className="text-xs text-[#8A9BB3]">Federated State Nodes</div>
              <div
                data-testid="nexus-kpi-states"
                className="text-2xl font-bold font-mono text-[#F1F5F9]"
              >
                {scanResult.states_count}
              </div>
              <div className="text-[11px] text-[#8A9BB3]">
                {scanResult.state_nodes.map((s) => s.state_code).join(" · ")}
              </div>
            </div>

            <div className="k-kpi-card space-y-1">
              <div className="text-xs text-[#8A9BB3]">Shared Salted-Hash Tokens</div>
              <div
                data-testid="nexus-kpi-matches"
                className="text-2xl font-bold font-mono text-[#22D3EE]"
              >
                {scanResult.shared_entities_count}
              </div>
              <div className="text-[11px] text-[#8A9BB3]">
                Cross-state phone / VPA / SIM / device hits
              </div>
            </div>

            <div className="k-kpi-card space-y-1">
              <div className="text-xs text-[#8A9BB3]">Bridge Mule / Device Accounts</div>
              <div
                data-testid="nexus-kpi-bridges"
                className="text-2xl font-bold font-mono text-[#F43F5E]"
              >
                {scanResult.bridge_accounts_count}
              </div>
              <div className="text-[11px] text-[#8A9BB3]">
                Accounts operating across multiple state FIRs
              </div>
            </div>

            <div className="k-kpi-card space-y-1">
              <div className="text-xs text-[#8A9BB3]">Linked Syndicate Exposure</div>
              <div
                data-testid="nexus-kpi-exposure"
                className="text-2xl font-bold font-mono text-[#10B981]"
              >
                {formatINR(scanResult.total_linked_exposure)}
              </div>
              <div className="text-[11px] text-[#8A9BB3]">
                Combined recoverable: {formatINR(scanResult.total_combined_recoverable)}
              </div>
            </div>
          </div>

          {/* Combined Cross-State Syndicate Graph + Node Inspector */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 k-card space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#F1F5F9] flex items-center gap-2">
                    <Link2 className="w-4 h-4 text-[#F43F5E]" />
                    <span>Combined Cross-State Syndicate Graph</span>
                  </h2>
                  <p className="text-xs text-[#8A9BB3]">
                    Organized by state column; crimson-ringed nodes and dashed crimson
                    arcs show shared SHA-256 mule/device bridges.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <div className="inline-flex rounded-lg bg-[#080C14] border border-white/[0.1] p-0.5">
                    <button
                      type="button"
                      onClick={() => setGraphScope("bridges")}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                        graphScope === "bridges"
                          ? "bg-[#22D3EE]/20 text-[#22D3EE]"
                          : "text-[#8A9BB3] hover:text-[#F1F5F9]"
                      }`}
                    >
                      Bridges &amp; Neighbors
                    </button>
                    <button
                      type="button"
                      onClick={() => setGraphScope("all")}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                        graphScope === "all"
                          ? "bg-[#22D3EE]/20 text-[#22D3EE]"
                          : "text-[#8A9BB3] hover:text-[#F1F5F9]"
                      }`}
                    >
                      All Nodes
                    </button>
                  </div>
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Zoom in"
                      onClick={() => cyRef.current?.zoom(cyRef.current.zoom() * 1.2)}
                      className="p-1.5 rounded-lg bg-white/[0.06] text-[#B6C4D8] hover:text-[#F1F5F9]"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Zoom out"
                      onClick={() => cyRef.current?.zoom(cyRef.current.zoom() * 0.85)}
                      className="p-1.5 rounded-lg bg-white/[0.06] text-[#B6C4D8] hover:text-[#F1F5F9]"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Fit graph"
                      onClick={() => cyRef.current?.fit(undefined, 36)}
                      className="p-1.5 rounded-lg bg-white/[0.06] text-[#B6C4D8] hover:text-[#F1F5F9]"
                    >
                      <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* State Column Header Strip */}
              <div
                className="grid gap-2"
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
                    className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#080C14]/85 border border-white/[0.08] text-xs font-semibold text-[#F1F5F9]"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: STATE_COLOR[s.state_code] ?? "#94A3B8",
                      }}
                    />
                    <span className="truncate">{s.state_name}</span>
                  </div>
                ))}
              </div>

              <div
                ref={graphContainerRef}
                data-testid="nexus-syndicate-graph"
                className="w-full h-[460px] rounded-xl bg-[#080C14]/85 border border-white/[0.08]"
              />
            </div>

            {/* Selected Node or Bridge Summary */}
            <div className="k-card space-y-3">
              <h2 className="text-sm font-bold text-[#F1F5F9] flex items-center gap-2">
                <Fingerprint className="w-4 h-4 text-[#22D3EE]" />
                <span>
                  {selectedNode ? "Selected Syndicate Node" : "Detected Bridge Accounts"}
                </span>
              </h2>

              {selectedNode ? (
                <div className="space-y-2.5 text-xs">
                  <div className="p-3 rounded-xl bg-[#080C14]/75 border border-white/[0.08] space-y-1">
                    <div className="font-mono font-bold text-sm text-[#F1F5F9]">
                      {selectedNode.label}
                    </div>
                    <div className="text-[#8A9BB3]">
                      {selectedNode.state_name} · Role:{" "}
                      <span className="text-[#22D3EE] uppercase">
                        {selectedNode.role}
                      </span>
                    </div>
                    {selectedNode.is_bridge && (
                      <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FDA4AF] mt-1">
                        <ShieldAlert className="w-3.5 h-3.5 text-[#F43F5E]" />
                        <span>Cross-State Bridge Account</span>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 font-mono">
                    <div className="p-2.5 rounded-lg bg-white/[0.04]">
                      <div className="text-[10px] text-[#8A9BB3]">Risk Score</div>
                      <div className="text-sm font-bold text-[#F1F5F9]">
                        {selectedNode.risk_score.toFixed(1)}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white/[0.04]">
                      <div className="text-[10px] text-[#8A9BB3]">Inflow</div>
                      <div className="text-sm font-bold text-[#10B981]">
                        {formatINR(selectedNode.inflow)}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedNode(null)}
                    className="k-btn-ghost text-xs px-3 py-1.5"
                  >
                    Back to Bridge List
                  </button>
                </div>
              ) : (
                <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                  {scanResult.bridge_accounts.length === 0 ? (
                    <p className="text-xs text-[#8A9BB3]">
                      No shared bridge accounts detected across the selected cases.
                    </p>
                  ) : (
                    scanResult.bridge_accounts.map((b) => (
                      <div
                        key={`${b.case_id}-${b.account_id}`}
                        className="p-2.5 rounded-xl bg-[#080C14]/75 border border-[#F43F5E]/30 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-[#F1F5F9]">
                            [{b.state_code}] {b.account_id}
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#F43F5E]/15 text-[#FDA4AF]">
                            Risk {b.risk_score.toFixed(1)}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#8A9BB3] flex items-center justify-between">
                          <span>
                            {b.state_name} · {b.role}
                          </span>
                          <span className="font-mono text-[#10B981]">
                            {formatINR(b.inflow)}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Cross-State Entity Resolution Matches */}
          <div className="k-card space-y-3">
            <h2 className="text-sm font-bold text-[#F1F5F9]">
              Cross-State Salted SHA-256 Entity Matches ({scanResult.matches.length})
            </h2>
            {scanResult.matches.length === 0 ? (
              <p className="text-xs text-[#8A9BB3]">
                No overlapping SHA-256 tokens found between these cases. Try selecting
                Telangana + Karnataka + Maharashtra presets to see live syndicate links.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table
                  data-testid="nexus-matches-table"
                  className="w-full text-left text-xs border-collapse"
                >
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[#8A9BB3]">
                      <th className="py-2 pr-3">Match</th>
                      <th className="py-2 pr-3">Identifier</th>
                      <th className="py-2 pr-3">Salted SHA-256 Token</th>
                      <th className="py-2 pr-3">Linked State Accounts</th>
                      <th className="py-2 pr-3 text-right">Bridge Inflow</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {scanResult.matches.map((m) => (
                      <tr key={m.match_id} className="k-table-row">
                        <td className="py-2.5 pr-3 font-mono font-bold text-[#F1F5F9]">
                          {m.match_id}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`inline-block font-mono text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                              ID_BADGE_CLASS[m.identifier_type] ??
                              "bg-white/10 text-[#F1F5F9] border-white/20"
                            }`}
                          >
                            {m.identifier_type}
                          </span>
                          <div className="mt-1 text-[11px] font-mono text-[#B6C4D8]">
                            {m.display_value}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-[#22D3EE]">
                          {m.token_preview}
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="flex flex-wrap gap-1.5">
                            {m.accounts.map((a) => (
                              <span
                                key={`${m.match_id}-${a.case_id}-${a.account_id}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.06] font-mono text-[11px] text-[#F1F5F9]"
                              >
                                <span
                                  className="w-2 h-2 rounded-full"
                                  style={{
                                    backgroundColor:
                                      STATE_COLOR[a.state_code] ?? "#94A3B8",
                                  }}
                                />
                                {a.state_code}:{a.account_id} ({a.role})
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono font-bold text-[#10B981]">
                          {formatINR(m.combined_inflow)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Detailed Joint Investigation Advisory Report */}
          <div
            data-testid="nexus-advisory-card"
            className="k-card-spotlight border-[#10B981]/35 space-y-5"
          >
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full k-chip-success">
                    <FileText className="w-3.5 h-3.5" />
                    <span>Joint Investigation Advisory · Detailed Report</span>
                  </span>
                  <span className="font-mono text-xs text-[#22D3EE]">
                    {scanResult.advisory.advisory_id}
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-white/[0.06] text-[#B6C4D8]">
                    {scanResult.advisory.classification}
                  </span>
                </div>
                <h2 className="text-base sm:text-lg font-bold text-[#F1F5F9]">
                  {scanResult.advisory.summary_headline}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="k-btn-secondary h-10 px-4"
                >
                  <FileText className="w-4 h-4 text-[#10B981]" />
                  <span>Print Report</span>
                </button>
                <button
                  type="button"
                  data-testid="nexus-download-advisory-btn"
                  onClick={handleDownloadAdvisory}
                  className="k-btn-primary h-10 px-4"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Full Report (.md)</span>
                </button>
              </div>
            </div>

            {/* Consolidated Financial & Jurisdiction Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
              <div className="k-tile">
                <div className="text-[11px] text-[#8A9BB3]">States &amp; FIRs Linked</div>
                <div className="text-lg font-bold font-mono text-[#F1F5F9]">
                  {scanResult.advisory.linked_state_cases?.length ??
                    scanResult.state_nodes.length}{" "}
                  States
                </div>
              </div>
              <div className="k-tile">
                <div className="text-[11px] text-[#8A9BB3]">Combined Ledger Volume</div>
                <div className="text-lg font-bold font-mono text-[#F1F5F9]">
                  {formatINR(
                    scanResult.advisory.total_combined_volume ??
                      scanResult.state_nodes.reduce((acc, s) => acc + s.total_volume, 0)
                  )}
                </div>
              </div>
              <div className="k-tile">
                <div className="text-[11px] text-[#8A9BB3]">Linked Bridge Exposure</div>
                <div className="text-lg font-bold font-mono text-[#F43F5E]">
                  {formatINR(
                    scanResult.advisory.total_linked_exposure ??
                      scanResult.total_linked_exposure
                  )}
                </div>
              </div>
              <div className="k-tile">
                <div className="text-[11px] text-[#8A9BB3]">Combined Recoverable Pool</div>
                <div className="text-lg font-bold font-mono text-[#10B981]">
                  {formatINR(
                    scanResult.advisory.total_combined_recoverable ??
                      scanResult.total_combined_recoverable
                  )}
                </div>
              </div>
            </div>

            {/* State-by-State Linked Cases Breakdown */}
            <div className="space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-[#22D3EE]">
                Cases Linked Across State Cyber Cells
              </div>
              <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#080C14]/70">
                <table
                  data-testid="nexus-advisory-states-table"
                  className="w-full text-left text-xs border-collapse"
                >
                  <thead>
                    <tr className="border-b border-white/[0.08] text-[#8A9BB3] bg-white/[0.02]">
                      <th className="py-2.5 px-3">State Cyber Cell</th>
                      <th className="py-2.5 px-3">FIR &amp; Case ID</th>
                      <th className="py-2.5 px-3">Case Title</th>
                      <th className="py-2.5 px-3 text-right">Volume</th>
                      <th className="py-2.5 px-3 text-right">Recoverable</th>
                      <th className="py-2.5 px-3">Bridge Accounts &amp; Peer Links</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {(scanResult.advisory.linked_state_cases ?? []).map((sc) => (
                      <tr key={sc.case_id} className="k-table-row">
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[#F1F5F9]">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{
                                backgroundColor:
                                  STATE_COLOR[sc.state_code] ?? "#94A3B8",
                              }}
                            />
                            <span>
                              {sc.state_name} ({sc.state_code})
                            </span>
                          </span>
                          <div className="text-[11px] text-[#8A9BB3] pl-4">
                            {sc.city}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                          <div className="text-[#22D3EE] font-semibold">{sc.fir_ref}</div>
                          <div className="text-[10px] text-[#8A9BB3]">
                            {sc.case_id.slice(0, 12)}… · {sc.num_accounts}a /{" "}
                            {sc.num_transactions}t
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-[#F1F5F9] max-w-[220px]">
                          {sc.case_name}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-[#B6C4D8] whitespace-nowrap">
                          {formatINR(sc.total_volume)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-[#10B981] whitespace-nowrap">
                          {formatINR(sc.recoverable_amount)}
                        </td>
                        <td className="py-2.5 px-3">
                          {sc.bridge_account_ids.length > 0 ? (
                            <div className="space-y-1">
                              <div className="flex flex-wrap gap-1">
                                {sc.bridge_account_ids.map((b) => (
                                  <span
                                    key={b}
                                    className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#F43F5E]/15 text-[#FDA4AF] border border-[#F43F5E]/30"
                                  >
                                    {b}
                                  </span>
                                ))}
                              </div>
                              {sc.linked_peer_states.length > 0 && (
                                <div className="text-[10px] text-[#8A9BB3]">
                                  Linked to: {sc.linked_peer_states.join(", ")}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-[#8A9BB3]">No shared bridge</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Cross-State Syndicate Link Trails */}
            {(scanResult.advisory.cross_state_links ?? []).length > 0 && (
              <div className="space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[#FDA4AF]">
                  Cross-State Syndicate Bridge Trails
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {(scanResult.advisory.cross_state_links ?? []).map((lk) => (
                    <div
                      key={lk.match_id}
                      className="p-3 rounded-xl bg-[#080C14]/75 border border-[#F43F5E]/25 space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[#F1F5F9]">
                          {lk.match_id} · {lk.identifier_type.toUpperCase()}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-[#10B981]">
                          {formatINR(lk.combined_inflow)}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#22D3EE] font-medium">
                        {lk.states_chain}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {lk.accounts_chain.map((ac, i) => (
                          <span
                            key={i}
                            className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-[#B6C4D8]"
                          >
                            {ac}
                          </span>
                        ))}
                      </div>
                      <div className="text-[10px] font-mono text-[#8A9BB3]">
                        Token: {lk.token_preview} · {lk.display_value}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded-xl bg-[#080C14]/75 border border-white/[0.08] space-y-2">
                <div className="font-bold text-[#F1F5F9]">
                  Key Cross-State Findings
                </div>
                <ul className="space-y-1.5 text-[#B6C4D8]">
                  {scanResult.advisory.key_findings.map((f, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#22D3EE] shrink-0 mt-0.5" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-3.5 rounded-xl bg-[#080C14]/75 border border-white/[0.08] space-y-2">
                <div className="font-bold text-[#F1F5F9]">
                  Recommended Coordinated Enforcement Actions
                </div>
                <ul className="space-y-1.5 text-[#B6C4D8]">
                  {scanResult.advisory.recommended_actions.map((act, idx) => (
                    <li key={idx}>{act}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#8A9BB3] pt-2 border-t border-white/[0.07]">
              <span>
                Prepared by {scanResult.advisory.prepared_by} ·{" "}
                {scanResult.advisory.generated_at_ist}
              </span>
              <span>
                Advisory SHA-256: {scanResult.advisory.advisory_hash.slice(0, 24)}…
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
