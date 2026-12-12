import type {
  AlertItem,
  CasePresetSummary,
  CryptoWatchlistResponse,
  FreezeListResponse,
  GraphResponse,
  ReplayResponse,
  Role,
} from "../api/types";
import { getEntityDisplay } from "./entityDirectory";
import { maskAccountId, shouldMaskPii } from "./rbac";

export interface GeoLocationSpec {
  key: string;
  city: string;
  stateId: string; // matches @svg-maps/india id when domestic
  stateName: string;
  countryCode: string;
  countryName: string;
  isDomestic: boolean;
  svgX: number; // within 0 0 612 696 India SVG
  svgY: number;
  lon: number;
  lat: number;
}

export const INDIA_CITIES: Record<string, GeoLocationSpec> = {
  Hyderabad: {
    key: "Hyderabad",
    city: "Hyderabad",
    stateId: "tg",
    stateName: "Telangana",
    countryCode: "IN",
    countryName: "India",
    isDomestic: true,
    svgX: 228,
    svgY: 466,
    lon: 78.4867,
    lat: 17.385,
  },
  Bengaluru: {
    key: "Bengaluru",
    city: "Bengaluru",
    stateId: "ka",
    stateName: "Karnataka",
    countryCode: "IN",
    countryName: "India",
    isDomestic: true,
    svgX: 186,
    svgY: 560,
    lon: 77.5946,
    lat: 12.9716,
  },
  Pune: {
    key: "Pune",
    city: "Pune",
    stateId: "mh",
    stateName: "Maharashtra",
    countryCode: "IN",
    countryName: "India",
    isDomestic: true,
    svgX: 136,
    svgY: 468,
    lon: 73.8567,
    lat: 18.5204,
  },
  Mumbai: {
    key: "Mumbai",
    city: "Mumbai",
    stateId: "mh",
    stateName: "Maharashtra",
    countryCode: "IN",
    countryName: "India",
    isDomestic: true,
    svgX: 108,
    svgY: 446,
    lon: 72.8777,
    lat: 19.076,
  },
  Chennai: {
    key: "Chennai",
    city: "Chennai",
    stateId: "tn",
    stateName: "Tamil Nadu",
    countryCode: "IN",
    countryName: "India",
    isDomestic: true,
    svgX: 246,
    svgY: 576,
    lon: 80.2707,
    lat: 13.0827,
  },
  Ludhiana: {
    key: "Ludhiana",
    city: "Ludhiana",
    stateId: "pb",
    stateName: "Punjab",
    countryCode: "IN",
    countryName: "India",
    isDomestic: true,
    svgX: 151,
    svgY: 154,
    lon: 75.8573,
    lat: 30.901,
  },
  Lucknow: {
    key: "Lucknow",
    city: "Lucknow",
    stateId: "up",
    stateName: "Uttar Pradesh",
    countryCode: "IN",
    countryName: "India",
    isDomestic: true,
    svgX: 278,
    svgY: 250,
    lon: 80.9462,
    lat: 26.8467,
  },
  Dehradun: {
    key: "Dehradun",
    city: "Dehradun",
    stateId: "ut",
    stateName: "Uttarakhand",
    countryCode: "IN",
    countryName: "India",
    isDomestic: true,
    svgX: 218,
    svgY: 174,
    lon: 78.0322,
    lat: 30.3165,
  },
  Jaipur: {
    key: "Jaipur",
    city: "Jaipur",
    stateId: "rj",
    stateName: "Rajasthan",
    countryCode: "IN",
    countryName: "India",
    isDomestic: true,
    svgX: 176,
    svgY: 246,
    lon: 75.7873,
    lat: 26.9124,
  },
  Vijayawada: {
    key: "Vijayawada",
    city: "Vijayawada",
    stateId: "ap",
    stateName: "Andhra Pradesh",
    countryCode: "IN",
    countryName: "India",
    isDomestic: true,
    svgX: 276,
    svgY: 496,
    lon: 80.648,
    lat: 16.5062,
  },
  Gurugram: {
    key: "Gurugram",
    city: "Gurugram",
    stateId: "hr",
    stateName: "Haryana",
    countryCode: "IN",
    countryName: "India",
    isDomestic: true,
    svgX: 176,
    svgY: 216,
    lon: 77.0266,
    lat: 28.4595,
  },
  NewDelhi: {
    key: "NewDelhi",
    city: "New Delhi",
    stateId: "dl",
    stateName: "Delhi",
    countryCode: "IN",
    countryName: "India",
    isDomestic: true,
    svgX: 187,
    svgY: 209,
    lon: 77.209,
    lat: 28.6139,
  },
  Ahmedabad: {
    key: "Ahmedabad",
    city: "Ahmedabad",
    stateId: "gj",
    stateName: "Gujarat",
    countryCode: "IN",
    countryName: "India",
    isDomestic: true,
    svgX: 82,
    svgY: 342,
    lon: 72.5714,
    lat: 23.0225,
  },
  Kolkata: {
    key: "Kolkata",
    city: "Kolkata",
    stateId: "wb",
    stateName: "West Bengal",
    countryCode: "IN",
    countryName: "India",
    isDomestic: true,
    svgX: 438,
    svgY: 344,
    lon: 88.3639,
    lat: 22.5726,
  },
  Kochi: {
    key: "Kochi",
    city: "Kochi",
    stateId: "kl",
    stateName: "Kerala",
    countryCode: "IN",
    countryName: "India",
    isDomestic: true,
    svgX: 164,
    svgY: 622,
    lon: 76.2673,
    lat: 9.9312,
  },
};

