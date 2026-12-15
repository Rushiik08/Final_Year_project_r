/**
 * Shared HTTP client for ASP.NET Core Identity cookie + CSRF protected backend.
 * Zero authentication tokens or passwords are stored in LocalStorage.
 */

let cachedCsrfToken = "";

async function fetchCsrfToken() {
  const resp = await fetch("/api/auth/csrf", {
    method: "GET",
    credentials: "include",
  });
  if (!resp.ok) {
    throw new Error("Could not initialize CSRF security token from backend.");
  }
  const data = await resp.json();
  cachedCsrfToken = data.token || "";
  return cachedCsrfToken;
}

export async function apiRequest(url, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const isUnsafe = !["GET", "HEAD", "OPTIONS"].includes(method);

  const headers = {
    ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
    ...(options.headers || {}),
  };

  if (isUnsafe) {
    const token = cachedCsrfToken || (await fetchCsrfToken());
    headers["X-CSRF-TOKEN"] = token;
  }

  let resp = await fetch(url, {
    ...options,
    method,
    headers,
    credentials: "include",
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  // Retry once on 400 CSRF mismatch cleanly after refreshing token
  if (isUnsafe && resp.status === 400) {
    await fetchCsrfToken();
    headers["X-CSRF-TOKEN"] = cachedCsrfToken;
    resp = await fetch(url, {
      ...options,
      method,
      headers,
      credentials: "include",
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  }

  const contentType = resp.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const payload = isJson ? await resp.json().catch(() => ({})) : await resp.text();

  if (!resp.ok) {
    const msg =
      (payload && typeof payload === "object" && (payload.error || payload.title || payload.message)) ||
      (typeof payload === "string" && payload) ||
      `Request failed (${resp.status})`;
    const err = new Error(msg);
    err.status = resp.status;
    err.payload = payload;
    throw err;
  }

  if (payload && typeof payload === "object" && payload.csrfToken) {
    cachedCsrfToken = payload.csrfToken;
  }
  return payload;
}

export function clearCachedCsrf() {
  cachedCsrfToken = "";
}
