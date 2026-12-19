import type { GraphResponse } from "../../api/types";

export const emptyFilters = { minimum: "", maximum: "", start: "", end: "", hops: "" };
export type TrailFilters = typeof emptyFilters;

export function filterError(f: TrailFilters) {
  if ([f.minimum, f.maximum, f.hops].some(v => v && (!Number.isSafeInteger(+v) || +v < 0)))
    return "Use whole, non-negative numbers.";
  if (f.hops && +f.hops < 1) return "Choose at least one hop.";
  if (f.maximum && +f.minimum > +f.maximum) return "Minimum exceeds maximum.";
  if (f.start && f.end && f.start > f.end) return "Start date is after end date.";
  return "";
}

export function filterTrail(source: GraphResponse, f: TrailFilters): GraphResponse {
  if (!Object.values(f).some(Boolean)) return source;
  const cap = f.hops ? Number(f.hops) : Infinity;
  // Match inclusive statement dates without converting them to the browser time zone.
  let edges = filterError(f) ? [] : source.edges.filter(({ data: e }) => {
    const day = e.timestamp.slice(0, 10);
    return e.amount >= Number(f.minimum) && (!f.maximum || e.amount <= +f.maximum)
      && (!f.start || day >= f.start) && (!f.end || day <= f.end);
  });
  if (f.hops) {
    const outgoing = new Map<string, string[]>();
    for (const { data: e } of edges) {
      if (!outgoing.has(e.source)) outgoing.set(e.source, []);
      outgoing.get(e.source)!.push(e.target);
    }
    const queue = source.nodes.filter(n => n.data.type === "victim").map(n => n.data.id);
    const depth = new Map(queue.map(id => [id, 0]));
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i];
      const next = depth.get(id)! + 1;
      if (next > cap) continue;
      for (const target of outgoing.get(id) ?? []) {
        if (depth.has(target)) continue;
        depth.set(target, next);
        queue.push(target);
      }
    }
    edges = edges.filter(({ data }) => (depth.get(data.source) ?? Infinity) < cap);
  }
  const ids = new Set<string>();
  const pairs = new Set<string>();
  for (const { data: e } of edges) {
    ids.add(e.source);
    ids.add(e.target);
    pairs.add(JSON.stringify([e.source, e.target]));
  }
  return {
    ...source, edges, nodes: source.nodes.filter(n => ids.has(n.data.id)),
    victim_offramp_paths: source.victim_offramp_paths.filter(path =>
      path.length > 1 && path.length - 1 <= cap &&
      path.every((id, i) => !i || pairs.has(JSON.stringify([path[i - 1], id])))),
  };
}
