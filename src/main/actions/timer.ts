// Tricks 2.0 desktop step "timer": runs through the Executor (see ./desktop.ts).
import type { z } from "zod";
import type { TimerStep } from "../../shared/trick";
import { desktopAction } from "./desktop";

export const timer = desktopAction<z.infer<typeof TimerStep>>();
