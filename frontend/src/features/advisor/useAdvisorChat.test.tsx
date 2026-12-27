import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { ApiError } from "../../lib/api";
import { useAdvisorChat } from "./useAdvisorChat";

type Reply = { status?: number; body: unknown };
const open = { guestsAllowed: true, captchaRequired: false };

function mockApi(config: object, replies: Reply[] = []) {
  const sent: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, options?: RequestInit) => {
      if (url === "/api/advisor/config") return Response.json(config);
      sent.push(JSON.parse(String(options?.body)));
      const { status = 200, body } = replies.shift()!;
      return Response.json(body, { status });
    }),
  );
  return sent;
}

function render() {
  const client = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useAdvisorChat(), { wrapper }).result;
}

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

test("never sends chat history to the server (R-03)", async () => {
  const sent = mockApi(open, [{ body: { answer: "One" } }, { body: { answer: "Two" } }]);
  const chat = render();
  await act(() => chat.current.sendQuestion("first"));
  await act(() => chat.current.sendQuestion("second"));
  expect(chat.current.messages).toHaveLength(4);
  for (const body of sent) expect(Object.keys(body).sort()).toEqual(["question", "sessionId"]);
});

test("keeps the error code and drops the unanswered question", async () => {
  mockApi(open, [{ status: 429, body: { error: "Limit", code: "daily_limit_reached" } }]);
  const chat = render();
  let delivered: boolean | undefined;
  await act(async () => {
    delivered = await chat.current.sendQuestion("hello");
  });
  expect(delivered).toBe(false);
  expect((chat.current.error as ApiError).code).toBe("daily_limit_reached");
  expect(chat.current.messages).toEqual([]);
});

test("guests need a fresh CAPTCHA token for every question (R-02)", async () => {
  const sent = mockApi({ guestsAllowed: true, captchaRequired: true }, [{ body: { answer: "Hi" } }]);
  const chat = render();
  await waitFor(() => expect(chat.current.blocked).toBe(true));
  act(() => chat.current.captcha.onToken("token-1"));
  await act(() => chat.current.sendQuestion("hello"));
  expect(sent[0].turnstileToken).toBe("token-1");
  expect(chat.current.blocked).toBe(true);
  expect(chat.current.captcha.round).toBe(1);
});

test("guests are told to sign in when guest chat is off", async () => {
  mockApi({ guestsAllowed: false, captchaRequired: false });
  const chat = render();
  await waitFor(() => expect(chat.current.captcha.signInRequired).toBe(true));
  expect(chat.current.blocked).toBe(true);
});
