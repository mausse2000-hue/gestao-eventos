// Versão simples: dados, regras e gravação no aparelho. Sem IVA, sem cauções. Valores em MT.
import { useSyncExternalStore } from "react";

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const mtFmt = new Intl.NumberFormat("pt-PT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" } as unknown as Intl.NumberFormatOptions);
export const mt = (v: number) => `${mtFmt.format(v || 0).replace(/\u202f|\u00a0/g, " ")} MT`;
export function fmtDate(iso: string) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
export function todayISO() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Maputo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
export function addDays(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// ------------------------------------------------------------------ estrutura
export interface Rec { id: string; _u: number }
export interface Item extends Rec { name: string; group: string; qty: number; broken: number; price: number; lostPrice: number }
export interface ServiceType extends Rec { name: string; price: number }
export interface Kind extends Rec { name: string }
export type Role = "DONO" | "FUNCIONARIO";
export interface User extends Rec { name: string; role: Role; salt: string; hash: string; active: boolean }
export interface Log extends Rec { at: number; user: string; text: string }
export interface Client extends Rec { name: string; phone: string; nuit: string; address: string }
export type Status = "ORCAMENTO" | "CONFIRMADA" | "ENTREGUE" | "DEVOLVIDA" | "CANCELADA";
export interface Line { itemId: string; qty: number; price: number }
export interface Service { desc: string; price: number }
export interface Booking extends Rec {
  number: string; clientId: string; event: string; eventDate: string; place: string;
  deliver: string; ret: string; lines: Line[]; services: Service[]; discount: number;
  status: Status; missing: Record<string, number>; broken: Record<string, number>; extra: number; notes: string; created: number;
}
export interface Payment extends Rec { bookingId: string; number: string; date: string; amount: number; method: string; note: string }
export interface Expense extends Rec { date: string; desc: string; amount: number }
export interface Settings { name: string; phone: string; nuit: string; address: string; bank: string; terms: string; _u: number }

export const TABLES = ["kinds", "items", "services", "clients", "bookings", "payments", "expenses", "users", "log"] as const;
export type Table = (typeof TABLES)[number];
export interface DB {
  app: "eventos-simples"; settings: Settings; _del: Record<string, number>;
  kinds: Kind[]; items: Item[]; services: ServiceType[]; clients: Client[]; bookings: Booking[]; payments: Payment[]; expenses: Expense[]; users: User[]; log: Log[];
}
type RowOf<T extends Table> = DB[T][number];

export const STATUS: Record<Status, { label: string; cls: string }> = {
  ORCAMENTO: { label: "Orçamento", cls: "bg-stone-100 text-stone-700" },
  CONFIRMADA: { label: "Confirmada", cls: "bg-sky-100 text-sky-800" },
  ENTREGUE: { label: "Material com o cliente", cls: "bg-amber-100 text-amber-800" },
  DEVOLVIDA: { label: "Devolvida", cls: "bg-emerald-100 text-emerald-800" },
  CANCELADA: { label: "Cancelada", cls: "bg-rose-100 text-rose-700" },
};
export const METHODS = ["Numerário", "M-Pesa", "e-Mola", "mKesh", "Transferência", "POS / cartão"];

export const DEFAULT_TERMS = `1. O material é entregue em bom estado e deve ser devolvido nas mesmas condições, na data combinada.
2. O cliente é responsável pelo material desde a entrega até à devolução.
3. Material partido ou em falta é cobrado pelo valor indicado na devolução.
4. A reserva só fica garantida depois do pagamento do sinal combinado.`;

export function emptyDB(): DB {
  return {
    app: "eventos-simples",
    settings: { name: "", phone: "", nuit: "", address: "", bank: "", terms: DEFAULT_TERMS, _u: 0 },
    _del: {}, kinds: [], items: [], services: [], clients: [], bookings: [], payments: [], expenses: [], users: [], log: [],
  };
}
export function normalize(raw: unknown): DB {
  const b = emptyDB();
  const d = (raw && typeof raw === "object" ? raw : {}) as Partial<DB>;
  const out: DB = { ...b, settings: { ...b.settings, ...(d.settings || {}) }, _del: { ...(d._del || {}) } } as DB;
  for (const t of TABLES) (out as unknown as Record<string, unknown[]>)[t] = Array.isArray(d[t]) ? (d[t] as unknown[]) : [];
  return out;
}

// ------------------------------------------------------------------ estado
let db: DB = emptyDB();
let ver = 0;
const subs = new Set<() => void>();
let persist: (d: DB) => void = () => {};
let changed: () => void = () => {};
export const getDB = () => db;
export function setDB(d: DB, opts: { save?: boolean; silent?: boolean } = {}) {
  db = d; ver++;
  if (opts.save !== false) persist(db);
  if (!opts.silent) changed();
  subs.forEach((f) => f());
}
export function onPersist(p: (d: DB) => void, c: () => void) { persist = p; changed = c; }
export function useDB(): DB {
  useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => ver);
  return db;
}

