// Tricks 2.0 desktop step "open_url": runs through the Executor (see ./desktop.ts).
import type { z } from "zod";
import type { OpenUrlStep } from "../../shared/trick";
import { desktopAction } from "./desktop";

export const open_url = desktopAction<z.infer<typeof OpenUrlStep>>();
