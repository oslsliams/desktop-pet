import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { ANIMS, AnimName, BASE_AVATAR, OPTIONS, PART_COUNT, STYLES, avatarFrameSvg, avatarManifest, randomAvatar, sanitizeAvatar } from "../src/shared/avatar";

describe("character creator", () => {
  it("has a lot of parts", () => expect(PART_COUNT).toBeGreaterThanOrEqual(236));

  it("every part renders as valid SVG in every animation frame", async () => {
    for (const [k, opts] of Object.entries(OPTIONS)) {
      for (const o of opts) {
        const cfg = { ...BASE_AVATAR, [k]: o.id, heterochromia: true, eyeliner: true };
        for (const anim of Object.keys(ANIMS) as AnimName[]) {
          for (let i = 0; i < ANIMS[anim].frames; i++) expect(avatarFrameSvg(cfg, anim, i)).not.toMatch(/undefined|NaN/);
        }
        const png = await sharp(Buffer.from(avatarFrameSvg(cfg, "happy", 2))).png().toBuffer();
        expect((await sharp(png).metadata()).width).toBe(128);
      }
    }
  }, 120000);

  it("every style has parts in most slots and rolls valid looks", () => {
    for (const s of STYLES) {
      const slotsWithStyle = Object.values(OPTIONS).filter((list) => list.some((x) => (x as { tags?: readonly string[] }).tags?.includes(s.id))).length;
      expect(slotsWithStyle).toBeGreaterThan(8);
      for (let i = 0; i < 10; i++) {
        const r = randomAvatar(s.id);
        expect(sanitizeAvatar(r)).toEqual(r);
      }
    }
  });

  it("cleans up bad input (unknown parts, script-y colours)", () => {
    const s = sanitizeAvatar({ hairStyle: "nope", skin: '"><script>alert(1)</script>', top: "kimono", name: "  X  ", ahoge: "yes" });
    expect(s.hairStyle).toBe(BASE_AVATAR.hairStyle);
    expect(s.skin).toBe(BASE_AVATAR.skin);
    expect(s.top).toBe("kimono");
    expect(s.name).toBe("X");
    expect(s.ahoge).toBe(false);
  });

  it("upgrades characters saved by the previous version", () => {
    const old = sanitizeAvatar({ outfit: "jacket", outfitColor: "#3b2f2b", pantsColor: "#1f1816", bandage: true, head: "beanie" });
    expect(old).toMatchObject({ top: "jacket", topColor: "#3b2f2b", bottomColor: "#1f1816", faceMark: "bandage", head: "beanie", bottoms: "jeans" });
  });

  it("manifest has anchors for the hat system", () => {
    expect(avatarManifest(BASE_AVATAR).animations.happy.anchors).toHaveLength(4);
  });
});