export class UserError extends Error {}
const check = (ok: unknown, msg: string) => { if (!ok) throw new UserError(msg); };

let seq = 0;
export const uid = () => Date.now().toString(36) + (seq++ % 1296).toString(36).padStart(2, "0") + Math.random().toString(36).slice(2, 7);

/** Altera uma cópia dos dados; se algo falhar, nada é gravado. */
let actor = "";
export const setActor = (name: string) => { actor = name; };
export function change<T>(fn: (d: DB) => T, logText = ""): T {
  const draft = structuredClone(db);
  const r = fn(draft);
  if (logText) { draft.log.push({ id: uid(), _u: Date.now(), at: Date.now(), user: actor, text: logText }); if (draft.log.length > 1500) draft.log.splice(0, draft.log.length - 1500); }
  setDB(draft);
  return r;
}
export function save<T extends Table>(d: DB, t: T, row: Partial<RowOf<T>> & { id?: string }): RowOf<T> {
  const list = d[t] as RowOf<T>[];
  const now = Date.now();
  if (row.id) {
    const i = list.findIndex((x) => x.id === row.id);
    check(i >= 0, "Registo não encontrado.");
    list[i] = { ...list[i], ...row, _u: now };
    return list[i];
  }
  const n = { ...row, id: uid(), _u: now } as RowOf<T>;
  list.push(n);
  return n;
}
export function remove(d: DB, t: Table, id: string) {
  (d as unknown as Record<string, Rec[]>)[t] = (d[t] as Rec[]).filter((x) => x.id !== id);
  d._del[id] = Date.now();
}
function nextNumber(list: { number: string }[], prefix: string) {
  const y = todayISO().slice(0, 4);
  const p = `${prefix}${y}-`;
  const max = list.filter((x) => x.number.startsWith(p)).reduce((a, x) => Math.max(a, parseInt(x.number.slice(p.length)) || 0), 0);
  return p + String(max + 1).padStart(4, "0");
}

// ------------------------------------------------------------------ contas
export const HOLD: Status[] = ["CONFIRMADA", "ENTREGUE"];
export function totals(d: DB, b: Booking) {
  const items = round2(b.lines.reduce((a, l) => a + l.qty * l.price, 0));
  const services = round2(b.services.reduce((a, s) => a + (s.price || 0), 0));
  const total = round2(Math.max(0, items + services - (b.discount || 0)) + (b.extra || 0));
  const paid = round2(d.payments.filter((p) => p.bookingId === b.id).reduce((a, p) => a + p.amount, 0));
  return { items, services, total, paid, owe: round2(total - paid) };
}
const overlaps = (a: Booking, from: string, to: string) => a.deliver <= to && from <= a.ret;

