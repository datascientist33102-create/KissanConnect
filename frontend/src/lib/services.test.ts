// @vitest-environment node
import type { User } from "firebase/auth";
import { headersFor } from "../../security-headers.js";
import { offeredServices, serviceOf } from "./services";

const user = (...ids: string[]) => ({ providerData: ids.map((providerId) => ({ providerId })) }) as User;

test("only known services get a button, in the order of the setting", () => {
  expect(offeredServices("x, Google,google,myspace,toString")).toEqual(["x", "google"]);
  expect(offeredServices("")).toEqual([]);
});

test("somebody with a password is asked for the password, others for their service", () => {
  expect(serviceOf(user("google.com", "password"))).toBeUndefined();
  expect(serviceOf(user("twitter.com"))).toBe("x");
  expect(serviceOf({} as User)).toBeUndefined();
});

const DOMAIN = "farm-1.firebaseapp.com";
const rules = (settings: Record<string, string>) => headersFor(settings)["Content-Security-Policy"];

test("the security rules open for the sign-in window only when a service is offered", () => {
  const closed = rules({ VITE_FIREBASE_AUTH_DOMAIN: DOMAIN, VITE_SIGN_IN_WITH: "" });
  expect(closed).toBe(rules({}));
  expect(closed).not.toContain("apis.google.com");
  const open = rules({ VITE_FIREBASE_AUTH_DOMAIN: DOMAIN, VITE_SIGN_IN_WITH: "google" });
  expect(open).toContain("script-src 'self' https://challenges.cloudflare.com https://apis.google.com;");
  expect(open).toContain(`frame-src https://challenges.cloudflare.com https://${DOMAIN};`);
  expect(open).not.toContain("*");
});

test.each(["your_project.firebaseapp.com", "a.example; script-src *", "*.firebaseapp.com", "a.example/x"])(
  "the setting %s cannot add a rule",
  (domain) => expect(rules({ VITE_FIREBASE_AUTH_DOMAIN: domain, VITE_SIGN_IN_WITH: "google" })).toBe(rules({})),
);
