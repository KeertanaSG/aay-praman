// The "what to do now" panel for each workflow step: AI help on top, the officer's decision below.
// AI output is always shown as a suggestion the officer can edit or ignore; only buttons change state.

import { useState } from "react";
import type {
  AiKind,
  AiSuggestion,
  ApplicationListItem,
  DecisionDraftOutput,
  DocCheckOutput,
  FieldChecklistOutput,
  FieldReportOutput,
  RiSummaryOutput,
} from "../../../shared/types.ts";
import { api, type Detail } from "../api.ts";
import { inr } from "../hi.ts";
import { useSession } from "../session.tsx";
import { SevDot } from "./Bits.tsx";
import { ConfirmButton, MicButton } from "./Controls.tsx";

type Act = (body: Record<string, unknown>) => Promise<void>;

interface PanelProps {
  data: Detail;
  act: Act;
  busy: boolean;
}

function latest<T>(data: Detail, kind: AiKind): AiSuggestion<T> | null {
  return (data.suggestions.find((s) => s.kind === kind) as AiSuggestion<T> | undefined) ?? null;
}

/** Fetches an AI suggestion on demand and keeps the most recent one. */
function useAi<T>(data: Detail, kind: AiKind) {
  const [sugg, setSugg] = useState<AiSuggestion<T> | null>(() => latest<T>(data, kind));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const run = async (body: Record<string, unknown> = {}) => {
    setLoading(true);
    setError("");
    try {
      const r = await api.ai(data.item.id, kind, body);
      setSugg(r.suggestion as AiSuggestion<T>);
      return r.suggestion as AiSuggestion<T>;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally {
      setLoading(false);
    }
  };
  return { sugg, loading, error, run };
}

function AiBox({
  title,
  button,
  loading,
  error,
  sugg,
  onRun,
  children,
}: {
  title: string;
  button: string;
  loading: boolean;
  error: string;
  sugg: AiSuggestion | null;
  onRun: () => void;
  children?: React.ReactNode;
}) {
  const { aiEnabled } = useSession();
  return (
    <div className="ai-box">
      <div className="ai-head">
        <span className="ai-tag">AI सहायक</span>
        <strong>{title}</strong>
      </div>
      {sugg && children}
      {sugg && (
        <p className="ai-foot">
          {sugg.source === "claude" ? "AI सुझाव" : "नियम-आधारित सुझाव (AI उपलब्ध नहीं)"} — अंतिम निर्णय आपका है। जाँचकर ही उपयोग करें।
        </p>
      )}
      {error && <p className="error">{error}</p>}
      <button type="button" className="btn ai" onClick={onRun} disabled={loading}>
        {loading ? "AI सोच रहा है…" : sugg ? "फिर से बनाएँ" : button}
      </button>
      {!aiEnabled && !sugg && <p className="muted small">AI कुंजी सेट नहीं है — नियम-आधारित जाँच दिखाई जाएगी।</p>}
    </div>
  );
}

// ---------- Step 1: document check (Lekhpal) ----------

export function DocumentCheckPanel({ data, act, busy }: PanelProps) {
  const ai = useAi<DocCheckOutput>(data, "doc_check");
  const [note, setNote] = useState("");
  const out = ai.sugg?.output;

  const run = async () => {
    const s = await ai.run();
    if (s && s.output.message_to_applicant && !note) setNote(s.output.message_to_applicant);
  };

  return (
    <>
      <AiBox title="दस्तावेज़ों की जाँच" button="AI से दस्तावेज़ जाँच कराएँ" {...ai} onRun={run}>
        {out && (
          <>
            <p>{out.summary}</p>
            {out.issues.length > 0 && (
              <ul className="issues">
                {out.issues.map((i, k) => (
                  <li key={k}>
                    <SevDot s={i.severity} /> {i.text}
                  </li>
                ))}
              </ul>
            )}
            <p className="ai-suggest">
              सुझाव: <strong>{out.suggested_action === "forward" ? "स्थलीय जाँच हेतु आगे बढ़ाएँ" : "आवेदक को लौटाएँ"}</strong>
            </p>
          </>
        )}
      </AiBox>

      <label className="field">
        आवेदक को संदेश / टिप्पणी <span className="muted small">(लौटाने पर आवश्यक — SMS में जाएगा)</span>
        <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="जैसे: कृपया खतौनी की प्रति जमा करें" />
      </label>
      <div className="actions">
        <button className="btn primary" disabled={busy} onClick={() => act({ action: "forward", note, ai_suggestion_id: ai.sugg?.id })}>
          ✓ दस्तावेज़ ठीक — स्थलीय जाँच हेतु आगे
        </button>
        <button className="btn warn" disabled={busy} onClick={() => act({ action: "return_applicant", note, ai_suggestion_id: ai.sugg?.id })}>
          ↩ आवेदक को लौटाएँ
        </button>
      </div>
    </>
  );
}

// ---------- Step 2: field verification (Lekhpal) ----------

export function FieldPanel({ data, act, busy }: PanelProps) {
  const app = data.item;
  const checklist = useAi<FieldChecklistOutput>(data, "field_checklist");
  const draft = useAi<FieldReportOutput>(data, "field_report");
  const [notes, setNotes] = useState("");
  const [income, setIncome] = useState<string>(app.verified_income?.toString() ?? "");
  const [report, setReport] = useState(app.field_report ?? "");
  const [backNote, setBackNote] = useState("");

  const makeReport = async () => {
    const s = await draft.run({ notes, ...(income ? { verified_income: Number(income) } : {}) });
    if (s) {
      setReport(s.output.report);
      if (!income) setIncome(String(s.output.verified_income_estimate));
    }
  };
  const c = checklist.sugg?.output;

  return (
    <>
      <AiBox title="जाँच से पहले — क्या पूछें, क्या देखें" button="इस आवेदन के लिए प्रश्न सूची बनाएँ" {...checklist} onRun={() => checklist.run()}>
        {c && (
          <div className="checklist">
            <h4>परिवार से पूछें</h4>
            <ul>
              {c.questions.map((q, i) => (
                <li key={i}>
                  <label>
                    <input type="checkbox" /> {q}
                  </label>
                </li>
              ))}
            </ul>
            <h4>मौके पर देखें</h4>
            <ul>
              {c.observe.map((q, i) => (
                <li key={i}>
                  <label>
                    <input type="checkbox" /> {q}
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )}
      </AiBox>

      <label className="field">
        <span className="row-between">
          जाँच के नोट्स <span className="muted small">(जैसे बोलें वैसे लिखें — हिंदी/हिंग्लिश)</span>
          <MicButton onText={(t) => setNotes((n) => (n ? n + " " : "") + t)} />
        </span>
        <textarea
          rows={4}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="जैसे: 2 bigha khet, gehu dhan, beta Surat me kaam karta hai 12000 mahina bhejta hai…"
        />
      </label>

      <div className="ai-box slim">
        <div className="ai-head">
          <span className="ai-tag">AI सहायक</span>
          <strong>नोट्स से औपचारिक आख्या बनाएँ</strong>
        </div>
        {draft.sugg && draft.sugg.output.discrepancies.length > 0 && (
          <ul className="issues">
            {draft.sugg.output.discrepancies.map((d, i) => (
              <li key={i}>
                <SevDot s="medium" /> {d}
              </li>
            ))}
          </ul>
        )}
        {draft.error && <p className="error">{draft.error}</p>}
        <button className="btn ai" onClick={makeReport} disabled={draft.loading || (!notes.trim() && !income)}>
          {draft.loading ? "AI आख्या लिख रहा है…" : "आख्या का मसौदा बनाएँ"}
        </button>
      </div>

      <label className="field">
        सत्यापित वार्षिक आय (₹) <span className="req">*</span>
        <input inputMode="numeric" value={income} onChange={(e) => setIncome(e.target.value.replace(/[^\d]/g, ""))} placeholder={`घोषित: ${app.declared_income}`} />
        {income && <span className="muted small">{inr(Number(income))} · घोषित {inr(app.declared_income)}</span>}
      </label>
      <label className="field">
        स्थलीय जाँच आख्या <span className="req">*</span>
        <textarea rows={6} value={report} onChange={(e) => setReport(e.target.value)} placeholder="आख्या यहाँ लिखें या ऊपर AI से मसौदा बनाकर सुधारें" />
      </label>
      <div className="actions">
        <ConfirmButton
          className="btn primary"
          disabled={busy || !income || report.trim().length < 20}
          confirmText={`पुष्टि: आय ${inr(Number(income))} — जमा करें`}
          onConfirm={() =>
            act({ action: "submit_report", verified_income: Number(income), field_report: report, ai_suggestion_id: draft.sugg?.id })
          }
        >
          ✓ आख्या जमा करें — राजस्व निरीक्षक को भेजें
        </ConfirmButton>
      </div>
      <details className="secondary">
        <summary>दस्तावेज़ जाँच पर वापस भेजें</summary>
        <textarea rows={2} value={backNote} onChange={(e) => setBackNote(e.target.value)} placeholder="कारण" />
        <button className="btn ghost" disabled={busy} onClick={() => act({ action: "send_back", send_back_to: "document_check", note: backNote })}>
          वापस भेजें
        </button>
      </details>
    </>
  );
}

// ---------- Step 3: Revenue Inspector review ----------

/** Hook returning the RI summary AI box and its latest suggestion (shared by steps 3 and 4). */
function useRiSummary(data: Detail) {
  const ai = useAi<RiSummaryOutput>(data, "ri_summary");
  const out = ai.sugg?.output;
  const REC = { approve: "स्वीकृति", reject: "अस्वीकृति", return: "पुनः जाँच हेतु लौटाना" };
  return {
    sugg: ai.sugg,
    node: (
      <AiBox title="पूरी फ़ाइल का सार और जोखिम" button="AI से फ़ाइल का सार बनाएँ" {...ai} onRun={() => ai.run()}>
        {out && (
          <>
            <p>{out.summary}</p>
            {out.risks.length > 0 && (
              <>
                <h4>ध्यान देने योग्य</h4>
                <ul className="issues">
                  {out.risks.map((r, i) => (
                    <li key={i}>
                      <SevDot s="medium" /> {r}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="ai-suggest">
              सुझाव: <strong>{REC[out.suggested_recommendation]}</strong> — {out.reasoning}
            </p>
          </>
        )}
      </AiBox>
    ),
  };
}

export function RiPanel({ data, act, busy }: PanelProps) {
  const summary = useRiSummary(data);
  const [rec, setRec] = useState<"approve" | "reject" | "">("");
  const [note, setNote] = useState("");
  return (
    <>
      {summary.node}
      <fieldset className="field radio-row">
        <legend>आपकी संस्तुति</legend>
        <label className={rec === "approve" ? "on" : ""}>
          <input type="radio" name="rec" checked={rec === "approve"} onChange={() => setRec("approve")} /> स्वीकृति योग्य
        </label>
        <label className={rec === "reject" ? "on" : ""}>
          <input type="radio" name="rec" checked={rec === "reject"} onChange={() => setRec("reject")} /> अस्वीकृति योग्य
        </label>
      </fieldset>
      <label className="field">
        आख्या / टिप्पणी <span className="req">*</span>
        <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="जैसे: लेखपाल की आख्या से सहमत, आय सत्यापित" />
      </label>
      <div className="actions">
        <button
          className="btn primary"
          disabled={busy || !rec || !note.trim()}
          onClick={() => act({ action: "recommend", recommendation: rec, note, ai_suggestion_id: summary.sugg?.id })}
        >
          ✓ संस्तुति सहित तहसीलदार को भेजें
        </button>
        <button
          className="btn warn"
          disabled={busy}
          onClick={() => act({ action: "send_back", send_back_to: "field_verification", note, ai_suggestion_id: summary.sugg?.id })}
        >
          ↩ लेखपाल को पुनः जाँच हेतु लौटाएँ
        </button>
      </div>
    </>
  );
}

// ---------- Step 4: Tehsildar decision ----------

export function DecisionPanel({ data, act, busy }: PanelProps) {
  const app = data.item;
  const summary = useRiSummary(data);
  const draft = useAi<DecisionDraftOutput>(data, "decision_draft");
  const [decision, setDecision] = useState<"approve" | "reject" | "">(app.ri_recommendation ?? "");
  const [reason, setReason] = useState("");
  const [order, setOrder] = useState("");
  const [sms, setSms] = useState("");
  const [backTo, setBackTo] = useState<"ri_review" | "field_verification">("ri_review");

  const makeDraft = async () => {
    const s = await draft.run({ decision, reason });
    if (s) {
      setOrder(s.output.order_text);
      setSms(s.output.citizen_message);
    }
  };
  const note = [order, sms && `आवेदक को संदेश: ${sms}`].filter(Boolean).join("\n\n") || reason;

  return (
    <>
      <div className={`ri-callout ${app.ri_recommendation}`}>
        राजस्व निरीक्षक की संस्तुति: <strong>{app.ri_recommendation === "approve" ? "स्वीकृति" : "अस्वीकृति"}</strong>
        {app.ri_note && <p>“{app.ri_note}”</p>}
      </div>
      {summary.node}

      <fieldset className="field radio-row">
        <legend>आपका निर्णय</legend>
        <label className={decision === "approve" ? "on" : ""}>
          <input type="radio" name="dec" checked={decision === "approve"} onChange={() => setDecision("approve")} /> स्वीकृत करें
        </label>
        <label className={decision === "reject" ? "on" : ""}>
          <input type="radio" name="dec" checked={decision === "reject"} onChange={() => setDecision("reject")} /> अस्वीकृत करें
        </label>
      </fieldset>
      {decision === "reject" && (
        <label className="field">
          अस्वीकृति का कारण <span className="req">*</span>
          <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="जैसे: सत्यापित आय EWS सीमा से अधिक" />
        </label>
      )}

      {decision && (
        <div className="ai-box slim">
          <div className="ai-head">
            <span className="ai-tag">AI सहायक</span>
            <strong>आदेश और आवेदक को संदेश का मसौदा</strong>
          </div>
          {draft.error && <p className="error">{draft.error}</p>}
          <button className="btn ai" onClick={makeDraft} disabled={draft.loading || (decision === "reject" && !reason.trim())}>
            {draft.loading ? "AI मसौदा लिख रहा है…" : "मसौदा बनाएँ"}
          </button>
        </div>
      )}
      {(order || sms) && (
        <>
          <label className="field">
            आदेश
            <textarea rows={4} value={order} onChange={(e) => setOrder(e.target.value)} />
          </label>
          <label className="field">
            आवेदक को SMS
            <textarea rows={3} value={sms} onChange={(e) => setSms(e.target.value)} />
          </label>
        </>
      )}

      <div className="actions">
        {decision === "approve" && (
          <ConfirmButton className="btn primary" disabled={busy} confirmText="पुष्टि करें — प्रमाण पत्र जारी होगा" onConfirm={() => act({ action: "approve", note })}>
            ✓ स्वीकृत करें — आय {inr(app.verified_income)}
          </ConfirmButton>
        )}
        {decision === "reject" && (
          <ConfirmButton
            className="btn danger"
            disabled={busy || !reason.trim()}
            confirmText="पुष्टि करें — आवेदन अस्वीकृत होगा"
            onConfirm={() => act({ action: "reject", note: `${reason}${order ? "\n\n" + note : ""}` })}
          >
            ✕ अस्वीकृत करें
          </ConfirmButton>
        )}
      </div>
      <details className="secondary">
        <summary>निर्णय से पहले पुनः जाँच हेतु लौटाएँ</summary>
        <select value={backTo} onChange={(e) => setBackTo(e.target.value as typeof backTo)}>
          <option value="ri_review">राजस्व निरीक्षक को</option>
          <option value="field_verification">लेखपाल को (स्थलीय जाँच)</option>
        </select>
        <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="क्या जाँचना है" />
        <button
          className="btn ghost"
          disabled={busy}
          onClick={() => act({ action: "send_back", send_back_to: backTo, note: reason, ai_suggestion_id: summary.sugg?.id })}
        >
          वापस भेजें
        </button>
      </details>
    </>
  );
}

// ---------- Waiting for applicant ----------

export function ReturnedPanel({ data, act, busy }: PanelProps) {
  const lastReturn = [...data.events].reverse().find((e) => e.action === "return_applicant");
  return (
    <>
      <p>आवेदक को लौटाया गया{lastReturn?.note ? `: “${lastReturn.note}”` : ""}</p>
      <p className="muted small">जब आवेदक जन सेवा केंद्र पर कमी पूरी कर दे, तब इसे पुनः दस्तावेज़ जाँच में लें।</p>
      <div className="actions">
        <button className="btn primary" disabled={busy} onClick={() => act({ action: "resubmitted", note: "आवेदक ने कमी पूरी की" })}>
          आवेदक ने दस्तावेज़ जमा किए — पुनः जाँचें
        </button>
      </div>
    </>
  );
}

export function panelFor(item: ApplicationListItem) {
  switch (item.status) {
    case "document_check":
      return DocumentCheckPanel;
    case "field_verification":
      return FieldPanel;
    case "ri_review":
      return RiPanel;
    case "tehsildar_decision":
      return DecisionPanel;
    case "returned_to_applicant":
      return ReturnedPanel;
    default:
      return null;
  }
}
