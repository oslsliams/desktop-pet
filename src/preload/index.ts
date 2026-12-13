// The only bridge between the web UI and the main process. The renderer gets
// a small, fixed API; it can't touch Node or the file system directly.
import { contextBridge, ipcRenderer, webUtils } from "electron";

const invoke = (ch: string) => (...args: unknown[]) => ipcRenderer.invoke(ch, ...args);
const fire = (ch: string) => (arg?: unknown) => ipcRenderer.send(ch, arg);

type Channel =
  | "pet:react" | "pet:state" | "pet:progress" | "pet:suggest" | "pet:open-shelf" | "pet:sleep-mode"
  | "settings:changed" | "progress:changed"
  | "pet:phys" | "pet:land" | "pet:munch" | "world:changed" | "pet:say" | "pet:force-sleep" | "chat:update"
  | "pet:assist" | "assist:state" | "center:tab";

const api = {
  // pet
  init: invoke("pet:init"),
  speech: invoke("pet:speech"),
  tricksFor: invoke("pet:tricks-for"),
  run: fire("pet:run"),
  hitRects: fire("pet:hit-rects"),
  dragStart: fire("pet:drag-start"),
  dragEnd: fire("pet:drag-end"),
  moveBy: fire("pet:move-by"),
  contextMenu: fire("pet:context-menu"),
  reveal: fire("pet:reveal"),
  open: fire("pet:open"),
  copy: fire("pet:copy"),
  undo: fire("pet:undo"),
  cancel: fire("pet:cancel"),
  bubbleRun: fire("pet:bubble-run"),
  ignoreSuggestion: fire("pet:ignore-suggestion"),
  petted: fire("pet:petted"),
  hatImage: invoke("hat:image"),
  pathForFile: (f: File) => webUtils.getPathForFile(f),
  // shelf
  shelfAdd: fire("shelf:add"),
  shelfList: invoke("shelf:list"),
  shelfRemove: fire("shelf:remove"),
  shelfClear: fire("shelf:clear"),
  shelfDrag: fire("shelf:drag"),
  // settings
  getSettings: invoke("settings:get"),
  updateSettings: invoke("settings:update"),
  addFolder: invoke("settings:add-folder"),
  allowFolder: invoke("settings:allow-folder"),
  removeFolder: invoke("settings:remove-folder"),
  resetSettings: invoke("settings:reset"),
  exportBackup: invoke("settings:export"),
  importBackup: invoke("settings:import"),
  openDataFolder: invoke("app:open-data"),
  // tricks
  deleteTrick: invoke("tricks:delete"),
  toggleTrick: invoke("tricks:toggle"),
  duplicateTrick: invoke("tricks:duplicate"),
  exportTrick: invoke("tricks:export"),
  importTricks: invoke("tricks:import"),
  editTrick: invoke("tricks:edit"),
  getTrick: invoke("tricks:get"),
  // teach
  checkTrick: invoke("teach:check"),
  saveTrick: invoke("teach:save"),
  testTrick: invoke("teach:test"),
  // character creator
  getAvatar: invoke("avatar:get"),
  saveAvatar: invoke("avatar:save"),
  openCustomize: invoke("avatar:open"),
  looksList: invoke("looks:list"),
  looksSave: invoke("looks:save"),
  looksDelete: invoke("looks:delete"),
  // play
  asleep: fire("pet:asleep"),
  feed: fire("pet:feed"),
  // world
  worldGet: invoke("world:get"),
  talkReply: fire("talk:reply"),
  updateCheck: invoke("update:check"),
  updateNow: fire("update:install"),
  directInit: invoke("direct:init"),
  directPick: fire("direct:pick"),
  directCancel: fire("direct:cancel"),
  journalGet: invoke("journal:get"),
  chatInit: invoke("chat:init"),
  openChat: fire("chat:open"),
  chatAsk: fire("chat:ask"),
  chatClear: fire("chat:clear"),
  chatStop: fire("chat:stop"),
  chatDecide: fire("chat:decide"),
  chatPickFiles: invoke("chat:pick-files"),
  // Kile 2.0 assistant (keys go in, never come out: only "is a key set")
  assistantGet: invoke("assistant:get"),
  assistantUpdate: invoke("assistant:update"),
  assistantSetKey: invoke("assistant:set-key"),
  assistantRemoveKey: invoke("assistant:remove-key"),
  assistantDetect: invoke("assistant:detect"),
  assistantPickDevRepo: invoke("assistant:pick-dev-repo"),
  assistantRun: invoke("assistant:run"),
  assistantHistory: invoke("assistant:history"),
  assistantClearHistory: invoke("assistant:clear-history"),
  memoryList: invoke("memory:list"),
  memoryAdd: invoke("memory:add"),
  memoryEdit: invoke("memory:edit"),
  memoryDelete: invoke("memory:delete"),
  memoryClear: invoke("memory:clear"),
  memoryExport: invoke("memory:export"),
  memoryImport: invoke("memory:import"),
  remindersList: invoke("reminders:list"),
  remindersCancel: invoke("reminders:cancel"),
  workspacesList: invoke("workspaces:list"),
  workspacesSave: invoke("workspaces:save"),
  workspacesDelete: invoke("workspaces:delete"),
  workspacesRunningApps: invoke("workspaces:running-apps"),
  workspacesPickFolder: invoke("workspaces:pick-folder"),
  notesList: invoke("notes:list"),
  notesAdd: invoke("notes:add"),
  notesDelete: invoke("notes:delete"),
  dryRunTrick: invoke("teach:dry-run"),
  openCenter: fire("center:open"),
  openWindow: fire("window:open"),
  runTrickNow: invoke("tricks:run-now"),
  voiceToggle: fire("voice:toggle"),
  setYou: invoke("talk:set-you"),
  worldSend: invoke("world:send"),
  worldRecall: invoke("world:recall"),
  tummySpit: invoke("tummy:spit"),
  tummyDigestDays: invoke("tummy:digest-days"),
  snacksScan: invoke("snacks:scan"),
  // progress
  getProgress: invoke("progress:get"),
  hatImages: invoke("progress:hat-images"),
  startFocus: invoke("focus:start"),
  stopFocus: invoke("focus:stop"),
  on: (channel: Channel, cb: (payload: any) => void) => {
    const fn = (_e: unknown, p: unknown) => cb(p);
    ipcRenderer.on(channel, fn);
    return () => {
      ipcRenderer.removeListener(channel, fn);
    };
  },
};

contextBridge.exposeInMainWorld("pet", api);
export type PetApi = typeof api;
