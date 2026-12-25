import type { ApplicationListItem, Severity, Status } from "../../../shared/types.ts";
import { STATUS, STEPS } from "../hi.ts";

/** Four-step progress bar. Compact on cards, labelled on the detail page. */
export function Stepper({ status, labelled = false }: { status: Status; labelled?: boolean }) {
  const idx = STEPS.findIndex((s) => s.key === status);
  const done = status === "approved" || status === "rejected";
  return (
    <ol className={`stepper ${labelled ? "labelled" : ""}`} aria-label={`चरण: ${STATUS[status]}`}>
      {STEPS.map((s, i) => {
        const state = done || i < idx ? "done" : i === idx ? "current" : status === "returned_to_applicant" && i === 0 ? "paused" : "todo";
        return (
          <li key={s.key} className={state}>
            <span className="dot">{state === "done" ? "✓" : i + 1}</span>
            {labelled && <span className="step-label">{s.short}</span>}
          </li>
        );
      })}
    </ol>
  );
}

export function StatusPill({ status }: { status: Status }) {
  return <span className={`pill status-${status}`}>{STATUS[status]}</span>;
}

export function DeadlineBadge({ item }: { item: ApplicationListItem }) {
  const a = item.attention;
  if (item.status === "approved" || item.status === "rejected") return null;
  if (a.overdue) return <span className="badge danger">{-a.days_left} दिन विलंब</span>;
  if (a.days_left <= 3) return <span className="badge warn">{a.days_left === 0 ? "आज अंतिम दिन" : `${a.days_left} दिन शेष`}</span>;
  return <span className="badge calm">{a.days_left} दिन शेष</span>;
}

export const SEV_LABEL: Record<Severity, string> = { high: "गंभीर", medium: "ध्यान दें", low: "सामान्य" };

export function SevDot({ s }: { s: Severity }) {
  return <span className={`sev sev-${s}`} aria-label={SEV_LABEL[s]} />;
}
