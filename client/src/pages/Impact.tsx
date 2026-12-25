import { useEffect, useState } from "react";
import type { Stats } from "../../../shared/types.ts";
import { ACTIVE_STAGES } from "../../../shared/types.ts";
import { api } from "../api.ts";
import { STATUS } from "../hi.ts";
import { useSession } from "../session.tsx";

export default function Impact() {
  const { logout } = useSession();
  const [s, setS] = useState<Stats | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.stats().then(setS).catch((e) => setError(e.message));
  }, []);
  if (error) return <p className="error">{error}</p>;
  if (!s) return <p className="muted">लोड हो रहा है…</p>;

  const maxPending = Math.max(1, ...ACTIVE_STAGES.map((k) => s.pending_by_stage[k]));
  const agreeRate = s.ai.with_action ? Math.round((100 * s.ai.agreed) / s.ai.with_action) : null;

  return (
    <div className="impact">
      <section className="tiles">
        <div className="tile">
          <strong>{s.avg_days_to_dispose ?? "—"}</strong>
          <span>औसत निस्तारण समय (दिन, पिछले 30 दिन)</span>
        </div>
        <div className={`tile ${s.overdue ? "danger" : ""}`}>
          <strong>{s.overdue}</strong>
          <span>समय-सीमा पार लंबित</span>
        </div>
        <div className="tile">
          <strong>{s.disposed_last_30}</strong>
          <span>निस्तारित (30 दिन)</span>
        </div>
        <div className="tile">
          <strong>{s.returns}</strong>
          <span>लौटाए गए (कुल)</span>
        </div>
      </section>

      <section className="panel">
        <h3>किस चरण पर कितने लंबित</h3>
        <p className="muted small">जहाँ फ़ाइलें रुक रही हैं, वहीं सबसे पहले ध्यान दें।</p>
        <ul className="bars">
          {ACTIVE_STAGES.map((k) => (
            <li key={k}>
              <span className="bar-label">{STATUS[k]}</span>
              <span className="bar">
                <span style={{ width: `${(100 * s.pending_by_stage[k]) / maxPending}%` }} />
              </span>
              <span className="bar-n">{s.pending_by_stage[k]}</span>
              <span className="muted small bar-avg">{s.avg_days_in_stage[k] != null ? `औसत ${s.avg_days_in_stage[k]} दिन` : ""}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <h3>AI सहायता का उपयोग</h3>
        <dl className="kv">
          <dt>AI सुझाव माँगे गए</dt>
          <dd>{s.ai.suggestions}</dd>
          <dt>सुझाव के बाद लिए गए निर्णय</dt>
          <dd>{s.ai.with_action}</dd>
          <dt>अधिकारी AI सुझाव से सहमत</dt>
          <dd>{agreeRate == null ? "—" : `${agreeRate}%`}</dd>
        </dl>
        <p className="muted small">
          सहमति दर बहुत कम हो तो AI सुझाव गलत हैं; 100% के पास हो तो जाँचें कि अधिकारी बिना पढ़े तो नहीं मान रहे। दोनों की समीक्षा होनी चाहिए।
        </p>
      </section>

      <section className="panel">
        <h3>डेमो</h3>
        <p className="muted small">मूल्यांकन के लिए: सारे आवेदन प्रारंभिक स्थिति में लौटाएँ।</p>
        <button
          className="btn ghost"
          onClick={() => {
            if (confirm("सारा डेमो डेटा रीसेट करें?")) api.reset().finally(logout);
          }}
        >
          डेमो डेटा रीसेट करें
        </button>
      </section>
    </div>
  );
}
