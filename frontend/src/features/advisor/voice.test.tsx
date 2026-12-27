import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import i18n, { setLanguage, startI18n } from "../../lib/i18n";
import Conversation from "./Conversation";
import { findVoice, splitForSpeech, withoutMarkdown } from "./speech";
import { useAdvisorChat } from "./useAdvisorChat";
import { SEND_DELAY_MS } from "./useSpokenQuestion";

class FakeRecognition {
  static all: FakeRecognition[] = [];
  static get last() {
    return FakeRecognition.all.at(-1)!;
  }
  lang = "";
  onresult?: (event: unknown) => void;
  onerror?: (event: { error: string }) => void;
  onend?: () => void;
  start = vi.fn();
  stop = vi.fn(() => this.onend?.());
  abort = vi.fn();
  constructor() {
    FakeRecognition.all.push(this);
  }
  say(...parts: string[]) {
    act(() => this.onresult?.({ results: parts.map((transcript) => [{ transcript }]) }));
  }
  end(error?: string) {
    act(() => {
      if (error) this.onerror?.({ error });
      this.onend?.();
    });
  }
}

class FakeUtterance {
  lang = "";
  voice?: { lang: string };
  onend?: () => void;
  onerror?: () => void;
  constructor(public text: string) {}
}

const spoken: FakeUtterance[] = [];
const speech = Object.assign(new EventTarget(), {
  voices: [] as { lang: string }[],
  getVoices: () => speech.voices,
  speak: vi.fn((utterance: FakeUtterance) => spoken.push(utterance)),
  cancel: vi.fn(),
});

let sent: { question: string }[];
let answer: string;
let access: object;

const button = (key: string) => screen.getByRole("button", { name: i18n.t(key, { ns: "advisor" }) });
const text = (key: string) => i18n.t(key, { ns: "advisor" });
const box = () => screen.getByRole("textbox");
const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

const Chat = () => <Conversation chat={useAdvisorChat()} />;

async function openChat() {
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <Chat />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await flush();
  return view;
}

async function ask(words: string) {
  fireEvent.click(button("voice.speak"));
  FakeRecognition.last.say(words);
  FakeRecognition.last.end();
  await flush(SEND_DELAY_MS);
  await flush();
}

beforeAll(() => startI18n("en"));
beforeEach(async () => {
  await setLanguage("en");
  vi.useFakeTimers();
  FakeRecognition.all = [];
  spoken.length = 0;
  speech.voices = [{ lang: "en-GB" }, { lang: "ur_PK" }];
  speech.speak.mockClear();
  speech.cancel.mockClear();
  sent = [];
  answer = "Look at the field.";
  access = { guestsAllowed: true, captchaRequired: false };
  vi.stubGlobal("webkitSpeechRecognition", FakeRecognition);
  vi.stubGlobal("speechSynthesis", speech);
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, options?: RequestInit) => {
      if (url === "/api/advisor/config") return Response.json(access);
      sent.push(JSON.parse(String(options?.body)));
      return Response.json({ answer });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  localStorage.clear();
});

test("a spoken question is shown, sent by itself and answered aloud", async () => {
  await openChat();
  fireEvent.click(button("voice.speak"));
  expect(screen.getByText(text("voice.listening"))).toBeVisible();
  FakeRecognition.last.say("when to", " water wheat");
  expect(box()).toHaveValue("when to water wheat");
  fireEvent.click(button("voice.finish"));
  expect(screen.getByText(text("voice.sending"))).toBeVisible();
  await flush(SEND_DELAY_MS - 1);
  expect(sent).toEqual([]);
  await flush(1);
  await flush();
  expect(sent.map((body) => body.question)).toEqual(["when to water wheat"]);
  expect(spoken.map((part) => [part.text, part.voice?.lang])).toEqual([["Look at the field.", "en-GB"]]);
  act(() => spoken[0].onend?.());
  expect(button("voice.listen")).toBeVisible();
});

test("cancel keeps the words in the box, and new speech replaces them", async () => {
  await openChat();
  fireEvent.click(button("voice.speak"));
  FakeRecognition.last.say("wrong words");
  FakeRecognition.last.end();
  fireEvent.click(button("voice.cancel"));
  await flush(SEND_DELAY_MS * 2);
  expect(sent).toEqual([]);
  expect(box()).toHaveValue("wrong words");
  fireEvent.click(button("voice.speak"));
  FakeRecognition.last.say("right words");
  expect(box()).toHaveValue("right words");
});

test("typed words are kept in front of spoken ones, and editing stops the sending", async () => {
  await openChat();
  fireEvent.change(box(), { target: { value: "Cotton:" } });
  fireEvent.click(button("voice.speak"));
  FakeRecognition.last.say("curled leaves");
  FakeRecognition.last.end();
  expect(box()).toHaveValue("Cotton: curled leaves");
  fireEvent.change(box(), { target: { value: "Cotton: yellow leaves" } });
  await flush(SEND_DELAY_MS * 2);
  expect(sent).toEqual([]);
});

test("a typed question is not answered aloud until Listen is pressed", async () => {
  await openChat();
  fireEvent.change(box(), { target: { value: "hello" } });
  fireEvent.click(button("send"));
  await flush();
  expect(spoken).toEqual([]);
  fireEvent.click(button("voice.listen"));
  expect(spoken).toHaveLength(1);
  fireEvent.click(button("voice.stopReading"));
  expect(speech.cancel).toHaveBeenCalled();
  expect(button("voice.listen")).toBeVisible();
});

