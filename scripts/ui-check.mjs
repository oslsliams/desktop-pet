// Clicks through the Command Center in the real app and checks each button does what it says.
// Runs the built app (npm run build first) with a throwaway profile and Chrome's DevTools protocol.
// Never touches the real save and never stops a copy of the app it didn't start.
//
//   node scripts/ui-check.mjs
//
// Buttons that open a native file/folder dialog (export, import, pick a folder or repo, forget
// everything) can't be clicked by a script without a person; they're listed as "manual" in the
// report. Everything else is clicked and its effect checked.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PORT = 9339;
const electron = path.resolve("node_modules/electron/dist/Electron.app/Contents/MacOS/Electron");
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "kile-ui-"));
fs.writeFileSync(path.join(profile, "desktop-pet.json"), JSON.stringify({ settings: { checkUpdates: false, watchActivity: false, usageStats: false } }));
// Run the app as an app even when this script itself runs on Electron's Node (ELECTRON_RUN_AS_NODE).
const childEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== "ELECTRON_RUN_AS_NODE"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const record = (step, ok, detail = "") => (results.push({ step, ok, detail }), console.log(`${ok ? "✓" : "✗"} ${step}${detail ? ` · ${detail}` : ""}`));

// First launch draws the character and opens the creator; the checked run is the second.
let child = spawn(electron, [".", `--profile=${profile}`], { stdio: "ignore", env: childEnv });
await wait(12_000);
// Wait until it has really quit: a second copy on the same profile would just hand over to it.
if (child.exitCode === null && child.signalCode === null) await new Promise((r) => (child.once("exit", r), child.kill("SIGTERM")));
else console.log("first launch already exited", child.exitCode, child.signalCode);
await wait(1500);
child = spawn(electron, [".", `--profile=${profile}`, `--remote-debugging-port=${PORT}`, "--open=center"], { stdio: "ignore", env: childEnv });

let target;
for (let i = 0; i < 60 && !target; i++) {
  await wait(500);
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    target = list.find((t) => t.type === "page" && t.url.includes("#center"));
  } catch {
    /* not up yet */
  }
}
if (!target) {
  record("Command Center window opened", false);
  child.kill("SIGTERM");
  process.exit(1);
}
record("Command Center window opened", true);

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0;
const pending = new Map();
const errors = [];
ws.addEventListener("message", (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) (pending.get(m.id)(m), pending.delete(m.id));
  if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text);
  if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
});
const cdp = (method, params = {}) => new Promise((r) => (pending.set(++id, r), ws.send(JSON.stringify({ id, method, params }))));
const js = async (expr) => {
  const r = await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? "eval failed");
  return r.result?.result?.value;
};
await cdp("Runtime.enable");
await wait(1500);

// In-page helpers: click a button by its text, type into an input (React-friendly), read text.
await js(`
  window.__btn = (text, root = document) => [...root.querySelectorAll("button")].find((b) => b.textContent.trim() === text && !b.disabled);
  window.__click = (text) => { const b = window.__btn(text); if (!b) return false; b.click(); return true; };
  window.__type = (selector, value) => {
    const el = document.querySelector(selector);
    if (!el) return false;
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  };
  window.__text = () => document.querySelector(".center-main")?.innerText ?? "";
  true`);
const tab = async (name) => {
  const ok = await js(`(() => { const b = [...document.querySelectorAll(".center-rail button")].find((x) => x.textContent.trim() === ${JSON.stringify(name)}); b?.click(); return !!b; })()`);
  await wait(700);
  return ok;
};
const has = async (s) => (await js("window.__text()")).includes(s);
const toast = () => js("document.querySelector('.center-toast')?.innerText ?? ''");
/** Wait up to `ms` for the toast to say something containing `s`. */
const toastSays = async (s, ms = 8000) => {
  for (let t = 0; t < ms; t += 250) {
    if ((await toast()).includes(s)) return true;
    await wait(250);
  }
  return false;
};
const step = async (name, fn) => {
  try {
    const r = await fn();
    record(name, r === true, typeof r === "string" ? r : r === true ? "" : `toast: ${(await toast()).slice(0, 90)}`);
  } catch (e) {
    record(name, false, e.message);
  }
};

// ---- every section renders
for (const t of ["Home", "Chat", "Commands", "Workflows", "Workspaces", "Reminders", "Memory", "System", "Characters", "Settings"]) {
  await step(`section ${t} renders`, async () => (await tab(t)) && (await js("window.__text().length")) > 20);
}

