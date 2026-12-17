// Grava no aparelho (IndexedDB) e sincroniza com um cofre privado no GitHub (Gist), como no sistema do aviário.
import { getDB, merge, normalize, onPersist, setDB, type DB } from "./data";

const NAME = "eventos-simples";
function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function put(v: unknown) {
  const d = await idb();
  await new Promise<void>((res, rej) => { const t = d.transaction("kv", "readwrite"); t.objectStore("kv").put(v, "db"); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
}
async function get(): Promise<unknown> {
  const d = await idb();
  return new Promise((res, rej) => { const t = d.transaction("kv", "readonly"); const q = t.objectStore("kv").get("db"); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
}

let chain: Promise<void> = Promise.resolve();
let pending: DB | null = null;
export let saveError = "";
function persist(d: DB) {
  pending = d;
  chain = chain.then(async () => {
    if (!pending) return;
    const snap = pending; pending = null;
    try { await put(snap); saveError = ""; } catch (e) { saveError = "Não foi possível guardar no aparelho: " + (e as Error).message; notify(); }
  });
}
export const flush = () => chain;

export async function boot() {
  let raw: unknown;
  try { raw = await get(); } catch { raw = undefined; }
  onPersist(persist, schedule);
  setDB(normalize(raw), { save: !raw, silent: true });
  navigator.storage?.persist?.().catch(() => {});
  window.addEventListener("online", () => { notify(); runSync(false); });
  window.addEventListener("offline", notify);
  setTimeout(() => runSync(false), 1500);
  setInterval(() => { if (document.visibilityState === "visible") runSync(false); }, 120_000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") runSync(false); });
}

// ------------------------------------------------------------------ GitHub Gist
const FILE = "eventos-simples.json";
async function gh(method: string, path: string, token: string, body?: unknown) {
  const r = await fetch("https://api.github.com" + path, {
    method, cache: "no-store",
    headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw new Error(r.status === 401 ? "Chave (token) inválida ou expirada" : r.status === 404 ? "Cofre não encontrado (a chave precisa da permissão \"gist\")" : "Erro " + r.status + " do GitHub");
  return r.status === 204 ? null : r.json();
}
async function findVault(token: string): Promise<string> {
  const found: { id: string; created_at: string }[] = [];
  for (let page = 1; page <= 5; page++) {
    const list = await gh("GET", "/gists?per_page=100&page=" + page, token);
    for (const g of list || []) if (g.files && g.files[FILE]) found.push(g);
    if (!list || list.length < 100) break;
  }
  found.sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  return found[0]?.id || "";
}
async function pull(token: string, id: string): Promise<DB | null> {
  const g = await gh("GET", "/gists/" + id, token);
  const f = g.files?.[FILE];
  if (!f) return null;
  const txt: string = f.truncated ? await (await fetch(f.raw_url, { cache: "no-store" })).text() : f.content;
  return txt ? normalize(JSON.parse(txt)) : null;
}
const push = (token: string, id: string, content: string) => gh("PATCH", "/gists/" + id, token, { files: { [FILE]: { content } } });

const KEY = "eventos-simples.sync";
let cfg: { token?: string; vault?: string; last?: number } = {};
try { cfg = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { /* */ }
const saveCfg = () => localStorage.setItem(KEY, JSON.stringify(cfg));
export const syncCfg = () => cfg;
export const syncOn = () => !!(cfg.token && cfg.vault);
export const sync = { busy: false, status: "" as "" | "ok" | "pend" | "err", msg: "" };
const subs = new Set<() => void>();
export function onSync(f: () => void) { subs.add(f); return () => { subs.delete(f); }; }
function notify() { subs.forEach((f) => f()); }
let toast: (m: string, bad?: boolean) => void = () => {};
export const setSyncToast = (t: typeof toast) => { toast = t; };

let timer: ReturnType<typeof setTimeout> | undefined;
function schedule() {
  if (!syncOn()) return;
  sync.status = "pend"; notify();
  clearTimeout(timer); timer = setTimeout(() => runSync(false), 4000);
}

export async function runSync(manual: boolean) {
  if (!syncOn()) return;
  if (!navigator.onLine) { notify(); if (manual) toast("Sem internet. Fica guardado no aparelho e sincroniza depois.", true); return; }
  if (sync.busy) return;
  sync.busy = true; notify();
  try {
    const remote = await pull(cfg.token!, cfg.vault!);
    const before = JSON.stringify(getDB());
    const merged = merge(getDB(), remote);
    const txt = JSON.stringify(merged);
    if (txt !== before) setDB(merged, { silent: true });
    if (!remote || txt !== JSON.stringify(remote)) await push(cfg.token!, cfg.vault!, txt);
    cfg.last = Date.now(); saveCfg();
    sync.status = "ok"; sync.msg = "";
    if (txt !== before) toast("Dados actualizados com o outro aparelho");
    else if (manual) toast("Tudo sincronizado");
  } catch (e) {
    sync.status = "err"; sync.msg = (e as Error).message || "falha de ligação";
    if (manual) toast("Não foi possível sincronizar: " + sync.msg, true);
  } finally { sync.busy = false; notify(); }
}

/** Liga a sincronização. Se já existir um cofre com esta chave, junta os dados dele. */
export async function connectSync(token: string) {
  token = token.trim();
  if (!token) throw new Error("Cole a chave (token) do GitHub.");
  if (!navigator.onLine) throw new Error("É preciso internet para ligar a sincronização.");
  let id = await findVault(token);
  const existed = !!id;
  if (!id) id = (await gh("POST", "/gists", token, { description: "Gestão de Eventos (simples) — sincronização, não apagar", public: false, files: { [FILE]: { content: JSON.stringify(getDB()) } } })).id;
  cfg = { token, vault: id }; saveCfg();
  await runSync(true);
  return existed;
}
export function disconnectSync() { cfg = {}; saveCfg(); sync.status = ""; notify(); }
