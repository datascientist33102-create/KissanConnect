import { noteAnswer } from "./pwa";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly requestId?: string,
  ) {
    super(message);
  }
}

type Options = { method?: string; token?: string; body?: unknown; signal?: AbortSignal };

/** A private picture. An <img> tag cannot send the sign-in token, so it is fetched here. */
export async function apiPicture(url: string, token?: string): Promise<Blob> {
  const response = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!response.ok) throw new ApiError("Picture not available.", response.status, "picture");
  return response.blob();
}

export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const headers = new Headers();
  // For a form with files the browser writes the content type itself.
  const form = options.body instanceof FormData ? options.body : undefined;
  if (options.body !== undefined && !form) headers.set("Content-Type", "application/json");
  if (options.token) headers.set("Authorization", `Bearer ${options.token}`);
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method,
      headers,
      signal: options.signal,
      body: form ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
    });
  } catch (cause) {
    if (options.signal?.aborted) throw cause;
    throw new ApiError("Could not reach the server.", 0, "network");
  }
  noteAnswer(response);
  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload === null) {
    throw new ApiError(
      payload?.error ?? `Request failed (${response.status})`,
      response.status,
      payload?.code ?? "unknown",
      payload?.requestId,
    );
  }
  return payload as T;
}
