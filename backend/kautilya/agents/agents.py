"""The 7 specialized agents implementing the forensic investigation lifecycle."""

from __future__ import annotations

from typing import Any, Dict, Optional

from kautilya import config as app_config
from kautilya.agents.base import AgentResult, BaseAgent, CaseStatus, InvestigationState
from kautilya.config import classify_risk, get_risk_policy, round_risk_score
from kautilya.crypto.matcher import crypto_watchlist
from kautilya.entities.resolution import cluster_entities
from kautilya.entities.shell_company import flag_shell_companies
from kautilya.entities.store import EntityMemoryStore
from kautilya.features.behaviour import compute_all_features
from kautilya.graph.analysis import betweenness, top_collector, trace_paths, weighted_pagerank
from kautilya.graph.builder import build_graph
from kautilya.ingestion.validator import money_conservation, reject_non_positive, remove_duplicates
from kautilya.recovery.balances import recovery_summary
from kautilya.recovery.freeze_list import compute_freeze_list
from kautilya.scoring.logistic_core import logistic_risk
from kautilya.scoring.rules import apply_rules


# ── 1. Triage Agent ───────────────────────────────────────────────────


class TriageAgent(BaseAgent):
    name = "TriageAgent"
    role = "Data validation and conservation verification"

    def execute(self, state: InvestigationState) -> AgentResult:
        self.log_step(state, "triage_start", {"txns_count": len(state.transactions)})

        clean_txns = remove_duplicates(state.transactions)
        clean_txns = reject_non_positive(clean_txns)
        state.transactions = clean_txns

        if not state.victims:
            state.victims = {a for a, t in state.account_types.items() if t == "victim"}
        if not state.offramps:
            state.offramps = {a for a, t in state.account_types.items() if t == "offramp"}

        conservation = money_conservation(clean_txns, state.victims, state.offramps)
        state.validation_result = conservation
        state.status = CaseStatus.TRIAGED

        self.log_step(
            state,
            "triage_complete",
            {
                "conserved": conservation.conserved,
                "victim_outflow": conservation.victim_outflow,
                "offramp_inflow": conservation.offramp_inflow,
                "held_balances": conservation.intermediary_balances,
            },
        )
        return AgentResult(
            agent_name=self.name,
            status="SUCCESS",
            summary=(
                f"Case triaged: money conservation {conservation.conserved} "
                f"(Outflow: Rs {conservation.victim_outflow:,})"
            ),
            output_data={"conserved": conservation.conserved},
        )


# ── 2. Tracer Agent ───────────────────────────────────────────────────


class TracerAgent(BaseAgent):
    name = "TracerAgent"
    role = "Fund-trail path routing and network topology graph analysis"

    def execute(self, state: InvestigationState) -> AgentResult:
        self.log_step(state, "trace_start", {"case_id": state.case_id})

        if state.precomputed:
            paths = state.precomputed["paths"]
            state.graph_data = {**state.precomputed["graph"], "victim_offramp_paths": paths}
            collector = state.graph_data["top_collector"]
        else:
            G = build_graph(state.transactions, state.account_types)
            crypto_watchlist.enrich_graph(G)

            pr = weighted_pagerank(G)
            bc = betweenness(G)
            collector = top_collector(G)

            paths = []
            for v in sorted(state.victims):
                for off in sorted(state.offramps):
                    if v in G and off in G:
                        found = trace_paths(G, v, off)
                        paths.extend(found)

            state.graph_data = {
                "num_nodes": G.number_of_nodes(),
                "num_edges": G.number_of_edges(),
                "top_collector": collector,
                "pagerank": pr,
                "betweenness": bc,
                "victim_offramp_paths": paths,
            }
        state.status = CaseStatus.TRACED

        self.log_step(
            state,
            "trace_complete",
            {
                "nodes": state.graph_data["num_nodes"],
                "edges": state.graph_data["num_edges"],
                "top_collector": collector,
            },
        )
        return AgentResult(
            agent_name=self.name,
            status="SUCCESS",
            summary=(
                f"Traced {len(paths)} victim-to-offramp paths; "
                f"Top collector identified as {collector}"
            ),
            output_data={"top_collector": collector, "paths_found": len(paths)},
        )


# ── 3. Analyst Agent ──────────────────────────────────────────────────


