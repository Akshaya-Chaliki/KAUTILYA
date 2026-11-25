import React, { useEffect, useMemo, useRef, useState } from "react";
import cytoscape, { type Core } from "cytoscape";
import { Lock, Maximize2, Minus, Plus, Route, Unlock } from "lucide-react";
import type {
  AccountDetailResponse,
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
  const [nodesLocked, setNodesLocked] = useState(false);
  const [viewportBox, setViewportBox] = useState<ViewportBox | null>(null);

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

  // Sync lock/unlock dragging state without tearing down Cytoscape
  useEffect(() => {
    if (cyRef.current) {
      cyRef.current.autoungrabify(nodesLocked);
    }
  }, [nodesLocked]);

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
        padding: 44,
      },
      style: [
        {
          selector: "node",
          style: {
            shape: "round-rectangle",
            width: CARD_WIDTH,
            height: CARD_HEIGHT,
            "background-color": "#131822",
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
            "overlay-color": "#F1C40F",
            "overlay-opacity": 0.04,
          },
        },
        {
          selector: "node.selected-node",
          style: {
            "overlay-color": "#2CE5BF",
            "overlay-opacity": 0.08,
          },
        },
        {
          selector: "node.dimmed",
          style: {
            opacity: 0.32,
          },
        },
        {
          selector: "edge",
          style: {
            width: 1.8,
            "line-color": "#475569",
            "line-style": "dashed",
            "line-dash-pattern": [6, 5],
            "target-arrow-color": "#64748B",
            "target-arrow-shape": "triangle",
            "arrow-scale": 0.9,
            "curve-style": "bezier",
            "control-point-step-size": 45,
            "source-endpoint": "90deg",
            "target-endpoint": "270deg",
            label: "data(amountLabel)",
            color: "#CBD5E1",
            "font-family": "ui-monospace, monospace",
            "font-size": "9.5px",
            "text-background-color": "#111622",
            "text-background-opacity": 0.95,
            "text-background-padding": "4px",
            "text-background-shape": "roundrectangle",
            "text-border-color": "#273248",
            "text-border-width": 1,
            "text-border-opacity": 0.9,
          },
        },
        {
          selector: "edge.on-path-edge",
          style: {
            width: 2.4,
            "line-color": "#1ABC9C",
            "target-arrow-color": "#2CE5BF",
            color: "#F7DC6F",
            "text-border-color": "#1ABC9C",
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
    cyRef.current?.fit(undefined, 44);
  };

  // Compute bounding box for the bottom-right Minimap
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

  return (
    <section
      aria-label="Interactive money flow graph"
      className="flex gap-5 items-stretch"
    >
      <div className="flex-1 min-w-0 rounded-xl bg-[#090D14] border border-slate-800/90 flex flex-col overflow-hidden shadow-2xl">
        {/* Interactive Dot-Grid Canvas Container */}
        <div
          className="relative w-full h-[610px]"
          style={{
            backgroundColor: "#080B11",
            backgroundImage:
              "radial-gradient(rgba(148, 163, 184, 0.14) 1px, transparent 1px)",
            backgroundSize: "22px 22px",
          }}
        >
          {/* Cytoscape Canvas */}
          <div
            ref={containerRef}
            data-testid="cytoscape-canvas"
            className="w-full h-full"
          />

          {/* Top-Left Floating Status Pill (matching reference screenshot) */}
          <div className="absolute top-4 left-4 z-10 flex flex-wrap items-center gap-2 pointer-events-auto">
            <div className="inline-flex items-center gap-2 rounded-md bg-[#121620]/95 border border-slate-800 px-3 py-1.5 text-xs text-slate-200 shadow-lg backdrop-blur">
              <span className="w-2 h-2 rounded-full bg-teal-400 animate-pulse" />
              <span className="font-medium">
                Investigation Graph • {graph.nodes.length} Entities,{" "}
                {graph.edges.length} Links
              </span>
            </div>

            <button
              type="button"
              onClick={() => setHighlightPaths((v) => !v)}
              aria-pressed={highlightPaths}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs border shadow-lg transition-colors focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                highlightPaths
                  ? "bg-teal-500/20 border-teal-500/60 text-teal-300"
                  : "bg-[#121620]/95 border-slate-800 text-slate-400 hover:text-slate-200"
              }`}
            >
              <Route className="w-3.5 h-3.5" />
              <span>
                Victim → Off-Ramp ({graph.victim_offramp_paths.length})
              </span>
            </button>
          </div>

          {/* Bottom-Left Vertical Canvas Controls (+ / - / Fit / Lock) */}
          <div
            role="group"
            aria-label="Graph viewport controls"
            className="absolute bottom-4 left-4 z-10 flex flex-col rounded-md overflow-hidden border border-slate-300/20 bg-white text-slate-900 shadow-xl"
          >
            <button
              type="button"
              onClick={() => handleZoom(1.22)}
              aria-label="Zoom in"
              title="Zoom in"
              className="p-2 hover:bg-slate-200 border-b border-slate-200 transition-colors focus:outline-none focus:ring-2 focus:ring-inset focus:ring-teal-500"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleZoom(0.82)}
              aria-label="Zoom out"
              title="Zoom out"
              className="p-2 hover:bg-slate-200 border-b border-slate-200 transition-colors focus:outline-none focus:ring-2 focus:ring-inset focus:ring-teal-500"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleFit}
              aria-label="Fit graph"
              title="Fit view"
              className="p-2 hover:bg-slate-200 border-b border-slate-200 transition-colors focus:outline-none focus:ring-2 focus:ring-inset focus:ring-teal-500"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setNodesLocked((v) => !v)}
              aria-label={nodesLocked ? "Unlock node dragging" : "Lock node positions"}
              aria-pressed={nodesLocked}
              title={nodesLocked ? "Unlock nodes" : "Lock nodes"}
              className={`p-2 transition-colors focus:outline-none focus:ring-2 focus:ring-inset focus:ring-teal-500 ${
                nodesLocked ? "bg-amber-100 text-amber-800" : "hover:bg-slate-200"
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
            className="absolute bottom-4 right-4 z-10 w-[184px] h-[118px] rounded-md bg-[#11151E]/95 border border-slate-800 shadow-2xl overflow-hidden pointer-events-none"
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
                    stroke={onPath ? "#1ABC9C" : "#334155"}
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
                    fill={roleStyle.accent}
                    fillOpacity={selectedAccountId === n.data.id ? 0.95 : 0.65}
                  />
                );
              })}
              {viewportBox && (
                <rect
                  x={viewportBox.x1}
                  y={viewportBox.y1}
                  width={Math.max(40, viewportBox.x2 - viewportBox.x1)}
                  height={Math.max(40, viewportBox.y2 - viewportBox.y1)}
                  fill="rgba(26, 188, 156, 0.08)"
                  stroke="#94A3B8"
                  strokeWidth={10}
                />
              )}
            </svg>
          </div>
        </div>

        {/* Keyboard-accessible entity selector footer */}
        <div className="px-4 py-2.5 bg-[#0D1119] border-t border-slate-800/90 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-400 mr-1">Entities:</span>
          {graph.nodes.map((n) => {
            const isTop = Boolean(
              n.data.is_top_collector || n.data.id === graph.top_collector
            );
            return (
              <button
                key={n.data.id}
                type="button"
                onClick={() => onSelectAccount(n.data.id)}
                className={`px-2 py-0.5 rounded text-[11px] font-mono border transition-colors focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                  selectedAccountId === n.data.id
                    ? "bg-teal-500/20 border-teal-400 text-teal-300"
                    : isTop
                      ? "bg-gold-500/15 border-gold-500/50 text-gold-400"
                      : "bg-[#131822] border-slate-800 text-slate-300 hover:bg-slate-800"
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
