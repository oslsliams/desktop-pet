// Builds the Mac app. With Apple Developer credentials in the environment it signs with
// your Developer ID and notarizes (no "can't verify" warning for users). Without them it
// makes the ad-hoc signed build, as before.
//   CSC_LINK / CSC_KEY_PASSWORD           Developer ID Application certificate (.p12, base64) and its password
//   APPLE_ID / APPLE_APP_SPECIFIC_PASSWORD / APPLE_TEAM_ID   for notarization
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
// CI passes missing secrets as empty strings; electron-builder would read an empty
// CSC_LINK as "the current folder". Treat empty as not set.
for (const k of ["CSC_LINK", "CSC_KEY_PASSWORD", "APPLE_ID", "APPLE_APP_SPECIFIC_PASSWORD", "APPLE_TEAM_ID"]) if (!process.env[k]) delete process.env[k];
const signed = !!(process.env.CSC_LINK && process.env.APPLE_ID && process.env.APPLE_APP_SPECIFIC_PASSWORD && process.env.APPLE_TEAM_ID);
const args = ["electron-builder", "--mac", "--arm64", "--publish", "never"];
const env = { ...process.env };

if (signed) {
  const config = structuredClone(pkg.build);
  delete config.mac.identity; // let electron-builder use the Developer ID certificate
  Object.assign(config.mac, {
    hardenedRuntime: true,
    entitlements: "build/entitlements.mac.plist",
    entitlementsInherit: "build/entitlements.mac.plist",
    notarize: true,
  });
  const file = path.join(os.tmpdir(), `kile-builder-${process.pid}.json`);
  fs.writeFileSync(file, JSON.stringify(config));
  args.push("--config", file);
  env.CSC_IDENTITY_AUTO_DISCOVERY = "true";
  console.log("Signing with Developer ID and notarizing.");
} else {
  console.log("No Apple credentials: building an ad-hoc signed app (users see a 'can't verify' prompt once).");
}

const r = spawnSync("npx", args, { stdio: "inherit", env });
process.exit(r.status ?? 1);
