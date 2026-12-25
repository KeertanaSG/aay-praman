import { useState, type FormEvent } from "react";
import { api } from "../api.ts";

const DEMO = [
  { u: "lekhpal", label: "लेखपाल", hint: "दस्तावेज़ व स्थलीय जाँच" },
  { u: "kanungo", label: "राजस्व निरीक्षक", hint: "आख्या व संस्तुति" },
  { u: "tehsildar", label: "तहसीलदार", hint: "अंतिम निर्णय" },
];

export default function Login({ onLogin }: { onLogin: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e?: FormEvent, u = username, p = password) => {
    e?.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.login(u, p);
      onLogin();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <div className="login-card">
        <div className="brand-mark big">आ</div>
        <h1>आय प्रमाण पत्र कार्य सहायक</h1>
        <p className="muted">लेखपाल, राजस्व निरीक्षक एवं तहसीलदार के लिए</p>
        <form onSubmit={submit}>
          <label>
            उपयोगकर्ता नाम
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" autoComplete="username" required />
          </label>
          <label>
            पासवर्ड
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          </label>
          {error && <p className="error">{error}</p>}
          <button className="btn primary block" disabled={busy}>
            {busy ? "प्रवेश हो रहा है…" : "प्रवेश करें"}
          </button>
        </form>
        <div className="demo">
          <p className="muted small">डेमो खाते (पासवर्ड: demo@123) — टैप करें:</p>
          <div className="demo-grid">
            {DEMO.map((d) => (
              <button key={d.u} className="demo-btn" disabled={busy} onClick={() => submit(undefined, d.u, "demo@123")}>
                <strong>{d.label}</strong>
                <small>{d.hint}</small>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
