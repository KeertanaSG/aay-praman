import type {
  AiKind,
  AiSuggestion,
  ApplicationListItem,
  HistoryEvent,
  Stats,
  User,
} from "../../shared/types.ts";

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function request<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError("नेटवर्क उपलब्ध नहीं है — कनेक्शन जाँचें", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error ?? "कुछ गलत हुआ", res.status);
  return data as T;
}

export interface Detail {
  item: ApplicationListItem;
  events: HistoryEvent[];
  allowed_actions: string[];
  ai_kinds: AiKind[];
  suggestions: AiSuggestion[];
}

export const api = {
  me: () => request<{ user: User; ai_enabled: boolean; model: string | null }>("/api/me"),
  login: (username: string, password: string) => request<{ user: User }>("/api/login", { username, password }),
  logout: () => request("/api/logout", {}),
  list: () => request<{ items: ApplicationListItem[] }>("/api/applications"),
  detail: (id: number) => request<Detail>(`/api/applications/${id}`),
  ai: (id: number, kind: AiKind, body: Record<string, unknown> = {}) =>
    request<{ suggestion: AiSuggestion }>(`/api/applications/${id}/ai/${kind}`, body),
  act: (id: number, body: Record<string, unknown>) => request<{ status: string }>(`/api/applications/${id}/actions`, body),
  stats: () => request<Stats>("/api/stats"),
  reset: () => request("/api/demo/reset", {}),
};
