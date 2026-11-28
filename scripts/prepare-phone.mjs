import { mkdirSync, existsSync, writeFileSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { randomBytes, X509Certificate } from "node:crypto";
import { networkInterfaces } from "node:os";
import { fileURLToPath } from "node:url";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const dir = ".local";
mkdirSync(dir, { recursive: true, mode: 0o700 });
const host =
  process.env.DAVID_HOST ||
  Object.values(networkInterfaces())
    .flat()
    .find((i) => i.family === "IPv4" && !i.internal)?.address;
if (!host || !/^[a-zA-Z0-9.-]+$/.test(host))
  throw new Error("Set DAVID_HOST to the Mac’s LAN host or IP.");
const port = Number(process.env.PORT || 4185);
if (!existsSync(dir + "/server.crt") || !existsSync(dir + "/server.key")) {
  execFileSync("openssl", [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-keyout",
    dir + "/server.key",
    "-out",
    dir + "/server.crt",
    "-days",
    "30",
    "-subj",
    "/CN=David development",
  ]);
}
if (!existsSync(dir + "/pairing"))
  writeFileSync(dir + "/pairing", randomBytes(32).toString("hex"), {
    mode: 0o600,
  });
const pin = new X509Certificate(
  readFileSync(dir + "/server.crt"),
).fingerprint256
  .replaceAll(":", "")
  .toLowerCase();
const url = "https://" + host + ":" + port;
const token = readFileSync(dir + "/pairing", "utf8").trim();
writeFileSync(
  "ios/David/DevConfig.plist",
  `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>
<key>backend</key><string>${url}</string><key>certificateSHA256</key><string>${pin}</string><key>pairing</key><string>${token}</string>
</dict></plist>\n`,
  { mode: 0o600 },
);
console.log("Prepared the development app for " + url);
