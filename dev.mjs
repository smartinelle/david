import { createServer } from "node:http";
import { createServer as createSecureServer } from "node:https";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CoachError, coachTurn } from "./server/coach.mjs";
import { createCustomCoach, listCoaches } from "./server/coaches.mjs";
import { listVoiceStyles, resolveVoice, synthesizeSpeech } from "./server/gradium.mjs";
import {
  applySecurityHeaders,
  enforceLimit,
  isSameOriginRequest,
  timingSafeEqualStrings,
} from "./server/security.mjs";
import {
  buildComparisonContext,
  normalizeSessionId,
  recordTelemetry,
  resetSession,
} from "./server/telemetry.mjs";

const root = new URL("./", import.meta.url);
try {
  process.loadEnvFile(fileURLToPath(new URL(".env", root)));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

const phone = process.argv.includes("--phone");
const port = Number(process.env.PORT || (phone ? 4185 : 4173));
const token = phone
  ? (await readFile(new URL(".local/pairing", root), "utf8")).trim()
  : null;

const types = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  svg: "image/svg+xml",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  woff2: "font/woff2",
  ico: "image/x-icon",
};

const RANGE_VIDEO_EXTS = new Set(["mp4", "webm", "mov"]);
const publicRoot = new URL("public/", root);
const publicDirPath = path.resolve(fileURLToPath(publicRoot));

function json(response, status, value) {
  response
    .writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    })
    .end(JSON.stringify(value));
}

function checkSameOrigin(request) {
  return isSameOriginRequest(request, {
    expectedScheme: phone ? "https" : "http",
  });
}

async function readJsonBody(request, maxBytes = 4_100_000) {
  const ct = request.headers["content-type"]?.split(";")[0]?.trim().toLowerCase();
  if (ct !== "application/json") {
    throw new CoachError(415, "Use application/json.");
  }
  const declaredLen = Number(request.headers["content-length"]);
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    throw new CoachError(413, "Request payload is too large.");
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > maxBytes) {
      throw new CoachError(413, "Request payload is too large.");
    }
    chunks.push(chunk);
  }
  let parsed;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    throw new CoachError(400, "Malformed JSON payload.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new CoachError(400, "Expected a JSON object body.");
  }
  return parsed;
}

function enrichCoach(coach) {
  const voice = resolveVoice({ coach });
  return {
    ...coach,
    voiceId: voice.voiceId,
    voiceStyle: voice.styleId,
  };
}

function hasValidPhoneCookie(request) {
  const cookies = (request.headers.cookie || "").split(/;\s*/);
  for (const part of cookies) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const name = part.slice(0, eq);
    const val = part.slice(eq + 1);
    if (name === "david" && timingSafeEqualStrings(val, token)) {
      return true;
    }
  }
  return false;
}

