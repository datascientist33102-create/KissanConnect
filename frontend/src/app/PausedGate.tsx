import { lazy, type ReactNode } from "react";
import { ApiError } from "../lib/api";
import { useMe } from "./useMe";

const Paused = lazy(() => import("./Paused"));

export const isPaused = (error: unknown) => error instanceof ApiError && error.code === "account_paused";

/** The server refuses a paused account everywhere. One page says so in the place of many errors. */
export default function PausedGate({ children }: { children: ReactNode }) {
  const me = useMe();
  if (!isPaused(me.error)) return children;
  return <Paused checking={me.isFetching} onCheck={() => void me.refetch()} />;
}
