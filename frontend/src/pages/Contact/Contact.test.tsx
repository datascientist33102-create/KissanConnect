import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setLanguage, startI18n } from "../../lib/i18n";
import { down, openPage } from "../../test/openPage";
import Contact from "./Contact";

beforeAll(() => startI18n("en"));
afterEach(() => vi.unstubAllGlobals());

async function write() {
  await userEvent.type(screen.getByLabelText("Name"), "Test");
  await userEvent.type(screen.getByLabelText("Email"), "test@example.com");
  await userEvent.type(screen.getByLabelText("Message"), "The weather page is useful.");
  await userEvent.click(screen.getByRole("button", { name: "Send message" }));
}

test("a message is sent with its language and the empty trap for bots", async () => {
  const fetcher = openPage(<Contact />, { "/v1/contact": {} });
  await write();
  expect(await screen.findByText("Message received. Thank you.")).toBeVisible();
  expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({
    name: "Test",
    email: "test@example.com",
    message: "The weather page is useful.",
    website: "",
    language: "en",
  });
});

test("after a fault the words are still there", async () => {
  openPage(<Contact />, { "/v1/contact": down });
  await write();
  expect(await screen.findByRole("alert")).toBeVisible();
  expect(screen.getByLabelText("Message")).toHaveValue("The weather page is useful.");
});

test("the form is in Urdu too", async () => {
  await setLanguage("ur");
  openPage(<Contact />);
  expect(screen.getByRole("button", { name: "پیغام بھیجیں" })).toBeVisible();
  await setLanguage("en");
});
