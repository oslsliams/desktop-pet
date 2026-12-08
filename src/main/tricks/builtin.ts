// The five built-in tricks, expressed in the same Trick format as taught ones.
import { AUDIO_TYPES, IMAGE_TYPES, VIDEO_TYPES, extOf, Trick } from "../../shared/trick";

export interface BuiltinTrick {
  id: string;
  label: string; // output suffix
  icon: string;
  trick: Trick;
  /** Extra check beyond file types (e.g. merge needs 2+ files). */
  accepts?: (files: string[]) => boolean;
  /** The drop menu asks for a target size before running. */
  asksTargetMB?: boolean;
}

const img = [...IMAGE_TYPES];
const vid = [...VIDEO_TYPES];
const is = (types: readonly string[]) => (f: string) => types.includes(extOf(f));

export const BUILTIN_TRICKS: BuiltinTrick[] = [
  ...(["jpg", "png", "webp"] as const).map((to) => ({
    id: `convert-${to}`,
    label: "converted",
    icon: "image",
    trick: { name: `To ${to.toUpperCase()}`, trigger: { type: "drop" as const, fileTypes: img }, steps: [{ action: "convert" as const, to }] },
    accepts: (files: string[]) => files.some((f) => extOf(f).replace("jpeg", "jpg") !== to),
  })),
  {
    id: "convert-pdf",
    label: "converted",
    icon: "pdf",
    trick: { name: "Images → PDF", trigger: { type: "drop", fileTypes: img }, steps: [{ action: "convert", to: "pdf" }] },
  },
  {
    id: "compress-email",
    label: "compressed",
    icon: "compress",
    trick: { name: "Email size (20 MB)", trigger: { type: "drop", fileTypes: [...img, ...vid] }, steps: [{ action: "compress", targetMB: 20 }] },
  },
  {
    id: "compress-custom",
    label: "compressed",
    icon: "compress",
    asksTargetMB: true,
    trick: { name: "Shrink to… MB", trigger: { type: "drop", fileTypes: [...img, ...vid] }, steps: [{ action: "compress" }] },
  },
  {
    id: "merge-pdf",
    label: "merged",
    icon: "merge",
    trick: { name: "Merge PDFs", trigger: { type: "drop", fileTypes: ["pdf", ...img] }, steps: [{ action: "merge_pdf" }] },
    accepts: (files) => files.length >= 2 && files.some(is(["pdf"])),
  },
  {
    id: "video-to-mp3",
    label: "audio",
    icon: "music",
    trick: { name: "Video → MP3", trigger: { type: "drop", fileTypes: vid }, steps: [{ action: "extract_audio" }] },
  },
  {
    id: "audio-to-video",
    label: "video",
    icon: "video",
    trick: { name: "Audio + image → MP4", trigger: { type: "drop", fileTypes: [...AUDIO_TYPES, ...img] }, steps: [{ action: "audio_to_video" }] },
    accepts: (files) => files.length === 2 && files.some(is(AUDIO_TYPES)) && files.some(is(img)),
  },
];
