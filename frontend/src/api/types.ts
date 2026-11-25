export type Role = "viewer" | "investigator" | "supervisor";

export interface HealthResponse {
  status: string;
  version: string;
}

export interface CaseLoadResponse {
  case_id: string;
  num_transactions: number;
  num_accounts: number;
}

export interface ShapReason {
  feature: string;
  value: number;
  shap_value: number;
  contribution_pct: number;
}

export interface LegalCitation {
  rank: number;
  document: string;
  section: string;
  chunk_id: string;
  score: number;
  text: string;
}

export interface RuleFlag {
  name: string;
  reason: string;
}

export interface AlertItem {
  account_id: string;
  risk_score: number;
  rules: RuleFlag[];
  role: string;
  inflow: number;
  outflow: number;
  ptr: number;
  dwell_minutes: number | null;
  risk_level: "HIGH" | "MEDIUM" | "LOW" | string;
  alert_text: string;
  shap_reasons: ShapReason[];
}

export interface AlertsResponse {
  case_id: string;
  alerts: AlertItem[];
}

export interface CryptoOfframpMatch {
  account_id: string;
  matched: boolean;
  exchange_name?: string | null;
  wallet_address?: string | null;
  asset?: string | null;
  category?: string | null;
  risk_level?: string | null;
  notes?: string | null;
}

export interface GraphNodeData {
  id: string;
  type: string;
  risk_score: number;
  inflow: number;
  outflow: number;
  balance?: number;
  ptr?: number;
  dwell_minutes?: number | null;
  is_top_collector?: boolean;
  pagerank?: number;
  betweenness?: number;
  crypto_offramp?: CryptoOfframpMatch | null;
}

export interface GraphEdgeData {
  id: string;
  source: string;
  target: string;
  amount: number;
  timestamp: string;
  channel?: string;
}

export interface CytoscapeNode {
  data: GraphNodeData;
}

export interface CytoscapeEdge {
  data: GraphEdgeData;
}

export interface GraphResponse {
  case_id: string;
  nodes: CytoscapeNode[];
  edges: CytoscapeEdge[];
  top_collector: string;
  victim_offramp_paths: string[][];
}

export interface AccountDetailResponse {
  case_id: string;
  account_id: string;
  role: string;
  balance: number;
  inflow: number;
  outflow: number;
  ptr: number;
  retention: number;
  dwell_minutes: number | null;
  speed: number;
  unrelated_senders: number;
  fan_in: number;
  risk_score: number;
  risk_level: string;
  rules: RuleFlag[];
  shap_reasons: ShapReason[];
  legal_citations: LegalCitation[];
  crypto_match: CryptoOfframpMatch | null;
}

export interface ReplayStep {
  step: number;
  txn_id: string;
  from_account: string;
  to_account: string;
  amount: number;
  timestamp: string;
  channel: string;
  cumulative_balances: Record<string, number>;
  active_accounts: string[];
}

export interface ReplayResponse {
  case_id: string;
  total_steps: number;
  steps: ReplayStep[];
}

export interface FreezeItem {
  account_id: string;
  balance: number;
  risk: number;
  priority: number;
}

export interface FreezeListResponse {
  case_id: string;
  total_recoverable: number;
  recovery_share: number;
  freeze_list: FreezeItem[];
  approved_accounts: string[];
}

export interface WhatIfResponse {
  case_id: string;
  delay_hours: number;
  delay_minutes: number;
  freeze_accounts: string[];
  immediate_recoverable: number;
  delayed_recoverable: number;
  leakage: number;
  leakage_pct: number;
}

export interface FreezeApprovalRequest {
  case_id: string;
  account_id: string;
  investigator: string;
}

export interface FreezeApprovalResponse {
  case_id: string;
  account_id: string;
  investigator: string;
  approved_at: string;
}

export interface AuditVerifyResponse {
  valid: boolean;
  tampered_index: number | null;
  total_records: number;
  latest_hash: string | null;
}

// ── Screens 6–10 ─────────────────────────────────────────────────────

export interface AgentPipelineItem {
  order: number;
  name: string;
  role: string;
  status: "COMPLETED" | "AWAITING_APPROVAL" | "BLOCKED_AT_GATE" | string;
  summary: string;
  output_data: Record<string, unknown>;
}

export interface AgentStepLog {
  agent: string;
  role: string;
  action: string;
  status: string;
  timestamp: string;
  details: Record<string, unknown>;
}

export interface AgentsTraceResponse {
  case_id: string;
  case_status: string;
  approval_granted: boolean;
  approved_by: string | null;
  approval_timestamp: string | null;
  approved_accounts: string[];
  agents: AgentPipelineItem[];
  step_logs: AgentStepLog[];
  legal_notices: string[];
  final_report: Record<string, unknown> | null;
}

export interface AuditBlockItem {
  index: number;
  prev_hash: string;
  data_digest: string;
  timestamp: string;
  block_hash: string;
  payload: Record<string, unknown>;
}

export interface MerkleLeafItem {
  index: number;
  item_id: string;
  data_hash: string;
}

export interface EvidenceAuditResponse {
  case_id: string;
  chain_valid: boolean;
  tampered_index: number | null;
  total_blocks: number;
  blocks: AuditBlockItem[];
  merkle_root: string;
  merkle_leaf_count: number;
  merkle_leaves: MerkleLeafItem[];
  qr_data: string;
  bundle_valid: boolean;
  tamper_check_summary: string;
}

export interface CryptoWatchlistItem {
  account_id: string;
  matched: boolean;
  in_case: boolean;
  inflow_amount: number;
  exchange_name?: string | null;
  wallet_address?: string | null;
  asset?: string | null;
  category?: string | null;
  risk_level?: string | null;
  notes?: string | null;
  str_snippet?: string | null;
}

export interface CryptoWatchlistResponse {
  case_id: string;
  is_synthetic: boolean;
  matched_count: number;
  matches: CryptoWatchlistItem[];
}

export interface CopilotQueryResponse {
  case_id: string;
  query: string;
  accepted: boolean;
  intent: string;
  description: string;
  parameters: Record<string, unknown>;
  rejection_reason: string | null;
  data: unknown;
  highlight_nodes: string[];
  error: string | null;
}

export interface LegalRagResponse {
  case_id: string;
  account_id: string | null;
  query_used: string;
  total_chunks_indexed: number;
  citations: LegalCitation[];
}
