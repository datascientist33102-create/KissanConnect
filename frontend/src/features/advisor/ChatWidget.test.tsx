import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import en from "../../locales/en/common.json";
import ur from "../../locales/ur/common.json";
import { startI18n } from "../../lib/i18n";
import { topicIn, topicOf, type Topic } from "./ask";
import ChatWidget from "./ChatWidget";

let sent: { question: string }[];
let reply: () => Response | Promise<Response>;

beforeAll(() => startI18n("en"));
beforeEach(() => {
  sent = [];
  reply = () => Response.json({ answer: "Look at the **lower** leaves." });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, options?: RequestInit) => {
      if (url === "/api/advisor/config") return Response.json({ guestsAllowed: true, captchaRequired: false });
      sent.push(JSON.parse(String(options?.body)));
      return reply();
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

const open = (path = "/weather") =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <main id="main" tabIndex={-1} />
        <ChatWidget />
      </MemoryRouter>
    </QueryClientProvider>,
  );
const box = () => screen.getByRole("textbox", { name: "Ask about your field" });
const send = () => screen.getByRole("button", { name: "Ask" });

test("nothing is asked from the server before somebody uses the box", () => {
  open();
  expect(fetch).not.toHaveBeenCalled();
  expect(screen.queryByRole("region", { name: "Answer" })).toBeNull();
});

test("an empty box asks the question that fits the page", async () => {
  open("/mandi");
  expect(box()).toHaveAttribute("placeholder", en.ask.suggest.mandi);
  await userEvent.click(send());
  expect(await screen.findByText("lower")).toBeVisible();
  expect(sent.map(({ question }) => question)).toEqual([en.ask.suggest.mandi]);
  // The farmer is on that page already.
  expect(screen.queryByRole("link", { name: /^Show me/ })).toBeNull();
});

test("an own question is answered in a card with the page that shows more", async () => {
  open();
  await userEvent.type(box(), "My cotton has pink larvae{Enter}");
  expect(await screen.findByText("lower")).toBeVisible();
  expect(sent).toHaveLength(1);
  expect(box()).toHaveValue("");
  const link = screen.getByRole("link", { name: "Show me: Pink bollworm on cotton" });
  expect(link).toHaveAttribute("href", "/cotton");
  await userEvent.click(link);
  expect(screen.queryByRole("region", { name: "Answer" })).toBeNull();
  expect(screen.getByRole("main")).toHaveFocus();
});

test("Escape closes the answer and the focus is back in the box", async () => {
  open();
  await userEvent.type(box(), "hello{Enter}");
  await screen.findByText("lower");
  await userEvent.click(screen.getByRole("link", { name: en.ask.more }).parentElement!);
  screen.getByRole("button", { name: en.ask.close }).focus();
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("region", { name: "Answer" })).toBeNull();
  expect(box()).toHaveFocus();
});

test("after a fault the words stay in the box and no old answer is shown", async () => {
  open();
  await userEvent.type(box(), "first{Enter}");
  await screen.findByText("lower");
  reply = () => Response.json({ code: "advisor_unavailable" }, { status: 503 });
  await userEvent.type(box(), "second{Enter}");
  expect(await screen.findByRole("alert")).toHaveTextContent(en.errors.advisor_unavailable);
  expect(screen.queryByText("lower")).toBeNull();
  await waitFor(() => expect(box()).toHaveValue("second"));
});

test("the microphone opens the large voice button with its note about privacy", async () => {
  vi.stubGlobal("webkitSpeechRecognition", class {});
  open();
  await userEvent.click(screen.getByRole("button", { name: en.ask.speak }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Speak your question" })).toHaveFocus());
  expect(screen.getByText(/We do not keep your voice/)).toBeVisible();
  expect(sent).toEqual([]);
});

test.each([
  ["/", "farm"],
  ["/farm/1", "farm"],
  ["/cotton", "cotton"],
  ["/about", "farm"],
])("%s suggests a question about %s", (path, topic) => expect(topicOf(path)).toBe(topic));

test.each([
  ["Will it rain this week?", "weather"],
  ["منڈی کا نرخ کیا ہے؟", "mandi"],
  ["گلابی سنڈی کب آتی ہے؟", "cotton"],
  ["Which government loan can I get?", "schemes"],
  ["hello", undefined],
])("%s is about %s", (question, topic) => expect(topicIn(question)).toBe(topic));

test("every topic has a question in both languages", () => {
  for (const topic of Object.keys(en.ask.suggest) as Topic[]) expect(ur.ask.suggest[topic]).toBeTruthy();
});
