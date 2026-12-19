import type { AlertItem, ShapReason } from "../api/types";
import { formatINR } from "./format";

export interface DescribedRule {
  rawName: string;
  title: string;
  category: string;
  plainSummary: string;
  evidenceDetail: string;
}

export interface DescribedShapFeature {
  rawFeature: string;
  label: string;
  formattedValue: string;
  rawValueFormatted: string;
  plainExplanation: string;
  increasesRisk: boolean;
  contributionPct: number;
  shapDeltaFormatted: string;
}

function humanizeSnake(raw: string): string {
  return raw
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function describeRule(rawName: string, rawReason: string): DescribedRule {
  switch (rawName) {
    case "many_to_one":
      return {
        rawName,
        title: "Funneling from Multiple Victims",
        category: "Structuring",
        plainSummary:
          "Combines deposits from multiple unrelated senders into one staging account.",
        evidenceDetail: rawReason,
      };
    case "fast_forwarding":
      return {
        rawName,
        title: "Rapid Pass-Through Latency",
        category: "Speed / Layering",
        plainSummary:
          "Transfers money out shortly after receipt to evade manual freeze review.",
        evidenceDetail: rawReason,
      };
    case "high_pass_through":
      return {
        rawName,
        title: "Near-Zero Balance Retention",
        category: "Mule Behavior",
        plainSummary:
          "Forwards nearly all incoming victim money rather than holding normal funds.",
        evidenceDetail: rawReason,
      };
    case "crypto_offramp":
    case "offramp":
      return {
        rawName,
        title: "Virtual-Asset Off-Ramp Exit",
        category: "Conversion",
        plainSummary:
          "Sends funds into a known cryptocurrency or high-risk exit gateway.",
        evidenceDetail: rawReason,
      };
    case "collector":
    case "fan_in":
      return {
        rawName,
        title: "Central Collection Hub",
        category: "Aggregation",
        plainSummary:
          "Accumulates split transfers from upstream mule accounts into one pool.",
        evidenceDetail: rawReason,
      };
    default:
      return {
        rawName,
        title: humanizeSnake(rawName),
        category: "Rule Flag",
        plainSummary: rawReason,
        evidenceDetail: rawReason,
      };
  }
}

export function describeShapFeature(
  reason: ShapReason
): DescribedShapFeature {
  const increasesRisk = reason.shap_value >= 0;
  const shapDeltaFormatted = `${reason.shap_value >= 0 ? "+" : ""}${reason.shap_value.toFixed(3)}`;
  const rawValueFormatted =
    reason.feature === "outflow" || reason.feature === "inflow"
      ? formatINR(Math.round(reason.value))
      : reason.value.toFixed(3);

  if (reason.method === "xgboost_tree_shap") {
    const label = reason.feature.replace(/_/g, " ");
    const formattedValue = reason.feature === "dwell_minutes" && reason.value === 999
      ? "999 min (also used for missing data)" : rawValueFormatted;
    return {
      rawFeature: reason.feature, label, formattedValue, rawValueFormatted,
      plainExplanation: reason.shap_value === 0 ? "No effect on the XGBoost output."
        : `This feature ${increasesRisk ? "raised" : "lowered"} the XGBoost output.`,
      increasesRisk, contributionPct: reason.contribution_pct, shapDeltaFormatted,
    };
  }

  switch (reason.feature) {
    case "retention": {
      const pct = (reason.value * 100).toFixed(1);
      return {
        rawFeature: reason.feature,
        label: "Funds Left in Account",
        formattedValue: `${pct}% kept`,
        rawValueFormatted,
        plainExplanation: increasesRisk
          ? `Only ${pct}% of inflows remained here — legitimate accounts rarely empty out so completely.`
          : `${pct}% balance retained in the account, reducing immediate pass-through suspicion.`,
        increasesRisk,
        contributionPct: reason.contribution_pct,
        shapDeltaFormatted,
      };
    }
    case "ptr": {
      const pct = (reason.value * 100).toFixed(1);
      return {
        rawFeature: reason.feature,
        label: "Pass-Through Ratio",
        formattedValue: `${pct}% forwarded`,
        rawValueFormatted,
        plainExplanation: increasesRisk
          ? `${pct}% of received funds were routed onward rather than held.`
          : `Low onward transfer rate (${pct}%) lowered pass-through risk.`,
        increasesRisk,
        contributionPct: reason.contribution_pct,
        shapDeltaFormatted,
      };
    }
    case "new_counterparty": {
      const pct = Math.round(reason.value * 100);
      return {
        rawFeature: reason.feature,
        label: "Unfamiliar Recipients",
        formattedValue: `${pct}% first-time`,
        rawValueFormatted,
        plainExplanation: increasesRisk
          ? `${pct}% of transfers went to brand-new counterparties with no prior link.`
          : `Most transfers involved established counterparties.`,
        increasesRisk,
        contributionPct: reason.contribution_pct,
        shapDeltaFormatted,
      };
    }
    case "betweenness":
      return {
        rawFeature: reason.feature,
        label: "Network Bridge Centrality",
        formattedValue: `${reason.value.toFixed(3)} bridge score`,
        rawValueFormatted,
        plainExplanation: increasesRisk
          ? "Sits along key cross-account paths linking victims to exit hubs."
          : "Acts as a secondary hop rather than the primary network hub, reducing broker centrality risk.",
        increasesRisk,
        contributionPct: reason.contribution_pct,
        shapDeltaFormatted,
      };
    case "outflow":
      return {
        rawFeature: reason.feature,
        label: "Total Outflow Volume",
        formattedValue: formatINR(Math.round(reason.value)),
        rawValueFormatted,
        plainExplanation: increasesRisk
          ? `${formatINR(Math.round(reason.value))} exited rapidly, elevating fraud impact severity.`
          : `Limited outbound volume (${formatINR(Math.round(reason.value))}) moderates loss impact.`,
        increasesRisk,
        contributionPct: reason.contribution_pct,
        shapDeltaFormatted,
      };
    case "inflow":
      return {
        rawFeature: reason.feature,
        label: "Total Inflow Volume",
        formattedValue: formatINR(Math.round(reason.value)),
        rawValueFormatted,
        plainExplanation: increasesRisk
          ? `${formatINR(Math.round(reason.value))} received raises exposure priority.`
          : `Lower inbound total moderates priority weight.`,
        increasesRisk,
        contributionPct: reason.contribution_pct,
        shapDeltaFormatted,
      };
    case "speed": {
      const pct = Math.round(reason.value * 100);
      return {
        rawFeature: reason.feature,
        label: "Transfer Speed Index",
        formattedValue: `${pct}% velocity`,
        rawValueFormatted,
        plainExplanation: increasesRisk
          ? "Fast turnaround between deposit and onward wire signals automated or coordinated mule hopping."
          : "Slower movement reduces automated velocity suspicion.",
        increasesRisk,
        contributionPct: reason.contribution_pct,
        shapDeltaFormatted,
      };
    }
    case "fan_in":
      return {
        rawFeature: reason.feature,
        label: "Sender Concentration",
        formattedValue: `${(reason.value * 100).toFixed(0)}% fan-in`,
        rawValueFormatted,
        plainExplanation: increasesRisk
          ? "Multiple upstream sources converged into this single account."
          : "Single-source funding lowers structuring likelihood.",
        increasesRisk,
        contributionPct: reason.contribution_pct,
        shapDeltaFormatted,
      };
    case "dwell_minutes":
      return {
        rawFeature: reason.feature,
        label: "Fund Dwell Time",
        formattedValue: `${Math.round(reason.value)} min`,
        rawValueFormatted,
        plainExplanation: increasesRisk
          ? `Funds rested only ~${Math.round(reason.value)} min before moving onward.`
          : `Longer holding period lowers fast-layering risk.`,
        increasesRisk,
        contributionPct: reason.contribution_pct,
        shapDeltaFormatted,
      };
    default:
      return {
        rawFeature: reason.feature,
        label: humanizeSnake(reason.feature),
        formattedValue: rawValueFormatted,
        rawValueFormatted,
        plainExplanation: increasesRisk
          ? "Contributed upward toward the model risk score."
          : "Offset overall model risk downward.",
        increasesRisk,
        contributionPct: reason.contribution_pct,
        shapDeltaFormatted,
      };
  }
}

export function buildSpotlightVerdict(alert: AlertItem): string {
  const remaining = Math.max(0, alert.inflow - alert.outflow);
  const retainedPct =
    alert.inflow > 0 ? Math.max(0, (remaining / alert.inflow) * 100) : 0;
  const ptrPct = (alert.ptr * 100).toFixed(1);
  const dwellPart =
    alert.dwell_minutes !== null
      ? ` within ${alert.dwell_minutes} min`
      : "";

  if (alert.risk_level === "HIGH") {
    return `Flagged ${alert.risk_score.toFixed(1)}/100: Received ${formatINR(alert.inflow)}, forwarded ${ptrPct}%${dwellPart}, leaving ${formatINR(remaining)} (${retainedPct.toFixed(1)}% retained) across ${alert.rules.length} triggered rule${alert.rules.length === 1 ? "" : "s"}.`;
  }
  if (alert.risk_level === "MEDIUM") {
    return `Moderate alert (${alert.risk_score.toFixed(1)}/100): ${formatINR(alert.inflow)} inbound, ${ptrPct}% forwarded${dwellPart}, with ${formatINR(remaining)} remaining for review.`;
  }
  return `Low risk (${alert.risk_score.toFixed(1)}/100): Normal retention profile with ${formatINR(remaining)} held from ${formatINR(alert.inflow)} inflow.`;
}
