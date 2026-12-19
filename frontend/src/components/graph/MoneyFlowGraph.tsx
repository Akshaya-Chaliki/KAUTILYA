import { TransferToolbar } from "./TransferToolbar";
import { emptyFilters, filterTrail } from "./trailFilters";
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
  Star,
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

const INSPECTOR_WIDTH = 348;
const FIT_PADDING = 44;
const MAX_FIT_ZOOM = 1.25;

function fitGraph(cy: Core) {
  const visible = cy.elements(":visible");
  if (!visible.length) return;
  cy.fit(visible, FIT_PADDING);
  if (cy.zoom() > MAX_FIT_ZOOM) {
    cy.zoom(MAX_FIT_ZOOM);
    cy.center(visible);
  }
}

function getCyTokenStyles() {
  const cs =
    typeof window !== "undefined"
      ? getComputedStyle(document.documentElement)
      : null;
  const tok = (name: string, fallback: string) =>
    cs?.getPropertyValue(name).trim() || fallback;
  const surface = tok("--surface", "#101424");
  const ink = tok("--ink", "#EEF0FA");
  const muted = tok("--ink-muted", "#98A0C2");
  const hairline = tok("--hairline-strong", "#39456E");
  const violet = tok("--violet", "#8B78FF");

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
      style: {
        "border-width": 2.5,
        "border-color": violet,
      },
    },
    { selector: "node.dimmed", style: { opacity: 0.16 } },
    {
      selector: "edge",
      style: {
        width: 1.5,
        "line-color": hairline,
        "target-arrow-color": hairline,
        "target-arrow-shape": "triangle",
        "arrow-scale": 0.92,
        "curve-style": "bezier",
        "control-point-step-size": 34,
        "source-endpoint": "90deg",
        "target-endpoint": "270deg",
        label: "",
        color: ink,
        "font-family": "IBM Plex Mono, ui-monospace, monospace",
        "font-size": "10px",
        "font-weight": 500,
        "text-background-color": surface,
        "text-background-opacity": 0.96,
        "text-background-padding": "4px",
        "text-background-shape": "roundrectangle",
        "text-border-width": 1,
        "text-border-color": hairline,
        "text-border-opacity": 0.7,
      },
    },
    {
      selector: "edge.on-path-edge",
      style: {
        width: 2.4,
        "line-color": violet,
        "target-arrow-color": violet,
        "z-index": 20,
      },
    },
    { selector: "edge.show-label", style: { label: "data(amountLabel)" } },
    {
      selector: "edge.edge-hovered",
      style: {
        label: "data(amountLabel)",
        width: 3.2,
        "line-color": muted,
        "target-arrow-color": muted,
        "z-index": 999,
      },
    },
    {
      selector: "edge.flowing",
      style: { "line-style": "dashed", "line-dash-pattern": [8, 5] },
    },
    { selector: "edge.dimmed-edge", style: { opacity: 0.14 } },
  ];
}

