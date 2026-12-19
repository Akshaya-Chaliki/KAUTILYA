import { expect, it } from "vitest";
import type { GraphResponse } from "../api/types";
import { emptyFilters, filterTrail, filterError } from "../components/graph/trailFilters";

const graph: GraphResponse = {
  case_id: "test", top_collector: "A", victim_offramp_paths: [["V", "A", "B", "X"]],
  nodes: ["V","A","B","X"].map((id,i) => ({ data: { id, type: i === 0 ? "victim" : i === 3 ? "offramp" : "mule",
    risk_score: 50, inflow: 200, outflow: 100 } })),
  edges: ["VA","AB","BA","BX","VA"].map(([source,target],i) => ({ data: {
    id: String(i), source, target, amount: 100 - i * 10, timestamp: "2026-12-0" + (1+i) + "T01:00:00+05:30",
  } })),
};

it("keeps parallel transfers and stops at the shortest source distance even with cycles", () => {
  const view = filterTrail(graph, {...emptyFilters, hops: "2"});
  expect(view.edges.map(e => e.data.id)).toEqual(["0","1","4"]);
  expect(view.victim_offramp_paths).toHaveLength(0);
  expect(filterTrail(graph, {...emptyFilters, hops: "3"}).victim_offramp_paths).toHaveLength(1);
});

it("uses inclusive statement dates and whole-rupee ranges before tracing hops", () => {
  const f = {...emptyFilters, minimum:"70", maximum:"90", start:"2026-12-02", end:"2026-12-04"};
  expect(filterTrail(graph, f).edges.map(e => e.data.id)).toEqual(["1","2","3"]);
  expect(filterTrail(graph, {...f, hops:"4"}).nodes).toEqual([]);
  expect(filterTrail(graph, emptyFilters)).toBe(graph);
  expect(graph.edges).toHaveLength(5);
});

it("rejects inverted bounds, fractional hops and impossible dates", () => {
  for (const fields of [{minimum:"20", maximum:"10"}, {hops:"1.5"}, {hops:"0"},
    {start:"2026-12-02", end:"2026-12-01"}]) {
    expect(filterError({...emptyFilters, ...fields})).toBeTruthy();
  }
});
