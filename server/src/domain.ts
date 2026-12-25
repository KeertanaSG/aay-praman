// Workflow rules for the income certificate (आय प्रमाण पत्र) process.
// Everything here is deterministic and testable; AI never changes state on its own.

import type {
  ActiveStage,
  Application,
  Attention,
  DocType,
  Flag,
  Role,
  Status,
} from "../../shared/types.ts";
import { STAGE_ROLE } from "../../shared/types.ts";

export const SLA_DAYS = Number(process.env.SLA_DAYS ?? 15);
const DAY_MS = 24 * 60 * 60 * 1000;

export const DOC_LABEL: Record<DocType, string> = {
  aadhaar: "आधार कार्ड",
  photo: "फोटो",
  self_declaration: "स्व-घोषणा पत्र",
  ration_card: "राशन कार्ड",
  parivar_register: "परिवार रजिस्टर नकल",
  khatauni: "खतौनी",
  salary_slip: "वेतन पर्ची",
};

/**
 * Income limits the certificate is commonly used against. Near these limits, a wrong
 * figure changes the applicant's eligibility, so the field check must be careful.
 * Configurable: confirm current limits for the scheme before relying on them.
 */
export const PURPOSE_LIMITS: Record<string, number> = {
  "EWS आरक्षण": 800_000,
  "छात्रवृत्ति": 250_000,
};

export function totalOfSources(app: Pick<Application, "income_sources">): number {
  const s = app.income_sources;
  return s.agriculture + s.labour + s.salary + s.business + s.other;
}

export function requiredDocs(app: Application): DocType[] {
  const req: DocType[] = ["aadhaar", "photo", "self_declaration"];
  if (app.income_sources.agriculture > 0 || app.land_hectare > 0) req.push("khatauni");
  if (app.income_sources.salary > 0) req.push("salary_slip");
  return req;
}

/** Deterministic checks shown at every stage. Each flag says what is wrong in plain Hindi. */
export function ruleChecks(app: Application, all: Application[] = []): Flag[] {
  const flags: Flag[] = [];
  const provided = new Set(app.documents.filter((d) => d.provided).map((d) => d.type));

  for (const t of requiredDocs(app)) {
    if (!provided.has(t)) flags.push({ code: `missing_${t}`, severity: "high", message: `${DOC_LABEL[t]} संलग्न नहीं है` });
  }
  if (!provided.has("ration_card") && !provided.has("parivar_register")) {
    flags.push({ code: "missing_family_proof", severity: "high", message: "राशन कार्ड या परिवार रजिस्टर नकल में से एक आवश्यक है" });
  }
  for (const d of app.documents) {
    if (d.provided && d.note) flags.push({ code: `note_${d.type}`, severity: "medium", message: `${DOC_LABEL[d.type]}: ${d.note}` });
  }

  const sum = totalOfSources(app);
  if (sum !== app.declared_income) {
    flags.push({
      code: "income_mismatch",
      severity: "medium",
      message: `घोषित आय ${inr(app.declared_income)} है, पर स्रोतों का जोड़ ${inr(sum)} है`,
    });
  }

  // Rough plausibility check: a hectare of cultivated land in this region typically yields
  // well above ₹40,000 a year. Very low declared farm income from large holdings needs a visit.
  if (app.land_hectare >= 1 && app.income_sources.agriculture < app.land_hectare * 40_000) {
    flags.push({
      code: "low_agri_income",
      severity: "medium",
      message: `${app.land_hectare} हेक्टेयर भूमि पर कृषि आय केवल ${inr(app.income_sources.agriculture)} दर्शाई गई है`,
    });
  }

  const limit = PURPOSE_LIMITS[app.purpose];
  if (limit && app.declared_income >= limit * 0.85 && app.declared_income < limit) {
    flags.push({
      code: "near_limit",
      severity: "medium",
      message: `${app.purpose} की आय सीमा ${inr(limit)} के निकट — आय की सावधानी से जाँच करें`,
    });
  }

  const dup = all.find(
    (o) =>
      o.id !== app.id &&
      o.aadhaar_last4 === app.aadhaar_last4 &&
      o.applicant_name === app.applicant_name &&
      o.status !== "rejected" &&
      Math.abs(Date.parse(o.applied_at) - Date.parse(app.applied_at)) < 180 * DAY_MS,
  );
  if (dup) {
    flags.push({ code: "duplicate", severity: "high", message: `इसी आवेदक का एक और आवेदन (${dup.app_no}) पिछले 6 माह में दर्ज है` });
  }

  if (!/^[6-9]\d{9}$/.test(app.mobile)) {
    flags.push({ code: "bad_mobile", severity: "low", message: "मोबाइल नंबर सही नहीं लगता — सूचना भेजने में समस्या होगी" });
  }
  return flags;
}

export function isActive(status: Status): status is ActiveStage {
  return status in STAGE_ROLE;
}

