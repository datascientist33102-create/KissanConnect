import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../app/auth";

type Answer = unknown | (() => Response | Promise<Response>);
type Session = Parameters<typeof AuthContext.Provider>[0]["value"];

export const down = () => Response.json({ code: "database_unavailable" }, { status: 503 });
export const never = () => new Promise<Response>(() => undefined);

/** Shows one page with fixed answers of the server. The longest address that fits is used. */
export function openPage(page: ReactElement, answers: Record<string, Answer> = {}, { at = "/", session }: { at?: string; session?: Session } = {}) {
  const fetcher = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async (url) => {
    const key = Object.keys(answers)
      .filter((start) => url.startsWith(`/api${start}`))
      .sort((a, b) => b.length - a.length)[0];
    if (key === undefined) return down();
    const answer = answers[key];
    return typeof answer === "function" ? (answer as () => Response)() : Response.json(answer);
  });
  vi.stubGlobal("fetch", fetcher);
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={session ?? { status: "ready", user: null }}>
        <MemoryRouter initialEntries={[at]}>{page}</MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
  return fetcher;
}

const district = (id: string, en: string, ur: string, province: string, supportLevel: string) => ({
  id,
  name: { en, ur },
  province,
  supportLevel,
  lat: 30,
  lon: 70,
});
export const DISTRICTS = {
  districts: [
    district("quetta", "Quetta", "کوئٹہ", "balochistan", "preview"),
    district("lahore", "Lahore", "لاہور", "punjab", "preview"),
    district("attock", "Attock", "اٹک", "punjab", "preview"),
    district("hunza", "Hunza", "ہنزہ", "gilgit-baltistan", "basic"),
  ],
};
