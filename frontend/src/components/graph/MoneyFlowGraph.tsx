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
import { NodeInspector } from "./NodeInspector";
import {
  buildNodeCardDataUri,
  CARD_HEIGHT,
  CARD_WIDTH,
  computeLayeredPositions,
  getRoleVisualStyle,
  getStageSummary,
  LANE_X_START,
  LANE_X_STEP,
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
  zoom: number;
  panX: number;
}

const INSPECTOR_WIDTH = 320;
const FIT_PADDING = 40;
const MAX_FIT_ZOOM = 1.25;

function fitGraph(cy: Core) {
  cy.fit(undefined, FIT_PADDING);
  if (cy.zoom() > MAX_FIT_ZOOM) {
    cy.zoom(MAX_FIT_ZOOM);
    cy.center();
  }
}

function getCyTokenStyles() {
  const cs =
    typeof window !== "undefined"
      ? getComputedStyle(document.documentElement)
      : null;
  const tok = (name: string, fallback: string) =>
    cs?.getPropertyValue(name).trim() || fallback;
  const surface = tok("--surface", "#FFFFFF");
  const ink = tok("--ink", "#14162B");
  const muted = tok("--ink-muted", "#5B5F7A");
  const hairline = tok("--hairline-strong", "#8A8FAE");
  const violet = tok("--violet", "#5B3FE0");

  return [
    {
      selector: "node",
      style: {
        shape: "round-rectangle",
        width: CARD_WIDTH,
        height: CARD_HEIGHT,
        "background-color": surface,
        "background-image": "data(cardUri)",
        "background-fit": "cover",
        "background-clip": "node",
        "border-width": 0,
        label: "",
      },
    },
    {
      selector: "node.selected-node",
      style: { "border-width": 2, "border-color": violet },
    },
    { selector: "node.dimmed", style: { opacity: 0.15 } },
    {
      selector: "edge",
      style: {
        width: 1.4,
        "line-color": hairline,
        "target-arrow-color": hairline,
        "target-arrow-shape": "triangle",
        "arrow-scale": 0.9,
        "curve-style": "bezier",
        "control-point-step-size": 32,
        "source-endpoint": "90deg",
        "target-endpoint": "270deg",
        label: "",
        color: ink,
        "font-size": "10px",
        "text-background-color": surface,
        "text-background-opacity": 1,
        "text-background-padding": "3px",
        "text-background-shape": "roundrectangle",
      },
    },
    {
      selector: "edge.on-path-edge",
      style: {
        width: 2,
        "line-color": violet,
        "target-arrow-color": violet,
      },
    },
    { selector: "edge.show-label", style: { label: "data(amountLabel)" } },
    {
      selector: "edge.edge-hovered",
      style: {
        label: "data(amountLabel)",
        width: 3,
        "line-color": muted,
        "target-arrow-color": muted,
        "z-index": 999,
      },
    },
    {
      selector: "edge.flowing",
      style: { "line-style": "dashed", "line-dash-pattern": [8, 5] },
    },
    { selector: "edge.dimmed-edge", style: { opacity: 0.15 } },
  ];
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
  const [flowMotion, setFlowMotion] = useState(false);
  const [nodesLocked, setNodesLocked] = useState(false);
  const [viewportBox, setViewportBox] = useState<ViewportBox | null>(null);
  const [hoveredEdge, setHoveredEdge] = useState<GraphEdgeData | null>(null);
  const [hoveredNode, setHoveredNode] = useState<GraphNodeData | null>(null);

  const selectRef = useRef(onSelectAccount);
  selectRef.current = onSelectAccount;
  const lockedRef = useRef(nodesLocked);
  lockedRef.current = nodesLocked;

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
    const el = containerRef.current;
    if (!el) return;

    const elements = [
      ...graph.nodes.map((n) => {
        const isTop = Boolean(
          n.data.is_top_collector || n.data.id === graph.top_collector
        );
        return {
          data: {
            ...n.data,
            cardUri: buildNodeCardDataUri(n.data, role, isTop),
          },
          // copy: cytoscape mutates positions when nodes are dragged
          position: { ...initialPositions[n.data.id] },
        };
      }),
      ...graph.edges.map((e) => {
        const channelSuffix = e.data.channel ? `, ${e.data.channel}` : "";
        return {
          data: {
            ...e.data,
            amountLabel: `${formatINR(e.data.amount)}${channelSuffix}`,
          },
        };
      }),
    ];

    const cy = cytoscape({
      container: el,
      elements,
      minZoom: 0.28,
      maxZoom: 2.4,
      autoungrabify: lockedRef.current,
      layout: { name: "preset" },
      style: getCyTokenStyles() as cytoscape.StylesheetStyle[],
    });

    const syncViewport = () => {
      const ext = cy.extent();
      setViewportBox({
        x1: ext.x1,
        y1: ext.y1,
        x2: ext.x2,
        y2: ext.y2,
        zoom: cy.zoom(),
        panX: cy.pan().x,
      });
    };

    cy.on("tap", "node", (evt) => {
      selectRef.current(evt.target.id());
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
    cy.on("pan zoom resize", syncViewport);
    fitGraph(cy);
    syncViewport();

    const resizer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => cy.resize())
        : null;
    resizer?.observe(el);

    cyRef.current = cy;
    return () => {
      resizer?.disconnect();
      cy.destroy();
      cyRef.current = null;
    };
  }, [graph, role, initialPositions]);

  // Selection and path highlight only toggle classes; zoom and layout survive.
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.batch(() => {
      cy.elements().removeClass(
        "selected-node dimmed dimmed-edge on-path-edge show-label"
      );
      if (highlightPaths) {
        cy.edges().forEach((e) => {
          if (pathSets.pathEdges.has(`${e.data("source")}->${e.data("target")}`)) {
            e.addClass("on-path-edge");
          }
        });
      }
      const selected = selectedAccountId
        ? cy.getElementById(selectedAccountId)
        : null;
      if (selected && selected.nonempty()) {
        const near = selected.closedNeighborhood();
        cy.nodes().difference(near).addClass("dimmed");
        cy.edges().difference(selected.connectedEdges()).addClass("dimmed-edge");
        selected.connectedEdges().addClass("show-label");
        selected.addClass("selected-node");
      } else if (highlightPaths && pathSets.pathNodes.size > 0) {
        cy.nodes()
          .filter((node) => !pathSets.pathNodes.has(node.id()))
          .addClass("dimmed");
        cy.edges().not(".on-path-edge").addClass("dimmed-edge");
      }
    });

    // Keep the selected node clear of the side inspector.
    if (selectedAccountId) {
      const node = cy.getElementById(selectedAccountId);
      if (node.nonempty()) {
        const overlap =
          node.renderedPosition().x -
          (cy.width() - INSPECTOR_WIDTH - CARD_WIDTH);
        if (overlap > 0 && cy.width() > INSPECTOR_WIDTH * 2) {
          cy.panBy({ x: -overlap, y: 0 });
        }
      }
    }
  }, [graph, role, selectedAccountId, highlightPaths, pathSets]);

  // Optional flow motion, off by default and never under reduced motion.
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || !flowMotion) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const edges = highlightPaths ? cy.edges(".on-path-edge") : cy.edges();
    edges.addClass("flowing");
    let frameId = 0;
    let offset = 0;
    const tick = () => {
      offset = (offset - 0.65) % 26;
      edges.style("line-dash-offset", offset);
      frameId = window.requestAnimationFrame(tick);
    };
    frameId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frameId);
      if (!cy.destroyed()) edges.removeClass("flowing");
    };
  }, [graph, role, flowMotion, highlightPaths, selectedAccountId]);

  // Update Cytoscape styles and node SVG cards live when theme changes without resetting layout, zoom or selection
  useEffect(() => {
    if (typeof MutationObserver === "undefined") return;
    const observer = new MutationObserver(() => {
      const cy = cyRef.current;
      if (!cy) return;
      cy.batch(() => {
        cy.nodes().forEach((node) => {
          const data = node.data() as GraphNodeData;
          const isTop = Boolean(
            data.is_top_collector || data.id === graph.top_collector
          );
          node.data("cardUri", buildNodeCardDataUri(data, role, isTop));
        });
      });
      cy.style().fromJson(getCyTokenStyles() as cytoscape.StylesheetStyle[]).update();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, [graph.top_collector, role]);

  const handleZoom = (factor: number) => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.zoom({
      level: cy.zoom() * factor,
      renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
    });
  };

  const handleFit = () => {
    if (cyRef.current) fitGraph(cyRef.current);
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
      className="flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-semibold text-[var(--ink)]">
            Money-Flow Graph
          </h1>
          <p className="text-[13px] text-[var(--ink-muted)]">
            Select an account to follow its transfers and inspect the evidence.
          </p>
          <p className="text-[12px] tabular-nums text-[var(--ink-muted)]">
            Investigation Graph • {graph.nodes.length} Entities,{" "}
            {graph.edges.length} Links
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setHighlightPaths((v) => !v)}
            aria-pressed={highlightPaths}
            title="Highlight paths from victims to the off-ramp"
            className={`inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border px-2.5 text-[12px] font-medium text-[var(--ink)] ${highlightPaths
              ? "border-[var(--violet)] bg-[var(--violet-tint)]"
              : "border-[var(--hairline-strong)] bg-[var(--surface)]"
              }`}
          >
            <Route className="h-3.5 w-3.5" />
            <span>Victim → Off-Ramp ({graph.victim_offramp_paths.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setFlowMotion((v) => !v)}
            aria-pressed={flowMotion}
            className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 text-[12px] font-medium text-[var(--ink)]"
          >
            <Activity className="h-3.5 w-3.5" />
            <span>Flow Motion: {flowMotion ? "Live" : "Paused"}</span>
          </button>
          {onOpenGeoMap && (
            <button
              type="button"
              onClick={onOpenGeoMap}
              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-2.5 text-[12px] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
            >
              <Globe2 className="h-3.5 w-3.5" />
              <span>Open Geo-Flow Map</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col overflow-hidden rounded-[var(--r-panel)] border border-[var(--hairline)] bg-[var(--surface)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--hairline)] px-3 py-1.5 text-[12px]">
          <div data-testid="graph-stage-strip" className="flex flex-wrap items-center gap-1.5">
            {stages.map((st, idx) => (
              <React.Fragment key={st.tier}>
                <span className="text-[var(--ink)]">
                  {st.label}{" "}
                  <span className="tabular-nums text-[var(--ink-muted)]">{st.count}</span>
                </span>
                {idx < stages.length - 1 && (
                  <ArrowRight className="h-3 w-3 text-[var(--ink-muted)]" aria-hidden="true" />
                )}
              </React.Fragment>
            ))}
          </div>
          <ul aria-label="Legend" className="flex flex-wrap items-center gap-3 text-[var(--ink-muted)]">
            <li className="inline-flex items-center gap-1.5">
              <span className="h-3 w-1 bg-[var(--critical-text)]" />
              Critical or collector
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span className="h-3 w-1 bg-[var(--high-text)]" />
              High risk
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span className="h-3 w-1 bg-[var(--hairline-strong)]" />
              Other account
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span className="w-4 border-t-2 border-[var(--violet)]" />
              Traced path
            </li>
          </ul>
        </div>

        <div className="relative h-[calc(100dvh-380px)] min-h-[420px] w-full overflow-hidden">
          {viewportBox && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
              {stages.map((st) => (
                <div
                  key={st.tier}
                  style={{
                    left:
                      (st.tier * LANE_X_STEP + LANE_X_START - LANE_X_STEP / 2) *
                      viewportBox.zoom +
                      viewportBox.panX,
                    width: LANE_X_STEP * viewportBox.zoom,
                  }}
                  className="absolute inset-y-0 border-x border-[var(--hairline)]"
                >
                  <span className="block px-2 pt-1 text-center text-[11px] text-[var(--ink-muted)]">
                    {st.label}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div ref={containerRef} data-testid="cytoscape-canvas" className="relative h-full w-full" />

          {hoveredNode &&
            (() => {
              const hInfo = getEntityDisplay(hoveredNode.id, role);
              return (
                <div className="k-float-glass pointer-events-none absolute left-3 top-6 z-10 px-3 py-2 text-[12px] text-[var(--ink)]">
                  <div className="flex items-center gap-2 font-semibold">
                    <span>{hInfo.displayName}</span>
                    <code className="font-mono text-[var(--ink-muted)]">{hInfo.idTag}</code>
                  </div>
                  {hInfo.secondaryLine && (
                    <div className="text-[var(--ink-muted)]">{hInfo.secondaryLine}</div>
                  )}
                </div>
              );
            })()}

          {hoveredEdge &&
            (() => {
              const srcInfo = getEntityDisplay(hoveredEdge.source, role);
              const dstInfo = getEntityDisplay(hoveredEdge.target, role);
              return (
                <div className="k-float-glass pointer-events-none absolute right-3 top-6 z-10 max-w-[60%] space-y-0.5 px-3 py-2 text-[12px] tabular-nums text-[var(--ink)]">
                  <div className="font-semibold">
                    {srcInfo.displayName} ({srcInfo.idTag}) → {dstInfo.displayName} ({dstInfo.idTag})
                  </div>
                  <div>{formatINR(hoveredEdge.amount)}</div>
                  <div className="font-mono text-[var(--ink-muted)]">
                    {formatUtrRef(
                      hoveredEdge.id,
                      hoveredEdge.channel ?? "NEFT",
                      hoveredEdge.timestamp,
                      hoveredEdge.source,
                      role
                    )}
                  </div>
                  <div className="text-[var(--ink-muted)]">
                    {formatIstTimestamp(hoveredEdge.timestamp)}
                  </div>
                </div>
              );
            })()}

          <div className="k-float-glass absolute bottom-3 left-3 z-10 flex flex-col overflow-hidden">
            <div aria-hidden="true" className="pointer-events-none hidden h-[84px] w-[144px] border-b border-[var(--hairline)] sm:block">
              <svg
                viewBox={`${minimapBounds.minX} ${minimapBounds.minY} ${minimapBounds.width} ${minimapBounds.height}`}
                className="h-full w-full"
              >
                {graph.nodes.map((n) => {
                  const pos = initialPositions[n.data.id];
                  if (!pos) return null;
                  const isTop = Boolean(
                    n.data.is_top_collector || n.data.id === graph.top_collector
                  );
                  return (
                    <rect
                      key={n.data.id}
                      x={pos.x - CARD_WIDTH / 2}
                      y={pos.y - CARD_HEIGHT / 2}
                      width={CARD_WIDTH}
                      height={CARD_HEIGHT}
                      rx={6}
                      fill={getRoleVisualStyle(n.data, isTop).accent}
                    />
                  );
                })}
                {viewportBox && (
                  <rect
                    x={viewportBox.x1}
                    y={viewportBox.y1}
                    width={Math.max(40, viewportBox.x2 - viewportBox.x1)}
                    height={Math.max(40, viewportBox.y2 - viewportBox.y1)}
                    fill="none"
                    stroke="var(--violet)"
                    strokeWidth={6}
                  />
                )}
              </svg>
            </div>
            <div role="group" aria-label="Graph viewport controls" className="flex justify-between">
              <button type="button" onClick={() => handleZoom(1.22)} aria-label="Zoom in" title="Zoom in" className="inline-flex h-8 w-8 items-center justify-center text-[var(--ink)] hover:bg-[var(--surface-subtle)]">
                <Plus className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => handleZoom(0.82)} aria-label="Zoom out" title="Zoom out" className="inline-flex h-8 w-8 items-center justify-center text-[var(--ink)] hover:bg-[var(--surface-subtle)]">
                <Minus className="h-4 w-4" />
              </button>
              <button type="button" onClick={handleFit} aria-label="Fit graph" title="Fit view" className="inline-flex h-8 w-8 items-center justify-center text-[var(--ink)] hover:bg-[var(--surface-subtle)]">
                <Maximize2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setNodesLocked((v) => !v)}
                aria-label={nodesLocked ? "Unlock node dragging" : "Lock node positions"}
                aria-pressed={nodesLocked}
                title={nodesLocked ? "Unlock nodes" : "Lock nodes"}
                className="inline-flex h-8 w-8 items-center justify-center text-[var(--ink)] hover:bg-[var(--surface-subtle)]"
              >
                {nodesLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
              </button>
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

        <div className="space-y-1.5 border-t border-[var(--hairline)] px-3 py-2">
          {samplePath.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto p-0.5">
              <span className="shrink-0 text-[12px] text-[var(--ink-muted)]">Primary Traced Route:</span>
              {samplePath.map((nodeId, idx) => {
                const pInfo = getEntityDisplay(nodeId, role);
                return (
                  <React.Fragment key={`${nodeId}-${idx}`}>
                    <button
                      type="button"
                      onClick={() => onSelectAccount(nodeId)}
                      className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[var(--r-input)] border px-2 text-[12px] border-[var(--hairline)] text-[var(--ink)] hover:border-[var(--violet)]"
                    >
                      <span>{nodeId === graph.top_collector ? `★ ${pInfo.displayName}` : pInfo.displayName}</span>
                      <code className="font-mono text-[var(--ink-muted)]">{pInfo.idTag}</code>
                    </button>
                    {idx < samplePath.length - 1 && (
                      <ArrowRight className="h-3 w-3 shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          )}
          <div className="flex items-center gap-1.5 overflow-x-auto p-0.5">
            <span className="shrink-0 text-[12px] text-[var(--ink-muted)]">Quick Inspect:</span>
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
                  className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[var(--r-input)] border px-2 text-[12px] text-[var(--ink)] ${selectedAccountId === n.data.id
                    ? "border-[var(--violet)] bg-[var(--violet-tint)]"
                    : "border-[var(--hairline)] hover:border-[var(--violet)]"
                    }`}
                >
                  <span>{isTop ? `★ ${qInfo.displayName}` : qInfo.displayName}</span>
                  <code className="font-mono text-[var(--ink-muted)]">{qInfo.idTag}</code>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};