export const GLOBAL_EXIT_HUBS: Record<string, GeoLocationSpec> = {
  Dubai: {
    key: "Dubai",
    city: "Dubai (VASP Corridor)",
    stateId: "intl-ae",
    stateName: "Dubai",
    countryCode: "AE",
    countryName: "United Arab Emirates",
    isDomestic: false,
    svgX: 549,
    svgY: 295,
    lon: 55.2708,
    lat: 25.2048,
  },
  Singapore: {
    key: "Singapore",
    city: "Singapore (Exchange Hub)",
    stateId: "intl-sg",
    stateName: "Singapore",
    countryCode: "SG",
    countryName: "Singapore",
    isDomestic: false,
    svgX: 549,
    svgY: 332,
    lon: 103.8198,
    lat: 1.3521,
  },
  Vilnius: {
    key: "Vilnius",
    city: "Vilnius (EU VASP Desk)",
    stateId: "intl-lt",
    stateName: "Vilnius",
    countryCode: "LT",
    countryName: "Lithuania",
    isDomestic: false,
    svgX: 549,
    svgY: 369,
    lon: 25.2797,
    lat: 54.6872,
  },
  HongKong: {
    key: "HongKong",
    city: "Hong Kong (OTC Desk)",
    stateId: "intl-hk",
    stateName: "Hong Kong",
    countryCode: "HK",
    countryName: "Hong Kong",
    isDomestic: false,
    svgX: 549,
    svgY: 406,
    lon: 114.1694,
    lat: 22.3193,
  },
};

const VICTIM_CITY_POOL = [
  INDIA_CITIES.Hyderabad,
  INDIA_CITIES.Bengaluru,
  INDIA_CITIES.Pune,
  INDIA_CITIES.Chennai,
  INDIA_CITIES.Ludhiana,
  INDIA_CITIES.Ahmedabad,
  INDIA_CITIES.Kolkata,
  INDIA_CITIES.Kochi,
];

const MULE_CITY_POOL = [
  INDIA_CITIES.Lucknow,
  INDIA_CITIES.Jaipur,
  INDIA_CITIES.Dehradun,
  INDIA_CITIES.Vijayawada,
  INDIA_CITIES.Gurugram,
  INDIA_CITIES.NewDelhi,
  INDIA_CITIES.Hyderabad,
];

const COLLECTOR_CITY_POOL = [
  INDIA_CITIES.Mumbai,
  INDIA_CITIES.NewDelhi,
  INDIA_CITIES.Gurugram,
  INDIA_CITIES.Bengaluru,
];

