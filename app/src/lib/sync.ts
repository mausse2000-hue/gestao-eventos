// Junção de dados entre aparelhos e sincronização por um cofre privado (Gist) na conta GitHub do utilizador.
import { normalize } from "./db";
import { TABLES, type DB } from "./types";

type AnyRec = { id: string; _c?: number; _u?: number } & Record<string, unknown>;

/** Sem registos próprios (só a configuração base). */
export function isFresh(db: DB | null): boolean {
  if (!db) return true;
  return TABLES.every((t) => t === "categories" || t === "audit" || !(db[t] as unknown[]).length) && !db.categories.some((c) => c._u > 0);
}

const NUMBERED: [string, string][] = [
  ["reservations", "number"], ["contracts", "number"], ["deliveries", "number"], ["returns", "number"],
  ["payments", "number"], ["deposits", "number"], ["expenses", "number"], ["maintenance", "number"],
  ["purchases", "number"], ["clients", "code"], ["products", "code"], ["decoServices", "code"], ["decoPackages", "code"],
];

export interface MergeStats { novos: number; alterados: number; apagados: number; substituido?: boolean; renumerados: string[] }

/** Junta dois conjuntos de dados registo a registo: fica sempre a alteração mais recente; nada se perde. */
export function merge(localRaw: DB, remoteRaw: DB | null): { db: DB; stats: MergeStats } {
  const stats: MergeStats = { novos: 0, alterados: 0, apagados: 0, renumerados: [] };
  if (!remoteRaw) return { db: localRaw, stats };
  const local = normalize(localRaw), remote = normalize(remoteRaw);
  if (isFresh(local) && !isFresh(remote)) return { db: structuredClone(remote), stats: { ...stats, substituido: true } };
  const out = structuredClone(local) as DB;
  const del: Record<string, number> = { ...local._del };
  for (const [k, v] of Object.entries(remote._del)) del[k] = Math.max(del[k] || 0, v);
  for (const t of TABLES) {
    const map = new Map<string, AnyRec>();
    const order: string[] = [];
    for (const r of local[t] as unknown as AnyRec[]) { map.set(r.id, r); order.push(r.id); }
    for (const r of remote[t] as unknown as AnyRec[]) {
      const cur = map.get(r.id);
      if (!cur) { map.set(r.id, r); order.push(r.id); if (!(del[r.id] >= (r._u || 0))) stats.novos++; }
      else if ((r._u || 0) > (cur._u || 0)) { map.set(r.id, r); stats.alterados++; }
    }
    const kept = order.map((id) => map.get(id)!).filter((r) => !(del[r.id] && del[r.id] >= (r._u || 0)));
    stats.apagados += (local[t] as unknown as AnyRec[]).filter((r) => !kept.some((k) => k.id === r.id)).length;
    (out as unknown as Record<string, AnyRec[]>)[t] = kept;
  }
  if (remote._meta.settings > local._meta.settings) { out.settings = remote.settings; out._meta.settings = remote._meta.settings; }
  if (remote._meta.perms > local._meta.perms) { out.perms = remote.perms; out._meta.perms = remote._meta.perms; }
  out._del = del;
  // Números repetidos (criados em dois aparelhos sem ligação): o mais recente recebe o número seguinte.
  for (const [t, f] of NUMBERED) {
    const rows = (out as unknown as Record<string, AnyRec[]>)[t].slice().sort((a, b) => (a._c || 0) - (b._c || 0));
    const seen = new Set<string>();
    for (const r of rows) {
      const v = String(r[f] || "");
      if (!v || !seen.has(v)) { seen.add(v); continue; }
      const m = /^(.*?)(\d+)$/.exec(v);
      if (!m) continue;
      let n = 0;
      for (const x of rows) { const s = String(x[f] || ""); if (s.startsWith(m[1])) n = Math.max(n, parseInt(s.slice(m[1].length), 10) || 0); }
      const nv = m[1] + String(n + 1).padStart(m[2].length, "0");
      r[f] = nv; r._u = Date.now(); seen.add(nv);
      stats.renumerados.push(`${v} → ${nv}`);
    }
  }
  return { db: out, stats };
}

// ---------------------------------------------------------------- GitHub Gist
const GH = "https://api.github.com";
const FILE = "gestao-eventos.json";

async function gh(method: string, path: string, token: string, body?: unknown) {
  const res = await fetch(GH + path, {
    method, cache: "no-store",
    headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const msg = res.status === 401 ? "Chave (token) inválida ou expirada" : res.status === 404 ? "Cofre não encontrado (verifique se a chave tem a permissão \"gist\")" : "Erro " + res.status + " do GitHub";
    throw new Error(msg);
  }
  return res.status === 204 ? null : res.json();
}

export async function createVault(token: string, content: string): Promise<string> {
  const g = await gh("POST", "/gists", token, { description: "Gestão de Eventos — sincronização (não apagar)", public: false, files: { [FILE]: { content } } });
  return g.id;
}
export async function pullVault(token: string, id: string): Promise<DB | null> {
  const g = await gh("GET", "/gists/" + id, token);
  const f = g.files && g.files[FILE];
  if (!f) return null;
  let txt: string = f.content;
  if (f.truncated) txt = await (await fetch(f.raw_url, { cache: "no-store" })).text();
  return txt ? normalize(JSON.parse(txt)) : null;
}
export async function pushVault(token: string, id: string, content: string) {
  await gh("PATCH", "/gists/" + id, token, { files: { [FILE]: { content } } });
}
/** Cofres já criados com esta chave, o mais antigo primeiro (é esse que todos os aparelhos usam). */
export async function findVaults(token: string): Promise<string[]> {
  const found: { id: string; created_at: string }[] = [];
  for (let page = 1; page <= 5; page++) {
    const list = await gh("GET", "/gists?per_page=100&page=" + page, token);
    for (const g of list || []) if (g.files && g.files[FILE]) found.push(g);
    if (!list || list.length < 100) break;
  }
  return found.sort((a, b) => (a.created_at < b.created_at ? -1 : 1)).map((g) => g.id);
}
export async function retireVault(token: string, id: string) {
  await gh("PATCH", "/gists/" + id, token, { description: "Gestão de Eventos — cofre antigo, já juntado", files: { [FILE]: { filename: "gestao-eventos_juntado.json" } } });
}

/** Dados que vão para a nuvem: sem fotografias (ficam só no aparelho). */
export function forCloud(db: DB): string {
  return JSON.stringify(db);
}
