import { isIP } from "node:net";
import { fileURLToPath } from "node:url";
import express from "express";
import helmet from "helmet";
import access from "./api/access.js";
import coaches from "./api/coaches.js";
import customCoach from "./api/custom-coach.js";
import telemetry from "./api/telemetry.js";
import tts from "./api/tts.js";
import turn from "./api/turn.js";
import voiceToken from "./api/voice-token.js";
import workout from "./api/workout.js";
import { applySecurityHeaders } from "./server/security.mjs";

if (!process.env.DATABASE_URL || !process.env.BETA_CODE_HASHES) {
  throw new Error("Set DATABASE_URL and BETA_CODE_HASHES before starting the beta server.");
}

const app = express();
app.disable("x-powered-by");
app.set("case sensitive routing", true);
// Helmet supplies the baseline headers (Origin-Agent-Cluster, X-DNS-Prefetch-Control,
// X-Permitted-Cross-Domain-Policies, ...). applySecurityHeaders below then sets the
// app's own policy (per-route CSP, HSTS, framing, referrer), overriding Helmet's
// defaults for any header both set, so local dev and the beta server stay in step.
app.use(helmet());
app.use((req, res, next) => {
  const ip = process.env.FLY_APP_NAME ? req.get("fly-client-ip") : undefined;
  delete req.headers["x-forwarded-for"];
  if (ip && isIP(ip)) req.headers["x-forwarded-for"] = ip;
  applySecurityHeaders(res, { isHttps: true, isApi: req.path.startsWith("/api/") });
  next();
});

app.get("/healthz", (_req, res) => res.type("text").send("OK"));
app.all("/", (_req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.redirect(307, "/api/access");
});
app.all("/api/access",
  express.urlencoded({ extended: false, limit: 4096, inflate: false }),
  express.json({ limit: 4096, inflate: false }),
  access,
);
app.all("/api/coaches", coaches);
// A custom coach may carry a reference photo (base64, up to 6 MB of text).
app.all(["/api/coaches/custom", "/api/custom-coach"], express.json({ limit: 8_000_000, inflate: false }), customCoach);
app.all("/api/telemetry", telemetry);
app.all("/api/tts", express.json({ limit: 50_000, inflate: false }), tts);
app.all("/api/turn", express.json({ limit: 4_100_000, inflate: false }), turn);
app.all("/api/voice-token", voiceToken);
app.all("/api/workout", express.json({ limit: 100_000, inflate: false }), workout);

const notFound = (_req, res) => res.status(404).json({ error: "Not found." });
app.use("/api", notFound);
app.use(express.static(fileURLToPath(new URL("./public/", import.meta.url)), {
  index: false,
  redirect: false,
  setHeaders(res, filePath) {
    if (filePath.endsWith(".html")) res.setHeader("Cache-Control", "no-store");
  },
}));
app.use(notFound);
app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);
  const clientErrors = {
    400: "Malformed request.",
    413: "Request payload is too large.",
    415: "Unsupported request encoding.",
  };
  const message = clientErrors[error.status];
  if (message) return res.status(error.status).json({ error: message });
  console.error("Unhandled request error", error.code || error.name);
  return res.status(500).json({ error: "David could not complete this request." });
});

const port = Number(process.env.PORT || 8080);
const server = app.listen(port, "0.0.0.0", () => console.log("David listening on port " + server.address().port));
process.on("SIGTERM", () => server.close(() => process.exit(0)));