const GLOBAL_EXIT_POOL = [
  GLOBAL_EXIT_HUBS.Dubai,
  GLOBAL_EXIT_HUBS.Singapore,
  GLOBAL_EXIT_HUBS.Vilnius,
  GLOBAL_EXIT_HUBS.HongKong,
];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export interface ResolvedAccountGeo {
  accountId: string;
  displayLabel: string;
  idTag: string;
  accountType: string;
  geo: GeoLocationSpec;
  isInferred: boolean;
  bankName: string | null;
  balance: number;
  inflow: number;
  outflow: number;
  riskScore: number;
  isApprovedHold: boolean;
  freezableBalance: number;
}

export interface GeoFlowArc {
  id: string;
  fromAccount: string;
  toAccount: string;
  fromGeo: GeoLocationSpec;
  toGeo: GeoLocationSpec;
  amount: number;
  txnCount: number;
  latestTimestamp: string;
  channels: string[];
  crossState: boolean;
  crossBorder: boolean;
  stage: "victim_hop" | "layering" | "collection" | "offramp";
}

export interface StateJurisdictionStats {
  stateId: string;
  stateName: string;
  countryCode: string;
  countryName: string;
  isDomestic: boolean;
  accounts: ResolvedAccountGeo[];
  victimCount: number;
  muleCount: number;
  collectorCount: number;
  offrampCount: number;
  totalOutboundLoss: number;
  totalInbound: number;
  freezableBalance: number;
  highestRisk: number;
  registeredCasesCount: number;
  dominantRole: "victim" | "mule" | "control" | "offramp";
}

export interface PresetRegistrationPin {
  preset: CasePresetSummary;
  geo: GeoLocationSpec;
  policeStationLabel: string;
}

export function resolveAccountGeo(
  accountId: string,
  accountType: string,
  role: Role,
  opts?: {
    illustrative?: boolean;
    balance?: number;
    inflow?: number;
    outflow?: number;
    riskScore?: number;
    isApprovedHold?: boolean;
    freezableBalance?: number;
  }
): ResolvedAccountGeo {
  const viewer = shouldMaskPii(role);
  const info = getEntityDisplay(accountId, role);
  // Look up underlying city regardless of viewer mask so state aggregation still functions,
  // then redact exact city label for Viewers below.
  const fullInfo = getEntityDisplay(accountId, "supervisor");
  const idx = hashString(accountId);

  let geo: GeoLocationSpec;
  let isInferred = false;

  if (!opts?.illustrative) {
    geo = { key: "unknown", city: "Unknown location", stateId: "unknown", stateName: "Unknown", countryCode: "", countryName: "Unknown", isDomestic: true, svgX: 0, svgY: 0, lon: 0, lat: 0 };
    isInferred = true;
  } else if (accountType === "offramp") {
    geo = GLOBAL_EXIT_POOL[idx % GLOBAL_EXIT_POOL.length];
    isInferred = true;
  } else if (fullInfo.city && INDIA_CITIES[fullInfo.city]) {
    geo = INDIA_CITIES[fullInfo.city];
    isInferred = false;
  } else if (accountType === "victim") {
    geo = VICTIM_CITY_POOL[idx % VICTIM_CITY_POOL.length];
    isInferred = true;
  } else if (accountType === "control") {
    geo = COLLECTOR_CITY_POOL[idx % COLLECTOR_CITY_POOL.length];
    isInferred = true;
  } else {
    geo = MULE_CITY_POOL[idx % MULE_CITY_POOL.length];
    isInferred = true;
  }

  const displayLabel = viewer
    ? `${geo.stateName} Node (${maskAccountId(accountId, role)})`
    : info.displayName !== info.idTag
      ? `${info.displayName} (${geo.city})`
      : `${accountId} (${geo.city})`;

  return {
    accountId,
    displayLabel,
    idTag: info.idTag,
    accountType,
    geo: viewer && geo.isDomestic
      ? { ...geo, city: `${geo.stateName} Jurisdiction` }
      : geo,
    isInferred,
    bankName: info.bankName,
    balance: opts?.balance ?? 0,
    inflow: opts?.inflow ?? 0,
    outflow: opts?.outflow ?? 0,
    riskScore: opts?.riskScore ?? 0,
    isApprovedHold: Boolean(opts?.isApprovedHold),
    freezableBalance: opts?.freezableBalance ?? 0,
  };
}

