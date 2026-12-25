import { createContext, useContext } from "react";
import type { User } from "../../shared/types.ts";

export interface Session {
  user: User;
  aiEnabled: boolean;
  logout: () => void;
}

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession outside provider");
  return s;
}
