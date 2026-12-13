// Tricks 2.0 desktop step "open_app": runs through the Executor (see ./desktop.ts).
import type { z } from "zod";
import type { OpenAppStep } from "../../shared/trick";
import { desktopAction } from "./desktop";

export const open_app = desktopAction<z.infer<typeof OpenAppStep>>();