export const MoneyFlowGraph: React.FC<MoneyFlowGraphProps> = ({
  graph: sourceGraph,
  role,
  selectedAccountId,
  selectedAccountDetail,
  accountDetailLoading,
  onSelectAccount,
  onOpenGeoMap,
}) => {
  const [filters, setFilters] = useState(emptyFilters);
  const graph = useMemo(() => filterTrail(sourceGraph, filters), [sourceGraph, filters]);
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

  const inspectorOpen = Boolean(selectedAccountDetail || accountDetailLoading);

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
      computeLayeredPositions(sourceGraph.nodes, sourceGraph.edges, sourceGraph.top_collector),
    [sourceGraph.nodes, sourceGraph.edges, sourceGraph.top_collector]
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
      ...sourceGraph.nodes.map((n) => {
        const isTop = Boolean(
          n.data.is_top_collector || n.data.id === sourceGraph.top_collector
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
      ...sourceGraph.edges.map((e) => {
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
  }, [sourceGraph, role, initialPositions]);

  // Keep Cytoscape and all node coordinates stable across filter changes.
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    setHoveredNode(null);
    setHoveredEdge(null);
    const ids = new Set(graph.nodes.map(item => item.data.id));
    for (const edge of graph.edges) ids.add(edge.data.id);
    cy.batch(() => {
      cy.elements().forEach(el => {
        el.style("display", ids.has(el.id()) ? "element" : "none");
      });
    });
    if (selectedAccountId && !ids.has(selectedAccountId)) selectRef.current(null);
    if (graph.nodes.length) fitGraph(cy);
  }, [graph, role]);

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
          if (
            pathSets.pathEdges.has(`${e.data("source")}->${e.data("target")}`)
          ) {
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

  // Update Cytoscape styles and node SVG cards live when theme changes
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
      cy.style()
        .fromJson(getCyTokenStyles() as cytoscape.StylesheetStyle[])
        .update();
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

  const exits = useMemo(() => {
    const sinks = new Set(graph.nodes.filter(n => n.data.type === "offramp").map(n => n.data.id));
    const channels = new Map<string, Set<string>>();
    for (const { data } of graph.edges) {
      if (!sinks.has(data.target)) continue;
      const channel = data.channel?.trim().toUpperCase() ?? "";
      if (!channels.has(data.target)) channels.set(data.target, new Set());
      channels.get(data.target)!.add(["ATM", "CRYPTO", "MERCHANT"].includes(channel)
        ? channel : "Unknown exit type");
    }
    return Array.from(channels);
  }, [graph]);
  const samplePath = graph.victim_offramp_paths[0] ?? [];
  const zoomPct = viewportBox ? Math.round(viewportBox.zoom * 100) : 100;

  return (
    <section
      aria-label="Interactive money flow graph"
      className="flex flex-col gap-3.5"
    >
      {/* Header & Canvas Mode Controls */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--violet-border-30)] bg-[var(--violet-tint)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--violet)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--violet)]" />
            <span>Stage 02 · Fund-Flow Topology</span>
          </div>
          <h1 className="text-[22px] font-semibold leading-7 tracking-tight text-[var(--ink)]">
            Money-Flow Graph
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-[var(--ink-muted)]">
            <span>
              Select an account to follow its transfers and inspect the evidence.
            </span>
            <span className="font-mono text-[12px] tabular-nums text-[var(--ink-muted)]">
              Investigation Graph • {graph.nodes.length} Entities,{" "}
              {graph.edges.length} Links
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setHighlightPaths((v) => !v)}
            aria-pressed={highlightPaths}
            title="Highlight paths from victims to the off-ramp"
            className={`inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border px-3 text-[12px] font-medium transition-colors ${highlightPaths
              ? "border-[var(--violet-border-30)] bg-[var(--violet-tint)] text-[var(--violet)] shadow-sm"
              : "border-[var(--hairline-strong)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--violet)]"
              }`}
          >
            <Route className="h-3.5 w-3.5" />
            <span>Victim → Off-Ramp ({graph.victim_offramp_paths.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setFlowMotion((v) => !v)}
            aria-pressed={flowMotion}
            className={`inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border px-3 text-[12px] font-medium transition-colors ${flowMotion
              ? "border-[var(--verified-rule)] bg-[var(--verified-tint)] text-[var(--verified-text)]"
              : "border-[var(--hairline-strong)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--violet)]"
              }`}
          >
            <Activity
              className={`h-3.5 w-3.5 ${flowMotion ? "animate-pulse" : ""}`}
            />
            <span>Flow Motion: {flowMotion ? "Live" : "Paused"}</span>
          </button>

          {onOpenGeoMap && (
            <button
              type="button"
              onClick={onOpenGeoMap}
              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--r-input)] border border-[var(--hairline-strong)] bg-[var(--surface)] px-3 text-[12px] font-medium text-[var(--ink)] transition-colors hover:border-[var(--violet)] hover:text-[var(--violet)]"
            >
              <Globe2 className="h-3.5 w-3.5" />
              <span>Open Geo-Flow Map</span>
            </button>
          )}
        </div>
      </div>

      <TransferToolbar filters={filters} onChange={setFilters}
        visible={graph.edges.length} total={sourceGraph.edges.length}
        exits={exits.map(([id, channels]) => ({
          id, label: getEntityDisplay(id, role).idTag, channels: [...channels].join(" / "),
        }))} onSelectExit={onSelectAccount} />

      {/* Main Graph Workbench Frame */}
      <div className="flex flex-col overflow-hidden rounded-[var(--r-float)] border border-[var(--hairline)] bg-[var(--surface)] shadow-[var(--card-shadow)]">
        {/* Stage Tier Pipeline Strip + Semantic Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--hairline)] bg-[var(--surface-subtle)]/55 px-3.5 py-2 text-[12px]">
          <div
            data-testid="graph-stage-strip"
            className="flex flex-wrap items-center gap-1.5"
          >
            {stages.map((st, idx) => (
              <React.Fragment key={st.tier}>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--hairline)] bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink)]">
                  <span>{st.label}</span>
                  <span className="rounded-full bg-[var(--surface-subtle)] px-1.5 py-0.2 font-mono text-[10px] font-semibold tabular-nums text-[var(--ink-muted)]">
                    {st.count}
                  </span>
                </span>
                {idx < stages.length - 1 && (
                  <ArrowRight
                    className="h-3 w-3 text-[var(--ink-muted)]"
                    aria-hidden="true"
                  />
                )}
              </React.Fragment>
            ))}
          </div>

          <ul
            aria-label="Legend"
            className="flex flex-wrap items-center gap-3.5 text-[11px] text-[var(--ink-muted)]"
          >
            <li className="inline-flex items-center gap-1.5">
              <span className="h-3 w-1 rounded-full bg-[var(--critical-text)]" />
              Critical or collector
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span className="h-3 w-1 rounded-full bg-[var(--high-text)]" />
              High risk
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span className="h-3 w-1 rounded-full bg-[var(--hairline-strong)]" />
              Other account
            </li>
            <li className="inline-flex items-center gap-1.5">
              <span className="w-4 border-t-2 border-[var(--violet)]" />
              Traced path
            </li>
          </ul>
        </div>

        {/* Interactive Cytoscape Canvas + Collision-Free Overlays */}
        <div
          className="relative h-[calc(100dvh-340px)] min-h-[460px] w-full overflow-hidden bg-[var(--paper)]"
          style={{
            backgroundImage:
              "radial-gradient(circle, var(--hairline) 1px, transparent 1px)",
            backgroundSize: "24px 24px",
          }}
        >
          {/* Tier Lane Guides */}
          {viewportBox && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
            >
              {stages.map((st, idx) => (
                <div
                  key={st.tier}
                  style={{
                    left:
                      (st.tier * LANE_X_STEP + LANE_X_START - LANE_X_STEP / 2) *
                      viewportBox.zoom +
                      viewportBox.panX,
                    width: LANE_X_STEP * viewportBox.zoom,
                  }}
                  className={`absolute inset-y-0 border-x border-[var(--hairline)]/65 ${idx % 2 === 1 ? "bg-[var(--surface)]/[0.22]" : ""
                    }`}
                >
                  <div className="flex justify-center pt-2">
                    <span className="rounded-full border border-[var(--hairline)] bg-[var(--surface)]/85 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)] backdrop-blur-sm">
                      {st.label}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div
            ref={containerRef}
            data-testid="cytoscape-canvas"
            className="relative h-full w-full"
          />

          {/* Collision-Free Hover HUD (always clears top lane pills & open right-side inspector) */}
          {(hoveredNode || hoveredEdge) && (
            <div
              style={{
                right: inspectorOpen ? INSPECTOR_WIDTH + 16 : 12,
              }}
              className="pointer-events-none absolute left-3 top-10 z-10 flex flex-wrap items-start justify-between gap-2"
            >
              {hoveredNode ? (
                (() => {
                  const hInfo = getEntityDisplay(hoveredNode.id, role);
                  const isTop = Boolean(
                    hoveredNode.is_top_collector ||
                    hoveredNode.id === graph.top_collector
                  );
                  return (
                    <div className="k-float-glass max-w-xs px-3 py-2 text-[12px] text-[var(--ink)]">
                      <div className="flex items-center gap-2 font-semibold">
                        {isTop && (
                          <Star
                            className="h-3.5 w-3.5 text-[var(--violet)] shrink-0"
                            fill="currentColor"
                          />
                        )}
                        <span className="truncate">{hInfo.displayName}</span>
                        <code className="font-mono text-[11px] text-[var(--ink-muted)] shrink-0">
                          {hInfo.idTag}
                        </code>
                      </div>
                      {hInfo.secondaryLine && (
                        <div className="mt-0.5 text-[11px] text-[var(--ink-muted)] truncate">
                          {hInfo.secondaryLine}
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (
                <div />
              )}

              {hoveredEdge &&
                (() => {
                  const srcInfo = getEntityDisplay(hoveredEdge.source, role);
                  const dstInfo = getEntityDisplay(hoveredEdge.target, role);
                  return (
                    <div className="k-float-glass max-w-sm space-y-1 px-3 py-2 text-[12px] tabular-nums text-[var(--ink)]">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <span className="truncate">
                          {srcInfo.displayName} ({srcInfo.idTag})
                        </span>
                        <ArrowRight className="h-3 w-3 shrink-0 text-[var(--violet)]" />
                        <span className="truncate">
                          {dstInfo.displayName} ({dstInfo.idTag})
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-mono text-[13px] font-semibold text-[var(--violet)]">
                          {formatINR(hoveredEdge.amount)}
                        </span>
                        <span className="text-[11px] text-[var(--ink-muted)]">
                          {formatIstTimestamp(hoveredEdge.timestamp)}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-[var(--ink-muted)]">
                        {formatUtrRef(
                          hoveredEdge.id,
                          hoveredEdge.channel ?? "NEFT",
                          hoveredEdge.timestamp,
                          hoveredEdge.source,
                          role
                        )}
                      </div>
                    </div>
                  );
                })()}
            </div>
          )}

          {/* Bottom-Left Minimap + Zoom Controls Dock */}
          <div className="k-float-glass absolute bottom-3 left-3 z-10 flex flex-col overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none hidden h-[84px] w-[156px] border-b border-[var(--hairline)] bg-[var(--paper)]/70 p-1 sm:block"
            >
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
                      rx={8}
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
                    fill="var(--violet-tint)"
                    stroke="var(--violet)"
                    strokeWidth={8}
                  />
                )}
              </svg>
            </div>
            <div
              role="group"
              aria-label="Graph viewport controls"
              className="flex items-center justify-between divide-x divide-[var(--hairline)]"
            >
              <button
                type="button"
                onClick={() => handleZoom(1.22)}
                aria-label="Zoom in"
                title="Zoom in"
                className="inline-flex h-8 w-8 items-center justify-center text-[var(--ink)] transition-colors hover:bg-[var(--surface-subtle)]"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleZoom(0.82)}
                aria-label="Zoom out"
                title="Zoom out"
                className="inline-flex h-8 w-8 items-center justify-center text-[var(--ink)] transition-colors hover:bg-[var(--surface-subtle)]"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleFit}
                aria-label="Fit graph"
                title="Fit view"
                className="inline-flex h-8 flex-1 items-center justify-center gap-1 px-2 font-mono text-[11px] tabular-nums text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
              >
                <Maximize2 className="h-3 w-3" />
                <span>{zoomPct}%</span>
              </button>
              <button
                type="button"
                onClick={() => setNodesLocked((v) => !v)}
                aria-label={
                  nodesLocked ? "Unlock node dragging" : "Lock node positions"
                }
                aria-pressed={nodesLocked}
                title={nodesLocked ? "Unlock nodes" : "Lock nodes"}
                className={`inline-flex h-8 w-8 items-center justify-center transition-colors hover:bg-[var(--surface-subtle)] ${nodesLocked ? "text-[var(--violet)]" : "text-[var(--ink)]"
                  }`}
              >
                {nodesLocked ? (
                  <Lock className="h-3.5 w-3.5" />
                ) : (
                  <Unlock className="h-3.5 w-3.5" />
                )}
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

        {/* Bottom Navigation Bar: Primary Traced Route + Quick Inspect Entity Chips */}
        <div className="space-y-2 border-t border-[var(--hairline)] bg-[var(--surface-subtle)]/40 px-3.5 py-2.5">
          {samplePath.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <span className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)] pr-1">
                Primary Traced Route:
              </span>
              {samplePath.map((nodeId, idx) => {
                const pInfo = getEntityDisplay(nodeId, role);
                const isCollector = nodeId === graph.top_collector;
                const isSelected = selectedAccountId === nodeId;
                return (
                  <React.Fragment key={`${nodeId}-${idx}`}>
                    <button
                      type="button"
                      onClick={() => onSelectAccount(nodeId)}
                      className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[var(--r-input)] border px-2.5 text-[12px] transition-colors ${isSelected
                        ? "border-[var(--violet)] bg-[var(--violet-tint)] font-semibold text-[var(--ink)]"
                        : isCollector
                          ? "border-[var(--violet-border-30)] bg-[var(--surface)] font-medium text-[var(--ink)] hover:border-[var(--violet)]"
                          : "border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--violet)]"
                        }`}
                    >
                      <span>
                        {isCollector
                          ? `★ ${pInfo.displayName}`
                          : pInfo.displayName}
                      </span>
                      <code className="font-mono text-[11px] text-[var(--ink-muted)]">
                        {pInfo.idTag}
                      </code>
                    </button>
                    {idx < samplePath.length - 1 && (
                      <ArrowRight
                        className="h-3 w-3 shrink-0 text-[var(--violet)]"
                        aria-hidden="true"
                      />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          )}

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--ink-muted)] pr-1">
              Quick Inspect:
            </span>
            {graph.nodes.map((n) => {
              const isTop = Boolean(
                n.data.is_top_collector || n.data.id === graph.top_collector
              );
              const qInfo = getEntityDisplay(n.data.id, role);
              const isSelected = selectedAccountId === n.data.id;
              const style = getRoleVisualStyle(n.data, isTop);
              return (
                <button
                  key={n.data.id}
                  type="button"
                  onClick={() => onSelectAccount(n.data.id)}
                  className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[var(--r-input)] border px-2.5 text-[12px] transition-colors ${isSelected
                    ? "border-[var(--violet)] bg-[var(--violet-tint)] font-semibold text-[var(--ink)]"
                    : "border-[var(--hairline)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--violet)]"
                    }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: style.accent }}
                  />
                  <span>
                    {isTop ? `★ ${qInfo.displayName}` : qInfo.displayName}
                  </span>
                  <code className="font-mono text-[11px] text-[var(--ink-muted)]">
                    {qInfo.idTag}
                  </code>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};