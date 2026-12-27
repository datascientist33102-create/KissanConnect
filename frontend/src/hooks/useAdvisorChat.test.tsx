import { act, renderHook, waitFor } from "@testing-library/react";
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

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

test("never sends chat history to the server (R-03)", async () => {
  const sent = mockApi(open, [{ body: { answer: "One" } }, { body: { answer: "Two" } }]);
  const { result } = renderHook(() => useAdvisorChat(null));
  await act(() => result.current.sendQuestion("first"));
  await act(() => result.current.sendQuestion("second"));
  expect(result.current.messages).toHaveLength(4);
  for (const body of sent) expect(Object.keys(body).sort()).toEqual(["question", "sessionId"]);
});

test("shows the server's error and drops the unanswered question", async () => {
  mockApi(open, [
    { status: 429, body: { error: "Today's guest limit is reached.", code: "daily_limit_reached" } },
  ]);
  const { result } = renderHook(() => useAdvisorChat(null));
  let delivered: boolean | undefined;
  await act(async () => {
    delivered = await result.current.sendQuestion("hello");
  });
  expect(delivered).toBe(false);
  expect(result.current.error).toBe("Today's guest limit is reached.");
  expect(result.current.messages).toEqual([]);
});

test("guests need a fresh CAPTCHA token for every question (R-02)", async () => {
  const sent = mockApi({ guestsAllowed: true, captchaRequired: true }, [{ body: { answer: "Hi" } }]);
  const { result } = renderHook(() => useAdvisorChat(null));
  await waitFor(() => expect(result.current.blocked).toBe(true));
  act(() => result.current.captcha.onToken("token-1"));
  await act(() => result.current.sendQuestion("hello"));
  expect(sent[0].turnstileToken).toBe("token-1");
  expect(result.current.blocked).toBe(true);
  expect(result.current.captcha.round).toBe(1);
});

test("guests are told to sign in when guest chat is off", async () => {
  mockApi({ guestsAllowed: false, captchaRequired: false });
  const { result } = renderHook(() => useAdvisorChat(null));
  await waitFor(() => expect(result.current.captcha.signInRequired).toBe(true));
  expect(result.current.blocked).toBe(true);
});
