// Bundles the Electron main + preload processes with esbuild.
// Native / binary packages stay external and are loaded from node_modules at runtime.
import { build } from "esbuild";

const external = ["electron", "sharp", "ffmpeg-static", "heic-convert"];

await build({
  entryPoints: { "main/index": "src/main/index.ts", "preload/index": "src/preload/index.ts" },
  outdir: "dist",
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  sourcemap: true,
  external,
  logLevel: "info",
});
