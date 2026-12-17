// Base de dados local: fica no aparelho (IndexedDB) e é sincronizada por sync.ts.
import { ROLES, type PermissionCode } from "./permissions";
import { TABLES, type DB, type Rec, type RoleCode, type TableName, type Audit } from "./types";

export class BusinessError extends Error {}
export function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new BusinessError(msg);
}

export const CATEGORIES: { name: string; prefix: string; kind: "MATERIAL" | "BRINQUEDO" }[] = [
  { name: "Mesas", prefix: "MES", kind: "MATERIAL" },
  { name: "Cadeiras", prefix: "CAD", kind: "MATERIAL" },
  { name: "Tendas", prefix: "TEN", kind: "MATERIAL" },
  { name: "Toalhas e tecidos", prefix: "TEC", kind: "MATERIAL" },
  { name: "Pratos e talheres", prefix: "PRT", kind: "MATERIAL" },
  { name: "Copos e utensílios", prefix: "COP", kind: "MATERIAL" },
  { name: "Decoração", prefix: "DEC", kind: "MATERIAL" },
  { name: "Iluminação", prefix: "ILU", kind: "MATERIAL" },
  { name: "Equipamentos de som", prefix: "SOM", kind: "MATERIAL" },
  { name: "Estruturas para casamentos", prefix: "EST", kind: "MATERIAL" },
  { name: "Pula-pula", prefix: "PUL", kind: "BRINQUEDO" },
  { name: "Escorregas insufláveis", prefix: "ESC", kind: "BRINQUEDO" },
  { name: "Piscinas de bolas", prefix: "PIS", kind: "BRINQUEDO" },
  { name: "Brinquedos infantis", prefix: "BRI", kind: "BRINQUEDO" },
  { name: "Outros equipamentos", prefix: "OUT", kind: "MATERIAL" },
];

export const DEFAULT_TERMS = `1. Os materiais são entregues em bom estado de conservação e devem ser devolvidos nas mesmas condições, na data prevista.
2. O cliente é responsável pela guarda dos materiais desde a entrega até à recolha.
3. Materiais danificados serão cobrados de acordo com o custo de reparação/reposição. Materiais não devolvidos serão cobrados pelo custo de reposição.
4. Atrasos na devolução implicam o pagamento de uma multa diária sobre o valor de aluguer dos materiais em atraso.
5. A caução será devolvida após a verificação dos materiais, deduzidos eventuais encargos.
6. A reserva só é garantida após o pagamento do sinal acordado.
7. O cancelamento com menos de 7 dias de antecedência poderá implicar a perda do sinal.`;

let seq = 0;
export function uid(): string {
  seq = (seq + 1) % 1296;
  return Date.now().toString(36) + seq.toString(36).padStart(2, "0") + Math.random().toString(36).slice(2, 8);
}

export function defaultPerms(): Record<RoleCode, PermissionCode[]> {
  const out = {} as Record<RoleCode, PermissionCode[]>;
  for (const [k, r] of Object.entries(ROLES)) out[k as RoleCode] = [...r.permissions];
  return out;
}

export function emptyDB(): DB {
  const now = Date.now();
  const db = {
    version: 1,
    settings: {
      name: "", nuit: "", phone: "", email: "", address: "", logo: "", bank: "", mobileMoney: "",
      signalPct: 50, depositPct: 20, lateFeePct: 10, damagePct: 50, terms: DEFAULT_TERMS, currency: "MT",
    },
    perms: defaultPerms(),
    _meta: { settings: 0, perms: 0 },
    _del: {},
  } as unknown as DB;
  for (const t of TABLES) (db as unknown as Record<string, unknown[]>)[t] = [];
  // Categorias e localização base têm ids fixos, para não se duplicarem entre aparelhos
  db.categories = CATEGORIES.map((c) => ({ id: "cat-" + c.prefix.toLowerCase(), _c: 0, _u: 0, ...c }));
  db.locations = [{ id: "loc-principal", _c: 0, _u: 0, name: "Armazém principal", notes: "" }];
  void now;
  return db;
}

