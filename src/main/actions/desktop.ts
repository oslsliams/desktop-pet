// Tricks 2.0 desktop steps (open an app, a link or a folder, a timer, focus, a line of speech).
// They don't touch the trick's files: the files pass through unchanged. The step is handed to
// ctx.desktop, which the app wires to the same Executor chat commands use (source "workflow"),
// so a trick can never do more than you could do by typing the command yourself.
// No electron import (the app supplies ctx.desktop).
import type { Action, Ctx } from "./types";
import { TrickError } from "../safety";
import type { DesktopStep } from "../../shared/trick";

export function desktopAction<S extends DesktopStep>(): Action<S> {
  return async (items, step, ctx: Ctx) => {
    if (!ctx.desktop) throw new TrickError("This trick has desktop steps, which can't run here.");
    const r = await ctx.desktop(step);
    if (!r.ok) throw new TrickError(r.text);
    ctx.said = [...(ctx.said ?? []), r.text];
    return items;
  };
}
