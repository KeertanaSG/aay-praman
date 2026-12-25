import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import type { Application, HistoryEvent, User } from "../../shared/types.ts";

const DB_PATH = process.env.DB_PATH ?? "./data/app.db";

export type DB = Database.Database;

export function openDb(file = DB_PATH): DB {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  return db;
}

function migrate(db: DB) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('lekhpal','kanungo','tehsildar')),
      area TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS applications (
      id INTEGER PRIMARY KEY,
      app_no TEXT UNIQUE NOT NULL,
      applicant_name TEXT NOT NULL,
      father_name TEXT NOT NULL,
      gender TEXT NOT NULL,
      age INTEGER NOT NULL,
      mobile TEXT NOT NULL,
      aadhaar_last4 TEXT NOT NULL,
      village TEXT NOT NULL,
      tehsil TEXT NOT NULL,
      district TEXT NOT NULL,
      purpose TEXT NOT NULL,
      occupation TEXT NOT NULL,
      family_members INTEGER NOT NULL,
      land_hectare REAL NOT NULL DEFAULT 0,
      declared_income INTEGER NOT NULL,
      income_sources TEXT NOT NULL,   -- JSON IncomeSources
      documents TEXT NOT NULL,        -- JSON DocumentItem[]
      applied_at TEXT NOT NULL,
      status TEXT NOT NULL,
      stage_entered_at TEXT NOT NULL,
      verified_income INTEGER,
      field_report TEXT,
      ri_note TEXT,
      ri_recommendation TEXT,
      decision_reason TEXT,
      certificate_no TEXT,
      return_count INTEGER NOT NULL DEFAULT 0
    );

    -- Append-only audit trail. Never updated or deleted by the app.
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY,
      app_id INTEGER NOT NULL REFERENCES applications(id),
      at TEXT NOT NULL,
      actor_id INTEGER,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT NOT NULL,
      action TEXT NOT NULL,
      note TEXT,
      ai_suggestion_id INTEGER REFERENCES ai_suggestions(id),
      ai_agreed INTEGER
    );
    CREATE INDEX IF NOT EXISTS events_app ON events(app_id, at);

    -- Every AI suggestion shown to an officer, kept for audit and impact measurement.
    CREATE TABLE IF NOT EXISTS ai_suggestions (
      id INTEGER PRIMARY KEY,
      app_id INTEGER NOT NULL REFERENCES applications(id),
      kind TEXT NOT NULL,
      source TEXT NOT NULL,
      model TEXT,
      input TEXT,
      output TEXT NOT NULL,
      latency_ms INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
}

type AppRow = Omit<Application, "income_sources" | "documents"> & { income_sources: string; documents: string };

export function rowToApp(row: AppRow): Application {
  return {
    ...row,
    income_sources: JSON.parse(row.income_sources),
    documents: JSON.parse(row.documents),
  };
}

export function getApp(db: DB, id: number): Application | undefined {
  const row = db.prepare("SELECT * FROM applications WHERE id = ?").get(id) as AppRow | undefined;
  return row && rowToApp(row);
}

export function listApps(db: DB): Application[] {
  return (db.prepare("SELECT * FROM applications ORDER BY applied_at").all() as AppRow[]).map(rowToApp);
}

export function getEvents(db: DB, appId: number): HistoryEvent[] {
  return db
    .prepare(
      `SELECT id, app_id, at, actor_name, actor_role, from_status, to_status, action, note, ai_suggestion_id, ai_agreed
       FROM events WHERE app_id = ? ORDER BY at, id`,
    )
    .all(appId) as HistoryEvent[];
}

export function getUserById(db: DB, id: number): User | undefined {
  return db.prepare("SELECT id, username, name, role, area FROM users WHERE id = ?").get(id) as User | undefined;
}
