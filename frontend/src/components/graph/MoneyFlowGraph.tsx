import React, { useEffect, useMemo, useRef, useState } from "react";
import cytoscape, { type Core } from "cytoscape";
import {
  Activity,
  ArrowRight,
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
  GraphResponse,
  Role,
} from "../../api/types";
import { formatINR } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";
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
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const [highlightPaths, setHighlightPaths] = useState(true);
  const [flowMotion, setFlowMotion] = useState(true);
  const [nodesLocked, setNodesLocked] = useState(false);
  const [viewportBox, setViewportBox] = useState<ViewportBox | null>(null);
  const [hoveredEdge, setHoveredEdge] = useState<GraphEdgeData | null>(null);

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
            "background-color": "#0B0D12",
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
            "overlay-color": "#FF1E42",
            "overlay-opacity": 0.05,
          },
        },
        {
          selector: "node.selected-node",
          style: {
            "overlay-color": "#F8FAFC",
            "overlay-opacity": 0.08,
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
            "text-background-color": "#090B10",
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
            "line-color": "#FF1E42",
            "line-dash-pattern": [9, 5],
            "target-arrow-color": "#FF3B5C",
            "arrow-scale": 1.3,
            color: "#F8FAFC",
            "text-border-color": "#FF1E42",
          },
        },
        {
          selector: "edge.edge-hovered",
          style: {
            width: 3.6,
            "line-color": "#F8FAFC",
            "target-arrow-color": "#F8FAFC",
            "text-border-color": "#F8FAFC",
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

    cyRef.current = cy;
    return () => {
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
      className="flex gap-5 items-stretch"
    >
      <div className="flex-1 min-w-0 rounded-2xl bg-obsidian-950 border border-chrome-600/45 flex flex-col overflow-hidden shadow-2xl">
        {/* Stage Progression Header Strip */}
        <div
          data-testid="graph-stage-strip"
          className="px-4 py-2.5 bg-obsidian-900 border-b border-chrome-600/40 flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {stages.map((st, idx) => (
              <React.Fragment key={st.tier}>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-obsidian-950 border border-chrome-600/40 text-chrome-200">
                  <span className="font-semibold">{st.label}</span>
                  <span className="font-mono tabular-nums text-crimson-400 font-bold">
                    {st.count}
                  </span>
                </span>
                {idx < stages.length - 1 && (
                  <ArrowRight className="w-3.5 h-3.5 text-crimson-500/80 shrink-0" />
                )}
              </React.Fragment>
            ))}
          </div>

          <div className="flex items-center gap-3 text-[11px] text-chrome-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-5 h-0.5 border-t-2 border-dashed border-crimson-500 inline-block" />
              <span>Active Trail Movement</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-crimson-500 inline-block" />
              <span>Collector / High Risk</span>
            </span>
          </div>
        </div>

        {/* Interactive Dot-Grid Canvas Container */}
        <div
          className="relative w-full h-[560px]"
          style={{
            backgroundColor: "#050608",
            backgroundImage:
              "radial-gradient(rgba(203, 213, 225, 0.13) 1px, transparent 1px)",
            backgroundSize: "22px 22px",
          }}
        >
          <div
            ref={containerRef}
            data-testid="cytoscape-canvas"
            className="w-full h-full"
          />

          {/* Top-Left Floating Controls & Status Pill */}
          <div className="absolute top-4 left-4 z-10 flex flex-wrap items-center gap-2 pointer-events-auto">
            <div className="inline-flex items-center gap-2 rounded-md bg-obsidian-900/95 border border-chrome-600/50 px-3 py-1.5 text-xs text-chrome-100 shadow-lg backdrop-blur">
              <span className="w-2 h-2 rounded-full bg-crimson-500 animate-pulse" />
              <span className="font-medium tabular-nums">
                Investigation Graph • {graph.nodes.length} Entities,{" "}
                {graph.edges.length} Links
              </span>
            </div>

            <button
              type="button"
              onClick={() => setHighlightPaths((v) => !v)}
              aria-pressed={highlightPaths}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs border shadow-lg transition-colors focus:outline-none focus:ring-2 focus:ring-crimson-500 ${
                highlightPaths
                  ? "bg-crimson-500/20 border-crimson-500/70 text-crimson-300 shadow-laser"
                  : "bg-obsidian-900/95 border-chrome-600/45 text-chrome-400 hover:text-chrome-100"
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
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs border shadow-lg transition-colors focus:outline-none focus:ring-2 focus:ring-crimson-500 ${
                flowMotion
                  ? "bg-obsidian-800 border-chrome-400/60 text-chrome-100"
                  : "bg-obsidian-900/95 border-chrome-600/45 text-chrome-400 hover:text-chrome-100"
              }`}
            >
              <Activity
                className={`w-3.5 h-3.5 ${
                  flowMotion ? "text-crimson-400 animate-pulse" : "text-chrome-500"
                }`}
              />
              <span>Flow Motion: {flowMotion ? "Live" : "Paused"}</span>
            </button>
          </div>

          {/* Hovered/Selected Transfer Pill at Bottom Center */}
          {hoveredEdge && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 rounded-lg bg-obsidian-900/95 border border-crimson-500/65 px-4 py-2 text-xs text-chrome-100 shadow-laser flex items-center gap-2.5 pointer-events-none tabular-nums">
              <span className="font-mono font-bold text-crimson-400">
                {hoveredEdge.id}
              </span>
              <span className="font-mono">
                {maskAccountId(hoveredEdge.source, role)} →{" "}
                {maskAccountId(hoveredEdge.target, role)}
              </span>
              <span className="font-mono font-bold text-white">
                {formatINR(hoveredEdge.amount)}
              </span>
              {hoveredEdge.channel && (
                <span className="px-1.5 py-0.5 rounded bg-obsidian-950 border border-chrome-600/50 font-mono text-[10px]">
                  {hoveredEdge.channel}
                </span>
              )}
              <span className="font-mono text-chrome-400">
                {hoveredEdge.timestamp}
              </span>
            </div>
          )}

          {/* Bottom-Left Vertical Canvas Controls */}
          <div
            role="group"
            aria-label="Graph viewport controls"
            className="absolute bottom-4 left-4 z-10 flex flex-col rounded-md overflow-hidden border border-chrome-400/30 bg-chrome-100 text-obsidian-950 shadow-xl"
          >
            <button
              type="button"
              onClick={() => handleZoom(1.22)}
              aria-label="Zoom in"
              title="Zoom in"
              className="p-2 hover:bg-chrome-200 border-b border-chrome-300 transition-colors focus:outline-none focus:ring-2 focus:ring-inset focus:ring-crimson-500"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleZoom(0.82)}
              aria-label="Zoom out"
              title="Zoom out"
              className="p-2 hover:bg-chrome-200 border-b border-chrome-300 transition-colors focus:outline-none focus:ring-2 focus:ring-inset focus:ring-crimson-500"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleFit}
              aria-label="Fit graph"
              title="Fit view"
              className="p-2 hover:bg-chrome-200 border-b border-chrome-300 transition-colors focus:outline-none focus:ring-2 focus:ring-inset focus:ring-crimson-500"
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
              className={`p-2 transition-colors focus:outline-none focus:ring-2 focus:ring-inset focus:ring-crimson-500 ${
                nodesLocked ? "bg-crimson-500 text-white" : "hover:bg-chrome-200"
              }`}
            >
              {nodesLocked ? (
                <Lock className="w-4 h-4" />
              ) : (
                <Unlock className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* Bottom-Right Live Minimap */}
          <div
            aria-hidden="true"
            className="absolute bottom-4 right-4 z-10 w-[184px] h-[118px] rounded-md bg-obsidian-900/95 border border-chrome-600/50 shadow-2xl overflow-hidden pointer-events-none"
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
                    stroke={onPath ? "#FF1E42" : "#3E4758"}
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
                    fill={isTop ? "#FF1E42" : roleStyle.accent}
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
                  fill="rgba(255, 30, 66, 0.08)"
                  stroke="#CBD5E1"
                  strokeWidth={10}
                />
              )}
            </svg>
          </div>
        </div>

        {/* Footer: Traced Syndicate Path + Quick Node Inspect */}
        <div className="px-4 py-2.5 bg-obsidian-900 border-t border-chrome-600/40 space-y-2">
          {samplePath.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-crimson-400 font-bold uppercase tracking-wider mr-1">
                Primary Traced Route:
              </span>
              {samplePath.map((nodeId, idx) => (
                <React.Fragment key={`${nodeId}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => onSelectAccount(nodeId)}
                    className="font-mono font-semibold text-chrome-100 hover:text-crimson-300 bg-obsidian-950 border border-chrome-600/45 rounded px-1.5 py-0.5"
                  >
                    {nodeId === graph.top_collector
                      ? `★ ${maskAccountId(nodeId, role)}`
                      : maskAccountId(nodeId, role)}
                  </button>
                  {idx < samplePath.length - 1 && (
                    <ArrowRight className="w-3 h-3 text-crimson-500" />
                  )}
                </React.Fragment>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-chrome-400 mr-1">
              Quick Inspect:
            </span>
            {graph.nodes.map((n) => {
              const isTop = Boolean(
                n.data.is_top_collector || n.data.id === graph.top_collector
              );
              return (
                <button
                  key={n.data.id}
                  type="button"
                  onClick={() => onSelectAccount(n.data.id)}
                  className={`px-2 py-0.5 rounded text-[11px] font-mono border transition-colors focus:outline-none focus:ring-2 focus:ring-crimson-500 ${
                    selectedAccountId === n.data.id
                      ? "bg-crimson-500/20 border-crimson-500 text-crimson-300"
                      : isTop
                        ? "bg-chrome-200/15 border-crimson-500/60 text-chrome-100"
                        : "bg-obsidian-950 border-chrome-600/45 text-chrome-300 hover:bg-obsidian-800"
                  }`}
                >
                  {isTop
                    ? `★ ${maskAccountId(n.data.id, role)}`
                    : maskAccountId(n.data.id, role)}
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
    </section>
  );
};
