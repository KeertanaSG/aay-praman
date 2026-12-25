import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { ApplicationListItem, Status } from "../../../shared/types.ts";
import { STAGE_ROLE } from "../../../shared/types.ts";
import { api } from "../api.ts";
import { DeadlineBadge, Stepper, StatusPill } from "../components/Bits.tsx";
import { inr } from "../hi.ts";
import { useSession } from "../session.tsx";

type View = "mine" | "all" | "closed";

export default function Dashboard() {
  const { user } = useSession();
  const [items, setItems] = useState<ApplicationListItem[] | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>("mine");
  const [query, setQuery] = useState("");

  useEffect(() => {
    api.list().then((r) => setItems(r.items)).catch((e) => setError(e.message));
  }, []);

  const isMine = (s: Status) =>
    (STAGE_ROLE as Record<string, string>)[s] === user.role || (user.role === "lekhpal" && s === "returned_to_applicant");
  const closed = (s: Status) => s === "approved" || s === "rejected";

  const mine = useMemo(() => (items ?? []).filter((a) => isMine(a.status)), [items]);
  const shown = useMemo(() => {
    const base =
      view === "mine" ? mine : view === "closed" ? (items ?? []).filter((a) => closed(a.status)) : (items ?? []).filter((a) => !closed(a.status));
    const q = query.trim();
    return q ? base.filter((a) => a.applicant_name.includes(q) || a.app_no.includes(q) || a.village.includes(q)) : base;
  }, [items, mine, view, query]);

  if (error) return <p className="error">{error}</p>;
  if (!items) return <p className="muted">लोड हो रहा है…</p>;

  const urgent = mine.filter((a) => a.attention.overdue || a.attention.days_left <= 3).length;
  const overdue = mine.filter((a) => a.attention.overdue).length;
  const flagged = mine.filter((a) => a.flags.some((f) => f.severity === "high")).length;

  return (
    <>
      <section className="tiles">
        <Tile n={mine.length} label="मेरे पास लंबित" />
        <Tile n={urgent} label="3 दिन में समय-सीमा" tone={urgent ? "warn" : undefined} />
        <Tile n={overdue} label="समय-सीमा पार" tone={overdue ? "danger" : undefined} />
        <Tile n={flagged} label="गंभीर कमी वाले" />
      </section>

      <div className="toolbar">
        <div className="seg" role="tablist">
          <button className={view === "mine" ? "on" : ""} onClick={() => setView("mine")}>
            मेरी कार्य सूची ({mine.length})
          </button>
          <button className={view === "all" ? "on" : ""} onClick={() => setView("all")}>
            सभी लंबित
          </button>
          <button className={view === "closed" ? "on" : ""} onClick={() => setView("closed")}>
            निस्तारित
          </button>
        </div>
        <input className="search" placeholder="नाम, ग्राम या आवेदन संख्या खोजें" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      {view === "mine" && shown.length > 0 && <p className="muted small">सबसे ज़रूरी आवेदन ऊपर हैं — समय-सीमा, कमियाँ और लौटाए गए आवेदन के आधार पर।</p>}

      <ul className="cards">
        {shown.map((a, i) => (
          <li key={a.id}>
            <Link to={`/a/${a.id}`} className={`card ${a.attention.overdue ? "edge-danger" : a.attention.days_left <= 3 ? "edge-warn" : ""}`}>
              <div className="card-top">
                <div>
                  <h3>
                    {view === "mine" && i === 0 && !closed(a.status) && <span className="first">पहले यह</span>}
                    {a.applicant_name}
                  </h3>
                  <p className="muted small">
                    {a.village} · {a.purpose} · घोषित आय {inr(a.declared_income)}
                  </p>
                </div>
                <DeadlineBadge item={a} />
              </div>
              <div className="card-mid">
                <Stepper status={a.status} />
                <StatusPill status={a.status} />
              </div>
              {(a.attention.reasons.length > 0 || a.flags.length > 0) && !closed(a.status) && (
                <div className="chips">
                  {a.attention.reasons.map((r) => (
                    <span key={r} className="chip">
                      {r}
                    </span>
                  ))}
                  {a.flags.length > 0 && !a.attention.reasons.some((r) => r.includes("गंभीर")) && <span className="chip">{a.flags.length} बिंदु जाँचें</span>}
                </div>
              )}
              <p className="app-no">आवेदन सं. {a.app_no}</p>
            </Link>
          </li>
        ))}
        {shown.length === 0 && (
          <li className="empty">{view === "mine" ? "आपके पास कोई लंबित आवेदन नहीं है" : "कोई आवेदन नहीं मिला"}</li>
        )}
      </ul>
    </>
  );
}

function Tile({ n, label, tone }: { n: number; label: string; tone?: "warn" | "danger" }) {
  return (
    <div className={`tile ${tone ?? ""}`}>
      <strong>{n.toLocaleString("hi-IN")}</strong>
      <span>{label}</span>
    </div>
  );
}
