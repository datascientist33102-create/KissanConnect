import type { User } from "firebase/auth";

/** Other services that can say who somebody is: their names, and their ids inside Firebase. */
const SERVICES = {
  google: { name: "Google", id: "google.com" },
  facebook: { name: "Facebook", id: "facebook.com" },
  x: { name: "X", id: "twitter.com" },
  microsoft: { name: "Microsoft", id: "microsoft.com" },
  apple: { name: "Apple", id: "apple.com" },
} as const;
export type Service = keyof typeof SERVICES;

export const serviceName = (service: Service) => SERVICES[service].name;

/** The buttons to show, in the order of VITE_SIGN_IN_WITH. A service that is not switched on in
 * Firebase would only fail, so nothing is shown unless the setting names it. */
export function offeredServices(setting: string | undefined = import.meta.env.VITE_SIGN_IN_WITH): Service[] {
  const names = (setting ?? "").split(",").map((name) => name.trim().toLowerCase());
  return [...new Set(names)].filter((name): name is Service => Object.keys(SERVICES).includes(name));
}

/** The service of somebody who has no password here. Undefined for people with a password. */
export function serviceOf(user: User): Service | undefined {
  const ids = (user.providerData ?? []).map((entry) => entry.providerId);
  if (ids.includes("password")) return undefined;
  return (Object.keys(SERVICES) as Service[]).find((service) => ids.includes(SERVICES[service].id));
}