async function handle(request, response) {
  try {
    const reqUrl = new URL(request.url, "http://localhost");
    const rawPathname = reqUrl.pathname;
    const isApi = rawPathname.startsWith("/api/");

    applySecurityHeaders(response, { isHttps: phone, isApi });

    if (phone) {
      const authHeader = String(request.headers.authorization || "");
      const hasBearer =
        authHeader.startsWith("Bearer ") &&
        timingSafeEqualStrings(authHeader.slice(7), token);
      if (hasBearer && rawPathname === "/") {
        response.setHeader(
          "Set-Cookie",
          "david=" + token + "; Path=/; HttpOnly; Secure; SameSite=Strict",
        );
      } else if (!hasValidPhoneCookie(request)) {
        return json(response, 401, {
          error: "Open the paired David development app.",
        });
      }
    } else if (
      !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.host || "")
    ) {
      return json(response, 403, { error: "Local access only." });
    }

    // --- API ROUTES ---

    if (rawPathname === "/api/coaches") {
      if (request.method !== "GET") {
        return json(response, 405, { error: "Use GET." });
      }
      if (!checkSameOrigin(request)) {
        return json(response, 403, { error: "Origin mismatch." });
      }
      const coaches = listCoaches().map(enrichCoach);
      return json(response, 200, {
        coaches,
        voiceStyles: listVoiceStyles(),
      });
    }

    if (rawPathname === "/api/coaches/custom" || rawPathname === "/api/custom-coach") {
      if (request.method !== "POST") {
        return json(response, 405, { error: "Use POST." });
      }
      if (!checkSameOrigin(request)) {
        return json(response, 403, { error: "Origin mismatch." });
      }
      const limit = enforceLimit(request, response, "customCoach");
      if (!limit.ok) {
        return json(response, limit.status, { error: limit.error });
      }
      try {
        const input = await readJsonBody(request, 250_000);
        const voice = resolveVoice({
          voiceId: input.gradiumVoiceId || input.voiceId,
          style: input.voiceStyle,
        });
        const created = await createCustomCoach({
          name: input.name,
          vibe: input.vibe,
          appearance: input.appearance,
          voiceStyle: voice.styleId,
          gradiumVoiceId: voice.voiceId,
          role: input.role,
          tagline: input.tagline,
          hue: input.hue,
          generateClip: Boolean(input.generateClip),
        });
        return json(response, 201, {
          coach: enrichCoach(created),
          voiceId: voice.voiceId,
        });
      } finally {
        limit.release();
      }
    }

    if (rawPathname === "/api/telemetry") {
      if (!checkSameOrigin(request)) {
        return json(response, 403, { error: "Origin mismatch." });
      }
      const limit = enforceLimit(request, response, "telemetry");
      if (!limit.ok) {
        return json(response, limit.status, { error: limit.error });
      }
      try {
        if (request.method === "GET") {
          const sessionId = normalizeSessionId(
            reqUrl.searchParams.get("sessionId"),
            { strict: true },
          );
          const ctx = await buildComparisonContext({ sessionId });
          return json(response, 200, ctx);
        }
        if (request.method !== "POST") {
          return json(response, 405, { error: "Use GET or POST." });
        }
        const input = await readJsonBody(request, 100_000);
        const sessionId = normalizeSessionId(input.sessionId, { strict: true });
        if (input.reset) {
          resetSession(sessionId);
          const ctx = await buildComparisonContext({ sessionId });
          return json(response, 200, { reset: true, ...ctx });
        }
        const point = recordTelemetry({ ...input, sessionId });
        const ctx = await buildComparisonContext({ sessionId });
        return json(response, 200, { point, ...ctx });
      } finally {
        limit.release();
      }
    }

    if (rawPathname === "/api/tts") {
      if (request.method !== "POST") {
        return json(response, 405, { error: "Use POST." });
      }
      if (!checkSameOrigin(request)) {
        return json(response, 403, { error: "Origin mismatch." });
      }
      const limit = enforceLimit(request, response, "tts");
      if (!limit.ok) {
        return json(response, limit.status, { error: limit.error });
      }
      try {
        const input = await readJsonBody(request, 50_000);
        const result = await synthesizeSpeech({
          text: input.text,
          voiceId: input.voiceId,
          style: input.style || input.voiceStyle,
          coach: input.coach,
          outputFormat: input.format || input.outputFormat || "wav",
        });
        response.writeHead(200, {
          "Content-Type": result.contentType,
          "Content-Length": result.audio.length,
          "Cache-Control": "no-store",
          "X-Gradium-Voice-Id": result.voiceId,
          "X-Gradium-Style-Id": result.styleId,
          "X-Gradium-Latency-Ms": String(result.latencyMs),
        });
        return response.end(result.audio);
      } finally {
        limit.release();
      }
    }

    if (rawPathname === "/api/turn") {
      if (request.method !== "POST") {
        return json(response, 405, { error: "Use POST." });
      }
      if (!checkSameOrigin(request)) {
        return json(response, 403, { error: "Origin mismatch." });
      }
      const limit = enforceLimit(request, response, "turn");
      if (!limit.ok) {
        return json(response, limit.status, { error: limit.error });
      }
      try {
        const input = await readJsonBody(request, 4_100_000);
        return json(response, 200, await coachTurn(input));
      } finally {
        limit.release();
      }
    }

    // --- STATIC FILES (strict path traversal containment) ---

    if (!["GET", "HEAD"].includes(request.method)) {
      return json(response, 405, { error: "Unsupported method." });
    }

    let decodedPath;
    try {
      decodedPath = decodeURIComponent(rawPathname);
    } catch {
      return json(response, 400, { error: "Malformed request path." });
    }

    if (
      decodedPath.includes("\0") ||
      decodedPath.includes("\\") ||
      decodedPath.includes("..")
    ) {
      return json(response, 404, { error: "Not found." });
    }

    const file = decodedPath === "/" ? "coach.html" : decodedPath.slice(1);
    if (phone && (file === "coach.html" || file === "voice.js")) {
      console.log("Paired client requested " + file);
    }

    const ext = file.split(".").at(-1)?.toLowerCase();
    if (
      !/^(?:assets\/(?:coaches\/)?)?[a-z0-9-]+\.[a-z0-9]+$/i.test(file) ||
      !Object.hasOwn(types, ext)
    ) {
      return json(response, 404, { error: "Not found." });
    }

    const resolvedFilePath = path.resolve(publicDirPath, file);
    if (!resolvedFilePath.startsWith(publicDirPath + path.sep)) {
      return json(response, 404, { error: "Not found." });
    }

    const body = await readFile(resolvedFilePath);
    const range = request.headers.range;
    if (range && RANGE_VIDEO_EXTS.has(ext)) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (m) {
        const start = m[1] ? Number(m[1]) : 0;
        const end = m[2] ? Math.min(Number(m[2]), body.length - 1) : body.length - 1;
        if (start <= end && start < body.length) {
          const chunk = body.subarray(start, end + 1);
          response.writeHead(206, {
            "Content-Type": types[ext],
            "Content-Range": `bytes ${start}-${end}/${body.length}`,
            "Accept-Ranges": "bytes",
            "Content-Length": chunk.length,
            "Cache-Control": "no-store",
          });
          return response.end(request.method === "HEAD" ? undefined : chunk);
        }
      }
    }

    response.writeHead(200, {
      "Content-Type": types[ext],
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
      "Content-Length": body.length,
    });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch (error) {
    const status = error.status || (error.code === "ENOENT" ? 404 : 502);
    const isClientSafe =
      error instanceof CoachError ||
      (typeof error?.status === "number" && error.status >= 400 && error.status < 500);
    json(response, status, {
      error: isClientSafe
        ? error.message
        : status === 404
          ? "Not found."
          : "Coach connection failed. Try again.",
    });
  }
}

const server = phone
  ? createSecureServer(
      {
        key: await readFile(new URL(".local/server.key", root)),
        cert: await readFile(new URL(".local/server.crt", root)),
      },
      handle,
    )
  : createServer(handle);

server.listen(port, phone ? "0.0.0.0" : "127.0.0.1", () =>
  console.log(
    "David " + (phone ? "paired HTTPS" : "local HTTP") + " on port " + port,
  ),
);