/** Quantas unidades estão livres entre duas datas (sem contar a própria reserva). */
export function freeQty(d: DB, itemId: string, from: string, to: string, exceptId = "") {
  const it = d.items.find((x) => x.id === itemId);
  if (!it) return 0;
  const used = d.bookings.filter((b) => b.id !== exceptId && HOLD.includes(b.status) && overlaps(b, from, to))
    .reduce((a, b) => a + b.lines.filter((l) => l.itemId === itemId).reduce((s, l) => s + l.qty, 0), 0);
  return it.qty - (it.broken || 0) - used;
}
export function shortages(d: DB, b: Pick<Booking, "id" | "lines" | "deliver" | "ret">) {
  const out: { name: string; want: number; free: number }[] = [];
  const want: Record<string, number> = {};
  for (const l of b.lines) want[l.itemId] = (want[l.itemId] || 0) + l.qty;
  for (const [id, q] of Object.entries(want)) {
    const free = freeQty(d, id, b.deliver, b.ret, b.id);
    if (q > free) out.push({ name: d.items.find((x) => x.id === id)?.name || "?", want: q, free: Math.max(0, free) });
  }
  return out;
}
export const outNow = (d: DB, itemId: string) =>
  d.bookings.filter((b) => b.status === "ENTREGUE").reduce((a, b) => a + b.lines.filter((l) => l.itemId === itemId).reduce((s, l) => s + l.qty, 0), 0);

// ------------------------------------------------------------------ operações
export type BookingInput = Pick<Booking, "clientId" | "event" | "eventDate" | "place" | "deliver" | "ret" | "lines" | "services" | "discount" | "notes">;

export function saveBooking(d: DB, input: BookingInput, id?: string): Booking {
  check(input.clientId, "Escolha o cliente.");
  check(input.eventDate, "Indique a data do evento.");
  check(input.deliver && input.ret, "Indique as datas de entrega e de devolução.");
  check(input.ret >= input.deliver, "A devolução não pode ser antes da entrega.");
  const lines = input.lines.filter((l) => l.itemId && l.qty > 0);
  const services = input.services.filter((s) => s.desc.trim());
  check(lines.length || services.length, "Adicione pelo menos um material ou serviço.");
  check(lines.every((l) => l.price >= 0) && services.every((s) => s.price >= 0) && input.discount >= 0, "Os valores não podem ser negativos.");
  const data = { ...input, lines, services };
  if (id) {
    const old = d.bookings.find((b) => b.id === id)!;
    check(old && (old.status === "ORCAMENTO" || old.status === "CONFIRMADA"), "Esta reserva já não pode ser alterada.");
    if (old.status === "CONFIRMADA") {
      const s = shortages(d, { ...data, id });
      check(!s.length, "Não há material suficiente: " + s.map((x) => `${x.name} (pediu ${x.want}, livres ${x.free})`).join(", "));
    }
    return save(d, "bookings", { ...data, id });
  }
  return save(d, "bookings", { ...data, number: nextNumber(d.bookings, "R"), status: "ORCAMENTO", missing: {}, broken: {}, extra: 0, created: Date.now() });
}

export function setStatus(d: DB, id: string, to: Status) {
  const b = d.bookings.find((x) => x.id === id);
  check(b, "Reserva não encontrada.");
  const ok: Record<Status, Status[]> = { ORCAMENTO: ["CONFIRMADA", "CANCELADA"], CONFIRMADA: ["ENTREGUE", "ORCAMENTO", "CANCELADA"], ENTREGUE: ["DEVOLVIDA"], DEVOLVIDA: [], CANCELADA: ["ORCAMENTO"] };
  check(ok[b!.status].includes(to), "Mudança de estado não permitida.");
  if (to === "CONFIRMADA") {
    const s = shortages(d, b!);
    check(!s.length, "Não há material suficiente nessas datas: " + s.map((x) => `${x.name} (pediu ${x.want}, livres ${x.free})`).join(", "));
  }
  save(d, "bookings", { id, status: to });
}

