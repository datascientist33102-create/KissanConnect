export async function api(path, { token, ...options } = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(`/api${path}`, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const failure = new Error(payload.error || `Request failed (${response.status})`);
    failure.code = payload.code;
    failure.requestId = payload.requestId;
    throw failure;
  }
  return payload;
}

export const money = (value) =>
  Number(value).toLocaleString("en-PK", { maximumFractionDigits: 2 });