/** How urgently the application needs attention. Used to order every officer's queue. */
export function attention(app: Application, flags: Flag[], now = Date.now()): Attention {
  const days_elapsed = Math.floor((now - Date.parse(app.applied_at)) / DAY_MS);
  const days_left = SLA_DAYS - days_elapsed;
  const overdue = days_left < 0;
  const reasons: string[] = [];
  let score = 0;

  if (!isActive(app.status)) return { score: -1, days_elapsed, days_left, overdue: false, reasons };

  if (overdue) {
    score += 100 + -days_left * 5;
    reasons.push(`समय-सीमा ${-days_left} दिन पहले समाप्त`);
  } else if (days_left <= 3) {
    score += 60 + (3 - days_left) * 10;
    reasons.push(days_left === 0 ? "आज अंतिम दिन" : `केवल ${days_left} दिन शेष`);
  } else {
    score += Math.max(0, 30 - days_left);
  }
  if (app.return_count > 0) {
    score += 15;
    reasons.push("पुनः जमा / लौटाया गया आवेदन");
  }
  const high = flags.filter((f) => f.severity === "high").length;
  if (high) {
    score += 10 * high;
    reasons.push(`${high} गंभीर कमी`);
  }
  const stageDays = Math.floor((now - Date.parse(app.stage_entered_at)) / DAY_MS);
  if (stageDays >= 5) {
    score += 10;
    reasons.push(`${stageDays} दिन से इसी चरण में`);
  }
  return { score, days_elapsed, days_left, overdue, reasons };
}

// ---- Transitions ----

export type ActionName =
  | "forward" // document_check -> field_verification
  | "return_applicant" // document_check -> returned_to_applicant
  | "resubmitted" // returned_to_applicant -> document_check
  | "submit_report" // field_verification -> ri_review
  | "recommend" // ri_review -> tehsildar_decision
  | "send_back" // any later stage -> an earlier stage
  | "approve" // tehsildar_decision -> approved
  | "reject"; // tehsildar_decision -> rejected

export interface ActionInput {
  action: ActionName;
  note?: string;
  verified_income?: number;
  field_report?: string;
  recommendation?: "approve" | "reject";
  send_back_to?: ActiveStage;
  /** The AI suggestion the officer had open when acting, if any. */
  ai_suggestion_id?: number;
}

export class WorkflowError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

const SEND_BACK_TARGETS: Partial<Record<ActiveStage, ActiveStage[]>> = {
  field_verification: ["document_check"],
  ri_review: ["field_verification"],
  tehsildar_decision: ["ri_review", "field_verification"],
};

export function allowedActions(status: Status, role: Role): ActionName[] {
  if (status === "returned_to_applicant") return role === "lekhpal" ? ["resubmitted"] : [];
  if (!isActive(status) || STAGE_ROLE[status] !== role) return [];
  switch (status) {
    case "document_check":
      return ["forward", "return_applicant"];
    case "field_verification":
      return ["submit_report", "send_back"];
    case "ri_review":
      return ["recommend", "send_back"];
    case "tehsildar_decision":
      return ["approve", "reject", "send_back"];
  }
}

export interface Transition {
  to: Status;
  patch: Partial<Application>;
}

/** Validates an officer's action and returns the new status plus fields to update. */
export function transition(app: Application, role: Role, input: ActionInput, now: Date): Transition {
  if (!allowedActions(app.status, role).includes(input.action)) {
    throw new WorkflowError("यह कार्यवाही इस चरण पर आपके लिए उपलब्ध नहीं है", 403);
  }
  const note = input.note?.trim();
  const requireNote = (msg: string) => {
    if (!note) throw new WorkflowError(msg);
  };

  switch (input.action) {
    case "forward":
      return { to: "field_verification", patch: {} };
    case "return_applicant":
      requireNote("आवेदक को लौटाने का कारण लिखें");
      return { to: "returned_to_applicant", patch: { return_count: app.return_count + 1 } };
    case "resubmitted":
      return { to: "document_check", patch: {} };
    case "submit_report": {
      const income = input.verified_income;
      if (income == null || !Number.isFinite(income) || income < 0) throw new WorkflowError("सत्यापित वार्षिक आय दर्ज करें");
      const report = input.field_report?.trim();
      if (!report || report.length < 20) throw new WorkflowError("स्थलीय जाँच आख्या लिखें (कम से कम 20 अक्षर)");
      return { to: "ri_review", patch: { verified_income: Math.round(income), field_report: report } };
    }
    case "recommend":
      if (input.recommendation !== "approve" && input.recommendation !== "reject") throw new WorkflowError("संस्तुति चुनें");
      requireNote("अपनी आख्या / टिप्पणी लिखें");
      return { to: "tehsildar_decision", patch: { ri_recommendation: input.recommendation, ri_note: note! } };
    case "send_back": {
      const targets = SEND_BACK_TARGETS[app.status as ActiveStage] ?? [];
      const to = input.send_back_to ?? targets[0];
      if (!to || !targets.includes(to)) throw new WorkflowError("इस चरण पर वापस नहीं भेजा जा सकता");
      requireNote("वापस भेजने का कारण लिखें — अगला अधिकारी इसे देखेगा");
      return { to, patch: { return_count: app.return_count + 1 } };
    }
    case "approve": {
      if (app.verified_income == null) throw new WorkflowError("सत्यापित आय के बिना स्वीकृति नहीं दी जा सकती");
      const seq = String(app.id).padStart(5, "0");
      return {
        to: "approved",
        patch: { certificate_no: `INC/${now.getFullYear()}/${seq}`, decision_reason: note ?? null },
      };
    }
    case "reject":
      requireNote("अस्वीकृति का कारण लिखें — यह आवेदक को भेजा जाएगा");
      return { to: "rejected", patch: { decision_reason: note! } };
  }
}

export function inr(n: number): string {
  return "₹" + n.toLocaleString("en-IN");
}