/** Devolução: o que falta sai do stock, o que veio partido fica "avariado"; o valor combinado soma à conta. */
export function registerReturn(d: DB, id: string, missing: Record<string, number>, broken: Record<string, number>, extra: number) {
  const b = d.bookings.find((x) => x.id === id);
  check(b && b.status === "ENTREGUE", "Só se regista a devolução de material que está com o cliente.");
  check(extra >= 0, "O valor a cobrar não pode ser negativo.");
  const want: Record<string, number> = {};
  for (const l of b!.lines) want[l.itemId] = (want[l.itemId] || 0) + l.qty;
  const M: Record<string, number> = {}, B: Record<string, number> = {};
  for (const [itemId, q] of Object.entries(want)) {
    const m = Math.round(missing[itemId] || 0), k = Math.round(broken[itemId] || 0);
    check(m >= 0 && k >= 0 && m + k <= q, "Em falta + partidos não pode ser mais do que o alugado.");
    const it = d.items.find((x) => x.id === itemId);
    if (m) M[itemId] = m;
    if (k) B[itemId] = k;
    if (it && (m || k)) save(d, "items", { id: itemId, qty: Math.max(0, it.qty - m), broken: (it.broken || 0) + k });
  }
  save(d, "bookings", { id, status: "DEVOLVIDA", missing: M, broken: B, extra: round2(extra) });
}

/** Avarias e compras de material. */
export function itemOp(d: DB, id: string, op: "AVARIA" | "REPARADO" | "ABATE" | "COMPRA", n: number, cost = 0, date = todayISO()) {
  const it = d.items.find((x) => x.id === id);
  check(it, "Material não encontrado.");
  n = Math.round(n);
  check(n > 0, "Indique uma quantidade maior que zero.");
  const broken = it!.broken || 0;
  if (op === "AVARIA") { check(n <= it!.qty - broken, "Não há tantas unidades boas."); save(d, "items", { id, broken: broken + n }); }
  if (op === "REPARADO") { check(n <= broken, `Só há ${broken} avariado(s).`); save(d, "items", { id, broken: broken - n }); }
  if (op === "ABATE") { check(n <= broken, `Só há ${broken} avariado(s) para deitar fora.`); save(d, "items", { id, broken: broken - n, qty: it!.qty - n }); }
  if (op === "COMPRA") {
    check(cost >= 0, "O custo não pode ser negativo.");
    save(d, "items", { id, qty: it!.qty + n });
    if (cost > 0) addExpense(d, { date, desc: `Compra: ${n} × ${it!.name}`, amount: cost });
  }
}

export function addPayment(d: DB, p: { bookingId: string; date: string; amount: number; method: string; note: string }) {
  const b = d.bookings.find((x) => x.id === p.bookingId);
  check(b && b.status !== "CANCELADA", "Reserva inválida.");
  check(p.amount > 0, "O valor deve ser maior que zero.");
  check(p.date, "Indique a data.");
  const t = totals(d, b!);
  check(round2(p.amount) <= t.owe + 0.004, `O valor é maior do que a dívida (${mt(t.owe)}).`);
  return save(d, "payments", { ...p, amount: round2(p.amount), number: nextNumber(d.payments, "P") });
}

export function saveItem(d: DB, it: Partial<Item>) {
  check(it.name?.trim(), "Escreva o nome do material.");
  check((it.qty ?? 0) >= 0 && (it.price ?? 0) >= 0 && (it.lostPrice ?? 0) >= 0, "Os valores não podem ser negativos.");
  const dup = d.items.find((x) => x.id !== it.id && x.name.trim().toLowerCase() === it.name!.trim().toLowerCase());
  check(!dup, "Já existe um material com esse nome.");
  return save(d, "items", { qty: 0, broken: 0, price: 0, lostPrice: 0, ...it, name: it.name!.trim(), group: (it.group || "").trim() });
}
/** Tipos de material (ex.: Cadeiras, Talheres). Junta os tipos registados com os que o material já usa. */
export function kindNames(d: DB): string[] {
  return [...new Set([...d.kinds.map((k) => k.name), ...d.items.map((i) => i.group).filter(Boolean)])].sort((a, b) => a.localeCompare(b));
}
export function saveKind(d: DB, name: string, oldName?: string) {
  name = name.trim();
  check(name, "Escreva o nome do tipo.");
  check(name === oldName || !kindNames(d).some((k) => k.toLowerCase() === name.toLowerCase()), "Esse tipo já existe.");
  const k = oldName ? d.kinds.find((x) => x.name === oldName) : undefined;
  if (k) save(d, "kinds", { id: k.id, name }); else save(d, "kinds", { name });
  if (oldName) for (const it of d.items.filter((i) => i.group === oldName)) save(d, "items", { id: it.id, group: name });
}
export function deleteKind(d: DB, name: string) {
  check(!d.items.some((i) => i.group === name), "Há material deste tipo. Mude-o de tipo ou apague-o primeiro.");
  for (const k of d.kinds.filter((x) => x.name === name)) remove(d, "kinds", k.id);
}
/** Registar vários materiais de uma vez (ex.: cadeiras azuis, cadeiras verdes). */
export function saveMany(d: DB, group: string, rows: { name: string; qty: number; price: number; lostPrice: number }[]) {
  const list = rows.filter((x) => x.name.trim());
  check(list.length, "Escreva pelo menos um material.");
  if (group.trim() && !kindNames(d).includes(group.trim())) saveKind(d, group);
  for (const x of list) saveItem(d, { ...x, group: group.trim() });
  return list.length;
}

