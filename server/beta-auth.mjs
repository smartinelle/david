import { createHash, timingSafeEqual } from "node:crypto";
import { isSameOriginRequest } from "./security.mjs";

export function allowed(code) {
  if (!code || !/^[a-f0-9]{32}$/.test(code)) return false;
  const actual = createHash("sha256").update(code).digest();
  return (process.env.BETA_CODE_HASHES || "").split(",").some((hex) =>
    /^[a-f0-9]{64}$/.test(hex) && timingSafeEqual(Buffer.from(hex, "hex"), actual),
  );
}

export function authenticated(req) {
  const cookie = (req.headers.cookie || "").match(
    /(?:^|;\s*)__Host-david=([a-f0-9]{32})(?:;|$)/,
  );
  return allowed(cookie?.[1]);
}

export function sameOrigin(req) {
  return isSameOriginRequest(req, { expectedScheme: "https" });
}
