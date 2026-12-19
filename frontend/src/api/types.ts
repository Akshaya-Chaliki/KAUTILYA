export type Role = "viewer" | "investigator" | "supervisor" | "admin";

export interface HealthResponse {
  offline?: boolean;
  status: string;
  version: string;
}

export interface RiskBand {
  level: "HIGH" | "MEDIUM" | "LOW" | string;
  label: string;
  min_score: number;
  max_score: number;
  inclusive_min?: boolean;
  inclusive_max?: boolean;
  flagged?: boolean;
  description?: string;
}

export interface RiskPolicyResponse {
  version: string;
  scale_min: number;
  scale_max: number;
  flag_threshold: number;
  high_threshold: number;
  medium_threshold: number;
  is_calibrated_probability: boolean;
  description?: string;
  bands: RiskBand[];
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
  method?: string;
  output_space?: string;
  model_version?: string;
}

export interface LegalCitation {
  rank: number;
  document: string;
  section: string;
  chunk_id: string;
  score: number;
  text: string;
  summary?: string;
  act?: string;
  section_number?: string;
  heading?: string;
  source_file?: string;
  source_url?: string;
  publication_date?: string;
  locator?: string;
  amended_up_to?: string;
  sha256?: string;
  original_document_sha256?: string;
  extraction_version?: string;
  content_type?:
  | "verbatim_extract"
  | "reference_summary"
  | "unverified_text"
  | string;
  is_verbatim?: boolean;
  reviewer_status?:
  | "verified_verbatim"
  | "verified_index"
  | "unverified"
  | string;
  verified_for_drafting?: boolean;
  verification_warning?: string;
  matched_terms?: string[];
}

export interface RuleFlag {
  name: string;
  reason: string;
}

type ScoreParts = Record<"rules" | "xgboost" | "isolation", number>;

export interface ScoringInfo {
  scoring_mode?: "hybrid" | "logistic" | "degraded";
  score_breakdown?: {
    components: ScoreParts;
    weights: ScoreParts;
    version: string;
    base_margin: number;
  } | null;
}

export interface AlertItem extends ScoringInfo {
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
  risk_policy?: RiskPolicyResponse;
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
  risk_level?: "HIGH" | "MEDIUM" | "LOW" | string;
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
  risk_policy?: RiskPolicyResponse;
}

export interface AccountDetailResponse extends ScoringInfo {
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
  risk_policy?: RiskPolicyResponse;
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
  risk_level?: "HIGH" | "MEDIUM" | "LOW" | string;
}

export interface HoldDeadlineItem {
  account_id: string;
  start_date: string;
  base_expiry_date: string;
  expiry_date: string;
  sho_notice_due_date: string;
  as_of_date: string;
  days_remaining: number;
  days_to_notice: number;
  extension_days: number;
  covered_by_legal_direction: boolean;
  legal_direction_ref: string | null;
  status:
  | "active"
  | "notice due"
  | "expired"
  | "extended"
  | "covered by legal direction"
  | string;
}

