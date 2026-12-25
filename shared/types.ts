// Types and constants shared by the API server and the web client.

export type Role = "lekhpal" | "kanungo" | "tehsildar";

/** Stages where an officer must act. */
export type ActiveStage = "document_check" | "field_verification" | "ri_review" | "tehsildar_decision";
/** Every status an application can be in. */
export type Status = ActiveStage | "returned_to_applicant" | "approved" | "rejected";

export const ACTIVE_STAGES: ActiveStage[] = ["document_check", "field_verification", "ri_review", "tehsildar_decision"];

export const STAGE_ROLE: Record<ActiveStage, Role> = {
  document_check: "lekhpal",
  field_verification: "lekhpal",
  ri_review: "kanungo",
  tehsildar_decision: "tehsildar",
};

export type DocType =
  | "aadhaar"
  | "photo"
  | "self_declaration"
  | "ration_card"
  | "parivar_register"
  | "khatauni"
  | "salary_slip";

export interface DocumentItem {
  type: DocType;
  provided: boolean;
  /** Short note from the counter/CSC operator, e.g. "धुंधली प्रति" */
  note?: string;
}

export interface IncomeSources {
  agriculture: number;
  labour: number;
  salary: number;
  business: number;
  other: number;
}

export interface Application {
  id: number;
  app_no: string;
  applicant_name: string;
  father_name: string;
  gender: "M" | "F" | "O";
  age: number;
  mobile: string;
  aadhaar_last4: string;
  village: string;
  tehsil: string;
  district: string;
  purpose: string;
  occupation: string;
  family_members: number;
  land_hectare: number;
  declared_income: number;
  income_sources: IncomeSources;
  documents: DocumentItem[];
  applied_at: string;
  status: Status;
  stage_entered_at: string;
  verified_income: number | null;
  field_report: string | null;
  ri_note: string | null;
  ri_recommendation: "approve" | "reject" | null;
  decision_reason: string | null;
  certificate_no: string | null;
  return_count: number;
}

export type Severity = "high" | "medium" | "low";

export interface Flag {
  code: string;
  severity: Severity;
  message: string;
}

export interface Attention {
  /** Higher means it should be looked at sooner. */
  score: number;
  days_elapsed: number;
  days_left: number;
  overdue: boolean;
  reasons: string[];
}

export interface ApplicationListItem extends Application {
  attention: Attention;
  flags: Flag[];
}

export interface HistoryEvent {
  id: number;
  app_id: number;
  at: string;
  actor_name: string;
  actor_role: Role | "system" | "citizen";
  from_status: Status | null;
  to_status: Status;
  action: string;
  note: string | null;
  ai_suggestion_id: number | null;
  ai_agreed: number | null;
}

export type AiKind = "doc_check" | "field_checklist" | "field_report" | "ri_summary" | "decision_draft";

export interface AiSuggestion<T = unknown> {
  id: number;
  app_id: number;
  kind: AiKind;
  source: "claude" | "rules";
  output: T;
  created_at: string;
  latency_ms: number;
}

// ---- AI output shapes ----

export interface DocCheckOutput {
  summary: string;
  issues: { severity: Severity; text: string }[];
  suggested_action: "forward" | "return_applicant";
  message_to_applicant: string;
}

export interface FieldChecklistOutput {
  questions: string[];
  observe: string[];
}

export interface FieldReportOutput {
  report: string;
  verified_income_estimate: number;
  discrepancies: string[];
}

export interface RiSummaryOutput {
  summary: string;
  risks: string[];
  suggested_recommendation: "approve" | "reject" | "return";
  reasoning: string;
}

export interface DecisionDraftOutput {
  order_text: string;
  citizen_message: string;
}

export interface User {
  id: number;
  username: string;
  name: string;
  role: Role;
  area: string;
}

export interface Stats {
  pending_by_stage: Record<ActiveStage, number>;
  overdue: number;
  disposed_last_30: number;
  avg_days_to_dispose: number | null;
  avg_days_in_stage: Partial<Record<ActiveStage, number>>;
  returns: number;
  ai: { suggestions: number; with_action: number; agreed: number };
}
