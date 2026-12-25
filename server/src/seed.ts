// Demo data: one tehsil (Mohanlalganj, Lucknow) with three officers and a realistic mix of
// applications at every stage. Names and numbers are fictional.

import bcrypt from "bcryptjs";
import { pathToFileURL } from "node:url";
import type { DocType, DocumentItem, IncomeSources, Status } from "../../shared/types.ts";
import { openDb, type DB } from "./db.ts";

export const DEMO_PASSWORD = "demo@123";

const USERS = [
  { username: "lekhpal", name: "रमेश कुमार यादव", role: "lekhpal", area: "लेखपाल क्षेत्र — गोसाईंगंज, सिसेंडी" },
  { username: "kanungo", name: "सुनीता वर्मा", role: "kanungo", area: "राजस्व निरीक्षक — मोहनलालगंज" },
  { username: "tehsildar", name: "अजय प्रताप सिंह", role: "tehsildar", area: "तहसीलदार — मोहनलालगंज" },
] as const;

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n: number, now: number) => new Date(now - n * DAY - 2 * 3_600_000).toISOString();

function docs(provided: DocType[], notes: Partial<Record<DocType, string>> = {}): DocumentItem[] {
  const all: DocType[] = ["aadhaar", "photo", "self_declaration", "ration_card", "parivar_register", "khatauni", "salary_slip"];
  return all
    .filter((t) => provided.includes(t) || t in notes || ["aadhaar", "photo", "self_declaration", "ration_card"].includes(t))
    .map((t) => ({ type: t, provided: provided.includes(t), ...(notes[t] ? { note: notes[t] } : {}) }));
}
const inc = (p: Partial<IncomeSources>): IncomeSources => ({ agriculture: 0, labour: 0, salary: 0, business: 0, other: 0, ...p });

interface SeedApp {
  name: string;
  father: string;
  gender: "M" | "F";
  age: number;
  mobile: string;
  aadhaar: string;
  village: string;
  purpose: string;
  occupation: string;
  family: number;
  land: number;
  declared: number;
  sources: IncomeSources;
  documents: DocumentItem[];
  appliedDaysAgo: number;
  status: Status;
  stageDaysAgo: number;
  verified?: number;
  report?: string;
  riRec?: "approve" | "reject";
  riNote?: string;
  returns?: number;
}