class AnalystAgent(BaseAgent):
    name = "AnalystAgent"
    role = "Behavioural feature engineering and risk scoring"

    def execute(self, state: InvestigationState) -> AgentResult:
        self.log_step(state, "analysis_start", {"accounts": len(state.accounts)})

        features = state.precomputed.get("features") or compute_all_features(state.transactions, state.account_types)
        state.features = features

        scores: Dict[str, float] = {}
        rule_flags: Dict[str, Any] = {}

        for aid, feat in features.items():
            scores[aid] = logistic_risk(feat)
            flags = apply_rules(feat)
            if flags:
                rule_flags[aid] = [f.name for f in flags]

        policy = get_risk_policy(
            flag_threshold=app_config.FLAG_THRESHOLD,
            medium_threshold=app_config.MEDIUM_RISK_THRESHOLD,
        )
        risk_levels = {
            aid: classify_risk(
                round_risk_score(score),
                flag_threshold=app_config.FLAG_THRESHOLD,
                medium_threshold=app_config.MEDIUM_RISK_THRESHOLD,
            )
            for aid, score in scores.items()
        }
        high_risk_count = sum(1 for level in risk_levels.values() if level == "HIGH")

        state.scores = scores
        state.rule_flags = rule_flags
        if hasattr(state, "risk_levels"):
            state.risk_levels = risk_levels

        all_account_ids = list(features.keys())
        crypto_matches = crypto_watchlist.match_accounts(all_account_ids)
        state.crypto_matches = crypto_matches

        state.status = CaseStatus.SCORED

        self.log_step(
            state,
            "analysis_complete",
            {
                "flagged_accounts": len(rule_flags),
                "high_risk_accounts": high_risk_count,
                "risk_policy_version": policy["version"],
                "flag_threshold": policy["flag_threshold"],
                "risk_levels": risk_levels,
            },
        )
        return AgentResult(
            agent_name=self.name,
            status="SUCCESS",
            summary=(
                f"Analyzed {len(features)} accounts: {len(rule_flags)} flagged by rules; "
                f"{high_risk_count} classified HIGH (>= {policy['flag_threshold']:g})"
            ),
            output_data={
                "scores": scores,
                "risk_levels": risk_levels,
                "high_risk_accounts": high_risk_count,
                "risk_policy_version": policy["version"],
                "flag_threshold": policy["flag_threshold"],
            },
        )


# ── 4. Entity Resolver Agent ──────────────────────────────────────────


class EntityResolverAgent(BaseAgent):
    name = "EntityResolverAgent"
    role = "Hardware and corporate entity resolution"

    def __init__(self, memory_store: Optional[EntityMemoryStore] = None) -> None:
        self._memory_store = memory_store

    def execute(self, state: InvestigationState) -> AgentResult:
        self.log_step(state, "entity_resolution_start", {"accounts": len(state.accounts)})

        clusters = cluster_entities(state.accounts, include_singletons=False)
        state.entity_clusters = clusters

        from datetime import datetime
        first = min((datetime.fromisoformat(t.timestamp).date() for t in state.transactions), default=None)
        shell_flags = flag_shell_companies(state.accounts, state.features,
                                           reference_date=first.isoformat() if first else None)
        state.shell_company_flags = shell_flags

        # Ephemeral per-case store unless a persistent, authorized store is injected.
        is_persistent = self._memory_store is not None
        memory_store = self._memory_store if self._memory_store is not None else EntityMemoryStore()
        memory_store.record_case(state.case_id, state.accounts)

        state.status = CaseStatus.ENTITIES_RESOLVED

        self.log_step(
            state,
            "entity_resolution_complete",
            {
                "syndicate_clusters": len(clusters),
                "shell_companies_flagged": len(shell_flags),
                "cross_case_memory_persistent": is_persistent,
            },
        )
        return AgentResult(
            agent_name=self.name,
            status="SUCCESS",
            summary=(
                f"Resolved {len(clusters)} linked entity syndicates; "
                f"{len(shell_flags)} shell companies flagged"
            ),
            output_data={
                "clusters": [list(c) for c in clusters],
                "cross_case_memory_persistent": is_persistent,
            },
        )


# ── 5. Recovery Agent (Human Approval Gate) ───────────────────────────


