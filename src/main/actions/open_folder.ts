// Tricks 2.0 desktop step "open_folder": runs through the Executor (see ./desktop.ts).
import type { z } from "zod";
import type { OpenFolderStep } from "../../shared/trick";
import { desktopAction } from "./desktop";

export const open_folder = desktopAction<z.infer<typeof OpenFolderStep>>();
