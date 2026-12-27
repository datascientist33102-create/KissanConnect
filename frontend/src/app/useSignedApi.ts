import { useCallback } from "react";
import { api } from "../lib/api";
import { useAuth } from "./auth";

type Options = Omit<NonNullable<Parameters<typeof api>[1]>, "token">;

/** `api` with the current farmer's sign-in token. Use it only on signed-in pages. */
export function useSignedApi() {
  const { user } = useAuth();
  return useCallback(
    async <T>(path: string, options: Options = {}) => {
      const token = await user?.getIdToken();
      return api<T>(path, { ...options, token });
    },
    [user],
  );
}