// ---- Home
await tab("Home");
await step("Home → Chat button opens the chat section", async () => (await js(`window.__click("Chat")`)) && (await wait(600), await js(`!!document.querySelector(".center-chat .chat")`)));
await tab("Home");
await step("Home → Change settings opens Settings", async () => (await js(`window.__click("Change settings")`)) && (await wait(600), has("Who answers bigger questions")));

// ---- Chat (a command: answered locally)
await tab("Chat");
await step("Chat: “what are my reminders” is answered by a local command", async () => {
  await js(`window.__type(".center-chat textarea", "what are my reminders"); true`);
  await js(`document.querySelector(".center-chat form").requestSubmit(); true`);
  await wait(1500);
  return js(`document.querySelector(".center-chat .chat-list").innerText.includes("command · this computer")`);
});

// ---- Commands: clicking an example sends it to chat
await tab("Commands");
await step("Commands: an example runs in chat", async () => {
  const ok = await js(`(() => { const b = [...document.querySelectorAll("button.link")].find((x) => x.textContent.includes("What are my reminders")); b?.click(); return !!b; })()`);
  await wait(1500);
  return ok && js(`!!document.querySelector(".center-chat")`);
});

// ---- Reminders: add, list, cancel
await tab("Reminders");
await step("Reminders: Add creates a reminder", async () => {
  await js(`window.__type('input[aria-label="Reminder text"]', "ui-check stretch"); true`);
  await js(`window.__click("Add")`);
  await wait(1000);
  return has("ui-check stretch");
});
await step("Reminders: Cancel removes it", async () => {
  await js(`window.__click("Cancel")`);
  await wait(1000);
  return !(await has("ui-check stretch"));
});

// ---- Memory: add, edit, forget
await tab("Memory");
await step("Memory: Remember adds a memory", async () => {
  await js(`window.__type('input[aria-label="New memory"]', "I study best in the morning"); true`);
  await js(`window.__click("Remember")`);
  await wait(1000);
  return has("I study best in the morning");
});
await step("Memory: Edit + Save changes it", async () => {
  await js(`window.__click("Edit")`);
  await wait(300);
  await js(`window.__type('input[aria-label="Edit memory"]', "I study best before 10am"); true`);
  await js(`window.__click("Save")`);
  await wait(800);
  return has("I study best before 10am");
});
await step("Memory: secrets are refused", async () => {
  await js(`window.__type('input[aria-label="New memory"]', "my password is hunter2"); true`);
  await js(`window.__click("Remember")`);
  return toastSays("I don't keep those");
});
await step("Memory: Forget removes it", async () => {
  await js(`window.__click("Forget")`);
  await wait(800);
  return !(await has("I study best before 10am"));
});

// ---- Workspaces: new, save, open, delete
await tab("Workspaces");
await step("Workspaces: New + Save creates one", async () => {
  await js(`window.__click("+ New workspace")`);
  await wait(300);
  await js(`window.__type('.card input', "ui-check space"); true`);
  await js(`window.__type('input[placeholder="Notes, Calculator, Spotify"]', "Calculator"); true`);
  await js(`window.__click("Save")`);
  await wait(800);
  return has("ui-check space");
});
await step("Workspaces: Open opens its apps", async () => {
  const clicked = await js(`window.__click("Open")`);
  if (await toastSays("opened Calculator", 15000)) return true;
  return `clicked=${clicked} buttons=${await js(`[...document.querySelectorAll(".center-main button")].map((b) => b.textContent.trim()).join("|")`)}`;
});
await step("Workspaces: Delete removes it", async () => {
  await js(`window.__click("Delete")`);
  await wait(800);
  return !(await js(`[...document.querySelectorAll(".center-main .list")].some((l) => l.innerText.includes("ui-check space"))`));
});

// ---- System: refresh, history, developer mode
await tab("System");
await step("System: Refresh reads live system info", async () => (await js(`window.__click("Refresh")`)) && (await wait(1500), has("Memory:")));
await step("System: history lists what Kile did", async () => has("List your reminders"));
await step("System: Developer mode switch turns on", async () => {
  await js(`document.querySelector('.center-main input[type=checkbox]').click(); true`);
  await wait(800);
  return has("Pick a repo");
});
await step("System: Developer mode note add/delete", async () => {
  await js(`window.__type('input[aria-label="New note"]', "ui-check note"); true`);
  await js(`window.__click("Add note")`);
  await wait(600);
  const added = await has("ui-check note");
  await js(`window.__click("Delete")`);
  await wait(600);
  return added && !(await has("ui-check note"));
});
await step("System: Developer mode switch turns off", async () => {
  await js(`document.querySelector('.center-main input[type=checkbox]').click(); true`);
  await wait(800);
  return !(await has("Pick a repo"));
});
await step("System: Clear history empties it", async () => (await js(`window.__click("Clear history")`)) && (await wait(800), has("Nothing yet.")));

