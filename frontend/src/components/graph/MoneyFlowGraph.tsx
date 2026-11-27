import React, { useEffect, useMemo, useRef, useState } from "react";
import cytoscape, { type Core } from "cytoscape";
import {
  Activity,
  ArrowRight,
  Globe2,
  Lock,
  Maximize2,
  Minus,
  Plus,
  Route,
  Unlock,
} from "lucide-react";
import type {
  AccountDetailResponse,
  GraphEdgeData,
  GraphNodeData,
  GraphResponse,
  Role,
} from "../../api/types";
import {
  formatIstTimestamp,
  formatUtrRef,
  getEntityDisplay,
} from "../../utils/entityDirectory";
import { formatINR } from "../../utils/format";
import { PageHeader } from "../common/SkeletonLoader";
import { NodeInspector } from "./NodeInspector";
import {
  buildNodeCardDataUri,
  CARD_HEIGHT,
  CARD_WIDTH,
  computeLayeredPositions,
  getRoleVisualStyle,
  getStageSummary,
} from "./graphCardBuilder";

interface MoneyFlowGraphProps {
  graph: GraphResponse;
  role: Role;
  selectedAccountId: string | null;
  selectedAccountDetail: AccountDetailResponse | null;
  accountDetailLoading: boolean;
  onSelectAccount: (accountId: string | null) => void;
  onOpenGeoMap?: () => void;
}

