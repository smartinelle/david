import { createServer } from "node:http";
import { createServer as createSecureServer } from "node:https";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { CoachError, coachTurn } from "./server/coach.mjs";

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
  css: "text/css",
  js: "text/javascript",
  jpg: "image/jpeg",
  mp4: "video/mp4",
  woff2: "font/woff2",
};
const publicRoot = new URL("public/", root);
let pending = 0;
function json(response, status, value) {
  response
    .writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    })
    .end(JSON.stringify(value));
}
async function handle(request, response) {
  try {
    const path = new URL(request.url, "http://localhost").pathname;
    if (phone) {
      if (request.headers.authorization === "Bearer " + token && path === "/") {
        response.setHeader(
          "Set-Cookie",
          "david=" + token + "; Path=/; HttpOnly; Secure; SameSite=Strict",
        );
      } else if (
        !(request.headers.cookie || "").split(/;\s*/).includes("david=" + token)
      ) {
        return json(response, 401, {
          error: "Open the paired David development app.",
        });
      }
    } else if (
      !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.host || "")
    ) {
      return json(response, 403, { error: "Local access only." });
    }
    if (path === "/api/turn") {
      if (request.method !== "POST")
        return json(response, 405, { error: "Use POST." });
      if (
        request.headers.origin &&
        request.headers.origin !==
          (phone ? "https://" : "http://") + request.headers.host
      )
        return json(response, 403, { error: "Origin mismatch." });
      if (request.headers["content-type"]?.split(";")[0] !== "application/json")
        return json(response, 415, { error: "Use JSON." });
      if (pending >= 4)
        return json(response, 429, { error: "Coach is busy. Try again." });
      pending++;
      try {
        const chunks = [];
        let length = 0;
        for await (const chunk of request) {
          length += chunk.length;
          if (length > 4_100_000)
            throw new CoachError(413, "Recording is too large.");
          chunks.push(chunk);
        }
        let input;
        try {
          input = JSON.parse(Buffer.concat(chunks).toString());
        } catch {
          throw new CoachError(400, "Malformed message.");
        }
        return json(response, 200, await coachTurn(input));
      } finally {
        pending--;
      }
    }
    if (!["GET", "HEAD"].includes(request.method))
      return json(response, 405, { error: "Unsupported method." });
    const file = path === "/" ? "coach.html" : path.slice(1);
    if (phone && (file === "coach.html" || file === "voice.js"))
      console.log("Paired client requested " + file);
    const ext = file.split(".").at(-1);
    if (
      !/^(?:assets\/)?[a-z0-9-]+\.[a-z0-9]+$/.test(file) ||
      !Object.hasOwn(types, ext)
    )
      return json(response, 404, { error: "Not found." });
    const body = await readFile(new URL(file, publicRoot));
    response.writeHead(200, {
      "Content-Type": types[ext],
      "Cache-Control": "no-store",
      "Content-Length": body.length,
    });
    response.end(request.method === "HEAD" ? undefined : body);
  } catch (error) {
    const status = error.status || (error.code === "ENOENT" ? 404 : 502);
    json(response, status, {
      error:
        error instanceof CoachError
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
