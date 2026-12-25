import { useEffect, useState } from "react";
import { Link, NavLink, Route, Routes } from "react-router-dom";
import { api } from "./api.ts";
import { ROLE } from "./hi.ts";
import Dashboard from "./pages/Dashboard.tsx";
import Detail from "./pages/Detail.tsx";
import Impact from "./pages/Impact.tsx";
import Login from "./pages/Login.tsx";
import { SessionContext, type Session } from "./session.tsx";

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [checking, setChecking] = useState(true);

  const logout = () => {
    api.logout().finally(() => setSession(null));
  };
  const load = () =>
    api
      .me()
      .then((r) => setSession({ user: r.user, aiEnabled: r.ai_enabled, logout }))
      .catch(() => setSession(null))
      .finally(() => setChecking(false));

  useEffect(() => {
    load();
  }, []);

  if (checking) return <div className="center muted">लोड हो रहा है…</div>;
  if (!session) return <Login onLogin={load} />;

  return (
    <SessionContext.Provider value={session}>
      <header className="topbar">
        <Link to="/" className="brand">
          <span className="brand-mark">आ</span>
          <span>
            <strong>आय प्रमाण पत्र</strong>
            <small>तहसील मोहनलालगंज, लखनऊ</small>
          </span>
        </Link>
        <div className="who">
          <span>
            {session.user.name}
            <small>{ROLE[session.user.role]}</small>
          </span>
          <button className="btn ghost small" onClick={logout}>
            लॉग आउट
          </button>
        </div>
      </header>
      <nav className="tabs">
        <NavLink to="/" end>
          कार्य सूची
        </NavLink>
        <NavLink to="/prabhav">प्रगति व प्रभाव</NavLink>
      </nav>
      <main className="page">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/a/:id" element={<Detail />} />
          <Route path="/prabhav" element={<Impact />} />
          <Route path="*" element={<Dashboard />} />
        </Routes>
      </main>
    </SessionContext.Provider>
  );
}
