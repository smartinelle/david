// Shared fetch helper for every browser call to the David API.
// Parses JSON safely, sends signed-out runners back to sign-in, and turns
// failures into short, vendor-free messages the UI can show as they are.
(function () {
  const GENERIC = "David couldn't answer just now. Try again.";

  class ApiError extends Error {
    constructor(message, status, code) {
      super(message);
      this.name = "ApiError";
      this.status = status;
      this.code = code;
    }
  }

  let redirecting = false;
  function redirectToSignIn() {
    if (redirecting || location.protocol !== "https:") return;
    redirecting = true;
    location.assign("/api/access");
  }

  // request(url, { json, body, method, headers, signal, raw })
  // - json: object sent as application/json (implies POST unless method is set)
  // - raw: resolve with the Response itself on success (audio, images)
  async function request(url, options = {}) {
    const { json, body, method, headers, signal, raw = false } = options;
    const init = {
      method: method || (json !== undefined || body !== undefined ? "POST" : "GET"),
      headers: { ...(headers || {}) },
      credentials: "same-origin",
      signal,
    };
    if (json !== undefined) {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(json);
    } else if (body !== undefined) {
      init.body = body;
    }

    let res;
    try {
      res = await fetch(url, init);
    } catch (error) {
      if (error?.name === "AbortError") throw error;
      throw new ApiError("You're offline. Check your connection and try again.", 0, "network");
    }

    if (res.status === 401) {
      redirectToSignIn();
      throw new ApiError("Sign in again to keep coaching.", 401, "auth_required");
    }

    const type = res.headers.get("content-type") || "";
    const isJson = type.includes("application/json");

    if (res.ok) {
      if (raw) return res;
      if (res.status === 204) return null;
      if (isJson) return res.json();
      return res.text();
    }

    let message = "";
    if (isJson) {
      try {
        message = (await res.json())?.error || "";
      } catch {
        message = "";
      }
    }
    if (res.status === 429) {
      const after = Number(res.headers.get("retry-after"));
      message =
        Number.isFinite(after) && after > 0
          ? `David needs a moment. Try again in ${Math.ceil(after)} s.`
          : "David needs a moment. Try again shortly.";
      throw new ApiError(message, 429, "rate_limited");
    }
    throw new ApiError(message || GENERIC, res.status, "http_error");
  }

  window.davidApi = Object.freeze({ request, ApiError, GENERIC });
})();