/** Garante que um DB lido (de ficheiro, de outro aparelho ou antigo) tem todas as tabelas. */
export function normalize(raw: unknown): DB {
  const base = emptyDB();
  const d = (raw && typeof raw === "object" ? raw : {}) as Partial<DB>;
  const out = { ...base, ...d } as DB;
  out.settings = { ...base.settings, ...(d.settings || {}) };
  out.perms = { ...base.perms, ...(d.perms || {}) };
  out._meta = { ...base._meta, ...(d._meta || {}) };
  out._del = { ...(d._del || {}) };
  for (const t of TABLES) if (!Array.isArray((out as unknown as Record<string, unknown>)[t])) (out as unknown as Record<string, unknown[]>)[t] = [];
  for (const c of base.categories) if (!out.categories.some((x) => x.id === c.id) && !out._del[c.id]) out.categories.push(c);
  if (!out.locations.some((x) => x.id === "loc-principal") && !out._del["loc-principal"]) out.locations.unshift(base.locations[0]);
  return out;
}

// ------------------------------------------------------------------ estado em memória
let current: DB = emptyDB();
let version = 0;
const listeners = new Set<() => void>();
let persistFn: (db: DB) => void = () => {};
let afterChange: () => void = () => {};

export function getDB(): DB { return current; }
export function getVersion(): number { return version; }
export function subscribe(fn: () => void): () => void { listeners.add(fn); return () => listeners.delete(fn); }
export function setPersistence(persist: (db: DB) => void, onChange: () => void) { persistFn = persist; afterChange = onChange; }

/** Substitui o DB inteiro (arranque, importação, sincronização). */
export function replaceDB(db: DB, opts: { persist?: boolean; silent?: boolean } = {}) {
  current = db;
  version++;
  if (opts.persist !== false) persistFn(current);
  listeners.forEach((l) => l());
  if (!opts.silent) afterChange();
}

// ------------------------------------------------------------------ transacções
let currentUserId = "";
export function setActor(id: string) { currentUserId = id; }
export function actor(): string { return currentUserId; }

/**
 * Executa uma operação sobre uma cópia; se der erro nada muda (tudo ou nada).
 * Devolve o resultado da função.
 */
export function transact<T>(fn: (tx: Tx) => T): T {
  const draft = structuredClone(current) as DB;
  const tx = new Tx(draft);
  const result = fn(tx);
  current = draft;
  version++;
  persistFn(current);
  listeners.forEach((l) => l());
  afterChange();
  return result;
}

type Row<T extends TableName> = DB[T][number];

export class Tx {
  constructor(public db: DB) {}
  now = Date.now();

  all<T extends TableName>(t: T): Row<T>[] { return this.db[t] as Row<T>[]; }
  get<T extends TableName>(t: T, id: string): Row<T> | undefined {
    return (this.db[t] as Rec[]).find((r) => r.id === id) as Row<T> | undefined;
  }
  must<T extends TableName>(t: T, id: string, what = "Registo"): Row<T> {
    const r = this.get(t, id);
    assert(r, `${what} não encontrado.`);
    return r;
  }
  insert<T extends TableName>(t: T, data: Omit<Row<T>, "id" | "_c" | "_u"> & { id?: string }): Row<T> {
    const rec = { ...data, id: data.id || uid(), _c: this.now, _u: this.now } as unknown as Row<T>;
    (this.db[t] as Rec[]).push(rec as Rec);
    return rec;
  }
  update<T extends TableName>(t: T, id: string, patch: Partial<Row<T>>): Row<T> {
    const r = this.must(t, id) as Rec;
    Object.assign(r, patch, { _u: Math.max(this.now, r._u + 1) });
    return r as Row<T>;
  }
  remove<T extends TableName>(t: T, id: string) {
    const arr = this.db[t] as Rec[];
    const i = arr.findIndex((r) => r.id === id);
    if (i >= 0) arr.splice(i, 1);
    this.db._del[id] = this.now;
  }
  audit(action: string, entity = "", detail = "") {
    this.insert("audit", { at: this.now, userId: currentUserId, action, entity, detail } as Omit<Audit, "id" | "_c" | "_u">);
  }
  /** Próximo número sequencial, ex.: RES-2026-0001 (ou CLI-00001 sem ano). */
  nextNumber(prefix: string, table: TableName, field = "number", withYear = true, pad = 4): string {
    const year = new Date().getFullYear();
    const head = withYear ? `${prefix}-${year}-` : `${prefix}-`;
    let max = 0;
    for (const r of this.db[table] as unknown as Record<string, unknown>[]) {
      const v = String(r[field] || "");
      if (v.startsWith(head)) max = Math.max(max, parseInt(v.slice(head.length), 10) || 0);
    }
    return head + String(max + 1).padStart(pad, "0");
  }
}