interface ViewportBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export const MoneyFlowGraph: React.FC<MoneyFlowGraphProps> = ({
  graph,
  role,
  selectedAccountId,
  selectedAccountDetail,
  accountDetailLoading,
  onSelectAccount,
  onOpenGeoMap,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const [highlightPaths, setHighlightPaths] = useState(true);
  const [flowMotion, setFlowMotion] = useState(true);
  const [nodesLocked, setNodesLocked] = useState(false);
  const [viewportBox, setViewportBox] = useState<ViewportBox | null>(null);
  const [hoveredEdge, setHoveredEdge] = useState<GraphEdgeData | null>(null);
  const [hoveredNode, setHoveredNode] = useState<GraphNodeData | null>(null);

  const pathSets = useMemo(() => {
    const pathNodes = new Set<string>();
    const pathEdges = new Set<string>();
    for (const path of graph.victim_offramp_paths) {
      for (let i = 0; i < path.length; i += 1) {
        pathNodes.add(path[i]);
        if (i < path.length - 1) {
          pathEdges.add(`${path[i]}->${path[i + 1]}`);
        }
      }
    }
    return { pathNodes, pathEdges };
  }, [graph.victim_offramp_paths]);

  const initialPositions = useMemo(
    () =>
      computeLayeredPositions(graph.nodes, graph.edges, graph.top_collector),
    [graph.nodes, graph.edges, graph.top_collector]
  );

  const stages = useMemo(
    () => getStageSummary(graph.nodes, graph.top_collector),
    [graph.nodes, graph.top_collector]
  );

  useEffect(() => {
    if (cyRef.current) {
      cyRef.current.autoungrabify(nodesLocked);
    }
  }, [nodesLocked]);

  useEffect(() => {
    if (!flowMotion) return;
    let frameId = 0;
    let dashOffset = 0;

    const tick = () => {
      dashOffset = (dashOffset - 0.65) % 28;
      const cy = cyRef.current;
      if (cy) {
        const edges = highlightPaths
          ? cy.edges(".on-path-edge")
          : cy.edges();
        (edges as unknown as { style: (k: string, v: number) => void }).style(
          "line-dash-offset",
          dashOffset
        );
      }
      frameId = window.requestAnimationFrame(tick);
    };

    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [flowMotion, highlightPaths, graph]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const elements = [
      ...graph.nodes.map((n) => {
        const isTop = Boolean(
          n.data.is_top_collector || n.data.id === graph.top_collector
        );
        const onPath = pathSets.pathNodes.has(n.data.id);
        const isSelected = selectedAccountId === n.data.id;
        const cardUri = buildNodeCardDataUri(
          n.data,
          role,
          isTop,
          isSelected
        );
        return {
          data: {
            ...n.data,
            cardUri,
          },
          position: initialPositions[n.data.id],
          classes: [
            isTop ? "top-collector" : "",
            highlightPaths && onPath ? "on-path" : "",
            highlightPaths && !onPath && pathSets.pathNodes.size > 0
              ? "dimmed"
              : "",
            isSelected ? "selected-node" : "",
          ]
            .filter(Boolean)
            .join(" "),
        };
      }),
      ...graph.edges.map((e) => {
        const key = `${e.data.source}->${e.data.target}`;
        const onPath = pathSets.pathEdges.has(key);
        const channelSuffix = e.data.channel ? ` · ${e.data.channel}` : "";
        return {
          data: {
            ...e.data,
            amountLabel: `${formatINR(e.data.amount)}${channelSuffix}`,
          },
          classes: [
            highlightPaths && onPath ? "on-path-edge" : "",
            highlightPaths && !onPath && pathSets.pathEdges.size > 0
              ? "dimmed-edge"
              : "",
          ]
            .filter(Boolean)
            .join(" "),
        };
      }),
    ];

    const cy = cytoscape({
      container: el,
      elements,
      minZoom: 0.28,
      maxZoom: 2.4,
      autoungrabify: nodesLocked,
      layout: {
        name: "preset",
        fit: true,
        padding: 56,
      },
      style: [
        {
          selector: "node",
          style: {
            shape: "round-rectangle",
            width: CARD_WIDTH,
            height: CARD_HEIGHT,
            "background-color": "#0B111E",
            "background-image": "data(cardUri)",
            "background-fit": "cover",
            "background-clip": "node",
            "border-width": 0,
            label: "",
          },
        },
        {
          selector: "node.top-collector",
          style: {
            "overlay-color": "#EF4444",
            "overlay-opacity": 0.08,
          },
        },
        {
          selector: "node.selected-node",
          style: {
            "overlay-color": "#22D3EE",
            "overlay-opacity": 0.12,
          },
        },
        {
          selector: "node.dimmed",
          style: {
            opacity: 0.3,
          },
        },
        {
          selector: "edge",
          style: {
            width: 1.9,
            "line-color": "#475569",
            "line-style": "dashed",
            "line-dash-pattern": [8, 6],
            "target-arrow-color": "#94A3B8",
            "target-arrow-shape": "triangle",
            "arrow-scale": 1.15,
            "curve-style": "bezier",
            "control-point-step-size": 54,
            "source-endpoint": "90deg",
            "target-endpoint": "270deg",
            label: "data(amountLabel)",
            color: "#E2E8F0",
            "font-family": "ui-monospace, monospace",
            "font-size": "9.5px",
            "text-background-color": "#080C14",
            "text-background-opacity": 0.96,
            "text-background-padding": "4px",
            "text-background-shape": "roundrectangle",
            "text-border-color": "#334155",
            "text-border-width": 1,
            "text-border-opacity": 0.9,
          },
        },
        {
          selector: "edge.on-path-edge",
          style: {
            width: 2.6,
            "line-color": "#22D3EE",
            "line-dash-pattern": [9, 5],
            "target-arrow-color": "#22D3EE",
            "arrow-scale": 1.3,
            color: "#F1F5F9",
            "text-border-color": "#22D3EE",
          },
        },
        {
          selector: "edge.edge-hovered",
          style: {
            width: 3.6,
            "line-color": "#F1F5F9",
            "target-arrow-color": "#F1F5F9",
            "text-border-color": "#F1F5F9",
            "z-index": 999,
          },
        },
        {
          selector: "edge.dimmed-edge",
          style: {
            opacity: 0.22,
          },
        },
      ],
    });

    const syncViewport = () => {
      const ext = cy.extent();
      setViewportBox({ x1: ext.x1, y1: ext.y1, x2: ext.x2, y2: ext.y2 });
    };

    cy.on("tap", "node", (evt) => {
      onSelectAccount(evt.target.id());
    });
    cy.on("mouseover", "node", (evt) => {
      setHoveredNode(evt.target.data() as GraphNodeData);
    });
    cy.on("mouseout", "node", () => {
      setHoveredNode(null);
    });
    cy.on("mouseover", "edge", (evt) => {
      evt.target.addClass("edge-hovered");
      setHoveredEdge(evt.target.data() as GraphEdgeData);
    });
    cy.on("mouseout", "edge", (evt) => {
      evt.target.removeClass("edge-hovered");
      setHoveredEdge(null);
    });
    cy.on("tap", "edge", (evt) => {
      setHoveredEdge(evt.target.data() as GraphEdgeData);
    });
    cy.on("pan zoom resize render", syncViewport);
    syncViewport();

    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const timers: number[] = [];
    if (!reduced) {
      const tiers = ["victim", "mule", "company", "control", "offramp"];
      cy.nodes().style("opacity", 0);
      cy.edges().style("opacity", 0);
      tiers.forEach((tierName, idx) => {
        const tid = window.setTimeout(() => {
          cy.nodes(`[type = "${tierName}"]`).animate(
            { style: { opacity: 1 } },
            { duration: 180 }
          );
        }, idx * 80);
        timers.push(tid);
      });
      timers.push(
        window.setTimeout(() => {
          cy.edges().animate({ style: { opacity: 1 } }, { duration: 220 });
        }, tiers.length * 80)
      );
    }

    cyRef.current = cy;
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      cy.destroy();
      cyRef.current = null;
    };
  }, [
    graph,
    role,
    highlightPaths,
    pathSets,
    selectedAccountId,
    initialPositions,
    onSelectAccount,
    nodesLocked,
  ]);

  const handleZoom = (factor: number) => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.zoom({
      level: cy.zoom() * factor,
      renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
    });
  };

  const handleFit = () => {
    cyRef.current?.fit(undefined, 56);
  };

  const minimapBounds = useMemo(() => {
    const coords = Object.values(initialPositions);
    if (coords.length === 0) {
      return { minX: 0, minY: 0, width: 1400, height: 800 };
    }
    const xs = coords.map((c) => c.x);
    const ys = coords.map((c) => c.y);
    const minX = Math.min(...xs) - CARD_WIDTH;
    const maxX = Math.max(...xs) + CARD_WIDTH;
    const minY = Math.min(...ys) - CARD_HEIGHT;
    const maxY = Math.max(...ys) + CARD_HEIGHT;
    return {
      minX,
      minY,
      width: Math.max(400, maxX - minX),
      height: Math.max(300, maxY - minY),
    };
  }, [initialPositions]);

  const samplePath = graph.victim_offramp_paths[0] ?? [];

  return (
    <section
      aria-label="Interactive money flow graph"
      className="space-y-6"
    >
      <PageHeader
        eyebrow="Step 2 · Network Trace"
        title="Money-Flow Graph"
        description="Interactive fund-trail map tracing victim inflows across mules and shell entities to the suspected collector hub. Click any node to inspect evidence."
        actions={
          onOpenGeoMap ? (
            <button
              type="button"
              onClick={onOpenGeoMap}
              className="k-btn-secondary !h-9 !px-3.5 text-xs"
            >
              <Globe2 className="w-3.5 h-3.5 text-[#22D3EE]" />
              <span>Open Geo-Flow Map</span>
            </button>
          ) : undefined
        }
      />

      <div className="flex flex-col lg:flex-row gap-5 items-stretch">
        <div className="flex-1 min-w-0 k-glass-solid flex flex-col overflow-hidden">
          {/* Stage Progression Header Strip */}
          <div
            data-testid="graph-stage-strip"
            className="px-4 py-3 bg-white/[0.03] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-xs">
              {stages.map((st, idx) => (
                <React.Fragment key={st.tier}>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#080C14] border border-white/[0.1] text-[#CBD5E1]">
                    <span className="font-semibold">{st.label}</span>
                    <span className="font-mono tabular-nums text-[#22D3EE] font-bold">
                      {st.count}
                    </span>
                  </span>
                  {idx < stages.length - 1 && (
                    <ArrowRight className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" />
                  )}
                </React.Fragment>
              ))}
            </div>

            <div className="flex items-center gap-4 text-xs text-[#8A9BB3]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-5 h-0.5 border-t-2 border-dashed border-[#22D3EE] inline-block" />
                <span>Active Trail</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#EF4444] inline-block" />
                <span>High Risk / Suspected Collector</span>
              </span>
            </div>
          </div>

          {/* Interactive Dot-Grid Canvas Container */}
          <div
            className="relative w-full h-[440px] sm:h-[520px] lg:h-[560px]"
            style={{
              backgroundColor: "#080C14",
              backgroundImage:
                "radial-gradient(rgba(148, 163, 184, 0.14) 1px, transparent 1px)",
              backgroundSize: "22px 22px",
            }}
          >
            <div
              ref={containerRef}
              data-testid="cytoscape-canvas"
              className="w-full h-full"
            />

            {/* Top-Left Floating Controls + Hover Node Identity */}
            <div className="absolute top-3 left-3 right-3 sm:right-auto z-10 flex flex-col items-start gap-2 pointer-events-none">
              <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
                <div className="inline-flex items-center gap-2 rounded-xl bg-[#0F1624]/95 border border-white/[0.1] px-3 py-1.5 text-xs text-[#F1F5F9]">
                  <span className="w-2 h-2 rounded-full bg-[#22D3EE]" />
                  <span className="font-medium tabular-nums">
                    Investigation Graph • {graph.nodes.length} Entities,{" "}
                    {graph.edges.length} Links
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setHighlightPaths((v) => !v)}
                  aria-pressed={highlightPaths}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs border transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] ${
                    highlightPaths
                      ? "bg-[#22D3EE]/15 border-[#22D3EE]/60 text-[#22D3EE]"
                      : "bg-[#0F1624]/95 border-white/[0.1] text-[#8A9BB3] hover:text-[#F1F5F9]"
                  }`}
                >
                  <Route className="w-3.5 h-3.5" />
                  <span>
                    Victim → Off-Ramp ({graph.victim_offramp_paths.length})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setFlowMotion((v) => !v)}
                  aria-pressed={flowMotion}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs border transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] ${
                    flowMotion
                      ? "bg-[#162033] border-[#22D3EE]/50 text-[#F1F5F9]"
                      : "bg-[#0F1624]/95 border-white/[0.1] text-[#8A9BB3] hover:text-[#F1F5F9]"
                  }`}
                >
                  <Activity
                    className={`w-3.5 h-3.5 ${
                      flowMotion ? "text-[#22D3EE]" : "text-[#8A9BB3]"
                    }`}
                  />
                  <span>Flow Motion: {flowMotion ? "Live" : "Paused"}</span>
                </button>
              </div>

              {hoveredNode &&
                (() => {
                  const hInfo = getEntityDisplay(hoveredNode.id, role);
                  return (
                    <div className="rounded-xl bg-[#0F1624]/95 border border-[#22D3EE]/50 px-3.5 py-2 text-xs text-[#F1F5F9] space-y-0.5 shadow-lg">
                      <div className="flex items-center gap-2 font-semibold">
                        <span>{hInfo.displayName}</span>
                        <code className="font-mono px-1.5 py-0.5 rounded bg-[#080C14] text-[#22D3EE]">
                          {hInfo.idTag}
                        </code>
                      </div>
                      {hInfo.secondaryLine && (
                        <div className="text-[#8A9BB3]">
                          {hInfo.secondaryLine}
                        </div>
                      )}
                    </div>
                  );
                })()}
            </div>

            {/* Hovered/Selected Transfer Pill */}
            {hoveredEdge &&
              (() => {
                const srcInfo = getEntityDisplay(hoveredEdge.source, role);
                const dstInfo = getEntityDisplay(hoveredEdge.target, role);
                return (
                  <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 max-w-[90vw] rounded-xl bg-[#0F1624]/95 border border-[#22D3EE]/50 px-4 py-2 text-xs text-[#F1F5F9] flex flex-wrap items-center justify-center gap-2.5 pointer-events-none tabular-nums shadow-xl">
                    <span className="font-semibold">
                      {srcInfo.displayName}{" "}
                      <code className="font-mono text-[#8A9BB3]">
                        {srcInfo.idTag}
                      </code>{" "}
                      → {dstInfo.displayName}{" "}
                      <code className="font-mono text-[#8A9BB3]">
                        {dstInfo.idTag}
                      </code>
                    </span>
                    <span className="font-mono font-bold text-[#22D3EE]">
                      {formatINR(hoveredEdge.amount)}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#080C14] border border-white/[0.08] font-mono text-xs text-[#CBD5E1]">
                      {formatUtrRef(
                        hoveredEdge.id,
                        hoveredEdge.channel ?? "NEFT",
                        hoveredEdge.timestamp,
                        hoveredEdge.source,
                        role
                      )}
                    </span>
                    <span className="font-mono text-[#8A9BB3]">
                      {formatIstTimestamp(hoveredEdge.timestamp)}
                    </span>
                  </div>
                );
              })()}

            {/* Bottom-Left Vertical Dark Canvas Controls */}
            <div
              role="group"
              aria-label="Graph viewport controls"
              className="absolute bottom-4 left-4 z-10 flex flex-col rounded-xl overflow-hidden border border-white/[0.12] bg-[#0F1624]/95 text-[#F1F5F9] shadow-lg"
            >
              <button
                type="button"
                onClick={() => handleZoom(1.22)}
                aria-label="Zoom in"
                title="Zoom in"
                className="p-2 hover:bg-[#162033] border-b border-white/[0.1] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#22D3EE]"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleZoom(0.82)}
                aria-label="Zoom out"
                title="Zoom out"
                className="p-2 hover:bg-[#162033] border-b border-white/[0.1] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#22D3EE]"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleFit}
                aria-label="Fit graph"
                title="Fit view"
                className="p-2 hover:bg-[#162033] border-b border-white/[0.1] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#22D3EE]"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setNodesLocked((v) => !v)}
                aria-label={
                  nodesLocked ? "Unlock node dragging" : "Lock node positions"
                }
                aria-pressed={nodesLocked}
                title={nodesLocked ? "Unlock nodes" : "Lock nodes"}
                className={`p-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#22D3EE] ${
                  nodesLocked
                    ? "bg-[#22D3EE] text-[#080C14]"
                    : "hover:bg-[#162033]"
                }`}
              >
                {nodesLocked ? (
                  <Lock className="w-4 h-4" />
                ) : (
                  <Unlock className="w-4 h-4" />
                )}
              </button>
            </div>

            {/* Bottom-Right Live Minimap (hidden on narrow mobile) */}
            <div
              aria-hidden="true"
              className="hidden sm:block absolute bottom-4 right-4 z-10 w-[184px] h-[118px] rounded-xl bg-[#0F1624]/95 border border-white/[0.12] overflow-hidden pointer-events-none shadow-lg"
            >
              <svg
                viewBox={`${minimapBounds.minX} ${minimapBounds.minY} ${minimapBounds.width} ${minimapBounds.height}`}
                className="w-full h-full"
              >
                {graph.edges.map((e) => {
                  const p1 = initialPositions[e.data.source];
                  const p2 = initialPositions[e.data.target];
                  if (!p1 || !p2) return null;
                  const onPath = pathSets.pathEdges.has(
                    `${e.data.source}->${e.data.target}`
                  );
                  return (
                    <line
                      key={e.data.id}
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke={onPath ? "#22D3EE" : "#243149"}
                      strokeWidth={8}
                    />
                  );
                })}
                {graph.nodes.map((n) => {
                  const pos = initialPositions[n.data.id];
                  if (!pos) return null;
                  const isTop = Boolean(
                    n.data.is_top_collector || n.data.id === graph.top_collector
                  );
                  const roleStyle = getRoleVisualStyle(n.data, isTop);
                  return (
                    <rect
                      key={n.data.id}
                      x={pos.x - CARD_WIDTH / 2}
                      y={pos.y - CARD_HEIGHT / 2}
                      width={CARD_WIDTH}
                      height={CARD_HEIGHT}
                      rx={14}
                      fill={isTop ? "#EF4444" : roleStyle.accent}
                      fillOpacity={selectedAccountId === n.data.id ? 0.98 : 0.72}
                    />
                  );
                })}
                {viewportBox && (
                  <rect
                    x={viewportBox.x1}
                    y={viewportBox.y1}
                    width={Math.max(40, viewportBox.x2 - viewportBox.x1)}
                    height={Math.max(40, viewportBox.y2 - viewportBox.y1)}
                    fill="rgba(34, 211, 238, 0.08)"
                    stroke="#CBD5E1"
                    strokeWidth={10}
                  />
                )}
              </svg>
            </div>
          </div>

          {/* Footer: Traced Syndicate Path + Quick Node Inspect */}
          <div className="px-4 py-3.5 bg-[#0F1624] border-t border-white/[0.08] space-y-2.5">
            {samplePath.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[#22D3EE] font-semibold mr-1">
                  Primary Traced Route:
                </span>
                {samplePath.map((nodeId, idx) => {
                  const pInfo = getEntityDisplay(nodeId, role);
                  const isCol = nodeId === graph.top_collector;
                  return (
                    <React.Fragment key={`${nodeId}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => onSelectAccount(nodeId)}
                        className="inline-flex items-center gap-1.5 font-medium text-[#F1F5F9] hover:text-[#22D3EE] bg-[#080C14] border border-white/[0.09] rounded-lg px-2 py-0.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]"
                      >
                        <span>
                          {isCol ? `★ ${pInfo.displayName}` : pInfo.displayName}
                        </span>
                        <code className="font-mono text-[#8A9BB3]">
                          {pInfo.idTag}
                        </code>
                      </button>
                      {idx < samplePath.length - 1 && (
                        <ArrowRight className="w-3.5 h-3.5 text-[#22D3EE]" />
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-[#8A9BB3] mr-1">
                Quick Inspect:
              </span>
              {graph.nodes.map((n) => {
                const isTop = Boolean(
                  n.data.is_top_collector || n.data.id === graph.top_collector
                );
                const qInfo = getEntityDisplay(n.data.id, role);
                return (
                  <button
                    key={n.data.id}
                    type="button"
                    onClick={() => onSelectAccount(n.data.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] ${
                      selectedAccountId === n.data.id
                        ? "bg-[#22D3EE]/16 border-[#22D3EE] text-[#22D3EE]"
                        : isTop
                          ? "bg-[#162033] border-[#22D3EE]/45 text-[#F1F5F9]"
                          : "bg-[#080C14] border-white/[0.08] text-[#CBD5E1] hover:border-[#22D3EE]/50"
                    }`}
                  >
                    <span className="font-medium">
                      {isTop ? `★ ${qInfo.displayName}` : qInfo.displayName}
                    </span>
                    <code className="font-mono text-[#8A9BB3]">
                      {qInfo.idTag}
                    </code>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <NodeInspector
          detail={selectedAccountDetail}
          loading={accountDetailLoading}
          role={role}
          isTopCollector={selectedAccountId === graph.top_collector}
          onClose={() => onSelectAccount(null)}
        />
      </div>
    </section>
  );
};
