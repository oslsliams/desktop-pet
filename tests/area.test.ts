import { describe, expect, it } from "vitest";
import { usableArea, WIN_TASKBAR } from "../src/main/play/area";

const bounds = { x: 0, y: 0, width: 1920, height: 1080 };
describe("where he may stand", () => {
  it("uses the work area when the taskbar takes room", () => {
    const d = { bounds, workArea: { x: 0, y: 0, width: 1920, height: 1032 } };
    expect(usableArea(d, "win32")).toEqual(d.workArea);
  });
  it("keeps clear of an auto-hidden (or not yet started) Windows taskbar", () => {
    expect(usableArea({ bounds, workArea: bounds }, "win32").height).toBe(1080 - WIN_TASKBAR);
  });
  it("leaves a side taskbar and the Mac alone", () => {
    const side = { bounds, workArea: { x: 48, y: 0, width: 1872, height: 1080 } };
    expect(usableArea(side, "win32")).toEqual(side.workArea);
    expect(usableArea({ bounds, workArea: bounds }, "darwin")).toEqual(bounds);
  });
});