test.each([
  ["not-allowed", "denied"],
  ["service-not-allowed", "denied"],
  ["no-speech", "silent"],
  ["audio-capture", "microphone"],
  ["network", "network"],
  ["something-new", "failed"],
  [undefined, "silent"],
])("the error %s is explained and nothing is sent", async (error, key) => {
  await openChat();
  fireEvent.click(button("voice.speak"));
  FakeRecognition.last.end(error);
  expect(screen.getByRole("alert")).toHaveTextContent(text(`voice.errors.${key}`));
  await flush(SEND_DELAY_MS * 2);
  expect(sent).toEqual([]);
  expect(button("voice.speak")).toBeEnabled();
});

test("Urdu is tried with a second language tag before giving up", async () => {
  await setLanguage("ur");
  await openChat();
  fireEvent.click(button("voice.speak"));
  FakeRecognition.last.end("language-not-supported");
  expect(FakeRecognition.all.map((item) => item.lang)).toEqual(["ur-PK", "ur-IN"]);
  FakeRecognition.last.end("language-not-supported");
  expect(screen.getByRole("alert")).toHaveTextContent(text("voice.errors.language"));
});

test("without speech recognition there is no microphone button", async () => {
  vi.stubGlobal("webkitSpeechRecognition", undefined);
  await openChat();
  expect(screen.queryByRole("button", { name: text("voice.speak") })).toBeNull();
  expect(box()).toBeVisible();
});

test("an Urdu answer is never read with an English voice", async () => {
  speech.voices = [{ lang: "en-US" }];
  answer = "اپنا کھیت دیکھیں۔";
  await openChat();
  await ask("hello");
  expect(sent).toHaveLength(1);
  expect(spoken).toEqual([]);
  expect(screen.getByText(text("voice.noVoice.ur"))).toBeVisible();
  expect(screen.queryByRole("button", { name: text("voice.listen") })).toBeNull();
});

test("voices that load late are still used", async () => {
  speech.voices = [];
  await openChat();
  await flush(SEND_DELAY_MS);
  fireEvent.change(box(), { target: { value: "hello" } });
  fireEvent.click(button("send"));
  await flush();
  expect(screen.getByText(text("voice.noVoice.en"))).toBeVisible();
  speech.voices = [{ lang: "en-US" }];
  act(() => void speech.dispatchEvent(new Event("voiceschanged")));
  expect(button("voice.listen")).toBeVisible();
});

test("closing the chat stops the microphone and the voice", async () => {
  const reading = await openChat();
  await ask("hello");
  expect(button("voice.stopReading")).toBeVisible();
  speech.cancel.mockClear();
  reading.unmount();
  expect(speech.cancel).toHaveBeenCalledTimes(1);

  const listening = await openChat();
  fireEvent.click(button("voice.speak"));
  listening.unmount();
  expect(FakeRecognition.last.abort).toHaveBeenCalled();
});

test("the voice stops when listening starts", async () => {
  await openChat();
  await ask("hello");
  speech.cancel.mockClear();
  fireEvent.click(button("voice.speak"));
  expect(speech.cancel).toHaveBeenCalledTimes(1);
});

test("a spoken question waits for the check of guests", async () => {
  access = { guestsAllowed: true, captchaRequired: true };
  vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "site");
  let pass: ((token: string) => void) | undefined;
  window.turnstile = {
    render: (_, options) => {
      pass = options.callback as typeof pass;
      return "widget";
    },
    remove: () => undefined,
  };
  const append = vi.spyOn(document.head, "append").mockImplementation((script) => {
    (script as HTMLScriptElement).onload?.(new Event("load"));
  });
  await openChat();
  await flush();
  await ask("hello");
  expect(sent).toEqual([]);
  expect(screen.getByText(text("voice.waiting"))).toBeVisible();
  act(() => pass?.("token-1"));
  await flush();
  expect(sent).toEqual([expect.objectContaining({ question: "hello", turnstileToken: "token-1" })]);
  append.mockRestore();
  vi.unstubAllEnvs();
  delete window.turnstile;
});

test("the privacy note is there before and during the first use only", async () => {
  const first = await openChat();
  expect(screen.getByText(text("voice.privacy"))).toBeVisible();
  fireEvent.click(button("voice.speak"));
  expect(screen.getByText(text("voice.privacy"))).toBeVisible();
  fireEvent.click(button("voice.finish"));
  expect(screen.queryByText(text("voice.privacy"))).toBeNull();
  first.unmount();
  await openChat();
  expect(screen.queryByText(text("voice.privacy"))).toBeNull();
});

test("text is cleaned and split for the voice", () => {
  expect(withoutMarkdown("## Rust\n- **Look** at [this](https://x.pk)\n- `Now`")).toBe("Rust\nLook at this\nNow");
  expect(splitForSpeech("One. Two?\nتین۔ چار")).toEqual(["One.", "Two?", "تین۔", "چار"]);
  const long = splitForSpeech("word ".repeat(100));
  expect(long.length).toBeGreaterThan(2);
  expect(long.every((part) => part.length <= 180)).toBe(true);
  expect(long.join(" ")).toBe("word ".repeat(100).trim());
  expect(findVoice([{ lang: "en-US" }] as SpeechSynthesisVoice[], "ur")).toBeUndefined();
});
