import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "vite";

// The headers a web server must send with the built site. `vite preview` sends them too, so the
// browser tests run under the same rules. docs/RUNBOOK.md explains how to set them on a host.
const policy = {
  "default-src": ["'self'"],
  "script-src": ["'self'", "https://challenges.cloudflare.com"],
  // React and the map set style attributes.
  "style-src": ["'self'", "'unsafe-inline'"],
  "img-src": ["'self'", "data:", "blob:", "https://tiles.maps.eox.at", "https://tiles.openfreemap.org"],
  "font-src": ["'self'"],
  "connect-src": [
    "'self'",
    "https://identitytoolkit.googleapis.com",
    "https://securetoken.googleapis.com",
    "https://tiles.maps.eox.at",
    "https://tiles.openfreemap.org",
  ],
  "worker-src": ["'self'", "blob:"],
  "frame-src": ["https://challenges.cloudflare.com"],
  "object-src": ["'none'"],
  "base-uri": ["'none'"],
  "form-action": ["'self'"],
  "frame-ancestors": ["'none'"],
};

/**
 * What "Continue with Google" and the other services need, and only when VITE_SIGN_IN_WITH names one.
 * The window itself is a page of its own, so these rules do not cover it.
 */
function popupSources({ VITE_SIGN_IN_WITH: services, VITE_FIREBASE_AUTH_DOMAIN: domain }) {
  // One plain host name: nothing in a setting can add another rule.
  if (!services?.trim() || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(domain ?? "")) return {};
  return {
    // Google's small script that carries messages between our page and the frame below.
    "script-src": ["https://apis.google.com"],
    // A hidden page of our own Firebase project. It tells our page that the window has finished.
    "frame-src": [`https://${domain}`],
  };
}

export function headersFor(settings) {
  const extra = popupSources(settings);
  return {
    "Content-Security-Policy": Object.entries(policy)
      .map(([name, values]) => [name, ...values, ...(extra[name] ?? [])].join(" "))
      .join("; "),
    "Permissions-Policy": "geolocation=(self), microphone=(self), camera=(), payment=()",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Content-Type-Options": "nosniff",
  };
}

// The same settings as the website itself gets: the variables of the host win over the .env file.
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export default headersFor(loadEnv("production", root, "VITE_"));
