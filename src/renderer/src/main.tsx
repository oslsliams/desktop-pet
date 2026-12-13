import { createRoot } from "react-dom/client";
import type { ComponentType } from "react";
import "@fontsource/fredoka/500.css";
import "@fontsource/fredoka/600.css";
import "@fontsource/fredoka/700.css";
import "@fontsource/nunito/600.css";
import "@fontsource/nunito/700.css";
import "@fontsource/nunito/800.css";
import "./styles.css";

const view = location.hash.replace("#", "").split(":")[0] || "pet";
document.body.dataset.view = view;

// Each window loads only its own screen's code: the always-on pet window stays small,
// and the big Creator/World code is only parsed when those windows open.
const pages: Record<string, () => Promise<ComponentType>> = {
  settings: () => import("./Settings").then((m) => m.Settings),
  teach: () => import("./Teach").then((m) => m.Teach),
  backpack: () => import("./Backpack").then((m) => m.Backpack),
  customize: () => import("./Customize").then((m) => m.Customize),
  world: () => import("./World").then((m) => m.World),
  direct: () => import("./Direct").then((m) => m.Direct),
  chat: () => import("./Chat").then((m) => () => m.Chat({})),
  center: () => import("./Center").then((m) => m.Center),
  pet: () => import("./Pet").then((m) => m.Pet),
};
void (pages[view] ?? pages.pet)().then((Page) => createRoot(document.getElementById("root")!).render(<Page />));
