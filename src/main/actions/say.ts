// Tricks 2.0 desktop step "say": runs through the Executor (see ./desktop.ts).
import type { z } from "zod";
import type { SayStep } from "../../shared/trick";
import { desktopAction } from "./desktop";

export const say = desktopAction<z.infer<typeof SayStep>>();
