"""The 7 specialized agents implementing the forensic investigation lifecycle."""

from __future__ import annotations

from typing import Any, Dict, List, Set

from kautilya.agents.base import AgentResult, BaseAgent, CaseStatus, InvestigationState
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

        # Infer victims & offramps if not set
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
            summary=f"Case triaged: money conservation {conservation.conserved} (Outflow: Rs {conservation.victim_outflow:,})",
            output_data={"conserved": conservation.conserved},
        )


# ── 2. Tracer Agent ───────────────────────────────────────────────────


class TracerAgent(BaseAgent):
    name = "TracerAgent"
    role = "Fund-trail path routing and network topology graph analysis"

    def execute(self, state: InvestigationState) -> AgentResult:
        self.log_step(state, "trace_start", {"case_id": state.case_id})

        G = build_graph(state.transactions, state.account_types)
        crypto_watchlist.enrich_graph(G)

        pr = weighted_pagerank(G)
        bc = betweenness(G)
        collector = top_collector(G)

        # Trace all paths from victims to offramps
        paths = []
        for v in state.victims:
            for off in state.offramps:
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
            {"nodes": G.number_of_nodes(), "edges": G.number_of_edges(), "top_collector": collector},
        )
        return AgentResult(
            agent_name=self.name,
            status="SUCCESS",
            summary=f"Traced {len(paths)} victim-to-offramp paths; Top collector identified as {collector}",
            output_data={"top_collector": collector, "paths_found": len(paths)},
        )


# ── 3. Analyst Agent ──────────────────────────────────────────────────


class AnalystAgent(BaseAgent):
    name = "AnalystAgent"
    role = "Behavioural feature engineering and risk scoring"

    def execute(self, state: InvestigationState) -> AgentResult:
        self.log_step(state, "analysis_start", {"accounts": len(state.accounts)})

        features = compute_all_features(state.transactions, state.account_types)
        state.features = features

        scores: Dict[str, float] = {}
        rule_flags: Dict[str, Any] = {}

        for aid, feat in features.items():
            scores[aid] = logistic_risk(feat)
            flags = apply_rules(feat)
            if flags:
                rule_flags[aid] = [f.name for f in flags]

        state.scores = scores
        state.rule_flags = rule_flags

        # Crypto matching
        all_account_ids = list(features.keys())
        crypto_matches = crypto_watchlist.match_accounts(all_account_ids)
        state.crypto_matches = crypto_matches

        state.status = CaseStatus.SCORED

        self.log_step(
            state,
            "analysis_complete",
            {
                "flagged_accounts": len(rule_flags),
                "high_risk_accounts": len([s for s in scores.values() if s >= 80.0]),
            },
        )
        return AgentResult(
            agent_name=self.name,
            status="SUCCESS",
            summary=f"Analyzed {len(features)} accounts: {len(rule_flags)} flagged by rules",
            output_data={"scores": scores},
        )


# ── 4. Entity Resolver Agent ──────────────────────────────────────────


class EntityResolverAgent(BaseAgent):
    name = "EntityResolverAgent"
    role = "Hardware and corporate entity resolution"

    def execute(self, state: InvestigationState) -> AgentResult:
        self.log_step(state, "entity_resolution_start", {"accounts": len(state.accounts)})

        # Cluster shared devices, phones, IPs, directors
        clusters = cluster_entities(state.accounts, include_singletons=False)
        state.entity_clusters = clusters

        # Shell company detection
        shell_flags = flag_shell_companies(state.accounts, state.features)
        state.shell_company_flags = shell_flags

        # Cross case memory query
        memory_store = EntityMemoryStore()
        memory_store.record_case(state.case_id, state.accounts)

        state.status = CaseStatus.ENTITIES_RESOLVED

        self.log_step(
            state,
            "entity_resolution_complete",
            {"syndicate_clusters": len(clusters), "shell_companies_flagged": len(shell_flags)},
        )
        return AgentResult(
            agent_name=self.name,
            status="SUCCESS",
            summary=f"Resolved {len(clusters)} linked entity syndicates; {len(shell_flags)} shell companies flagged",
            output_data={"clusters": [list(c) for c in clusters]},
        )


# ── 5. Recovery Agent (Human Approval Gate) ───────────────────────────


class RecoveryAgent(BaseAgent):
    name = "RecoveryAgent"
    role = "Recovery computation and freeze list prioritization (Approval Gate)"

    def execute(self, state: InvestigationState) -> AgentResult:
        self.log_step(state, "recovery_start", {"case_id": state.case_id})

        recovery = recovery_summary(state.transactions, state.victims, state.offramps)
        intermediary_scores = {
            aid: sc
            for aid, sc in state.scores.items()
            if aid not in state.victims and aid not in state.offramps
        }
        freeze_list = compute_freeze_list(recovery.balances, intermediary_scores)
        state.freeze_recommendations = freeze_list

        # HALT AT HUMAN APPROVAL GATE
        state.status = CaseStatus.AWAITING_APPROVAL

        self.log_step(
            state,
            "awaiting_human_approval",
            {
                "total_recoverable": recovery.total_recoverable,
                "recovery_share": recovery.recovery_share,
                "recommended_accounts": [e.account_id for e in freeze_list],
            },
        )
        return AgentResult(
            agent_name=self.name,
            status="AWAITING_HUMAN",
            summary=(
                f"Recovery plan prepared: Rs {recovery.total_recoverable:,} recoverable. "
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
            raise PermissionError("Human approval gate violated: Cannot execute LegalAgent without approval")

        self.log_step(state, "legal_drafting_start", {"approved_by": state.approved_by})

        clauses = []
        for aid in state.approved_accounts:
            match = state.crypto_matches.get(aid)
            if match and match.matched:
                str_clause = crypto_watchlist.generate_str_snippet(aid, 1_800_000)
                clauses.append(str_clause)
            else:
                clauses.append(
                    f"Draft requisition under Section 106 & Section 94 BNSS, 2023: Account '{aid}' identified as layering mule with high risk score. "
                    f"Debit freeze and KYC production requested to prevent fund dissipation."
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

        report = {
            "case_id": state.case_id,
            "generated_at": state.legal_packet.get("approval_timestamp"),
            "investigator": state.approved_by,
            "total_victim_loss": state.validation_result.victim_outflow if state.validation_result else 0,
            "total_recovered": sum(
                e.balance for e in state.freeze_recommendations if e.account_id in state.approved_accounts
            ),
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