// ---- Settings: brain, permissions, awareness, cloud consent gate
await tab("Settings");
await step("Settings: pick “No model” and back to Apple", async () => {
  const radios = await js(`[...document.querySelectorAll('input[name=brain]')].length`);
  await js(`[...document.querySelectorAll('input[name=brain]')].at(-1).click(); true`);
  await wait(800);
  const none = await js(`document.querySelectorAll('input[name=brain]')[${"" + 0}] && [...document.querySelectorAll('input[name=brain]')].at(-1).checked`);
  await js(`document.querySelectorAll('input[name=brain]')[0].click(); true`);
  await wait(800);
  return radios >= 5 && none;
});
await step("Settings: choosing a cloud brain needs consent first", async () => {
  await js(`[...document.querySelectorAll('input[name=brain]')].find((r) => r.parentElement.innerText.startsWith("Anthropic")).click(); true`);
  await wait(500);
  const gated = await js(`!!window.__btn("Cancel") && [...document.querySelectorAll("button")].some((b) => b.textContent.startsWith("Switch to Anthropic") && b.disabled)`);
  await js(`window.__click("Cancel")`);
  await wait(500);
  const info = await js(`window.pet.assistantGet()`);
  return gated && info.settings.brain === "apple";
});
await step("Settings: permission switch off/on", async () => {
  const sel = `[...document.querySelectorAll('.toggle')].find((l) => l.innerText.startsWith("Open apps, links")).querySelector("input")`;
  await js(`${sel}.click(); true`);
  await wait(600);
  const off = (await js(`window.pet.assistantGet()`)).settings.allow.apps === false;
  await js(`${sel}.click(); true`);
  await wait(600);
  return off && (await js(`window.pet.assistantGet()`)).settings.allow.apps === true;
});
await step("Settings: awareness level 1 then 0", async () => {
  await js(`document.querySelectorAll('input[name=awareness]')[1].click(); true`);
  await wait(600);
  const one = (await js(`window.pet.assistantGet()`)).settings.awareness === 1;
  await js(`document.querySelectorAll('input[name=awareness]')[0].click(); true`);
  await wait(600);
  return one && (await js(`window.pet.assistantGet()`)).settings.awareness === 0;
});
await step("Settings: models off hides the brain list", async () => {
  await js(`[...document.querySelectorAll('.toggle')].find((l) => l.innerText.startsWith("Use a model")).querySelector("input").click(); true`);
  await wait(600);
  const hidden = !(await has("Who answers bigger questions"));
  await js(`[...document.querySelectorAll('.toggle')].find((l) => l.innerText.startsWith("Use a model")).querySelector("input").click(); true`);
  await wait(600);
  return hidden && (await has("Who answers bigger questions"));
});

// ---- windows that buttons open (counted through the DevTools target list)
const pages = async () => (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).filter((t) => t.type === "page").map((t) => t.url.split("#")[1] ?? "");
await step("Settings: “Open Settings” opens the Settings window", async () => (await js(`window.__click("Open Settings (look, behaviour, folders, backup)")`)) && (await wait(1500), (await pages()).includes("settings")));
await tab("Characters");
await step("Characters: Open Character Creator", async () => (await js(`window.__click("Open Character Creator")`)) && (await wait(1500), (await pages()).includes("customize")));
await step("Characters: Backpack", async () => (await js(`window.__click("Backpack")`)) && (await wait(1500), (await pages()).includes("backpack")));
await step("Characters: World", async () => (await js(`window.__click("World")`)) && (await wait(1500), (await pages()).some((p) => p.startsWith("world"))));
await tab("Workflows");
await step("Workflows: + Teach a trick opens Teach", async () => (await js(`window.__click("+ Teach a trick")`)) && (await wait(1500), (await pages()).includes("teach")));

const manual = ["Memory: Export… / Import… / Forget everything… (native dialogs)", "Workspaces: + Add a folder… (folder picker)", "Workflows: Import from file… (file picker)", "System: Pick a repo… (folder picker)", "Home/Chat: Push to talk (needs a microphone and a person)"];
record("JavaScript errors during the run", errors.length === 0, errors.slice(0, 3).join(" | "));
ws.close();
child.kill("SIGTERM");
await wait(2000);
fs.rmSync(profile, { recursive: true, force: true });
const failed = results.filter((r) => !r.ok);
console.log(JSON.stringify({ checked: results.length, failed: failed.length, manual }, null, 1));
process.exit(failed.length ? 1 : 0);
