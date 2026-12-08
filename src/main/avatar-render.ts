// Renders a character-creator config into a normal skin folder
// (sheet.png + manifest.json + preview.png) inside the custom skins folder,
// so the rest of the app treats it like any other skin.
import fs from "node:fs";
import path from "node:path";
import { loadSharp } from "./actions/media";
import { ANIMS, AnimName, AvatarConfig, avatarFrameSvg, avatarManifest } from "../shared/avatar";

export const AVATAR_SKIN = "my-character";

export async function renderAvatarSkin(config: AvatarConfig, skinsDir: string): Promise<string> {
  const dir = path.join(skinsDir, AVATAR_SKIN);
  fs.mkdirSync(dir, { recursive: true });
  const names = Object.keys(ANIMS) as AnimName[];
  const cols = Math.max(...names.map((n) => ANIMS[n].frames));
  const composites: { input: Buffer; left: number; top: number }[] = [];
  for (const [row, anim] of names.entries()) {
    for (let i = 0; i < ANIMS[anim].frames; i++) {
      composites.push({ input: Buffer.from(avatarFrameSvg(config, anim, i)), left: i * 128, top: row * 128 });
    }
  }
  const tmp = path.join(dir, "sheet.tmp.png");
  const sharp = await loadSharp();
  await sharp({ create: { width: cols * 128, height: names.length * 128, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(composites)
    .png()
    .toFile(tmp);
  fs.renameSync(tmp, path.join(dir, "sheet.png"));
  await sharp(Buffer.from(avatarFrameSvg(config, "idle", 0))).png().toFile(path.join(dir, "preview.png"));
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(avatarManifest(config), null, 2));
  return dir;
}
