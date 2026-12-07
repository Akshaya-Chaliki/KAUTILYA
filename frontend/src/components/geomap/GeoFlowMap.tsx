import React, { useEffect, useMemo, useState } from "react";
import { geoNaturalEarth1, geoPath, type GeoPermissibleObjects } from "d3-geo";
import { feature } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import indiaMap from "@svg-maps/india";
import worldAtlas from "world-atlas/countries-110m.json";
import {
  ArrowRight,
  Building2,
  FolderOpen,
  GitFork,
  Globe2,
  Info,
  Lock,
  Map as MapIcon,
  MapPin,
  Pause,
  Play,
  RotateCcw,
  ShieldBan,
  Sparkles,
} from "lucide-react";
import type {
  AlertItem,
  CasePresetSummary,
  CryptoWatchlistResponse,
  FreezeListResponse,
  GraphResponse,
  ReplayResponse,
  Role,
} from "../../api/types";
import { formatINR } from "../../utils/format";
import {
  buildGeoCaseModel,
  buildPresetRegistrationPins,
  type GeoFlowArc,
  type StateJurisdictionStats,
} from "../../utils/geoMapping";
import { shouldMaskPii } from "../../utils/rbac";
import { PageHeader } from "../common/SkeletonLoader";

interface GeoFlowMapProps {
  graph: GraphResponse;
  role: Role;
  alerts?: AlertItem[];
  freezeList?: FreezeListResponse | null;
  replay?: ReplayResponse | null;
  cryptoWatchlist?: CryptoWatchlistResponse | null;
  presets?: CasePresetSummary[];
  onInspectAccount: (accountId: string) => void;
  onGoToFreeze?: () => void;
  onLoadPreset?: (presetId: string) => Promise<void> | void;
}

type MapScope = "india" | "global";

interface WorldFeature {
  type: "Feature";
  id?: string | number;
  properties?: { name?: string };
  geometry: GeoJSON.Geometry;
}

const TARGET_COUNTRY_ISO: Record<string, string> = {
  "356": "India (Origin & Layering)",
  "784": "United Arab Emirates (VASP Exit)",
  "702": "Singapore (Exchange Hub)",
  "440": "Lithuania (EU VASP Desk)",
  "344": "Hong Kong (OTC Settlement)",
};

interface IndiaSvgLocation {
  id: string;
  name: string;
  path: string;
}

const typedIndiaMap = indiaMap as unknown as {
  viewBox: string;
  locations: IndiaSvgLocation[];
};

const GLOBAL_WIDTH = 960;
const GLOBAL_HEIGHT = 480;

let cachedWorldRendered: {
  features: { id: string; name: string; d: string }[];
  projection: ReturnType<typeof geoNaturalEarth1>;
} | null = null;

function getWorldRendered() {
  if (cachedWorldRendered) return cachedWorldRendered;
  const topo = worldAtlas as unknown as Topology<{
    countries: GeometryCollection;
  }>;
  const countriesFc = feature(topo, topo.objects.countries);
  const projection = geoNaturalEarth1().fitSize(
    [GLOBAL_WIDTH, GLOBAL_HEIGHT],
    countriesFc as unknown as GeoPermissibleObjects
  );
  const pathGen = geoPath(projection);
  const features = (countriesFc.features ?? []).map((feat) => ({
    id: String(feat.id ?? ""),
    name:
      (feat.properties as { name?: string } | null | undefined)?.name ?? "",
    d: pathGen(feat as unknown as GeoPermissibleObjects) ?? "",
  }));
  cachedWorldRendered = { features, projection };
  return cachedWorldRendered;
}

function curveSvgPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  arcLift = 0.24
): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return `M ${x1} ${y1} L ${x2} ${y2}`;
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const nx = -dy / dist;
  const ny = dx / dist;
  const lift = Math.min(95, Math.max(20, dist * arcLift));
  const cx = mx + nx * lift;
  const cy = my + ny * lift;
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

function arcColor(stage: GeoFlowArc["stage"]): string {
  switch (stage) {
    case "victim_hop":
      return "var(--critical)"; // coral red: victim loss departure
    case "layering":
      return "var(--high)"; // amber: inter-state mule hops
    case "collection":
      return "var(--primary)"; // cyan: collector consolidation
    case "offramp":
      return "var(--link)"; // violet: cross-border off-ramp exit
  }
}