export interface FreezeListResponse {
  case_id: string;
  total_recoverable: number;
  recovery_share: number;
  freeze_list: FreezeItem[];
  approved_accounts: string[];
  holds?: HoldDeadlineItem[];
  risk_policy?: RiskPolicyResponse;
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
  status:
  | "COMPLETED"
  | "AWAITING_APPROVAL"
  | "AWAITING_BANK"
  | "BLOCKED_AT_GATE"
  | string;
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

export interface IndexedActInfo {
  document: string;
  act: string;
  chunk_count: number;
  reviewer_status?: string;
  content_type?: string;
  is_verbatim?: boolean;
  source_url?: string;
}

export interface DossierCitationItem {
  chunk_id: string;
  document: string;
  act: string;
  section_number: string;
  heading: string;
  section: string;
  source_file: string;
  amended_up_to: string;
  sha256: string;
  source_url?: string;
  publication_date?: string;
  locator?: string;
  content_type?: string;
  is_verbatim?: boolean;
  reviewer_status?: string;
  account_id: string | null;
  query_used: string;
  added_by: string;
  added_at: string;
  audit_block_index: number;
  audit_block_hash: string;
}

export interface LegalRagResponse {
  case_id: string;
  account_id: string | null;
  query_used: string;
  total_chunks_indexed: number;
  citations: LegalCitation[];
  indexed_acts?: IndexedActInfo[];
  saved_citations?: DossierCitationItem[];
}

// ── Custom Ingestion, Presets & Synthetic Generator ───────────────────

export interface IngestionErrorOut {
  file: string;
  line_number: number;
  raw_line: string;
  reason: string;
}

export interface ExtractedTransactionOut {
  from_account: string;
  to_account: string;
  amount: number;
  timestamp: string;
  channel: string;
  confidence: number;
  flagged_for_human?: boolean;
  unclear_fields?: string[];
}

export interface ExtractedComplaintOut {
  complaint_id: string;
  victim_accounts: string[];
  suspect_accounts: string[];
  phone_numbers: string[];
  amounts: number[];
  channels: string[];
  flagged_for_human: boolean;
  ambiguity_reasons: string[];
  extracted_transactions: ExtractedTransactionOut[];
}

export interface CasePresetSummary {
  preset_id: string;
  title: string;
  description: string;
  typology: string;
  source_kind: string;
  num_accounts: number;
  num_transactions: number;
  total_volume: number;
  recoverable_amount: number;
  share_pct: number;
  top_collector: string | null;
  has_complaint: boolean;
  has_pdf: boolean;
}

export interface PresetsListResponse {
  presets: CasePresetSummary[];
}

export interface ConservationCheckOut {
  victim_outflow: number;
  offramp_inflow: number;
  intermediary_balances: number;
  discrepancy: number;
  conserved: boolean;
}

export interface CustomUploadResponse {
  case_id: string;
  case_name: string;
  source_summary: string;
  num_transactions: number;
  num_accounts: number;
  recoverable_amount: number;
  share_pct: number;
  top_collector: string | null;
  account_types_inferred: boolean;
  parse_errors: IngestionErrorOut[];
  extracted_complaint: ExtractedComplaintOut | null;
  duplicates_removed?: number;
  duplicate_txn_ids?: string[];
  unrecognized_accounts?: string[];
  invalid_account_types?: string[];
  conservation_check?: ConservationCheckOut | null;
}

export interface PresetFilesResponse {
  preset_id: string;
  title: string;
  typology: string;
  accounts_csv: string;
  transactions_csv: string;
  complaint_text: string | null;
  statement_pdf_base64: string | null;
  loaded_case: CustomUploadResponse | null;
}

export interface CustomUploadRequest {
  case_name?: string;
  accounts_csv_text?: string;
  transactions_csv_text?: string;
  statement_pdf_base64?: string;
  complaint_text?: string;
  use_ocr?: boolean;
  auto_generate_accounts?: boolean;
}

export interface GenerateCaseRequest {
  typology: string;
  seed: number;
  noise_level?: string;
  load_immediately?: boolean;
  include_complaint?: boolean;
}

export type AttributionMethod = "traced" | "loss_pro_rata";

export interface HoldingAccountShare {
  account_id: string;
  amount: number;
}

export interface VictimAttributionItem {
  confirmed_share?: number;
  victim_id: string;
  loss: number;
  proposed_share: number;
  share_pct: number;
  loss_recovery_pct?: number;
  label: string;
  holding_accounts: HoldingAccountShare[];
  paths: string[][];
}

export interface AttributionResponse {
  confirmed_pool?: number;
  confirmed_unallocated?: number;
  case_id: string;
  method: AttributionMethod;
  total_victim_loss: number;
  total_held: number;
  unattributed_amount: number;
  masked: boolean;
  evidence_hash: string | null;
  label: string;
  warnings: string[];
  victims: VictimAttributionItem[];
}

export interface AttributionReportResponse {
  case_id: string;
  method: AttributionMethod;
  victim_id: string | null;
  generated_at: string;
  actor: string;
  evidence_hash: string;
  attribution: AttributionResponse;
}

export type ReportType =
  | "freeze_letter"
  | "refund_attribution"
  | "crypto_str"
  | "evidence_dossier";

export interface ReportMetadataResponse {
  report_number: string;
  report_type: ReportType;
  case_id: string;
  filename: string;
  generated_at_utc: string;
  generated_at_ist: string;
  prepared_by: string;
  role: string;
  masked: boolean;
  signed: boolean;
  signed_by: string | null;
  signed_at_ist: string | null;
  cert_fingerprint: string | null;
  evidence_hash: string;
  content_hash: string;
  pdf_sha256: string;
  qr_payload: string;
  qr_svg: string;
}

export interface ReportSignRequest {
  report_type: ReportType;
  actor: string;
  bank_name?: string;
  method?: AttributionMethod;
  victim_id?: string | null;
  account_id?: string;
}

export interface LoginPasswordResponse {
  pending_token: string;
  requires_enrollment: boolean;
  expires_in: number;
}

export interface EnrollmentStartResponse {
  qr_data_uri: string;
  provisioning_uri: string;
  manual_key: string;
  username: string;
  issuer: string;
}

export interface AuthSessionResponse {
  username: string;
  display_name: string;
  badge_id: string;
  role: Role;
  expires_at: string;
  csrf_token: string;
}

export interface DispatchTargetBank {
  bank_name: string;
  nodal_email: string;
  nodal_desk: string;
  account_count: number;
  approved_count: number;
  total_held: number;
  account_ids: string[];
  signed_report_number: string | null;
  signed_pdf_sha256: string | null;
  ready_to_dispatch: boolean;
}

export interface DispatchOutboxRecord {
  dispatch_id: string;
  case_id: string;
  bank_name: string;
  nodal_desk: string;
  recipient_email: string;
  from_address: string;
  subject: string;
  message_id: string;
  report_number: string;
  pdf_filename: string;
  pdf_sha256: string;
  eml_filename: string;
  eml_sha256: string;
  cert_fingerprint: string | null;
  total_held: number;
  approved_accounts: string[];
  dispatched_by: string;
  dispatched_at_utc: string;
  dispatched_at_ist: string;
  delivery_mode: "local_outbox" | "smtp" | string;
  delivery_status: string;
  note: string | null;
  evidence_hash: string;
}

export interface DispatchOutboxListResponse {
  case_id: string;
  demo_gmail?: boolean;
  gmail_eligible?: boolean;
  smtp_configured: boolean;
  smtp_host: string | null;
  smtp_port: number | null;
  from_address: string;
  masked: boolean;
  targets: DispatchTargetBank[];
  dispatches: DispatchOutboxRecord[];
}

export interface DispatchSendRequest {
  bank_name: string;
  mode: "local_outbox" | "smtp";
  recipient_email?: string;
  note?: string;
  actor?: string;
}

// ── Kautilya Nexus (Multi-State Federation) ──────────────────────────

export interface NexusPresetNode {
  preset_id: string;
  title: string;
  state_code: string;
  state_name: string;
  city: string;
  fir_ref: string;
  num_accounts: number;
  num_transactions: number;
  recoverable_amount: number;
}

export interface NexusPresetsResponse {
  nodes: NexusPresetNode[];
  default_selected: string[];
}

export interface NexusStateSummary {
  preset_id: string;
  case_id: string;
  case_name: string;
  state_code: string;
  state_name: string;
  city: string;
  fir_ref: string;
  num_accounts: number;
  num_transactions: number;
  recoverable_amount: number;
  total_volume: number;
}

export interface NexusMatchedAccount {
  preset_id: string;
  case_id: string;
  state_code: string;
  state_name: string;
  fir_ref: string;
  account_id: string;
  role: string;
  risk_score: number;
  inflow: number;
  outflow: number;
}

export interface NexusEntityMatch {
  match_id: string;
  identifier_type: "phone" | "vpa" | "sim_id" | "device_id" | string;
  token_hash: string;
  token_preview: string;
  display_value: string;
  states_involved: string[];
  accounts: NexusMatchedAccount[];
  combined_inflow: number;
  confidence: "HIGH" | "MEDIUM" | string;
}

export interface NexusGraphNode {
  id: string;
  label: string;
  case_id: string;
  preset_id: string;
  state_code: string;
  state_name: string;
  account_id: string;
  role: string;
  risk_score: number;
  inflow: number;
  outflow: number;
  is_bridge: boolean;
}

export interface NexusGraphEdge {
  id: string;
  source: string;
  target: string;
  edge_kind: "money_flow" | "cross_state_link" | string;
  amount: number;
  channel: string;
  identifier_type?: string | null;
  token_preview?: string | null;
}

export interface NexusAdvisoryStateCase {
  preset_id: string;
  case_id: string;
  case_name: string;
  state_code: string;
  state_name: string;
  city: string;
  fir_ref: string;
  num_accounts: number;
  num_transactions: number;
  total_volume: number;
  recoverable_amount: number;
  bridge_account_ids: string[];
  linked_peer_states: string[];
}

export interface NexusAdvisoryLinkSummary {
  match_id: string;
  identifier_type: string;
  token_preview: string;
  display_value: string;
  confidence: string;
  states_chain: string;
  accounts_chain: string[];
  combined_inflow: number;
}

export interface NexusJointAdvisory {
  advisory_id: string;
  generated_at_utc: string;
  generated_at_ist: string;
  prepared_by: string;
  classification: string;
  participating_states: string[];
  summary_headline: string;
  total_combined_volume?: number;
  total_linked_exposure?: number;
  total_combined_recoverable?: number;
  linked_state_cases?: NexusAdvisoryStateCase[];
  cross_state_links?: NexusAdvisoryLinkSummary[];
  key_findings: string[];
  recommended_actions: string[];
  advisory_hash: string;
  markdown_text: string;
}

export interface NexusScanResponse {
  salt_fingerprint: string;
  masked: boolean;
  states_count: number;
  shared_entities_count: number;
  bridge_accounts_count: number;
  total_linked_exposure: number;
  total_combined_recoverable: number;
  state_nodes: NexusStateSummary[];
  matches: NexusEntityMatch[];
  bridge_accounts: NexusMatchedAccount[];
  graph_nodes: NexusGraphNode[];
  graph_edges: NexusGraphEdge[];
  advisory: NexusJointAdvisory;
}

// ── Maker-Checker Freeze Approval Workflow ───────────────────────────

export type FreezeRequestStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "SIGNING_FAILED"
  | "REJECTED"
  | "RETURNED_FOR_CHANGES"
  | "LETTERS_SIGNED"
  | "DISPATCHED"
  | "HOLD_ACTIVE"
  | "EXTENDED"
  | "EXPIRED";

export interface FreezeRequestBankSigningState {
  status: "pending" | "signed" | "failed" | string;
  report_number: string | null;
  pdf_sha256: string | null;
  filename: string | null;
  updated_at: string | null;
  error: string | null;
}

export interface FreezeRequestSigningProgress {
  snapshot_hash: string;
  state: "not_started" | "in_progress" | "failed" | "completed" | string;
  attempts: number;
  last_error: string | null;
  last_attempt_at: string | null;
  last_actor: string | null;
  completed_at: string | null;
  total_banks: number;
  signed_banks: string[];
  pending_banks: string[];
  failed_bank: string | null;
  banks: Record<string, FreezeRequestBankSigningState>;
}

export interface FreezeRequestBankDispatchState {
  status: "pending" | "dispatched" | "failed" | string;
  channel: string;
  report_number: string | null;
  dispatch_id: string | null;
  updated_at: string | null;
  error: string | null;
}

export interface FreezeRequestDispatchStatus {
  snapshot_hash: string;
  state:
  | "not_started"
  | "in_progress"
  | "partial_failure"
  | "completed"
  | string;
  attempts: number;
  last_error: string | null;
  last_attempt_at: string | null;
  completed_at: string | null;
  total_banks: number;
  dispatched_banks: string[];
  pending_banks: string[];
  banks: Record<string, FreezeRequestBankDispatchState>;
}

export interface FreezeRequestTargetAccount {
  account_id: string;
  display_name: string;
  bank_name: string;
  ifsc?: string;
  held_amount: number;
  risk_score: number;
  priority: number;
}

export interface FreezeRequestChecklist {
  conservation_passed: boolean;
  evidence_verified: boolean;
  legal_basis_attached: boolean;
}

export interface FreezeRequestSignedLetter {
  bank_name: string;
  report_number: string;
  filename: string;
  pdf_sha256: string;
  cert_fingerprint: string | null;
  signed_by: string;
  signed_at_ist: string;
  account_ids: string[];
  total_held: number;
  snapshot_hash?: string;
}

export interface FreezeRequestEvent {
  id: number;
  old_status: string | null;
  new_status: string;
  actor: string;
  actor_name: string;
  role: string;
  reason: string | null;
  audit_block_hash: string;
  timestamp: string;
}

export interface FreezeRequestSnapshot {
  case_id: string;
  case_fingerprint: string;
  investigator_note: string;
  conservation: {
    conserved: boolean;
    victim_outflow: number;
    offramp_inflow: number;
    intermediary_balances: number;
  };
  graph_summary: {
    num_nodes: number;
    num_edges: number;
    top_collector: string | null;
    victim_offramp_paths: string[][];
    edges: {
      txn_id: string;
      from_account: string;
      to_account: string;
      amount: number;
      timestamp: string;
      channel: string;
    }[];
  };
  balances: {
    total_recoverable: number;
    recovery_share: number;
    targeted_total: number;
    by_account: Record<string, number>;
  };
  bank_groups: {
    bank_name: string;
    account_ids: string[];
    total_held: number;
  }[];
  account_reasons: {
    account_id: string;
    display_name: string;
    bank_name: string;
    role: string;
    held_amount: number;
    risk_score: number;
    rules: { name: string; reason: string }[];
    shap_reasons: ShapReason[];
  }[];
  what_if_curve: {
    delay_hours: number;
    recoverable: number;
    leakage: number;
    leakage_pct: number;
  }[];
  evidence: {
    merkle_root: string;
    merkle_valid: boolean;
    audit_chain_valid: boolean;
    latest_audit_hash: string;
  };
  legal_references: {
    chunk_id?: string | null;
    act?: string | null;
    section_number?: string | null;
    heading?: string | null;
    source_file?: string | null;
    sha256?: string | null;
  }[];
  statutory_hold_note: string;
}

export interface VerificationCheckItem {
  name: string;
  passed: boolean;
  detail: string;
}

export interface FreezeRequestItem {
  id: string;
  case_id: string;
  created_by: string;
  created_by_name: string;
  created_by_role: string;
  status: FreezeRequestStatus;
  target_accounts: FreezeRequestTargetAccount[];
  total_held_amount: number;
  investigator_note: string;
  checklist: FreezeRequestChecklist;
  snapshot: FreezeRequestSnapshot | null;
  snapshot_hash: string | null;
  verification?: VerificationCheckItem[] | null;
  signing_progress?: FreezeRequestSigningProgress | null;
  dispatch_status?: FreezeRequestDispatchStatus | null;
  bank_confirmation_reference?: string | null;
  bank_confirmation_date?: string | null;
  bank_confirmation_sha256?: string | null;
  bank_confirmed_amounts?: Record<string, number> | null;
  submitted_at: string | null;
  review_started_at: string | null;
  reviewed_by: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  review_reason: string | null;
  signed_letters: FreezeRequestSignedLetter[];
  dispatched_by: string | null;
  dispatched_at: string | null;
  dispatch_channel: string | null;
  dispatch_reference: string | null;
  created_at: string;
  updated_at: string;
  pending_age_minutes: number | null;
  review_alert_threshold_minutes: number;
  review_alert_exceeded: boolean;
  statutory_hold_note: string;
  masked: boolean;
  events: FreezeRequestEvent[];
}

export interface FreezeRequestListResponse {
  items: FreezeRequestItem[];
  review_alert_threshold_minutes: number;
  statutory_hold_note: string;
  masked: boolean;
}

/* ── Supervisor Command Center & Single-Click Unified Approval ── */

export interface StaffMemberSummary {
  username: string;
  display_name: string;
  badge_id: string;
  role: Role | string;
  totp_enabled: boolean;
}

export interface StaffCountsSummary {
  total: number;
  supervisors: number;
  investigators: number;
  viewers: number;
}

export interface PendingRequestSummary {
  id: string;
  case_id: string;
  status: FreezeRequestStatus;
  created_by_name: string;
  total_held_amount: number;
  account_count: number;
  pending_age_minutes: number | null;
  review_alert_exceeded: boolean;
}

export interface SupervisorStatsResponse {
  cases_total: number;
  cases_solved: number;
  active_holds_count: number;
  total_recoverable_inr: number;
  total_frozen_inr: number;
  pending_approvals_count: number;
  signed_letters_count: number;
  dispatched_packets_count: number;
  audit_records_count: number;
  audit_chain_valid: boolean;
  staff_counts: StaffCountsSummary;
  staff_roster: StaffMemberSummary[];
  pending_requests: PendingRequestSummary[];
  masked: boolean;
}
