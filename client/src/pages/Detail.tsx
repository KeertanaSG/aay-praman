import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { STAGE_ROLE } from "../../../shared/types.ts";
import { api, type Detail as DetailData } from "../api.ts";
import { DeadlineBadge, SevDot, StatusPill, Stepper } from "../components/Bits.tsx";
import { panelFor } from "../components/StagePanels.tsx";
import { ACTION, DOC, ROLE, SOURCES, STATUS, dateHi, inr } from "../hi.ts";

export default function Detail() {
  const { id } = useParams();
  const nav = useNavigate();
  const [data, setData] = useState<DetailData | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");

  const load = useCallback(() => api.detail(Number(id)).then(setData).catch((e) => setError(e.message)), [id]);
  useEffect(() => {
    load();
  }, [load]);

  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError("");
    try {
      const r = await api.act(Number(id), body);
      setToast(`हो गया — अब: ${STATUS[r.status as keyof typeof STATUS]}`);
      await load();
      window.scrollTo({ top: 0, behavior: "smooth" });
      setTimeout(() => setToast(""), 4000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!data) return error ? <p className="error">{error}</p> : <p className="muted">लोड हो रहा है…</p>;
  const a = data.item;
  const Panel = data.allowed_actions.length ? panelFor(a) : null;
  const owner = (STAGE_ROLE as Record<string, keyof typeof ROLE>)[a.status];

  return (
    <div className="detail">
      <button className="btn ghost small back" onClick={() => nav(-1)}>
        ← वापस
      </button>
      {toast && <div className="toast">{toast}</div>}

      <section className="panel head">
        <div className="row-between">
          <div>
            <h2>{a.applicant_name}</h2>
            <p className="muted">
              {a.gender === "F" ? "पत्नी/पुत्री" : "पुत्र"} {a.father_name} · {a.age} वर्ष · ग्राम {a.village}
            </p>
          </div>
          <DeadlineBadge item={a} />
        </div>
        <Stepper status={a.status} labelled />
        <div className="row-between small">
          <StatusPill status={a.status} />
          <span className="muted">
            आवेदन सं. {a.app_no} · {dateHi(a.applied_at)}
          </span>
        </div>
      </section>

      <div className="detail-grid">
        <div className="col-work">
          {Panel ? (
            <section className="panel work" key={a.status}>
              <h3>अभी क्या करना है — {STATUS[a.status]}</h3>
              {error && <p className="error">{error}</p>}
              <Panel data={data} act={act} busy={busy} />
            </section>
          ) : (
            <section className="panel">
              {a.status === "approved" ? (
                <p className="ok-banner">
                  ✓ प्रमाण पत्र जारी — सं. <strong>{a.certificate_no}</strong>, प्रमाणित आय {inr(a.verified_income)}
                </p>
              ) : a.status === "rejected" ? (
                <p className="no-banner">✕ अस्वीकृत — {a.decision_reason?.split("\n")[0]}</p>
              ) : (
                <p className="muted">यह आवेदन अभी {owner ? ROLE[owner] : "आवेदक"} के पास है। आप केवल देख सकते हैं।</p>
              )}
            </section>
          )}

          <section className="panel">
            <h3>इतिहास</h3>
            <ol className="timeline">
              {[...data.events].reverse().map((e) => (
                <li key={e.id}>
                  <div className="tl-head">
                    <strong>{ACTION[e.action] ?? e.action}</strong>
                    <span className="muted small">{dateHi(e.at)}</span>
                  </div>
                  <div className="muted small">
                    {e.actor_name}
                    {e.actor_role in ROLE && ` (${ROLE[e.actor_role as keyof typeof ROLE]})`}
                    {e.ai_agreed != null && <span className="ai-mini">{e.ai_agreed ? "AI सुझाव से सहमत" : "AI सुझाव से भिन्न निर्णय"}</span>}
                  </div>
                  {e.note && <p className="tl-note">{e.note}</p>}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="col-info">
          {a.flags.length > 0 && (
            <section className="panel">
              <h3>नियम-आधारित जाँच</h3>
              <ul className="issues">
                {a.flags.map((f) => (
                  <li key={f.code}>
                    <SevDot s={f.severity} /> {f.message}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="panel">
            <h3>आय विवरण</h3>
            <dl className="kv">
              <dt>प्रयोजन</dt>
              <dd>{a.purpose}</dd>
              <dt>व्यवसाय</dt>
              <dd>{a.occupation}</dd>
              <dt>परिवार के सदस्य</dt>
              <dd>{a.family_members}</dd>
              <dt>भूमि</dt>
              <dd>{a.land_hectare ? `${a.land_hectare} हेक्टेयर` : "नहीं"}</dd>
              {Object.entries(a.income_sources)
                .filter(([, v]) => v > 0)
                .map(([k, v]) => (
                  <Frag key={k} k={`आय — ${SOURCES[k]}`} v={inr(v)} />
                ))}
              <dt>घोषित वार्षिक आय</dt>
              <dd>
                <strong>{inr(a.declared_income)}</strong>
              </dd>
              <dt>सत्यापित वार्षिक आय</dt>
              <dd>
                <strong>{inr(a.verified_income)}</strong>
              </dd>
            </dl>
            {a.field_report && (
              <>
                <h4>लेखपाल की आख्या</h4>
                <p className="quote">{a.field_report}</p>
              </>
            )}
          </section>

          <section className="panel">
            <h3>संलग्न दस्तावेज़</h3>
            <ul className="docs">
              {a.documents.map((d) => (
                <li key={d.type} className={d.provided ? "yes" : "no"}>
                  <span>{d.provided ? "✓" : "✕"}</span> {DOC[d.type]}
                  {d.note && <em> — {d.note}</em>}
                </li>
              ))}
            </ul>
          </section>

          <section className="panel">
            <h3>संपर्क</h3>
            <dl className="kv">
              <dt>मोबाइल</dt>
              <dd>
                <a href={`tel:${a.mobile}`}>{a.mobile}</a>
              </dd>
              <dt>आधार</dt>
              <dd>XXXX XXXX {a.aadhaar_last4}</dd>
              <dt>तहसील / ज़िला</dt>
              <dd>
                {a.tehsil}, {a.district}
              </dd>
            </dl>
          </section>
          <Link to="/" className="btn ghost block">
            कार्य सूची पर जाएँ
          </Link>
        </div>
      </div>
    </div>
  );
}

function Frag({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </>
  );
}