function stateFillColor(stats?: StateJurisdictionStats, isSelected = false): string {
  if (!stats) return "var(--surface)";
  if (isSelected) {
    switch (stats.dominantRole) {
      case "victim":
        return "var(--critical-soft)";
      case "control":
        return "var(--safe-soft)";
      case "offramp":
        return "var(--info-soft)";
      default:
        return "var(--high-soft)";
    }
  }
  switch (stats.dominantRole) {
    case "victim":
      return "var(--critical-soft)";
    case "control":
      return "var(--safe-soft)";
    case "offramp":
      return "var(--info-soft)";
    default:
      return "var(--high-soft)";
  }
}

function stateStrokeColor(stats?: StateJurisdictionStats, isSelected = false): string {
  if (isSelected) return "var(--primary)";
  if (!stats) return "var(--border-control)";
  switch (stats.dominantRole) {
    case "victim":
      return "var(--critical-soft)";
    case "control":
      return "var(--safe-soft)";
    case "offramp":
      return "var(--info-soft)";
    default:
      return "var(--high-soft)";
  }
}

export const GeoFlowMap: React.FC<GeoFlowMapProps> = ({
  graph,
  role,
  alerts = [],
  freezeList,
  replay,
  cryptoWatchlist,
  presets = [],
  onInspectAccount,
  onGoToFreeze,
  onLoadPreset,
}) => {
  const isViewer = shouldMaskPii(role);
  const [scope, setScope] = useState<MapScope>("india");
  const [showRegistrations, setShowRegistrations] = useState(true);
  const [selectedStateId, setSelectedStateId] = useState<string | null>(null);
  const [hoveredArc, setHoveredArc] = useState<GeoFlowArc | null>(null);
  const [hoveredStateName, setHoveredStateName] = useState<string | null>(null);

  const totalSteps = replay?.steps.length ?? 0;
  const [replayStep, setReplayStep] = useState<number>(totalSteps);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    setReplayStep(totalSteps);
    setIsPlaying(false);
  }, [graph.case_id, totalSteps]);

  useEffect(() => {
    if (!isPlaying || totalSteps === 0) return;
    const timer = window.setInterval(() => {
      setReplayStep((prev) => {
        if (prev >= totalSteps) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 950);
    return () => window.clearInterval(timer);
  }, [isPlaying, totalSteps]);

  const geoModel = useMemo(
    () =>
      buildGeoCaseModel({
        graph,
        role,
        alerts,
        freezeList,
        replay,
        cryptoWatchlist,
        maxReplayStep: totalSteps > 0 ? replayStep : null,
      }),
    [graph, role, alerts, freezeList, replay, cryptoWatchlist, totalSteps, replayStep]
  );

  // Pick a meaningful default selected state when case changes
  useEffect(() => {
    const collectorState = geoModel.states.find((s) => s.collectorCount > 0);
    const victimState = geoModel.states.find((s) => s.victimCount > 0);
    setSelectedStateId(
      (prev) =>
        (prev && geoModel.stateById[prev]?.stateId) ||
        collectorState?.stateId ||
        victimState?.stateId ||
        geoModel.states[0]?.stateId ||
        null
    );
  }, [graph.case_id, geoModel.states, geoModel.stateById]);

  const presetPins = useMemo(() => buildPresetRegistrationPins(presets), [presets]);

  // Lazily build Natural Earth country paths only when Global Corridors view is opened
  const worldRendered = useMemo(
    () => (scope === "global" ? getWorldRendered() : null),
    [scope]
  );

  const selectedState: StateJurisdictionStats | null = useMemo(() => {
    if (!selectedStateId) return null;
    if (geoModel.stateById[selectedStateId]) return geoModel.stateById[selectedStateId];
    const loc = typedIndiaMap.locations.find((l) => l.id === selectedStateId);
    if (!loc) return null;
    return {
      stateId: loc.id,
      stateName: loc.name,
      countryCode: "IN",
      countryName: "India",
      isDomestic: true,
      accounts: [],
      victimCount: 0,
      muleCount: 0,
      collectorCount: 0,
      offrampCount: 0,
      totalOutboundLoss: 0,
      totalInbound: 0,
      freezableBalance: 0,
      highestRisk: 0,
      registeredCasesCount: 0,
      dominantRole: "mule",
    };
  }, [selectedStateId, geoModel.stateById]);

  const domesticStates = useMemo(
    () =>
      geoModel.states
        .filter((s) => s.isDomestic)
        .sort((a, b) => b.totalInbound + b.totalOutboundLoss - (a.totalInbound + a.totalOutboundLoss)),
    [geoModel.states]
  );

  const intlCorridorStates = useMemo(
    () => geoModel.states.filter((s) => !s.isDomestic),
    [geoModel.states]
  );

  const totalFreezable = useMemo(
    () => freezeList?.total_recoverable ?? 0,
    [freezeList]
  );

  // Deduplicate domestic markers per city so labels never collide on top of each other
  const cityClusters = useMemo(() => {
    const map = new Map<
      string,
      {
        cityKey: string;
        cityLabel: string;
        stateId: string;
        stateName: string;
        svgX: number;
        svgY: number;
        lon: number;
        lat: number;
        isDomestic: boolean;
        accounts: typeof geoModel.accounts;
        totalVolume: number;
        roleKind: "victim" | "mule" | "control" | "offramp";
      }
    >();

    for (const acc of geoModel.accounts) {
      const k = `${acc.geo.stateId}:${acc.geo.city}`;
      const prev = map.get(k);
      if (prev) {
        prev.accounts.push(acc);
        prev.totalVolume += Math.max(acc.inflow, acc.outflow, acc.balance);
        if (acc.accountType === "control") prev.roleKind = "control";
        else if (acc.accountType === "offramp") prev.roleKind = "offramp";
      } else {
        map.set(k, {
          cityKey: k,
          cityLabel: acc.geo.city,
          stateId: acc.geo.stateId,
          stateName: acc.geo.stateName,
          svgX: acc.geo.svgX,
          svgY: acc.geo.svgY,
          lon: acc.geo.lon,
          lat: acc.geo.lat,
          isDomestic: acc.geo.isDomestic,
          accounts: [acc],
          totalVolume: Math.max(acc.inflow, acc.outflow, acc.balance),
          roleKind:
            acc.accountType === "control"
              ? "control"
              : acc.accountType === "offramp"
                ? "offramp"
                : acc.accountType === "victim"
                  ? "victim"
                  : "mule",
        });
      }
    }
    return Array.from(map.values());
  }, [geoModel.accounts]);

  const activeReplayEvent =
    totalSteps > 0 && replayStep > 0
      ? replay?.steps[Math.min(replayStep - 1, totalSteps - 1)] ?? null
      : null;

  return (
    <section
      aria-label="Geo-flow and jurisdiction intelligence map"
      data-testid="geo-flow-page"
      className="space-y-6"
    >
      <style>{`
        @keyframes kGeoDashFlow {
          to { stroke-dashoffset: -28; }
        }
        .k-geo-flow-arc {
          animation: kGeoDashFlow 1.4s linear infinite;
        }
        @media (prefers-reduced-motion: reduce) {
          .k-geo-flow-arc { animation: none; }
        }
      `}</style>

      <PageHeader
        eyebrow="Step 2 · Inter-State & Cross-Border Geo Intelligence"
        title="Geo-Flow & Case Registration Map"
        description="Trace how cyber-fraud proceeds jump across state police jurisdictions within minutes and exit into overseas off-ramps — rendered 100% offline with zero external map calls."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isViewer && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium k-chip-warning rounded-xl px-3 py-1.5">
                <Lock className="w-3.5 h-3.5" />
                <span>City PII Masked · State Level</span>
              </span>
            )}
            <div
              role="group"
              aria-label="Geographic scope"
              data-testid="geo-view-toggle"
              className="inline-flex rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] p-1"
            >
              <button
                type="button"
                data-testid="geo-scope-india"
                onClick={() => setScope("india")}
                aria-pressed={scope === "india"}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  scope === "india"
                    ? "bg-[var(--primary)]/18 text-[var(--link)] border border-[var(--primary)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text)]"
                }`}
              >
                <MapIcon className="w-3.5 h-3.5" />
                <span>India Inter-State Trail</span>
              </button>
              <button
                type="button"
                data-testid="geo-scope-global"
                onClick={() => setScope("global")}
                aria-pressed={scope === "global"}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  scope === "global"
                    ? "bg-[var(--selected)] text-[var(--link)] border border-[var(--primary)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text)]"
                }`}
              >
                <Globe2 className="w-3.5 h-3.5" />
                <span>Global Exit Corridors</span>
              </button>
            </div>
          </div>
        }
      />

      {/* Jurisdiction Telemetry Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
        <div className="k-tile p-4 space-y-1">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Registered Complaint States
          </div>
          <div className="text-2xl font-bold font-mono text-[var(--critical)]">
            {geoModel.registeredStateCount}{" "}
            <span className="text-xs font-sans font-normal text-[var(--text-secondary)]">
              states filed
            </span>
          </div>
        </div>
        <div className="k-tile p-4 space-y-1">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Jurisdictions Crossed
          </div>
          <div className="text-2xl font-bold font-mono text-[var(--high)]">
            {geoModel.domesticStateCount}{" "}
            <span className="text-xs font-sans font-normal text-[var(--text-secondary)]">
              states · {geoModel.crossStateHopCount} cross-state hops
            </span>
          </div>
        </div>
        <div className="k-tile p-4 space-y-1">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Cross-Border Off-Ramp Volume
          </div>
          <div className="text-2xl font-bold font-mono text-[var(--link)]">
            {formatINR(geoModel.crossBorderVolume)}
          </div>
        </div>
        <div className="k-tile p-4 space-y-1 border-[var(--success-border)]">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            Inter-State Freezable Pool
          </div>
          <div className="text-2xl font-bold font-mono text-[var(--safe)]">
            {formatINR(totalFreezable)}
          </div>
        </div>
      </div>

      {/* Main Split: Interactive Map Canvas (8 cols) + Jurisdiction Intelligence Panel (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 k-card p-4 sm:p-5 space-y-4">
          {/* Map Canvas Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 text-[var(--critical)]">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--critical)]" />
                Victim / Case Registered
              </span>
              <span className="inline-flex items-center gap-1.5 text-[var(--high)]">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--high)]" />
                Mule / Shell Hop
              </span>
              <span className="inline-flex items-center gap-1.5 text-[var(--safe)]">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--safe)]" />
                Collector Hub (Freeze)
              </span>
              <span className="inline-flex items-center gap-1.5 text-[var(--link)]">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--primary)]" />
                Cross-Border Off-Ramp
              </span>
            </div>

            {scope === "india" && presets.length > 0 && (
              <button
                type="button"
                data-testid="toggle-case-registrations"
                aria-pressed={showRegistrations}
                onClick={() => setShowRegistrations((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                  showRegistrations
                    ? "bg-[var(--primary)]/14 border-[var(--primary)] text-[var(--link)]"
                    : "bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text-secondary)]"
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>Registered Cases Overlay ({presets.length})</span>
              </button>
            )}
          </div>

          {/* Interactive SVG Canvas */}
          <div className="relative rounded-2xl bg-[var(--surface-muted)] border border-[var(--border)] overflow-hidden">
            {hoveredStateName && (
              <div className="absolute top-3 left-3 z-10 pointer-events-none rounded-lg bg-[var(--surface-muted)] border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--text)] shadow-lg">
                {hoveredStateName}
              </div>
            )}

            {hoveredArc && (
              <div className="absolute top-3 right-3 z-10 pointer-events-none rounded-xl bg-[var(--surface-muted)] border border-[var(--primary)] px-3.5 py-2 text-xs space-y-0.5 shadow-xl">
                <div className="font-semibold text-[var(--text)] flex items-center gap-1.5">
                  <span>{hoveredArc.fromGeo.city}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[var(--link)]" />
                  <span>
                    {hoveredArc.toGeo.isDomestic
                      ? hoveredArc.toGeo.city
                      : `${hoveredArc.toGeo.city}, ${hoveredArc.toGeo.countryName}`}
                  </span>
                </div>
                <div className="font-mono text-[var(--link)] font-bold">
                  {formatINR(hoveredArc.amount)}{" "}
                  <span className="text-[var(--text-secondary)] font-normal">
                    ({hoveredArc.txnCount} txn{hoveredArc.txnCount > 1 ? "s" : ""} ·{" "}
                    {hoveredArc.channels.join("/") || "Bank"})
                  </span>
                </div>
              </div>
            )}

            {scope === "india" ? (
              <svg
                viewBox={typedIndiaMap.viewBox}
                data-testid="india-geo-svg"
                role="img"
                aria-label="India inter-state money flow and case registration map"
                className="w-full max-h-[540px] h-auto mx-auto block select-none"
              >
                <defs>
                  <radialGradient id="kGeoGlowCyan" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
                  </radialGradient>
                </defs>

                {/* All 36 Indian States */}
                <g>
                  {typedIndiaMap.locations.map((loc) => {
                    const stats = geoModel.stateById[loc.id];
                    const isSel = selectedStateId === loc.id;
                    return (
                      <path
                        key={loc.id}
                        d={loc.path}
                        fill={stateFillColor(stats, isSel)}
                        stroke={stateStrokeColor(stats, isSel)}
                        strokeWidth={isSel ? 1.8 : 0.8}
                        className="cursor-pointer transition-colors duration-150 hover:brightness-125"
                        onClick={() => setSelectedStateId(loc.id)}
                        onMouseEnter={() =>
                          setHoveredStateName(
                            stats
                              ? `${loc.name} · ${stats.accounts.length} account(s) · Freezable ${formatINR(stats.freezableBalance)}`
                              : loc.name
                          )
                        }
                        onMouseLeave={() => setHoveredStateName(null)}
                      />
                    );
                  })}
                </g>

                {/* International Departure Corridor Anchor Box (East Edge) */}
                {geoModel.crossBorderExitCount > 0 && (
                  <g>
                    <rect
                      x={495}
                      y={245}
                      width={108}
                      height={195}
                      rx={12}
                      fill="var(--info-soft)"
                      stroke="var(--info-soft)"
                      strokeDasharray="4 3"
                    />
                    <text
                      x={549}
                      y={263}
                      textAnchor="middle"
                      fill="var(--link)"
                      fontSize="9.5"
                      fontWeight="700"
                    >
                      OFFSHORE EXITS
                    </text>
                  </g>
                )}

                {/* Animated Directional Flow Arcs */}
                <g>
                  {geoModel.arcs.map((arc, idx) => {
                    const d = curveSvgPath(
                      arc.fromGeo.svgX,
                      arc.fromGeo.svgY,
                      arc.toGeo.svgX,
                      arc.toGeo.svgY,
                      0.22 + (idx % 3) * 0.05
                    );
                    const color = arcColor(arc.stage);
                    const strokeW = Math.min(5, Math.max(1.8, Math.log10(Math.max(1, arc.amount)) - 3.3));
                    return (
                      <g
                        key={arc.id}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredArc(arc)}
                        onMouseLeave={() => setHoveredArc(null)}
                      >
                        <path
                          d={d}
                          fill="none"
                          stroke={color}
                          strokeOpacity={0.28}
                          strokeWidth={strokeW + 2.5}
                          strokeLinecap="round"
                        />
                        <path
                          d={d}
                          fill="none"
                          stroke={color}
                          strokeWidth={strokeW}
                          strokeDasharray="6 8"
                          strokeLinecap="round"
                          className="k-geo-flow-arc"
                        />
                      </g>
                    );
                  })}
                </g>

                {/* Registered Case Preset Badges (when overlay active) */}
                {showRegistrations &&
                  presetPins.map((pin, idx) => {
                    const activeInState = geoModel.stateById[pin.geo.stateId];
                    const offsetAngle = (idx * 53) % 360;
                    const ox = activeInState
                      ? Math.cos((offsetAngle * Math.PI) / 180) * 10
                      : 0;
                    const oy = activeInState
                      ? Math.sin((offsetAngle * Math.PI) / 180) * 10
                      : 0;
                    return (
                      <g
                        key={pin.preset.preset_id}
                        transform={`translate(${pin.geo.svgX + ox}, ${pin.geo.svgY + oy})`}
                        className="cursor-pointer"
                        onClick={() => setSelectedStateId(pin.geo.stateId)}
                        onMouseEnter={() =>
                          setHoveredStateName(
                            `Case Registered: ${pin.preset.title} (${pin.geo.stateName})`
                          )
                        }
                        onMouseLeave={() => setHoveredStateName(null)}
                      >
                        <rect
                          x={-3.5}
                          y={-3.5}
                          width={7}
                          height={7}
                          rx={1.5}
                          fill="var(--primary)"
                          stroke="var(--canvas)"
                          strokeWidth={1}
                        />
                      </g>
                    );
                  })}

                {/* Active Case Entity City Hubs */}
                <g>
                  {cityClusters.map((c) => {
                    const color =
                      c.roleKind === "control"
                        ? "var(--safe)"
                        : c.roleKind === "offramp"
                          ? "var(--link)"
                          : c.roleKind === "victim"
                            ? "var(--critical)"
                            : "var(--high)";
                    const radius = c.roleKind === "control" ? 7.5 : 5.5;
                    return (
                      <g
                        key={c.cityKey}
                        transform={`translate(${c.svgX}, ${c.svgY})`}
                        className="cursor-pointer"
                        onClick={() => setSelectedStateId(c.stateId)}
                        onMouseEnter={() =>
                          setHoveredStateName(
                            `${c.cityLabel} (${c.stateName}) · ${c.accounts.length} account(s)`
                          )
                        }
                        onMouseLeave={() => setHoveredStateName(null)}
                      >
                        <circle r={radius + 6} fill={color} fillOpacity={0.22} />
                        <circle
                          r={radius}
                          fill={color}
                          stroke="var(--canvas)"
                          strokeWidth={1.6}
                        />
                        <text
                          y={-radius - 4}
                          textAnchor="middle"
                          fill="#F1F5F9"
                          fontSize="8.5"
                          fontWeight="600"
                          paintOrder="stroke"
                          stroke="var(--canvas)"
                          strokeWidth="2.6"
                        >
                          {c.isDomestic
                            ? c.accounts[0]?.geo.city === `${c.stateName} Jurisdiction`
                              ? c.stateName
                              : c.cityLabel
                            : `${c.accounts[0]?.geo.stateName} (${c.accounts[0]?.geo.countryCode})`}
                        </text>
                      </g>
                    );
                  })}
                </g>
              </svg>
            ) : worldRendered ? (
              <svg
                viewBox={`0 0 ${GLOBAL_WIDTH} ${GLOBAL_HEIGHT}`}
                data-testid="global-geo-svg"
                role="img"
                aria-label="Global cross-border cyber-fraud off-ramp corridor map"
                className="w-full max-h-[540px] h-auto mx-auto block select-none"
              >
                {/* All 177 Natural Earth Countries (100% offline TopoJSON) */}
                <g>
                  {worldRendered.features.map((f, i) => {
                    const isIndia = f.id === "356";
                    const targetLabel = TARGET_COUNTRY_ISO[f.id];
                    const hasActiveExit = intlCorridorStates.some(
                      (s) =>
                        (f.id === "784" && s.countryCode === "AE") ||
                        (f.id === "702" && s.countryCode === "SG") ||
                        (f.id === "440" && s.countryCode === "LT") ||
                        (f.id === "344" && s.countryCode === "HK")
                    );
                    const fill = isIndia
                      ? "rgba(47, 107, 255, 0.34)"
                      : hasActiveExit
                        ? "var(--info-soft)"
                        : targetLabel
                          ? "var(--border-control)"
                          : "var(--surface)";
                    const stroke = isIndia
                      ? "var(--primary)"
                      : hasActiveExit
                        ? "var(--link)"
                        : "var(--border-control)";
                    return (
                      <path
                        key={`${f.id}-${i}`}
                        d={f.d}
                        fill={fill}
                        stroke={stroke}
                        strokeWidth={isIndia || hasActiveExit ? 1.2 : 0.45}
                        onMouseEnter={() =>
                          setHoveredStateName(targetLabel ?? f.name ?? null)
                        }
                        onMouseLeave={() => setHoveredStateName(null)}
                      />
                    );
                  })}
                </g>

                {/* Cross-Border Great-Circle Flows Projected to Global Coordinates */}
                <g>
                  {geoModel.arcs.map((arc, idx) => {
                    const p1 = worldRendered.projection([
                      arc.fromGeo.lon,
                      arc.fromGeo.lat,
                    ]);
                    const p2 = worldRendered.projection([
                      arc.toGeo.lon,
                      arc.toGeo.lat,
                    ]);
                    if (!p1 || !p2) return null;
                    const color = arcColor(arc.stage);
                    const d = curveSvgPath(
                      p1[0],
                      p1[1],
                      p2[0],
                      p2[1],
                      arc.crossBorder ? 0.25 : 0.15
                    );
                    return (
                      <g
                        key={arc.id}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredArc(arc)}
                        onMouseLeave={() => setHoveredArc(null)}
                      >
                        <path
                          d={d}
                          fill="none"
                          stroke={color}
                          strokeOpacity={arc.crossBorder ? 0.9 : 0.55}
                          strokeWidth={arc.crossBorder ? 2.8 : 1.5}
                          strokeDasharray="6 7"
                          className="k-geo-flow-arc"
                        />
                      </g>
                    );
                  })}
                </g>

                {/* Hub Markers */}
                <g>
                  {cityClusters.map((c) => {
                    const pt = worldRendered.projection([c.lon, c.lat]);
                    if (!pt) return null;
                    const color =
                      c.roleKind === "offramp"
                        ? "var(--link)"
                        : c.roleKind === "control"
                          ? "var(--safe)"
                          : c.roleKind === "victim"
                            ? "var(--critical)"
                            : "var(--high)";
                    return (
                      <g
                        key={`g-${c.cityKey}`}
                        transform={`translate(${pt[0]}, ${pt[1]})`}
                        className="cursor-pointer"
                        onClick={() => setSelectedStateId(c.stateId)}
                        onMouseEnter={() =>
                          setHoveredStateName(`${c.cityLabel} (${c.stateName})`)
                        }
                        onMouseLeave={() => setHoveredStateName(null)}
                      >
                        <circle r={9} fill={color} fillOpacity={0.22} />
                        <circle
                          r={4.5}
                          fill={color}
                          stroke="var(--canvas)"
                          strokeWidth={1.4}
                        />
                        {!c.isDomestic && (
                          <text
                            y={-9}
                            textAnchor="middle"
                            fill="var(--link)"
                            fontSize="10"
                            fontWeight="700"
                            paintOrder="stroke"
                            stroke="var(--canvas)"
                            strokeWidth="3"
                          >
                            {c.cityLabel}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              </svg>
            ) : null}
          </div>

          {/* Live Chronological Trail Playback Bar */}
          {totalSteps > 0 && (
            <div
              data-testid="geo-replay-controls"
              className="rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="geo-play-btn"
                  onClick={() => {
                    if (replayStep >= totalSteps) setReplayStep(1);
                    setIsPlaying((p) => !p);
                  }}
                  className="k-btn-primary !h-8 !px-3 text-xs"
                >
                  {isPlaying ? (
                    <Pause className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  <span>{isPlaying ? "Pause Trail" : "Replay Trail"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsPlaying(false);
                    setReplayStep(totalSteps);
                  }}
                  title="Show all transactions"
                  className="k-btn-secondary !h-8 !px-2.5 text-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex-1 min-w-[180px] flex items-center gap-3">
                <input
                  type="range"
                  aria-label="Replay step on map"
                  min={1}
                  max={totalSteps}
                  value={Math.max(1, replayStep)}
                  onChange={(e) => {
                    setIsPlaying(false);
                    setReplayStep(Number(e.target.value));
                  }}
                  className="w-full accent-[#2F6BFF]"
                />
                <span className="font-mono text-xs text-[var(--text)] shrink-0">
                  Hop {replayStep}/{totalSteps}
                </span>
              </div>

              {activeReplayEvent && (
                <div className="text-xs font-mono text-[var(--link)] shrink-0">
                  {activeReplayEvent.from_account} → {activeReplayEvent.to_account}{" "}
                  ({formatINR(activeReplayEvent.amount)})
                </div>
              )}
            </div>
          )}

          {/* Transparency & Forensics Disclaimer */}
          <div className="flex items-start gap-2 rounded-xl bg-[var(--surface-muted)] border border-[var(--border)] px-3.5 py-2.5 text-[11px] text-[var(--text-secondary)]">
            <Info className="w-3.5 h-3.5 text-[var(--link)] shrink-0 mt-0.5" />
            <span>
              <strong>Offline Geo-Intelligence:</strong> Map boundaries are
              embedded locally with zero network requests. Domestic city hubs reflect
              entity/bank branch records; custom uploads and crypto off-ramps map
              deterministically onto regional &amp; VASP exit corridors for
              cross-jurisdictional triage.
            </span>
          </div>
        </div>

        {/* Right Rail: Selected State Inspector + Registered Cases Matrix */}
        <div className="xl:col-span-4 space-y-4">
          {/* Selected Jurisdiction Dossier */}
          <div
            data-testid="geo-jurisdiction-card"
            className="k-card p-5 space-y-4 tabular-nums"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--link)]">
                  Selected Jurisdiction
                </div>
                <h2 className="text-lg font-bold text-[var(--text)]">
                  {selectedState
                    ? `${selectedState.stateName}, ${selectedState.countryName}`
                    : "Click any state on map"}
                </h2>
              </div>
              {selectedState && selectedState.freezableBalance > 0 && onGoToFreeze && (
                <button
                  type="button"
                  onClick={onGoToFreeze}
                  className="k-btn-secondary !h-8 !px-2.5 text-xs shrink-0"
                >
                  <ShieldBan className="w-3.5 h-3.5 text-[var(--safe)]" />
                  <span>Freeze</span>
                </button>
              )}
            </div>

            {selectedState && selectedState.accounts.length > 0 ? (
              <>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="k-tile p-3">
                    <div className="text-[var(--text-secondary)]">Victim Loss Filed</div>
                    <div className="font-mono font-bold text-[var(--critical)] text-sm mt-0.5">
                      {formatINR(selectedState.totalOutboundLoss)}
                    </div>
                  </div>
                  <div className="k-tile p-3">
                    <div className="text-[var(--text-secondary)]">Freezable Here</div>
                    <div className="font-mono font-bold text-[var(--safe)] text-sm mt-0.5">
                      {formatINR(selectedState.freezableBalance)}
                    </div>
                  </div>
                </div>

                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  <div className="text-xs font-semibold text-[var(--text-secondary)]">
                    Accounts in Jurisdiction ({selectedState.accounts.length})
                  </div>
                  {selectedState.accounts.map((acc) => (
                    <button
                      key={acc.accountId}
                      type="button"
                      onClick={() => onInspectAccount(acc.accountId)}
                      className="w-full text-left k-tile !p-3 hover:border-[var(--primary)] transition-colors space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--text)] truncate">
                          {acc.displayLabel}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] text-[var(--link)] shrink-0">
                          <GitFork className="w-3 h-3" />
                          Graph
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)] font-mono">
                        <span className="capitalize">
                          {acc.accountType}
                          {acc.bankName ? ` · ${acc.bankName}` : ""}
                        </span>
                        {acc.freezableBalance > 0 && (
                          <span className="text-[var(--safe)]">
                            Hold {formatINR(acc.freezableBalance)}
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-xs text-[var(--text-secondary)] py-2">
                No accounts in the currently active case are domiciled in{" "}
                <strong className="text-[var(--text)]">
                  {selectedState?.stateName ?? "this region"}
                </strong>
                . Select a highlighted state or switch to another registered case
                below.
              </p>
            )}
          </div>

          {/* Active States Breakdown */}
          <div className="k-card p-5 space-y-3 tabular-nums">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--text)] flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[var(--high)]" />
                <span>State-by-State Breakdown</span>
              </h3>
              <span className="text-xs font-mono text-[var(--text-secondary)]">
                {domesticStates.length} states
              </span>
            </div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {domesticStates.map((st) => (
                <button
                  key={st.stateId}
                  type="button"
                  onClick={() => setSelectedStateId(st.stateId)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs border transition-colors ${
                    selectedStateId === st.stateId
                      ? "bg-[var(--surface-muted)] border-[var(--primary)] text-[var(--text)]"
                      : "bg-[var(--surface-muted)] border-[var(--border)] text-[var(--text)] hover:border-[var(--border)]"
                  }`}
                >
                  <div className="text-left min-w-0">
                    <div className="font-semibold truncate">{st.stateName}</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      {st.victimCount > 0 ? `${st.victimCount} victim` : ""}
                      {st.victimCount > 0 && st.muleCount + st.collectorCount > 0
                        ? " · "
                        : ""}
                      {st.muleCount > 0 ? `${st.muleCount} mule/shell` : ""}
                      {st.collectorCount > 0
                        ? ` · ${st.collectorCount} collector`
                        : ""}
                    </div>
                  </div>
                  <div className="text-right font-mono shrink-0">
                    {st.freezableBalance > 0 ? (
                      <span className="text-[var(--safe)] font-semibold">
                        Hold {formatINR(st.freezableBalance)}
                      </span>
                    ) : (
                      <span className="text-[var(--critical)]">
                        Loss {formatINR(st.totalOutboundLoss)}
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Where Cases Are Registered (11 Demo / Synthetic Registry) */}
          {presetPins.length > 0 && (
            <div
              data-testid="registered-cases-panel"
              className="k-card p-5 space-y-3 tabular-nums"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[var(--text)] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[var(--link)]" />
                  <span>Where Demo Cases Are Registered</span>
                </h3>
                <span className="text-xs font-mono text-[var(--link)]">
                  {presetPins.length} cases
                </span>
              </div>
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {presetPins.map(({ preset, geo, policeStationLabel }) => (
                  <div
                    key={preset.preset_id}
                    className="k-tile !p-3 flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-semibold text-[var(--text)] truncate">
                        {preset.title}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        {policeStationLabel} · {formatINR(preset.total_volume)}
                      </div>
                    </div>
                    {onLoadPreset && (
                      <button
                        type="button"
                        onClick={() => void onLoadPreset(preset.preset_id)}
                        className="k-btn-secondary !h-7 !px-2.5 text-[11px] shrink-0"
                      >
                        <FolderOpen className="w-3 h-3 text-[var(--link)]" />
                        <span>Open</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
