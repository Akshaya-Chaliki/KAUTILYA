import React, { useEffect, useMemo, useRef, useState } from "react";
import cytoscape, { type Core } from "cytoscape";
import { Maximize2, Route, ZoomIn, ZoomOut } from "lucide-react";
import type {
  AccountDetailResponse,
  GraphResponse,
  Role,
} from "../../api/types";
import { formatINR } from "../../utils/format";
import { maskAccountId } from "../../utils/rbac";
import { NodeInspector } from "./NodeInspector";

interface MoneyFlowGraphProps {
  graph: GraphResponse;
  role: Role;
  selectedAccountId: string | null;
  selectedAccountDetail: AccountDetailResponse | null;
  accountDetailLoading: boolean;
  onSelectAccount: (accountId: string | null) => void;
}

const ROLE_COLORS: Record<string, string> = {
  victim: "#38BDF8",
  mule: "#E74C3C",
  company: "#F1C40F",
  control: "#1ABC9C",
  offramp: "#A855F7",
  unknown: "#64748B",
};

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

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const elements = [
      ...graph.nodes.map((n) => {
        const masked = maskAccountId(n.data.id, role);
        const isTop = Boolean(n.data.is_top_collector || n.data.id === graph.top_collector);
        const onPath = pathSets.pathNodes.has(n.data.id);
        return {
          data: {
            ...n.data,
            displayLabel: isTop ? `★ ${masked}` : masked,
            color: ROLE_COLORS[n.data.type] ?? ROLE_COLORS.unknown,
          },
          classes: [
            isTop ? "top-collector" : "",
            highlightPaths && onPath ? "on-path" : "",
            highlightPaths && !onPath && pathSets.pathNodes.size > 0 ? "dimmed" : "",
            selectedAccountId === n.data.id ? "selected-node" : "",
          ]
            .filter(Boolean)
            .join(" "),
        };
      }),
      ...graph.edges.map((e) => {
        const key = `${e.data.source}->${e.data.target}`;
        const onPath = pathSets.pathEdges.has(key);
        return {
          data: {
            ...e.data,
            amountLabel: formatINR(e.data.amount),
          },
          classes: [
            highlightPaths && onPath ? "on-path-edge" : "",
            highlightPaths && !onPath && pathSets.pathEdges.size > 0 ? "dimmed-edge" : "",
          ]
            .filter(Boolean)
            .join(" "),
        };
      }),
    ];

    const cy = cytoscape({
      container: el,
      elements,
      layout: {
        name: "breadthfirst",
        directed: true,
        padding: 36,
        spacingFactor: 1.35,
        animate: false,
      },
      style: [
        {
          selector: "node",
          style: {
            "background-color": "data(color)",
            label: "data(displayLabel)",
            color: "#F8FAFC",
            "font-size": "12px",
            "font-weight": "bold",
            "text-valign": "bottom",
            "text-margin-y": 6,
            "text-background-color": "#061021",
            "text-background-opacity": 0.8,
            "text-background-padding": "2px",
            width: 36,
            height: 36,
            "border-width": 2,
            "border-color": "#0B1D3A",
          },
        },
        {
          selector: "node.top-collector",
          style: {
            width: 52,
            height: 52,
            "border-width": 4,
            "border-color": "#F1C40F",
            "background-color": "#1ABC9C",
          },
        },
        {
          selector: "node.selected-node",
          style: {
            "border-width": 4,
            "border-color": "#FFFFFF",
          },
        },
        {
          selector: "node.dimmed",
          style: {
            opacity: 0.35,
          },
        },
        {
          selector: "edge",
          style: {
            width: 2.2,
            "line-color": "#475569",
            "target-arrow-color": "#475569",
            "target-arrow-shape": "triangle",
            "curve-style": "bezier",
            label: "data(amountLabel)",
            color: "#CBD5E1",
            "font-size": "10px",
            "text-background-color": "#061021",
            "text-background-opacity": 0.85,
            "text-background-padding": "2px",
          },
        },
        {
          selector: "edge.on-path-edge",
          style: {
            width: 3.2,
            "line-color": "#1ABC9C",
            "target-arrow-color": "#1ABC9C",
            color: "#F7DC6F",
          },
        },
        {
          selector: "edge.dimmed-edge",
          style: {
            opacity: 0.25,
          },
        },
      ],
    });

    cy.on("tap", "node", (evt) => {
      const id = evt.target.id();
      onSelectAccount(id);
    });

    cyRef.current = cy;
    return () => {
      cy.destroy();
      cyRef.current = null;
    };
  }, [graph, role, highlightPaths, pathSets, selectedAccountId, onSelectAccount]);

  const handleZoom = (factor: number) => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.zoom({
      level: cy.zoom() * factor,
      renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
    });
  };

  const handleFit = () => {
    cyRef.current?.fit(undefined, 36);
  };

  return (
    <section
      aria-label="Interactive money flow graph"
      className="flex gap-5 items-stretch"
    >
      <div className="flex-1 min-w-0 rounded-xl bg-navy-900/80 border border-navy-700/80 flex flex-col">
        {/* Toolbar + Legend */}
        <div className="px-4 py-3 border-b border-navy-700/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-white">
              Graph Topology ({graph.nodes.length} nodes, {graph.edges.length} edges)
            </span>
            {(
              [
                ["Victim", ROLE_COLORS.victim],
                ["Mule", ROLE_COLORS.mule],
                ["Shell Co.", ROLE_COLORS.company],
                ["Collector (★ Z)", ROLE_COLORS.control],
                ["Off-Ramp", ROLE_COLORS.offramp],
              ] as [string, string][]
            ).map(([label, color]) => (
              <span key={label} className="inline-flex items-center gap-1.5 text-slate-300">
                <span
                  className="w-2.5 h-2.5 rounded-full inline-block"
                  style={{ backgroundColor: color }}
                />
                {label}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setHighlightPaths((v) => !v)}
              aria-pressed={highlightPaths}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border transition-colors focus:outline-none focus:ring-2 focus:ring-teal-500 ${
                highlightPaths
                  ? "bg-teal-500/20 border-teal-500 text-teal-300"
                  : "bg-navy-950 border-navy-700 text-slate-300"
              }`}
            >
              <Route className="w-3.5 h-3.5" />
              <span>Victim → Off-Ramp Paths ({graph.victim_offramp_paths.length})</span>
            </button>

            <button
              type="button"
              onClick={() => handleZoom(1.2)}
              aria-label="Zoom in"
              className="p-1.5 rounded-lg bg-navy-950 border border-navy-700 text-slate-200 hover:bg-navy-800 focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleZoom(0.8)}
              aria-label="Zoom out"
              className="p-1.5 rounded-lg bg-navy-950 border border-navy-700 text-slate-200 hover:bg-navy-800 focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleFit}
              aria-label="Fit graph"
              className="p-1.5 rounded-lg bg-navy-950 border border-navy-700 text-slate-200 hover:bg-navy-800 focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Cytoscape Canvas + Accessible Node Quick-Pick strip */}
        <div
          ref={containerRef}
          data-testid="cytoscape-canvas"
          className="w-full h-[540px] bg-navy-950/90"
        />

        {/* Keyboard-accessible node strip for accessibility and quick selection */}
        <div className="px-4 py-2.5 border-t border-navy-700/70 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-slate-400 mr-1">Inspect Node:</span>
          {graph.nodes.map((n) => {
            const isTop = Boolean(n.data.is_top_collector || n.data.id === graph.top_collector);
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
                      : "bg-navy-950 border-navy-700 text-slate-300 hover:bg-navy-800"
                }`}
              >
                {isTop ? `★ ${maskAccountId(n.data.id, role)}` : maskAccountId(n.data.id, role)}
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