export function deleteItem(d: DB, id: string) {
  check(!d.bookings.some((b) => b.status !== "CANCELADA" && b.lines.some((l) => l.itemId === id)), "Este material está em reservas. Não pode ser apagado.");
  remove(d, "items", id);
}
export function saveClient(d: DB, c: Partial<Client>) {
  check(c.name?.trim(), "Escreva o nome do cliente.");
  const nuit = (c.nuit || "").replace(/\D/g, "");
  check(!nuit || nuit.length === 9, "O NUIT tem 9 algarismos.");
  return save(d, "clients", { phone: "", address: "", ...c, nuit, name: c.name!.trim() });
}
export function deleteClient(d: DB, id: string) {
  check(!d.bookings.some((b) => b.clientId === id), "Este cliente tem reservas. Não pode ser apagado.");
  remove(d, "clients", id);
}
export function deleteBooking(d: DB, id: string) {
  const b = d.bookings.find((x) => x.id === id);
  check(b && (b.status === "ORCAMENTO" || b.status === "CANCELADA"), "Só se apagam orçamentos ou reservas canceladas.");
  check(!d.payments.some((p) => p.bookingId === id), "Esta reserva tem pagamentos. Cancele-a em vez de apagar.");
  remove(d, "bookings", id);
}
export function addExpense(d: DB, e: { date: string; desc: string; amount: number }) {
  check(e.desc.trim(), "Escreva a descrição.");
  check(e.amount > 0, "O valor deve ser maior que zero.");
  return save(d, "expenses", { ...e, amount: round2(e.amount) });
}

export function month(d: DB, ym: string) {
  const inM = (x: string) => x.slice(0, 7) === ym;
  const income = round2(d.payments.filter((p) => inM(p.date)).reduce((a, p) => a + p.amount, 0));
  const spent = round2(d.expenses.filter((e) => inM(e.date)).reduce((a, e) => a + e.amount, 0));
  return { income, spent, profit: round2(income - spent) };
}
export function debtors(d: DB) {
  return d.bookings.filter((b) => b.status !== "CANCELADA" && b.status !== "ORCAMENTO")
    .map((b) => ({ b, t: totals(d, b) })).filter((x) => x.t.owe > 0.004);
}

// ------------------------------------------------------------------ juntar dados de dois aparelhos
export function merge(a: DB, b: DB | null): DB {
  if (!b) return a;
  const out = emptyDB();
  out._del = { ...a._del };
  for (const [k, v] of Object.entries(b._del)) out._del[k] = Math.max(out._del[k] || 0, v);
  out.settings = (b.settings._u || 0) > (a.settings._u || 0) ? b.settings : a.settings;
  for (const t of TABLES) {
    const m = new Map<string, Rec>();
    for (const r of [...(a[t] as Rec[]), ...(b[t] as Rec[])]) { const o = m.get(r.id); if (!o || r._u > o._u) m.set(r.id, r); }
    (out as unknown as Record<string, Rec[]>)[t] = [...m.values()].filter((r) => !out._del[r.id]);
  }
  // números repetidos (dois aparelhos sem internet): o mais recente recebe número novo
  for (const [t, prefix] of [["bookings", "R"], ["payments", "P"]] as const) {
    const list = out[t] as (Rec & { number: string })[];
    const seen = new Set<string>();
    for (const r of [...list].sort((x, y) => x._u - y._u)) {
      if (seen.has(r.number)) { r.number = nextNumber(list, prefix); r._u = Date.now(); }
      seen.add(r.number);
    }
  }
  return out;
}

