import { createServer } from "node:http";
import { createServer as createSecureServer } from "node:https";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {createGradiumToken} from "./server/gradium.mjs";
import { listVoiceStyles, pipeSpeech, resolveVoice, streamSpeech, synthesizeSpeech } from "./server/gradium.mjs";
import {
  applySecurityHeaders,
  enforceLimit,
  isSameOriginRequest,
  setLimitIdentity,
  timingSafeEqualStrings,
} from "./server/security.mjs";
const root = new URL("./", import.meta.url);
try {
  process.loadEnvFile(fileURLToPath(new URL(".env", root)));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

// Every turn, workout and coach list reads Postgres. Without it each request
// would fail later with a vague 503, so stop here with the fix instead.
if (!process.env.DATABASE_URL) {
  console.error(
    "DATABASE_URL is not set. David's dev server needs a Postgres database.\n" +
      "Add DATABASE_URL to .env or pass it inline, for example:\n" +
      "  DATABASE_URL=postgres://david@localhost:5433/david_dev npm run dev\n" +
      "See \"Run locally\" in README.md for a one-time local Postgres setup.",
  );
  process.exit(1);
}

// Same bodies as the beta server (server/beta-auth.mjs), so the browser client
// behaves the same in dev and production.
const AUTH_REQUIRED = { error: "Open the paired David development app.", code: "auth_required" };
const ORIGIN_MISMATCH = { error: "Open David from its own address to continue.", code: "origin_mismatch" };
const GENERIC_ERROR = "David couldn't answer just now. Try again.";

const {stateFor,changeWorkout,athleteId,personaPortrait} = await import("./server/workouts.mjs");
const { CoachError, coachTurn } = await import("./server/coach.mjs");
const { coachJob, customCoachRequest, findCoach, rosterFor, startCustomCoach } = await import("./server/coaches.mjs");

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
  mp3: "audio/mpeg",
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
        return json(response, 401, AUTH_REQUIRED);
      }
    } else if (
      !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.host || "")
    ) {
      return json(response, 403, { error: "Local access only." });
    }

    // --- API ROUTES ---
    // Dev has no beta sign-in: one fixed athlete per server, keyed like production.

    const owner = athleteId(phone ? token : "localhost");
    setLimitIdentity(request, owner);
    if (isApi && !checkSameOrigin(request)) {
      return json(response, 403, ORIGIN_MISMATCH);
    }
    // The browser client sends signed-out runners here; dev has no sign-in page.
    if (rawPathname === "/api/access") {
      response.writeHead(303, { Location: "/", "Cache-Control": "no-store" });
      return response.end();
    }
    if (rawPathname === "/api/telemetry") {
      return json(response, 410, { error: "Reopen David to use recorded workout sensors." });
    }
    if (rawPathname === "/api/coaches") {
      if (request.method !== "GET") {
        return json(response, 405, { error: "Use GET." });
      }
      if (reqUrl.searchParams.has("portrait")) {
        const image = await personaPortrait(owner, reqUrl.searchParams.get("portrait"));
        if (!image) return json(response, 404, { error: "That coach's portrait isn't available." });
        response.writeHead(200, {"Content-Type":image.mime, "Cache-Control":"private, no-store"});
        return response.end(image.portrait);
      }
      if (reqUrl.searchParams.has("job")) {
        return json(response, 200, await coachJob(owner, reqUrl.searchParams.get("job")));
      }
      const coaches = (await rosterFor(owner)).map(enrichCoach);
      return json(response, 200, {
        coaches,
        voiceStyles: listVoiceStyles(),
      });
    }

    if (rawPathname === "/api/coaches/custom" || rawPathname === "/api/custom-coach") {
      if (request.method !== "POST") {
        return json(response, 405, { error: "Use POST." });
      }
      // Same order as api/custom-coach.js: a form mistake never uses up a sculpt.
      const input = await readJsonBody(request, 8_000_000);
      customCoachRequest(input);
      const limit = enforceLimit(request, response, "customCoach");
      if (!limit.ok) {
        return json(response, limit.status, { error: limit.error, code: limit.code });
      }
      try {
        return json(response, 202, await startCustomCoach(input, owner));
      } finally {
        limit.release();
      }
    }


    if (rawPathname === "/api/workout") {
      if (request.method === "GET") return json(response, 200, await stateFor(owner));
      if (request.method !== "POST") return json(response, 405, { error: "Use GET or POST." });
      const result = await changeWorkout(owner, await readJsonBody(request, 100000));
      return json(response, 200,
        result && typeof result === "object" && !Array.isArray(result)
          ? { saved: true, ...result }
          : { saved: true });
    }
    if (rawPathname === "/api/voice-token") {
      if (request.method !== "POST") {
        return json(response, 405, { error: "Use POST." });
      }
      const limit = enforceLimit(request, response, "voiceToken");
      if (!limit.ok) {
        return json(response, limit.status, { error: limit.error, code: limit.code });
      }
      try {
        const { token: grant } = await createGradiumToken();
        return json(response, 200, { token: grant });
      } catch (error) {
        console.error("Voice token failed:", error.message);
        return json(response, 502, { error: "Live voice isn't available right now. Type your message instead." });
      } finally {
        limit.release();
      }
    }
    if (rawPathname === "/api/tts") {
      if (request.method !== "POST") {
        return json(response, 405, { error: "Use POST." });
      }
      const limit = enforceLimit(request, response, "tts");
      if (!limit.ok) {
        return json(response, limit.status, { error: limit.error, code: limit.code });
      }
      try {
        const input = await readJsonBody(request, 50_000);
        // A cancelled reply stops its synthesis and frees its slots (see api/tts.js).
        const disconnected = new AbortController();
        response.on("close", () => {
          disconnected.abort();
          limit.release();
        });
        const speech = {
          signal: disconnected.signal,
          text: input.text,
          voiceId: input.voiceId,
          style: input.style || input.voiceStyle,
          coach: (await findCoach(owner, input.coach)) || input.coach,
          outputFormat: input.format || input.outputFormat || "wav",
        };
        if (input.stream === true) {
          return await pipeSpeech(await streamSpeech(speech), response);
        }
        const result = await synthesizeSpeech(speech);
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
      const limit = enforceLimit(request, response, "turn");
      if (!limit.ok) {
        return json(response, limit.status, { error: limit.error, code: limit.code });
      }
      try {
        const input = await readJsonBody(request, 4_100_000);
        return json(response, 200, await coachTurn(input,owner));
      } finally {
        limit.release();
      }
    }

    if (isApi) return json(response, 404, { error: "Not found." });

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
      !/^(?:assets\/(?:(?:coaches(?:\/motion\/[a-z0-9-]+)?|workout-scenes(?:\/live)?|demo)\/)?)?[a-z0-9-]+\.[a-z0-9]+$/i.test(file) ||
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
    const status = Number.isInteger(error?.status) ? error.status : error?.code === "ENOENT" ? 404 : 502;
    const isClientSafe =
      error instanceof CoachError || (status >= 400 && status < 500);
    // Production hides 5xx details from the runner; dev prints them so the
    // cause (database down, missing key, provider error) is visible.
    if (status >= 500) console.error("Request failed:", request.method, request.url, error);
    if (response.headersSent) return response.end();
    json(response, status, {
      error: isClientSafe && error.message
        ? error.message
        : status === 404
          ? "Not found."
          : GENERIC_ERROR,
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
