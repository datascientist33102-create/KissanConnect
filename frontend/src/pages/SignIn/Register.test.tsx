import { configure, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { User } from "firebase/auth";
import { useState } from "react";
import { AuthContext } from "../../app/auth";
import { openPage, refuse } from "../../features/fields/testKit";
import { setLanguage, startI18n } from "../../lib/i18n";
import { readDraft } from "./draft";
import SignIn from "./SignIn";

const firebase = vi.hoisted(() => ({
  signIn: vi.fn(),
  register: vi.fn(),
  passwordNeeds: vi.fn(),
  signInWith: vi.fn(),
  resetPassword: vi.fn(),
}));
vi.mock("../../lib/firebase", () => firebase);
vi.mock("../../lib/firebaseConfig", () => ({ firebaseConfig: {}, firebaseReady: true }));
configure({ asyncUtilTimeout: 10_000 });
vi.setConfig({ testTimeout: 40_000 });
beforeAll(() => startI18n("en"));

const PERSON = { uid: "n1", getIdToken: async () => "token" } as unknown as User;
let enter: () => void;
function Page() {
  const [user, setUser] = useState<User | null>(null);
  enter = () => setUser(PERSON);
  return (
    <AuthContext.Provider value={{ status: "ready", user }}>
      <SignIn />
    </AuthContext.Provider>
  );
}
beforeEach(() => {
  sessionStorage.clear();
  vi.stubEnv("VITE_SIGN_IN_WITH", "google,x");
  Object.values(firebase).forEach((mock) => mock.mockReset());
  firebase.register.mockImplementation(async () => {
    enter();
    return PERSON.uid;
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const refusal = (code: string) => Object.assign(new Error(code), { code: `auth/${code}` });
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const open = (answers = {}) => openPage(<Page />, answers, { path: "/sign-in", at: "/sign-in" });
async function register(password: string) {
  await press("Create a new account");
  await userEvent.type(screen.getByLabelText("Email"), "new@example.com");
  await userEvent.type(screen.getByLabelText("Password"), password);
  await press("Create account");
}
const FARM = { level: 1, name: "You and your farm" };
async function fillFarm() {
  await userEvent.type(screen.getByLabelText("Name (needed)"), "Bilal Ahmad");
  await screen.findByRole("option", { name: "Sahiwal" });
  await userEvent.selectOptions(screen.getByLabelText("District (needed)"), "sahiwal");
}

test.each(["abcdefgh", "12345678", "pass 123", " a b c d", "کسان1234"])("eight characters are enough: '%s'", async (password) => {
  open();
  await register(password);
  expect(await screen.findByRole("heading", FARM)).toBeVisible();
  expect(firebase.register).toHaveBeenCalledWith("new@example.com", password);
});

test("a shorter password is refused beside its field, with the count, before anything is sent", async () => {
  open();
  await register("1234567");
  expect(screen.getByRole("alert")).toHaveTextContent("This password has 7 characters. It needs at least 8.");
  expect(screen.getByLabelText("Password")).toBeInvalid();
  expect(firebase.register).not.toHaveBeenCalled();
  await userEvent.type(screen.getByLabelText("Password"), "8");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("stricter rules of the project are named one by one", async () => {
  firebase.register.mockRejectedValue(refusal("password-does-not-meet-requirements"));
  firebase.passwordNeeds.mockResolvedValue([{ need: "min", value: 10 }, { need: "upper" }]);
  open();
  await register("abcdefgh");
  expect(await screen.findByRole("alert")).toHaveTextContent("This password still needs: at least 10 characters · a capital letter (A-Z)");
  expect(screen.getByLabelText("Password")).toBeInvalid();
});

test.each([
  ["email-already-in-use", "Email", "An account already uses this email. Sign in instead."],
  ["invalid-email", "Email", "This email address is not complete. Please check it."],
])("%s is explained beside the email", async (code, label, text) => {
  firebase.register.mockRejectedValue(refusal(code));
  open();
  await register("abcdefgh");
  expect(await screen.findByRole("alert")).toHaveTextContent(text);
  expect(screen.getByLabelText(label)).toBeInvalid();
});

test("the password can be shown and hidden", async () => {
  open();
  const field = screen.getByLabelText("Password");
  await press("Show password");
  expect(field).toHaveAttribute("type", "text");
  await press("Hide password");
  expect(field).toHaveAttribute("type", "password");
});

test("the farm details are saved to the new account, which then opens its panel", async () => {
  const sent = open({ "PATCH /api/v1/me": { role: "farmer", profile: {} } });
  await register("abcdefgh");
  await screen.findByRole("heading", FARM);
  expect(screen.queryByRole("button", { name: "Do this later" })).toBeNull();
  await fillFarm();
  await userEvent.type(screen.getByLabelText("Land (acres)"), "12.5");
  await userEvent.selectOptions(screen.getByLabelText("Main crop"), "wheat");
  await userEvent.type(screen.getByLabelText("Latitude (north)"), "30.6612");
  await userEvent.type(screen.getByLabelText("Longitude (east)"), "73.1045");
  await press("Save and go on");
  await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent("/panel"));
  expect(sent).toEqual([
    {
      method: "PATCH",
      path: "/api/v1/me",
      body: {
        fullName: "Bilal Ahmad", phone: "", district: "sahiwal", village: "", primaryCrop: "wheat",
        landAcres: 12.5, farmLocation: { lat: 30.6612, lon: 73.1045 }, language: "en",
      },
    },
  ]);
  expect(readDraft()).toBeNull();
});

test("without a name, or with one coordinate only, nothing is sent", async () => {
  const sent = open();
  await register("abcdefgh");
  await screen.findByRole("heading", FARM);
  await press("Save and go on");
  expect(screen.getByLabelText("Name (needed)")).toBeInvalid();
  await fillFarm();
  await userEvent.type(screen.getByLabelText("Latitude (north)"), "30.66");
  await press("Save and go on");
  expect(screen.getByLabelText("Longitude (east)")).toBeInvalid();
  expect(sent).toEqual([]);
});

test("when saving fails, the words stay, also after a reload, and can be sent again or later", async () => {
  open({ "PATCH /api/v1/me": refuse(503, "database_unavailable") });
  await register("abcdefgh");
  await screen.findByRole("heading", FARM);
  await fillFarm();
  await press("Save and go on");
  expect(await screen.findByText(/Your account exists, but these details are not saved yet/)).toBeVisible();
  expect(screen.getByLabelText("Name (needed)")).toHaveValue("Bilal Ahmad");
  expect(readDraft()).toMatchObject({ uid: "n1", values: { fullName: "Bilal Ahmad", district: "sahiwal" } });
  expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
  await press("Do this later");
  await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent("/panel"));
});

test("a reload brings back what was typed, but only for the same person", async () => {
  const draft = { uid: "f1", skippable: false, values: { fullName: "Bilal", district: "lahore" } };
  sessionStorage.setItem("kc-farm-draft", JSON.stringify(draft));
  openPage(<SignIn />, {}, { path: "/sign-in", at: "/sign-in" });
  expect(await screen.findByLabelText("Name (needed)")).toHaveValue("Bilal");
  await waitFor(() => expect(screen.getByLabelText("District (needed)")).toHaveValue("lahore"));
  document.body.replaceChildren();
  sessionStorage.setItem("kc-farm-draft", JSON.stringify({ ...draft, uid: "somebody-else" }));
  openPage(<SignIn />, {}, { path: "/sign-in", at: "/sign-in" });
  await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent("/panel"));
});

test("a place outside Pakistan is explained beside the numbers", async () => {
  open({ "PATCH /api/v1/me": refuse(422, "farm_outside_region") });
  await register("abcdefgh");
  await screen.findByRole("heading", FARM);
  await fillFarm();
  await userEvent.type(screen.getByLabelText("Latitude (north)"), "28.6");
  await userEvent.type(screen.getByLabelText("Longitude (east)"), "77.2");
  await press("Save and go on");
  expect(await screen.findByRole("alert")).toHaveTextContent("This place is not in Pakistan.");
  expect(screen.getByLabelText("Latitude (north)")).toHaveValue(28.6);
});

test("the location button fills both numbers", async () => {
  const getCurrentPosition = (done: PositionCallback) =>
    done({ coords: { latitude: 30.6612345, longitude: 73.1045678, accuracy: 12.4 } } as GeolocationPosition);
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { geolocation: { getCurrentPosition } }));
  open();
  await register("abcdefgh");
  await screen.findByRole("heading", FARM);
  await press("Use my location");
  expect(await screen.findByText(/correct to about 12 metres/)).toBeVisible();
  expect(screen.getByLabelText("Latitude (north)")).toHaveValue(30.66123);
  expect(screen.getByLabelText("Longitude (east)")).toHaveValue(73.10457);
});

test("without the setting there are no buttons for other services", () => {
  vi.stubEnv("VITE_SIGN_IN_WITH", "");
  open();
  expect(screen.queryByRole("button", { name: /Continue with/ })).toBeNull();
});

test("the first visit with Google leads to the farm step, which can wait", async () => {
  firebase.signInWith.mockImplementation(async () => {
    enter();
    return { uid: PERSON.uid, name: "Bilal Ahmad", isNew: true };
  });
  open();
  await press("Continue with Google");
  expect(await screen.findByRole("heading", FARM)).toBeVisible();
  expect(firebase.signInWith).toHaveBeenCalledWith("google");
  expect(screen.getByLabelText("Name (needed)")).toHaveValue("Bilal Ahmad");
  await press("Do this later");
  await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent("/panel"));
});

test("somebody who used Google before goes straight on", async () => {
  firebase.signInWith.mockImplementation(async () => {
    enter();
    return { uid: PERSON.uid, name: "", isNew: false };
  });
  open();
  await press("Continue with Google");
  await waitFor(() => expect(screen.getByTestId("address")).toHaveTextContent("/panel"));
});

test.each([
  ["popup-blocked", /Google: Your browser blocked the sign-in window/],
  ["account-exists-with-different-credential", /This email already has an account here/],
  ["operation-not-allowed", /not switched on yet/],
  ["invalid-credential", /That did not work/],
])("%s is explained", async (code, text) => {
  firebase.signInWith.mockRejectedValue(refusal(code));
  open();
  await press("Continue with Google");
  expect(await screen.findByRole("alert")).toHaveTextContent(text);
});

test("closing the window of the service is no error, in Urdu too", async () => {
  await setLanguage("ur");
  firebase.signInWith.mockRejectedValue(refusal("popup-closed-by-user"));
  open();
  await press("X سے جاری رکھیں");
  await waitFor(() => expect(screen.getByRole("button", { name: "X سے جاری رکھیں" })).toBeEnabled());
  expect(firebase.signInWith).toHaveBeenCalledWith("x");
  expect(screen.queryByRole("alert")).toBeNull();
  await setLanguage("en");
});