const APPS: SeedApp[] = [
  {
    name: "सीता देवी", father: "राम प्रसाद", gender: "F", age: 42, mobile: "9415012345", aadhaar: "4821",
    village: "सिसेंडी", purpose: "विधवा पेंशन", occupation: "खेतिहर मज़दूरी", family: 4, land: 0,
    declared: 36000, sources: inc({ labour: 36000 }), documents: docs(["aadhaar", "photo", "self_declaration", "ration_card"]),
    appliedDaysAgo: 13, status: "document_check", stageDaysAgo: 13,
  },
  {
    name: "मोहम्मद आरिफ", father: "मोहम्मद यूनुस", gender: "M", age: 19, mobile: "9839098765", aadhaar: "1107",
    village: "गोसाईंगंज", purpose: "छात्रवृत्ति", occupation: "पिता — दर्ज़ी", family: 6, land: 0,
    declared: 120000, sources: inc({ business: 96000, labour: 20000 }), documents: docs(["aadhaar", "photo", "self_declaration", "ration_card"]),
    appliedDaysAgo: 4, status: "document_check", stageDaysAgo: 4,
  },
  {
    name: "राजेश पाल", father: "शिव कुमार पाल", gender: "M", age: 38, mobile: "9026543210", aadhaar: "3390",
    village: "सिसेंडी", purpose: "EWS आरक्षण", occupation: "कृषि", family: 5, land: 2.4,
    declared: 72000, sources: inc({ agriculture: 72000 }), documents: docs(["aadhaar", "photo", "self_declaration", "parivar_register"]),
    appliedDaysAgo: 9, status: "document_check", stageDaysAgo: 9,
  },
  {
    name: "पूजा रावत", father: "दिनेश रावत", gender: "F", age: 24, mobile: "8765012398", aadhaar: "5562",
    village: "निगोहां", purpose: "EWS आरक्षण", occupation: "पिता — प्राइवेट नौकरी", family: 4, land: 0.4,
    declared: 720000, sources: inc({ salary: 690000, agriculture: 30000 }),
    documents: docs(["aadhaar", "photo", "self_declaration", "ration_card", "khatauni", "salary_slip"], { salary_slip: "केवल 1 माह की पर्ची" }),
    appliedDaysAgo: 16, status: "field_verification", stageDaysAgo: 8,
  },
  {
    name: "कमला देवी", father: "स्व. हरिश्चंद्र", gender: "F", age: 61, mobile: "9450011223", aadhaar: "7714",
    village: "गोसाईंगंज", purpose: "वृद्धावस्था पेंशन", occupation: "गृहिणी", family: 2, land: 0.2,
    declared: 18000, sources: inc({ agriculture: 18000 }), documents: docs(["aadhaar", "photo", "self_declaration", "ration_card", "khatauni"]),
    appliedDaysAgo: 7, status: "field_verification", stageDaysAgo: 3,
  },
  {
    name: "सुरेश कुमार", father: "बाबूलाल", gender: "M", age: 45, mobile: "7905123456", aadhaar: "2208",
    village: "सिसेंडी", purpose: "बैंक ऋण", occupation: "किराना दुकान", family: 5, land: 0,
    declared: 180000, sources: inc({ business: 180000 }), documents: docs(["aadhaar", "photo", "self_declaration", "ration_card"]),
    appliedDaysAgo: 3, status: "field_verification", stageDaysAgo: 1,
  },
  {
    name: "अनीता कुशवाहा", father: "राजू कुशवाहा", gender: "F", age: 33, mobile: "9918076543", aadhaar: "6650",
    village: "निगोहां", purpose: "छात्रवृत्ति", occupation: "सब्ज़ी की खेती", family: 5, land: 0.8,
    declared: 96000, sources: inc({ agriculture: 84000, labour: 12000 }), documents: docs(["aadhaar", "photo", "self_declaration", "ration_card", "khatauni"]),
    appliedDaysAgo: 11, status: "ri_review", stageDaysAgo: 2, verified: 110000,
    report: "मेरे द्वारा ग्राम निगोहां में आवेदिका के निवास पर स्थलीय जाँच की गई। परिवार में 5 सदस्य हैं। 0.8 हेक्टेयर भूमि पर सब्ज़ी की खेती होती है जिससे लगभग ₹96,000 तथा पति की मज़दूरी से ₹14,000 वार्षिक आय होती है। परिवार की कुल वार्षिक आय ₹1,10,000 पाई गई।",
  },
  {
    name: "विनोद तिवारी", father: "रामकिशोर तिवारी", gender: "M", age: 50, mobile: "9335067890", aadhaar: "9031",
    village: "गोसाईंगंज", purpose: "EWS आरक्षण", occupation: "कृषि एवं पुरोहित कार्य", family: 6, land: 1.5,
    declared: 240000, sources: inc({ agriculture: 160000, other: 80000 }), documents: docs(["aadhaar", "photo", "self_declaration", "parivar_register", "khatauni"]),
    appliedDaysAgo: 17, status: "ri_review", stageDaysAgo: 6, verified: 410000,
    report: "स्थलीय जाँच में पाया गया कि आवेदक के पास 1.5 हेक्टेयर सिंचित भूमि है जिस पर गेहूँ व धान होता है। पुत्र दिल्ली में निजी कंपनी में कार्यरत है और घर पर धन भेजता है, जिसे आवेदन में नहीं दर्शाया गया। परिवार की समस्त स्रोतों से वार्षिक आय लगभग ₹4,10,000 पाई गई।",
  },
  {
    name: "गीता यादव", father: "ओमप्रकाश यादव", gender: "F", age: 29, mobile: "8299012345", aadhaar: "4410",
    village: "सिसेंडी", purpose: "विवाह अनुदान", occupation: "पति — ड्राइवर", family: 4, land: 0,
    declared: 84000, sources: inc({ salary: 84000 }), documents: docs(["aadhaar", "photo", "self_declaration", "ration_card", "salary_slip"]),
    appliedDaysAgo: 12, status: "tehsildar_decision", stageDaysAgo: 1, verified: 90000,
    report: "आवेदिका के पति निजी वाहन चालक हैं, मासिक वेतन ₹7,500। परिवार में अन्य कोई कमाने वाला नहीं। वार्षिक आय ₹90,000 पाई गई।",
    riRec: "approve", riNote: "लेखपाल की आख्या से सहमत। आय सत्यापित, संस्तुति सहित प्रेषित।",
  },
  {
    name: "हरिओम शुक्ला", father: "जगदीश शुक्ला", gender: "M", age: 27, mobile: "9721034567", aadhaar: "8126",
    village: "निगोहां", purpose: "EWS आरक्षण", occupation: "प्राइवेट शिक्षक", family: 3, land: 0,
    declared: 300000, sources: inc({ salary: 300000 }), documents: docs(["aadhaar", "photo", "self_declaration", "ration_card", "salary_slip"]),
    appliedDaysAgo: 19, status: "tehsildar_decision", stageDaysAgo: 4, verified: 950000,
    report: "जाँच में पाया गया कि आवेदक के पिता सेवानिवृत्त सरकारी कर्मचारी हैं जिनकी पेंशन ₹55,000 मासिक है, जो आवेदन में नहीं दर्शाई गई। परिवार की कुल वार्षिक आय ₹9,50,000 पाई गई।",
    riRec: "reject", riNote: "सत्यापित आय EWS सीमा ₹8,00,000 से अधिक। आवेदक ने पेंशन आय छिपाई। अस्वीकृति की संस्तुति।",
  },
  {
    name: "रामवती", father: "छोटेलाल", gender: "F", age: 55, mobile: "9026001122", aadhaar: "3301",
    village: "गोसाईंगंज", purpose: "वृद्धावस्था पेंशन", occupation: "मज़दूरी", family: 3, land: 0,
    declared: 30000, sources: inc({ labour: 30000 }), documents: docs(["aadhaar", "photo", "ration_card"]),
    appliedDaysAgo: 8, status: "returned_to_applicant", stageDaysAgo: 5, returns: 1,
  },
  {
    name: "प्रदीप सोनकर", father: "मुन्ना लाल", gender: "M", age: 35, mobile: "8090123456", aadhaar: "7020",
    village: "सिसेंडी", purpose: "बैंक ऋण", occupation: "ई-रिक्शा चालक", family: 4, land: 0,
    declared: 108000, sources: inc({ business: 108000 }), documents: docs(["aadhaar", "photo", "self_declaration", "ration_card"]),
    appliedDaysAgo: 25, status: "approved", stageDaysAgo: 14, verified: 108000,
    report: "आवेदक ई-रिक्शा चलाते हैं, औसत दैनिक आय ₹300। वार्षिक आय ₹1,08,000 पाई गई।",
    riRec: "approve", riNote: "संस्तुति सहित।",
  },
];

