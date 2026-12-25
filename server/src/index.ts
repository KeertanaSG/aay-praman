import express from "express";
import fs from "node:fs";
import path from "node:path";
import { aiEnabled, MODEL } from "./ai.ts";
import { createApp } from "./app.ts";
import { openDb } from "./db.ts";
import { seedIfEmpty } from "./seed.ts";

const PORT = Number(process.env.PORT ?? 3001);
const prod = process.env.NODE_ENV === "production";
const secret = process.env.SESSION_SECRET ?? (prod ? "" : "dev-secret");
if (!secret) throw new Error("SESSION_SECRET must be set in production");

const db = openDb();
seedIfEmpty(db);

const app = createApp(db, { sessionSecret: secret, allowReset: process.env.ALLOW_DEMO_RESET !== "false" });

// In production the API also serves the built web client.
const dist = path.resolve("client/dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: "1h", index: false }));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
}

app.listen(PORT, () => {
  console.log(`आय प्रमाण पत्र workflow API on http://localhost:${PORT}`);
  console.log(aiEnabled ? `AI: ${MODEL}` : "AI: off (no ANTHROPIC_API_KEY) — rule-based assistance only");
});