class RecoveryAgent(BaseAgent):
    name = "RecoveryAgent"
    role = "Recovery computation and freeze list prioritization (Approval Gate)"

    def execute(self, state: InvestigationState) -> AgentResult:
        self.log_step(state, "recovery_start", {"case_id": state.case_id})

        recovery = state.precomputed.get("recovery") or recovery_summary(state.transactions, state.victims, state.offramps)
        intermediary_scores = {
            aid: sc
            for aid, sc in state.scores.items()
            if aid not in state.victims and aid not in state.offramps
        }
        freeze_list = compute_freeze_list(recovery.attributed_balances, intermediary_scores)
        state.freeze_recommendations = freeze_list

        state.status = CaseStatus.AWAITING_APPROVAL

        self.log_step(
            state,
            "awaiting_human_approval",
            {
                "estimated_remaining": recovery.total_recoverable,
                "total_recoverable": recovery.total_recoverable,
                "recovery_share": recovery.recovery_share,
                "recommended_accounts": [e.account_id for e in freeze_list],
            },
        )
        return AgentResult(
            agent_name=self.name,
            status="AWAITING_HUMAN",
            summary=(
                f"Recovery plan prepared (ledger estimate): Rs {recovery.total_recoverable:,} recoverable. "
                f"Awaiting human investigator approval for {len(freeze_list)} accounts."
            ),
            output_data={"freeze_recommendations": [e.account_id for e in freeze_list]},
        )


# ── 6. Legal Agent ───────────────────────────────────────────────────


class LegalAgent(BaseAgent):
    name = "LegalAgent"
    role = "BNSS 2023 (§106 & §94) freeze requisitions and FIU STR legal drafting"

    def execute(self, state: InvestigationState) -> AgentResult:
        if not state.approval_granted:
            raise PermissionError(
                "Human approval gate violated: Cannot execute LegalAgent without approval"
            )

        self.log_step(state, "legal_drafting_start", {"approved_by": state.approved_by})

        clauses = []
        for aid in state.approved_accounts:
            match = state.crypto_matches.get(aid)
            if match and match.matched:
                feat = state.features.get(aid) if state.features else None
                inflow_amt = int(feat.inflow) if feat is not None else 0
                str_clause = crypto_watchlist.generate_str_snippet(aid, inflow_amt)
                if str_clause:
                    clauses.append(str_clause)
            else:
                clauses.append(
                    f"Draft requisition under Section 106 & Section 94 BNSS, 2023 "
                    f"(verify with a legal source): Account '{aid}' flagged for elevated "
                    f"behavioral risk (suspected layering account). Debit freeze and KYC "
                    f"production requested to prevent fund dissipation."
                )

        state.legal_packet = {
            "case_id": state.case_id,
            "approved_by": state.approved_by,
            "approval_timestamp": state.approval_timestamp,
            "statutory_notices": clauses,
        }
        state.status = CaseStatus.LEGAL_DRAFTED

        self.log_step(state, "legal_drafting_complete", {"clauses_generated": len(clauses)})
        return AgentResult(
            agent_name=self.name,
            status="SUCCESS",
            summary=f"Generated {len(clauses)} draft freeze requisitions under BNSS 2023 (§106 & §94)",
            output_data={"notices_count": len(clauses)},
        )


# ── 7. Report Agent ──────────────────────────────────────────────────


class ReportAgent(BaseAgent):
    name = "ReportAgent"
    role = "Forensic case dossier compilation and cryptographic sealing"

    def execute(self, state: InvestigationState) -> AgentResult:
        if not state.approval_granted:
            raise PermissionError("Cannot finalize report before human approval")

        self.log_step(state, "report_compilation_start", {"case_id": state.case_id})

        # Note: the API Maker-Checker workflow keeps total_recovered at 0 until bank
        # acknowledgment is recorded; ReportAgent preserves total_recovered here for
        # direct Supervisor.run_full() callers alongside total_approved_estimate.
        estimated_approved = sum(
            e.balance
            for e in state.freeze_recommendations
            if e.account_id in state.approved_accounts
        )
        report = {
            "case_id": state.case_id,
            "generated_at": state.legal_packet.get("approval_timestamp"),
            "investigator": state.approved_by,
            "total_victim_loss": state.validation_result.victim_outflow
            if state.validation_result
            else 0,
            "total_approved_estimate": estimated_approved,
            "total_recovered": estimated_approved,
            "top_collector": state.graph_data.get("top_collector"),
            "approved_freezes": state.approved_accounts,
            "crypto_offramps": [
                aid for aid, m in state.crypto_matches.items() if getattr(m, "matched", False)
            ],
            "audit_trail_events": len(state.agent_trace),
        }
        state.final_report = report
        state.status = CaseStatus.CLOSED

        self.log_step(state, "case_closed", {"report_summary": report})
        return AgentResult(
            agent_name=self.name,
            status="SUCCESS",
            summary="Forensic case dossier compiled, sealed with cryptographic audit hash chain.",
            output_data=report,
        )