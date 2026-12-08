// The pet is always the character you make in the Character Creator. Its sprite
// sheet is rendered into <userData>/skins/my-character/ (sheet.png + manifest.json).
import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import { AVATAR_SKIN } from "./avatar-render";

/** Bundled assets (hats). */
export function assetsDir(): string {
  return app.isPackaged ? path.join(process.resourcesPath, "assets") : path.join(app.getAppPath(), "assets");
}

export function customSkinsDir(): string {
  const dir = path.join(app.getPath("userData"), "skins");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export const characterDir = () => path.join(customSkinsDir(), AVATAR_SKIN);

/** True once the character's sprite sheet has been rendered. */
export function characterReady(): boolean {
  const dir = characterDir();
  return fs.existsSync(path.join(dir, "sheet.png")) && fs.existsSync(path.join(dir, "manifest.json"));
}

const dataUrl = (file: string) => `data:image/png;base64,${fs.readFileSync(file).toString("base64")}`;

/** The character's sprite sheet and manifest, for the pet window. */
export function loadCharacter() {
  const dir = characterDir();
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
  return { name: AVATAR_SKIN, manifest, sheet: dataUrl(path.join(dir, "sheet.png")) };
}
