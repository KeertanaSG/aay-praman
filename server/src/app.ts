import bcrypt from "bcryptjs";
import cookieParser from "cookie-parser";
import express, { type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import type { AiKind, ApplicationListItem, Stats, User } from "../../shared/types.ts";
import { ACTIVE_STAGES, STAGE_ROLE } from "../../shared/types.ts";
import { aiEnabled, runAi, MODEL } from "./ai.ts";
import { getApp, getEvents, getUserById, listApps, type DB } from "./db.ts";
import { allowedActions, attention, ruleChecks, transition, WorkflowError, type ActionInput } from "./domain.ts";
import { resetAndSeed } from "./seed.ts";

declare module "express-serve-static-core" {
  interface Request {
    user?: User;
  }
}

const COOKIE = "sid";
const DAY_MS = 86_400_000;

/** Which AI helper is offered at which status. */
const AI_KINDS_FOR: Record<string, AiKind[]> = {
  document_check: ["doc_check"],
  field_verification: ["field_checklist", "field_report"],
  ri_review: ["ri_summary"],
  tehsildar_decision: ["ri_summary", "decision_draft"],
};

const ActionBody = z.object({
  action: z.enum(["forward", "return_applicant", "resubmitted", "submit_report", "recommend", "send_back", "approve", "reject"]),
  note: z.string().max(4000).optional(),
  verified_income: z.number().int().nonnegative().max(1_00_00_00_000).optional(),
  field_report: z.string().max(8000).optional(),
  recommendation: z.enum(["approve", "reject"]).optional(),
  send_back_to: z.enum(["document_check", "field_verification", "ri_review", "tehsildar_decision"]).optional(),
  ai_suggestion_id: z.number().int().optional(),
});

const AiBody = z.object({
  notes: z.string().max(4000).optional(),
  verified_income: z.number().int().nonnegative().optional(),
  decision: z.enum(["approve", "reject"]).optional(),
  reason: z.string().max(2000).optional(),
});

export function createApp(db: DB, opts: { sessionSecret: string; allowReset?: boolean }) {
  const app = express();
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser(opts.sessionSecret));

  const auth = (req: Request, res: Response, next: NextFunction) => {
    const id = Number(req.signedCookies?.[COOKIE]);
    const user = id ? getUserById(db, id) : undefined;
    if (!user) return res.status(401).json({ error: "कृपया लॉगिन करें" });
    req.user = user;
    next();
  };

  const withMeta = (all = listApps(db)): ApplicationListItem[] => {
    const now = Date.now();
    return all.map((a) => {
      const flags = ruleChecks(a, all);
      return { ...a, flags, attention: attention(a, flags, now) };
    });
  };

  app.get("/api/health", (_req, res) => res.json({ ok: true }));

  // ---- auth ----
  app.post("/api/login", (req, res) => {
    const { username, password } = req.body ?? {};
    const row = db.prepare("SELECT id, password_hash FROM users WHERE username = ?").get(String(username ?? "").trim().toLowerCase()) as
      | { id: number; password_hash: string }
      | undefined;
    if (!row || !bcrypt.compareSync(String(password ?? ""), row.password_hash)) {
      return res.status(401).json({ error: "उपयोगकर्ता नाम या पासवर्ड गलत है" });
    }
    res.cookie(COOKIE, String(row.id), {
      signed: true,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 7 * DAY_MS,
    });
    res.json({ user: getUserById(db, row.id) });
  });
  app.post("/api/logout", (_req, res) => {
    res.clearCookie(COOKIE);
    res.json({ ok: true });
  });
  app.get("/api/me", auth, (req, res) => res.json({ user: req.user, ai_enabled: aiEnabled, model: aiEnabled ? MODEL : null }));

  // ---- applications ----
  app.get("/api/applications", auth, (_req, res) => {
    const items = withMeta().sort((a, b) => b.attention.score - a.attention.score);
    res.json({ items });
  });

  app.get("/api/applications/:id", auth, (req, res) => {
    const all = withMeta();
    const item = all.find((a) => a.id === Number(req.params.id));
    if (!item) return res.status(404).json({ error: "आवेदन नहीं मिला" });
    const suggestions = db
      .prepare("SELECT id, kind, source, output, created_at, latency_ms FROM ai_suggestions WHERE app_id = ? ORDER BY id DESC")
      .all(item.id)
      .map((s: any) => ({ ...s, app_id: item.id, output: JSON.parse(s.output) }));
    res.json({
      item,
      events: getEvents(db, item.id),
      allowed_actions: allowedActions(item.status, req.user!.role),
      ai_kinds: canAct(item.status, req.user!) ? AI_KINDS_FOR[item.status] ?? [] : [],
      suggestions,
    });
  });

  app.post("/api/applications/:id/ai/:kind", auth, async (req, res) => {
    const kind = req.params.kind as AiKind;
    const a = getApp(db, Number(req.params.id));
    if (!a) return res.status(404).json({ error: "आवेदन नहीं मिला" });
    if (!canAct(a.status, req.user!) || !(AI_KINDS_FOR[a.status] ?? []).includes(kind)) {
      return res.status(403).json({ error: "इस चरण पर यह सहायता उपलब्ध नहीं है" });
    }
    const body = AiBody.safeParse(req.body ?? {});
    if (!body.success) return res.status(400).json({ error: "अमान्य इनपुट" });
    const flags = ruleChecks(a, listApps(db));
    const result = await runAi(kind, a, flags, body.data);
    const created_at = new Date().toISOString();
    const id = Number(
      db
        .prepare("INSERT INTO ai_suggestions (app_id, kind, source, model, input, output, latency_ms, created_at) VALUES (?,?,?,?,?,?,?,?)")
        .run(a.id, kind, result.source, result.model, JSON.stringify(body.data), JSON.stringify(result.output), result.latency_ms, created_at)
        .lastInsertRowid,
    );
    res.json({ suggestion: { id, app_id: a.id, kind, source: result.source, output: result.output, created_at, latency_ms: result.latency_ms } });
  });

  app.post("/api/applications/:id/actions", auth, (req, res) => {
    const parsed = ActionBody.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: "अमान्य इनपुट" });
    const input: ActionInput = parsed.data;
    const user = req.user!;
    try {
      const result = db.transaction(() => {
        const a = getApp(db, Number(req.params.id));
        if (!a) throw new WorkflowError("आवेदन नहीं मिला", 404);
        const now = new Date();
        const t = transition(a, user.role, input, now);

        const fields = { ...t.patch, status: t.to, stage_entered_at: now.toISOString() };
        const keys = Object.keys(fields);
        db.prepare(`UPDATE applications SET ${keys.map((k) => `${k} = @${k}`).join(", ")} WHERE id = @id`).run({ ...fields, id: a.id });

        const agreed = input.ai_suggestion_id ? aiAgreement(db, input.ai_suggestion_id, a.id, input) : null;
        const note =
          input.action === "submit_report" ? `सत्यापित आय ₹${input.verified_income!.toLocaleString("en-IN")}${input.note ? " — " + input.note : ""}` : input.note?.trim() || null;
        db.prepare(
          `INSERT INTO events (app_id, at, actor_id, actor_name, actor_role, from_status, to_status, action, note, ai_suggestion_id, ai_agreed)
           VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
        ).run(a.id, now.toISOString(), user.id, user.name, user.role, a.status, t.to, input.action, note, agreed == null ? null : input.ai_suggestion_id, agreed);
        return t.to;
      })();
      res.json({ ok: true, status: result });
    } catch (e) {
      if (e instanceof WorkflowError) return res.status(e.status).json({ error: e.message });
      throw e;
    }
  });

  // ---- impact metrics ----
  app.get("/api/stats", auth, (_req, res) => res.json(stats(db, withMeta())));

  if (opts.allowReset) {
    app.post("/api/demo/reset", auth, (_req, res) => {
      resetAndSeed(db);
      res.clearCookie(COOKIE);
      res.json({ ok: true });
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    res.status(500).json({ error: "सर्वर त्रुटि — कृपया पुनः प्रयास करें" });
  });

  return app;
}

function canAct(status: string, user: User): boolean {
  return (STAGE_ROLE as Record<string, string>)[status] === user.role;
}

/**
 * Did the officer's final action match what the AI suggested? Stored per event so we can
 * report how often AI advice is followed, and spot where officers consistently override it.
 * Returns null when the suggestion has no clear action to compare with (pure drafting).
 */
function aiAgreement(db: DB, suggestionId: number, appId: number, input: ActionInput): number | null {
  const row = db.prepare("SELECT kind, output FROM ai_suggestions WHERE id = ? AND app_id = ?").get(suggestionId, appId) as
    | { kind: AiKind; output: string }
    | undefined;
  if (!row) return null;
  const out = JSON.parse(row.output);
  switch (row.kind) {
    case "doc_check":
      return Number(out.suggested_action === input.action);
    case "ri_summary": {
      const officer = input.action === "send_back" ? "return" : input.action === "recommend" ? input.recommendation : input.action;
      return Number(out.suggested_recommendation === officer);
    }
    case "field_report":
      // Agreement = officer kept the AI income estimate within 5%.
      if (input.verified_income == null) return null;
      return Number(Math.abs(out.verified_income_estimate - input.verified_income) <= 0.05 * Math.max(1, input.verified_income));
    default:
      return null;
  }
}

function stats(db: DB, items: ApplicationListItem[]): Stats {
  const pending_by_stage = Object.fromEntries(ACTIVE_STAGES.map((s) => [s, 0])) as Stats["pending_by_stage"];
  for (const a of items) if (a.status in pending_by_stage) pending_by_stage[a.status as keyof typeof pending_by_stage]++;
  const overdue = items.filter((a) => a.attention.overdue).length;

  const since = Date.now() - 30 * DAY_MS;
  const disposed = items.filter((a) => (a.status === "approved" || a.status === "rejected") && Date.parse(a.stage_entered_at) >= since);
  const avg_days_to_dispose = disposed.length
    ? +(disposed.reduce((s, a) => s + (Date.parse(a.stage_entered_at) - Date.parse(a.applied_at)) / DAY_MS, 0) / disposed.length).toFixed(1)
    : null;

  // Average time spent in each stage: the gap between entering a status and leaving it.
  const evs = db.prepare("SELECT app_id, at, from_status FROM events ORDER BY app_id, at, id").all() as {
    app_id: number;
    at: string;
    from_status: string | null;
  }[];
  const totals: Record<string, { sum: number; n: number }> = {};
  const enteredAt = new Map<number, string>();
  for (const e of evs) {
    const prev = enteredAt.get(e.app_id);
    if (prev && e.from_status) {
      const t = (totals[e.from_status] ??= { sum: 0, n: 0 });
      t.sum += (Date.parse(e.at) - Date.parse(prev)) / DAY_MS;
      t.n++;
    }
    enteredAt.set(e.app_id, e.at);
  }
  const avg_days_in_stage = Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, +(v.sum / v.n).toFixed(1)]));

  const returns = (db.prepare("SELECT COUNT(*) n FROM events WHERE action IN ('return_applicant','send_back')").get() as { n: number }).n;
  const ai = db
    .prepare("SELECT (SELECT COUNT(*) FROM ai_suggestions) suggestions, COUNT(ai_agreed) with_action, COALESCE(SUM(ai_agreed),0) agreed FROM events")
    .get() as Stats["ai"];
  return { pending_by_stage, overdue, disposed_last_30: disposed.length, avg_days_to_dispose, avg_days_in_stage, returns, ai };
}
