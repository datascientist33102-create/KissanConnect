import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { User } from "firebase/auth";
import { setLanguage, startI18n } from "../../lib/i18n";
import { down, openPage } from "../../test/openPage";
import Advisor from "./Advisor";

const config = { "/advisor/config": { guestsAllowed: true, captchaRequired: false } };
const session = { status: "ready" as const, user: { uid: "farmer", getIdToken: async () => "token" } as unknown as User };

beforeAll(() => startI18n("en"));
beforeEach(() => sessionStorage.clear());
afterEach(() => vi.unstubAllGlobals());

const box = () => screen.getByRole("textbox", { name: "Your question" });

test("a guest can take a suggested question and gets an answer", async () => {
  openPage(<Advisor />, { ...config, "/advisor": { answer: "Look at the **lower** leaves." } });
  expect(screen.getByRole("heading", { name: "What did you notice in the field?" })).toBeVisible();
  expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in?next=/advisor");
  expect(screen.queryByRole("complementary")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "How do I check wheat for yellow rust?" }));
  expect(box()).toHaveValue("How do I check wheat for yellow rust?");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByText("lower")).toBeVisible();
});

test("a fault is said and the question stays", async () => {
  openPage(<Advisor />, { ...config, "/advisor": down });
  await userEvent.type(box(), "When do I water?");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(box()).toHaveValue("When do I water?");
});

test("a signed-in farmer has saved chats, or is told that there are none", async () => {
  openPage(<Advisor />, { "/advisor/history": { sessions: [] }, "/advisor/history/": { messages: [] }, "/v1/fields": { fields: [] } }, { session });
  expect(await screen.findByRole("complementary", { name: "Saved chats" })).toBeVisible();
  expect(await screen.findByText("Your chats will appear here.")).toBeVisible();
  expect(screen.getByRole("button", { name: "New chat" })).toBeVisible();
});

test("the advisor speaks Urdu", async () => {
  await setLanguage("ur");
  openPage(<Advisor />, config);
  expect(screen.getByRole("textbox", { name: "آپ کا سوال" })).toBeVisible();
  await setLanguage("en");
});