export interface BuiltGeoCaseModel {
  accounts: ResolvedAccountGeo[];
  accountById: Record<string, ResolvedAccountGeo>;
  arcs: GeoFlowArc[];
  states: StateJurisdictionStats[];
  stateById: Record<string, StateJurisdictionStats>;
  domesticStateCount: number;
  registeredStateCount: number;
  crossStateHopCount: number;
  crossBorderExitCount: number;
  crossBorderVolume: number;
}

export function buildGeoCaseModel(params: {
  illustrative?: boolean;
  graph: GraphResponse;
  role: Role;
  alerts?: AlertItem[];
  freezeList?: FreezeListResponse | null;
  replay?: ReplayResponse | null;
  cryptoWatchlist?: CryptoWatchlistResponse | null;
  maxReplayStep?: number | null;
}): BuiltGeoCaseModel {
  const { graph, role, alerts = [], freezeList, replay, maxReplayStep } = params;
  const alertMap = new Map(alerts.map((a) => [a.account_id, a]));
  const freezeMap = new Map(
    (freezeList?.freeze_list ?? []).map((f) => [f.account_id, f])
  );
  const confirmedHoldSet = new Set(
    (freezeList?.holds ?? []).map((h) => h.account_id)
  );

  const inflowByAcc: Record<string, number> = {};
  const outflowByAcc: Record<string, number> = {};

  const activeEdges =
    replay && maxReplayStep != null
      ? replay.steps
          .filter((s) => s.step <= maxReplayStep)
          .map((s) => ({
            id: s.txn_id,
            source: s.from_account,
            target: s.to_account,
            amount: s.amount,
            timestamp: s.timestamp,
            channel: s.channel,
          }))
      : graph.edges.map((e) => e.data);

  for (const edge of activeEdges) {
    outflowByAcc[edge.source] = (outflowByAcc[edge.source] ?? 0) + edge.amount;
    inflowByAcc[edge.target] = (inflowByAcc[edge.target] ?? 0) + edge.amount;
  }

  const accounts: ResolvedAccountGeo[] = graph.nodes.map((node) => {
    const id = node.data.id;
    const alert = alertMap.get(id);
    const freeze = freezeMap.get(id);
    const effectiveType =
      id === graph.top_collector && node.data.type !== "offramp"
        ? "control"
        : node.data.type;
    return resolveAccountGeo(id, effectiveType, role, {
      illustrative: params.illustrative,
      balance: node.data.balance,
      inflow: alert?.inflow ?? inflowByAcc[id] ?? 0,
      outflow: alert?.outflow ?? outflowByAcc[id] ?? 0,
      riskScore: alert?.risk_score ?? node.data.risk_score ?? 0,
      isApprovedHold: confirmedHoldSet.has(id),
      freezableBalance: freeze?.balance ?? 0,
    });
  });

  const accountById: Record<string, ResolvedAccountGeo> = {};
  for (const acc of accounts) {
    accountById[acc.accountId] = acc;
  }

  // Aggregate directed edges by corridor pair (fromAccount -> toAccount)
  const arcBuckets = new Map<string, GeoFlowArc>();
  for (const edge of activeEdges) {
    const src = accountById[edge.source];
    const dst = accountById[edge.target];
    if (!src || !dst || src.geo.key === "unknown" || dst.geo.key === "unknown") continue;

    const key = `${edge.source}->${edge.target}`;
    const existing = arcBuckets.get(key);
    const crossBorder = !src.geo.isDomestic || !dst.geo.isDomestic;
    const crossState = src.geo.stateId !== dst.geo.stateId;
    const stage: GeoFlowArc["stage"] =
      dst.accountType === "offramp" || crossBorder
        ? "offramp"
        : src.accountType === "victim"
          ? "victim_hop"
          : dst.accountType === "control"
            ? "collection"
            : "layering";

    if (existing) {
      existing.amount += edge.amount;
      existing.txnCount += 1;
      if (edge.timestamp > existing.latestTimestamp) {
        existing.latestTimestamp = edge.timestamp;
      }
      if (edge.channel && !existing.channels.includes(edge.channel)) {
        existing.channels.push(edge.channel);
      }
    } else {
      arcBuckets.set(key, {
        id: key,
        fromAccount: edge.source,
        toAccount: edge.target,
        fromGeo: src.geo,
        toGeo: dst.geo,
        amount: edge.amount,
        txnCount: 1,
        latestTimestamp: edge.timestamp,
        channels: edge.channel ? [edge.channel] : [],
        crossState,
        crossBorder,
        stage,
      });
    }
  }

  const arcs = Array.from(arcBuckets.values());

  // Aggregate state/country jurisdiction stats
  const stateMap = new Map<string, StateJurisdictionStats>();
  for (const acc of accounts) {
    const g = acc.geo;
    let bucket = stateMap.get(g.stateId);
    if (!bucket) {
      bucket = {
        stateId: g.stateId,
        stateName: g.stateName,
        countryCode: g.countryCode,
        countryName: g.countryName,
        isDomestic: g.isDomestic,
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
      stateMap.set(g.stateId, bucket);
    }
    bucket.accounts.push(acc);
    if (acc.accountType === "victim") {
      bucket.victimCount += 1;
      bucket.registeredCasesCount += 1;
      bucket.totalOutboundLoss += acc.outflow;
    } else if (acc.accountType === "control") {
      bucket.collectorCount += 1;
    } else if (acc.accountType === "offramp") {
      bucket.offrampCount += 1;
    } else {
      bucket.muleCount += 1;
    }
    bucket.totalInbound += acc.inflow;
    bucket.freezableBalance += acc.freezableBalance;
    bucket.highestRisk = Math.max(bucket.highestRisk, acc.riskScore);
  }

  const states = Array.from(stateMap.values()).map((s) => {
    let dominantRole: StateJurisdictionStats["dominantRole"] = "mule";
    if (s.offrampCount > 0 && !s.isDomestic) dominantRole = "offramp";
    else if (s.collectorCount > 0) dominantRole = "control";
    else if (s.victimCount > 0 && s.muleCount === 0) dominantRole = "victim";
    return { ...s, dominantRole };
  });

  const stateById: Record<string, StateJurisdictionStats> = {};
  for (const s of states) {
    stateById[s.stateId] = s;
  }

  const domesticStates = states.filter((s) => s.isDomestic);
  const registeredStates = domesticStates.filter((s) => s.registeredCasesCount > 0);
  const crossStateHopCount = arcs.filter((a) => a.crossState && !a.crossBorder).length;
  const crossBorderArcs = arcs.filter((a) => a.crossBorder);

  return {
    accounts,
    accountById,
    arcs,
    states,
    stateById,
    domesticStateCount: domesticStates.length,
    registeredStateCount: registeredStates.length,
    crossStateHopCount,
    crossBorderExitCount: crossBorderArcs.length,
    crossBorderVolume: crossBorderArcs.reduce((acc, a) => acc + a.amount, 0),
  };
}

const PRESET_REG_HUBS = [
  INDIA_CITIES.Hyderabad,
  INDIA_CITIES.Bengaluru,
  INDIA_CITIES.Mumbai,
  INDIA_CITIES.Chennai,
  INDIA_CITIES.NewDelhi,
  INDIA_CITIES.Pune,
  INDIA_CITIES.Ahmedabad,
  INDIA_CITIES.Kolkata,
  INDIA_CITIES.Jaipur,
  INDIA_CITIES.Lucknow,
  INDIA_CITIES.Ludhiana,
];

export function buildPresetRegistrationPins(
  presets: CasePresetSummary[]
): PresetRegistrationPin[] {
  return presets.map((preset, idx) => {
    const geo =
      preset.preset_id === "demo_case"
        ? INDIA_CITIES.Hyderabad
        : PRESET_REG_HUBS[(idx + hashString(preset.preset_id)) % PRESET_REG_HUBS.length];
    return {
      preset,
      geo,
      policeStationLabel: `${geo.stateName} Cyber Crime Cell (${geo.city})`,
    };
  });
}
