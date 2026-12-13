// Tricks 2.0 desktop step "focus": runs through the Executor (see ./desktop.ts).
import type { z } from "zod";
import type { FocusStep } from "../../shared/trick";
import { desktopAction } from "./desktop";

export const focus = desktopAction<z.infer<typeof FocusStep>>();
