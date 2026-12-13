// Action registry. To add an action: write src/main/actions/<name>.ts, add its
// schema in src/shared/trick.ts, and register it here.
import type { Step } from "../../shared/trick";
import type { Action } from "./types";
import { convert } from "./convert";
import { resize } from "./resize";
import { compress } from "./compress";
import { merge_pdf } from "./merge_pdf";
import { extract_audio } from "./extract_audio";
import { audio_to_video } from "./audio_to_video";
import { rename } from "./rename";
import { move } from "./move";
import { copy } from "./copy";
import { zip } from "./zip";
import { clipboard } from "./clipboard";
import { open_app } from "./open_app";
import { open_url } from "./open_url";
import { open_folder } from "./open_folder";
import { timer } from "./timer";
import { focus } from "./focus";
import { say } from "./say";

export const actions: { [K in Step["action"]]: Action<Extract<Step, { action: K }>> } = {
  convert,
  resize,
  compress,
  merge_pdf,
  extract_audio,
  audio_to_video,
  rename,
  move,
  copy,
  zip,
  clipboard,
  open_app,
  open_url,
  open_folder,
  timer,
  focus,
  say,
};
