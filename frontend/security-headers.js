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

export default {
  "Content-Security-Policy": Object.entries(policy)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; "),
  "Permissions-Policy": "geolocation=(self), microphone=(self), camera=(), payment=()",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
};