const STATUS_PATH: Status[] = ["document_check", "field_verification", "ri_review", "tehsildar_decision"];

export function seed(db: DB, now = Date.now()) {
  const hash = bcrypt.hashSync(DEMO_PASSWORD, 10);
  const insUser = db.prepare("INSERT INTO users (username, password_hash, name, role, area) VALUES (?, ?, ?, ?, ?)");
  const userIds: Record<string, number> = {};
  for (const u of USERS) userIds[u.role] = Number(insUser.run(u.username, hash, u.name, u.role, u.area).lastInsertRowid);
  const names: Record<string, string> = Object.fromEntries(USERS.map((u) => [u.role, u.name]));

  const insApp = db.prepare(`INSERT INTO applications
    (app_no, applicant_name, father_name, gender, age, mobile, aadhaar_last4, village, tehsil, district, purpose, occupation,
     family_members, land_hectare, declared_income, income_sources, documents, applied_at, status, stage_entered_at,
     verified_income, field_report, ri_note, ri_recommendation, decision_reason, certificate_no, return_count)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const insEvent = db.prepare(`INSERT INTO events (app_id, at, actor_id, actor_name, actor_role, from_status, to_status, action, note)
    VALUES (?,?,?,?,?,?,?,?,?)`);

  APPS.forEach((a, i) => {
    const applied = daysAgo(a.appliedDaysAgo, now);
    const stageAt = daysAgo(a.stageDaysAgo, now);
    const appNo = `${new Date(applied).getFullYear()}${String(14205 + i * 37).padStart(7, "0")}`;
    const id = Number(
      insApp.run(
        appNo, a.name, a.father, a.gender, a.age, a.mobile, a.aadhaar, a.village, "मोहनलालगंज", "लखनऊ", a.purpose, a.occupation,
        a.family, a.land, a.declared, JSON.stringify(a.sources), JSON.stringify(a.documents), applied, a.status, stageAt,
        a.verified ?? null, a.report ?? null, a.riNote ?? null, a.riRec ?? null, null,
        a.status === "approved" ? `INC/${new Date(stageAt).getFullYear()}/${String(i + 1).padStart(5, "0")}` : null,
        a.returns ?? 0,
      ).lastInsertRowid,
    );

    // Reconstruct a plausible history up to the current stage.
    insEvent.run(id, applied, null, "जन सेवा केंद्र (CSC)", "citizen", null, "document_check", "submitted", "ऑनलाइन आवेदन प्राप्त");
    if (a.status === "returned_to_applicant") {
      insEvent.run(id, stageAt, userIds.lekhpal, names.lekhpal, "lekhpal", "document_check", "returned_to_applicant", "return_applicant",
        "स्व-घोषणा पत्र संलग्न नहीं है। कृपया हस्ताक्षरित स्व-घोषणा पत्र जमा करें।");
      return;
    }
    const target = a.status === "approved" ? STATUS_PATH.length : STATUS_PATH.indexOf(a.status);
    const span = a.appliedDaysAgo - a.stageDaysAgo;
    for (let s = 1; s <= target; s++) {
      const at = s === target ? stageAt : daysAgo(a.appliedDaysAgo - Math.round((span * s) / target), now);
      const from = STATUS_PATH[s - 1];
      const to = s < STATUS_PATH.length ? STATUS_PATH[s] : "approved";
      const role = s <= 2 ? "lekhpal" : s === 3 ? "kanungo" : "tehsildar";
      const [action, note] =
        s === 1 ? ["forward", "दस्तावेज़ पूर्ण, स्थलीय जाँच हेतु"]
        : s === 2 ? ["submit_report", `सत्यापित आय ₹${(a.verified ?? 0).toLocaleString("en-IN")}`]
        : s === 3 ? ["recommend", a.riNote ?? null]
        : ["approve", "आय प्रमाण पत्र जारी"];
      insEvent.run(id, at, userIds[role], names[role], role, from, to, action, note);
    }
  });
}

export function resetAndSeed(db: DB) {
  db.exec("DELETE FROM events; DELETE FROM ai_suggestions; DELETE FROM applications; DELETE FROM users;");
  seed(db);
}

export function seedIfEmpty(db: DB) {
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM users").get() as { n: number };
  if (n === 0) seed(db);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = openDb();
  resetAndSeed(db);
  console.log("Seeded demo data. Users: lekhpal / kanungo / tehsildar, password:", DEMO_PASSWORD);
}
