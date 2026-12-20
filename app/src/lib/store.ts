// Guarda os dados no aparelho (IndexedDB) e trata da sincronização automática.
import { getDB, normalize, replaceDB, setPersistence } from "./db";
import { createVault, findVaults, forCloud, merge, pullVault, pushVault, retireVault, type MergeStats } from "./sync";
import type { DB } from "./types";

// Recomeço do zero (20/12/2026, pedido do dono): novo armazenamento e novo cofre de sincronização.
// Os dados antigos deste aparelho são apagados na primeira abertura.
const DB_NAME = "gestao-eventos-v2";
try {
  if (!localStorage.getItem("eventos.v2.limpo")) {
    indexedDB.deleteDatabase("gestao-eventos");
    for (const k of Object.keys(localStorage)) if (k.startsWith("eventos.") && !k.endsWith(".v2")) localStorage.removeItem(k);
    localStorage.setItem("eventos.v2.limpo", "1");
  }
} catch { /* */ }
function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("kv"); r.result.createObjectStore("fotos"); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function put(store: string, key: string, value: unknown) {
  const d = await idb();
  await new Promise<void>((res, rej) => { const t = d.transaction(store, "readwrite"); t.objectStore(store).put(value, key); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
}
async function get<T>(store: string, key: string): Promise<T | undefined> {
  const d = await idb();
  return new Promise((res, rej) => { const t = d.transaction(store, "readonly"); const q = t.objectStore(store).get(key); q.onsuccess = () => res(q.result as T); q.onerror = () => rej(q.error); });
}

let saveError = "";
let chain: Promise<void> = Promise.resolve();
let pending: DB | null = null;
export const storageError = () => saveError;

/** Grava logo no aparelho (em fila, a última versão ganha). */
function persist(db: DB) {
  pending = db;
  chain = chain.then(async () => {
    if (!pending) return;
    const snap = pending; pending = null;
    try { await put("kv", "db", snap); saveError = ""; }
    catch (e) { saveError = "Não foi possível guardar no aparelho: " + ((e as Error)?.message || e); notify(); }
  });
}
/** Espera que tudo esteja gravado (usar antes de recarregar a página). */
export function flush(): Promise<void> { return chain; }

export async function boot() {
  let raw: unknown;
  try { raw = await get("kv", "db"); } catch { raw = undefined; }
  setPersistence(persist, scheduleSync);
  replaceDB(normalize(raw), { persist: !raw, silent: true });
  if ("storage" in navigator && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  window.addEventListener("online", () => { notify(); runSync(false); });
  window.addEventListener("offline", notify);
  setTimeout(() => runSync(false), 1500);
  setInterval(() => { if (document.visibilityState === "visible") runSync(false); }, 120_000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") runSync(false); });
}

// ------------------------------------------------------------------ fotografias (ficam só no aparelho)
export async function savePhoto(file: File): Promise<string> {
  const id = "foto-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const blob = await shrink(file, 1280);
  await put("fotos", id, blob);
  return id;
}
export async function photoURL(id: string): Promise<string | null> {
  const b = await get<Blob>("fotos", id).catch(() => undefined);
  return b ? URL.createObjectURL(b) : null;
}
async function shrink(file: File, max: number): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((res) => c.toBlob((b) => res(b || file), "image/jpeg", 0.8));
  } catch { return file; }
}

// ------------------------------------------------------------------ sincronização
const SYNC_KEY = "eventos.sync.v2";
export interface SyncCfg { token?: string; vault?: string; last?: number }
let cfg: SyncCfg = {};
try { cfg = JSON.parse(localStorage.getItem(SYNC_KEY) || "{}"); } catch { /* */ }
const saveCfg = () => localStorage.setItem(SYNC_KEY, JSON.stringify(cfg));
export const syncCfg = () => cfg;
export const syncOn = () => !!(cfg.token && cfg.vault);

export const syncState = { busy: false, status: "" as "" | "ok" | "pend" | "err", msg: "", lastStats: null as MergeStats | null };
const subs = new Set<() => void>();
export function onSyncChange(fn: () => void) { subs.add(fn); return () => subs.delete(fn); }
function notify() { subs.forEach((f) => f()); }

let timer: ReturnType<typeof setTimeout> | undefined;
function scheduleSync() {
  if (!syncOn()) return;
  syncState.status = "pend"; notify();
  clearTimeout(timer);
  timer = setTimeout(() => runSync(false), 4000);
}

export type Toast = (msg: string, tone?: "good" | "bad") => void;
let toast: Toast = () => {};
export function setSyncToast(t: Toast) { toast = t; }

export async function runSync(manual: boolean) {
  if (!syncOn()) return;
  if (!navigator.onLine) { notify(); if (manual) toast("Sem internet. Os dados ficam no aparelho e sincronizam quando houver ligação.", "bad"); return; }
  if (syncState.busy) return;
  syncState.busy = true; notify();
  try {
    let db = getDB();
    let extra = false;
    try {
      const ids = await findVaults(cfg.token!);
      if (ids.length && (ids.length > 1 || ids[0] !== cfg.vault)) {
        for (const o of ids.slice(1)) { const r = await pullVault(cfg.token!, o); if (r) { db = merge(db, r).db; extra = true; } await retireVault(cfg.token!, o); }
        if (ids[0] !== cfg.vault) { cfg.vault = ids[0]; saveCfg(); }
      }
    } catch { /* lista indisponível: continua com o cofre actual */ }
    const remote = await pullVault(cfg.token!, cfg.vault!);
    const before = JSON.stringify(getDB());
    const { db: merged, stats } = merge(db, remote);
    const txt = forCloud(merged);
    if (txt !== before) replaceDB(merged, { silent: true });
    if (!remote || txt !== JSON.stringify(remote)) await pushVault(cfg.token!, cfg.vault!, txt);
    cfg.last = Date.now(); saveCfg();
    syncState.status = "ok"; syncState.msg = ""; syncState.lastStats = stats;
    const changed = extra || stats.substituido || stats.novos || stats.alterados || stats.apagados;
    if (changed) toast(stats.substituido ? "Dados recebidos do outro aparelho" : `Sincronizado: ${stats.novos} novo(s), ${stats.alterados} alterado(s), ${stats.apagados} apagado(s)`, "good");
    else if (manual) toast("Tudo sincronizado", "good");
    if (stats.renumerados.length) toast("Números repetidos corrigidos: " + stats.renumerados.join(", "));
  } catch (e) {
    syncState.status = "err"; syncState.msg = (e as Error).message || "falha de ligação";
    if (manual) toast("Não foi possível sincronizar: " + syncState.msg, "bad");
  } finally { syncState.busy = false; notify(); }
}

export async function connectSync(token: string, vault: string) {
  if (!navigator.onLine) throw new Error("É preciso internet para ligar a sincronização.");
  let id = vault.trim().replace(/^.*gist\.github\.com\/[^/]+\//, "");
  let found = false;
  if (!id) {
    const ids = await findVaults(token);
    if (ids.length) {
      found = true; id = ids[0];
      let db = getDB();
      for (const o of ids.slice(1)) { const r = await pullVault(token, o); if (r) db = merge(db, r).db; await retireVault(token, o); }
      replaceDB(db, { silent: true });
    }
  }
  if (!id) id = await createVault(token, forCloud(getDB()));
  else await pullVault(token, id);
  cfg = { token, vault: id }; saveCfg();
  await runSync(true);
  return found || !!vault;
}
export function disconnectSync() { cfg = {}; saveCfg(); syncState.status = ""; notify(); }
