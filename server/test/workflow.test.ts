import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { createApp } from "../src/app.ts";
import { openDb } from "../src/db.ts";
import { attention, ruleChecks, transition, WorkflowError } from "../src/domain.ts";
import { DEMO_PASSWORD, seed } from "../src/seed.ts";
import type { Application } from "../../shared/types.ts";

const db = openDb(":memory:");
seed(db);
let base = "";
let server: ReturnType<ReturnType<typeof createApp>["listen"]>;

before(async () => {
  server = createApp(db, { sessionSecret: "test" }).listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

async function login(username: string) {
  const r = await fetch(`${base}/api/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password: DEMO_PASSWORD }),
  });
  assert.equal(r.status, 200);
  const cookie = r.headers.get("set-cookie")!.split(";")[0];
  return (path: string, body?: unknown) =>
    fetch(`${base}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json", cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    }).then(async (res) => ({ status: res.status, json: (await res.json()) as any }));
}

const sample = (over: Partial<Application> = {}): Application => ({
  id: 1, app_no: "X1", applicant_name: "क", father_name: "ख", gender: "M", age: 30, mobile: "9415000000", aadhaar_last4: "1234",
  village: "ग", tehsil: "घ", district: "ङ", purpose: "बैंक ऋण", occupation: "कृषि", family_members: 4, land_hectare: 0,
  declared_income: 50000, income_sources: { agriculture: 0, labour: 50000, salary: 0, business: 0, other: 0 },
  documents: [
    { type: "aadhaar", provided: true }, { type: "photo", provided: true },
    { type: "self_declaration", provided: true }, { type: "ration_card", provided: true },
  ],
  applied_at: new Date().toISOString(), status: "document_check", stage_entered_at: new Date().toISOString(),
  verified_income: null, field_report: null, ri_note: null, ri_recommendation: null, decision_reason: null, certificate_no: null,
  return_count: 0, ...over,
});

describe("rule checks", () => {
  it("passes a complete application", () => assert.deepEqual(ruleChecks(sample()), []));
  it("requires khatauni when there is land", () => {
    const codes = ruleChecks(sample({ land_hectare: 1 })).map((f) => f.code);
    assert.ok(codes.includes("missing_khatauni"));
  });
  it("flags declared income that does not match sources", () => {
    assert.ok(ruleChecks(sample({ declared_income: 40000 })).some((f) => f.code === "income_mismatch"));
  });
  it("flags duplicates by aadhaar + name", () => {
    const a = sample(), b = sample({ id: 2, app_no: "X2" });
    assert.ok(ruleChecks(a, [a, b]).some((f) => f.code === "duplicate"));
  });
});

describe("attention", () => {
  it("ranks overdue above fresh", () => {
    const old = sample({ applied_at: new Date(Date.now() - 20 * 86_400_000).toISOString() });
    assert.ok(attention(old, []).score > attention(sample(), []).score);
    assert.equal(attention(old, []).overdue, true);
  });
});

describe("transitions", () => {
  it("rejects actions from the wrong role", () => {
    assert.throws(() => transition(sample(), "tehsildar", { action: "forward" }, new Date()), WorkflowError);
  });
  it("needs a reason to return", () => {
    assert.throws(() => transition(sample(), "lekhpal", { action: "return_applicant" }, new Date()), WorkflowError);
  });
  it("cannot approve without verified income", () => {
    assert.throws(() => transition(sample({ status: "tehsildar_decision" }), "tehsildar", { action: "approve" }, new Date()), WorkflowError);
  });
});

describe("API end to end", () => {
  it("moves an application through all four steps with history", async () => {
    const lek = await login("lekhpal"), ri = await login("kanungo"), teh = await login("tehsildar");
    const list = await lek("/api/applications");
    const app = list.json.items.find((a: any) => a.applicant_name === "सीता देवी");
    const id = app.id;

    // Officer can only act at their own stage.
    assert.equal((await teh(`/api/applications/${id}/actions`, { action: "approve" })).status, 403);

    const ai = await lek(`/api/applications/${id}/ai/doc_check`, {});
    assert.equal(ai.status, 200);
    const sid = ai.json.suggestion.id;

    assert.equal((await lek(`/api/applications/${id}/actions`, { action: "forward", ai_suggestion_id: sid })).json.status, "field_verification");
    assert.equal(
      (await lek(`/api/applications/${id}/actions`, { action: "submit_report", verified_income: 40000, field_report: "परिवार की वार्षिक आय ₹40,000 पाई गई। मज़दूरी मुख्य स्रोत है।" })).json.status,
      "ri_review",
    );
    assert.equal((await ri(`/api/applications/${id}/actions`, { action: "recommend", recommendation: "approve", note: "सहमत" })).json.status, "tehsildar_decision");
    assert.equal((await teh(`/api/applications/${id}/actions`, { action: "approve" })).json.status, "approved");

    const detail = await teh(`/api/applications/${id}`);
    assert.match(detail.json.item.certificate_no, /^INC\//);
    assert.deepEqual(
      detail.json.events.map((e: any) => e.action),
      ["submitted", "forward", "submit_report", "recommend", "approve"],
    );
    assert.equal(detail.json.events[1].ai_agreed, 1);

    const stats = await teh("/api/stats");
    assert.ok(stats.json.ai.suggestions >= 1);
  });

  it("refuses unauthenticated access", async () => {
    assert.equal((await fetch(`${base}/api/applications`)).status, 401);
  });
});
