// Developer aid: `electron . --profile=<folder>` runs with a separate save folder,
// so test runs never touch the real save (trips, eggs, settings, tummy).
// Imported first in index.ts: the settings store is created as soon as it loads.
import path from "node:path";
import { app } from "electron";

const arg = process.argv.find((a) => a.startsWith("--profile="))?.slice(10);
if (arg) app.setPath("userData", path.resolve(arg));
