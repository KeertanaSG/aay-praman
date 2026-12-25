// All user-facing labels in one place. Plain Hindi as used in tehsil offices.
import type { DocType, Role, Status } from "../../shared/types.ts";

export const ROLE: Record<Role, string> = {
  lekhpal: "लेखपाल",
  kanungo: "राजस्व निरीक्षक",
  tehsildar: "तहसीलदार",
};

export const STATUS: Record<Status, string> = {
  document_check: "दस्तावेज़ जाँच",
  field_verification: "स्थलीय जाँच",
  ri_review: "राजस्व निरीक्षक आख्या",
  tehsildar_decision: "तहसीलदार निर्णय",
  returned_to_applicant: "आवेदक को लौटाया",
  approved: "स्वीकृत",
  rejected: "अस्वीकृत",
};

export const STEPS: { key: Status; short: string; who: Role }[] = [
  { key: "document_check", short: "दस्तावेज़", who: "lekhpal" },
  { key: "field_verification", short: "स्थलीय जाँच", who: "lekhpal" },
  { key: "ri_review", short: "आर.आई.", who: "kanungo" },
  { key: "tehsildar_decision", short: "निर्णय", who: "tehsildar" },
];

export const DOC: Record<DocType, string> = {
  aadhaar: "आधार कार्ड",
  photo: "फोटो",
  self_declaration: "स्व-घोषणा पत्र",
  ration_card: "राशन कार्ड",
  parivar_register: "परिवार रजिस्टर नकल",
  khatauni: "खतौनी",
  salary_slip: "वेतन पर्ची",
};

export const SOURCES: Record<string, string> = {
  agriculture: "कृषि",
  labour: "मज़दूरी",
  salary: "वेतन",
  business: "व्यवसाय",
  other: "अन्य",
};

export const ACTION: Record<string, string> = {
  submitted: "आवेदन प्राप्त",
  forward: "स्थलीय जाँच हेतु भेजा",
  return_applicant: "आवेदक को लौटाया",
  resubmitted: "आवेदक ने पुनः जमा किया",
  submit_report: "स्थलीय जाँच आख्या जमा",
  recommend: "संस्तुति सहित भेजा",
  send_back: "पिछले चरण पर लौटाया",
  approve: "स्वीकृत — प्रमाण पत्र जारी",
  reject: "अस्वीकृत",
};

export const inr = (n: number | null | undefined) => (n == null ? "—" : "₹" + n.toLocaleString("en-IN"));

export function dateHi(iso: string) {
  return new Date(iso).toLocaleString("hi-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export function relDays(days: number) {
  if (days === 0) return "आज";
  if (days === 1) return "कल";
  return `${days} दिन पहले`;
}
