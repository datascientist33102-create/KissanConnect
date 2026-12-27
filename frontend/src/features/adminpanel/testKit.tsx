import type { User } from "firebase/auth";
import type { ComponentType } from "react";
import { Route, Routes } from "react-router-dom";
import { DISTRICTS, openPage } from "../../test/openPage";

/** Only for tests: a whole panel with fixed answers of the server, and what was sent to it. */
const user = { uid: "u1", getIdToken: async () => "token" } as User;

export const refuse = (code: string, status = 409) => () => Response.json({ code, error: "no" }, { status });

export function openPanel(Panel: ComponentType, at: string, role: string, answers: Record<string, unknown>) {
  const fetcher = openPage(
    <Routes>
      <Route path="panel/:name/:tab?" element={<Panel />} />
    </Routes>,
    { "/v1/me": { role, email: "a@example.com", profile: { fullName: "Tester" } }, "/v1/districts": DISTRICTS, ...answers },
    { at, session: { status: "ready", user } },
  );
  return {
    /** Everything that was not only read. */
    sent: () =>
      fetcher.mock.calls
        .filter(([, options]) => (options?.method ?? "GET") !== "GET")
        .map(([url, options]) => ({
          url,
          method: options?.method,
          body: options?.body === undefined ? undefined : JSON.parse(String(options.body)),
        })),
    asked: (start: string) => fetcher.mock.calls.filter(([url]) => url.startsWith(`/api/v1${start}`)),
  };
}

/** jsdom has no dialogs that open and close. */
export function addDialogs() {
  HTMLDialogElement.prototype.showModal = function open() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
}