// ------------------------------------------------------------------ utilizadores (entram com nome e PIN)
async function sha(x: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(x));
  return [...new Uint8Array(h)].map((v) => v.toString(16).padStart(2, "0")).join("");
}
export async function hashPin(pin: string, salt: string) {
  let h = salt + ":" + pin;
  for (let i = 0; i < 2000; i++) h = await sha(h);
  return h;
}
export async function userFields(pin: string) {
  check(/^\d{4,8}$/.test(pin), "O PIN deve ter 4 a 8 algarismos.");
  check(!/^(\d)\1+$/.test(pin) && !["1234", "12345", "123456", "4321"].includes(pin), "Escolha um PIN menos óbvio.");
  const salt = uid();
  return { salt, hash: await hashPin(pin, salt) };
}
export function saveUser(d: DB, u: Partial<User>) {
  check(u.name?.trim(), "Escreva o nome.");
  check(!d.users.some((x) => x.id !== u.id && x.name.trim().toLowerCase() === u.name!.trim().toLowerCase()), "Já existe um utilizador com esse nome.");
  if (u.id) {
    const old = d.users.find((x) => x.id === u.id)!;
    const owners = d.users.filter((x) => x.role === "DONO" && x.active && x.id !== u.id).length;
    check(owners > 0 || ((u.role ?? old.role) === "DONO" && (u.active ?? old.active)), "Tem de ficar pelo menos um Dono activo.");
  } else check(u.hash, "Defina o PIN.");
  return save(d, "users", { role: "FUNCIONARIO", active: true, ...u, name: u.name!.trim() });
}

export function numberToWords(n: number): string {
  const u = ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "catorze", "quinze", "dezasseis", "dezassete", "dezoito", "dezanove"];
  const dz = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
  const c = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];
  const b1000 = (x: number): string => x < 20 ? u[x] : x < 100 ? dz[Math.floor(x / 10)] + (x % 10 ? " e " + u[x % 10] : "") : x === 100 ? "cem" : c[Math.floor(x / 100)] + (x % 100 ? " e " + b1000(x % 100) : "");
  const whole = Math.floor(n);
  const parts: string[] = [];
  const mi = Math.floor(whole / 1e6), th = Math.floor((whole % 1e6) / 1000), rest = whole % 1000;
  if (mi) parts.push(mi === 1 ? "um milhão" : b1000(mi) + " milhões");
  if (th) parts.push(th === 1 ? "mil" : b1000(th) + " mil");
  if (rest || !parts.length) parts.push(b1000(rest));
  let s = parts.length > 1 && rest && (rest < 100 || rest % 100 === 0) ? parts.slice(0, -1).join(" ") + " e " + parts[parts.length - 1] : parts.join(" ");
  s += whole === 1 ? " metical" : " meticais";
  const cents = Math.round((n - whole) * 100);
  if (cents) s += " e " + b1000(cents) + (cents === 1 ? " centavo" : " centavos");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Lê números escritos à moçambicana: "1.500", "1 500", "1.500,50", "12,5", "12.5". */
export function parseNum(raw: string): number {
  let s = String(raw ?? "").trim().replace(/[\s\u00a0\u202f]/g, "").replace(/MT$/i, "");
  if (!s) return 0;
  if (s.includes(",") && s.includes(".")) s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (s.includes(",")) s = /^-?\d{1,3}(,\d{3})+$/.test(s) && !/,\d{1,2}$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}
