// Stock e disponibilidade. As quantidades são sempre calculadas a partir dos movimentos,
// por isso os dados de vários aparelhos juntam-se sem contas erradas.
import { addDays, fmtDate, todayISO } from "./format";
import { BusinessError, assert, type Tx } from "./db";
import type { DB, Movement, MovementType, Product, Reservation, ResStatus } from "./types";

export const HOLDING: ResStatus[] = ["CONFIRMADA", "EM_PREPARACAO", "EM_EXECUCAO"];

export interface Qty { total: number; rented: number; maint: number; damaged: number; available: number }

/** Quantidades actuais, ou no fim do dia `upTo` (AAAA-MM-DD) quando indicado. */
export function quantities(db: DB, upTo?: string): Map<string, Qty> {
  const m = new Map<string, Qty>();
  for (const p of db.products) m.set(p.id, { total: 0, rented: 0, maint: 0, damaged: 0, available: 0 });
  for (const mv of db.movements) {
    const q = m.get(mv.productId);
    if (!q || (upTo && mv.date > upTo)) continue;
    q.total += mv.dTotal; q.rented += mv.dRented; q.maint += mv.dMaint; q.damaged += mv.dDamaged;
  }
  for (const q of m.values()) q.available = q.total - q.rented - q.maint - q.damaged;
  return m;
}
export function qtyOf(db: DB, productId: string): Qty {
  return quantities(db).get(productId) || { total: 0, rented: 0, maint: 0, damaged: 0, available: 0 };
}

/** Capacidade alugável: total menos danificados e em manutenção. */
export const capacity = (q: Qty) => q.total - q.maint - q.damaged;

/** O que já voltou (bom, danificado ou em falta) por material, numa reserva. */
export function returnedFor(db: DB, reservationId: string): Map<string, { good: number; damaged: number; missing: number }> {
  const m = new Map<string, { good: number; damaged: number; missing: number }>();
  for (const r of db.returns) {
    if (r.reservationId !== reservationId) continue;
    for (const it of r.items) {
      const x = m.get(it.productId) || { good: 0, damaged: 0, missing: 0 };
      x.good += it.good; x.damaged += it.damaged; x.missing += it.missing;
      m.set(it.productId, x);
    }
  }
  return m;
}
export function deliveredFor(db: DB, reservationId: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const d of db.deliveries) if (d.reservationId === reservationId) for (const it of d.items) m.set(it.productId, (m.get(it.productId) || 0) + it.qty);
  return m;
}

/** Quantidade pedida por material numa reserva (materiais + materiais de decoração). */
export function itemsNeed(r: Pick<Reservation, "items">): Map<string, number> {
  const m = new Map<string, number>();
  for (const it of r.items) m.set(it.productId, (m.get(it.productId) || 0) + it.qty);
  return m;
}

export interface Usage { reservationId: string; number: string; from: string; to: string; qty: number }

export function usages(db: DB, from: string, to: string, excludeId?: string): Map<string, Usage[]> {
  const map = new Map<string, Usage[]>();
  const t = todayISO();
  for (const r of db.reservations) {
    if (!HOLDING.includes(r.status) || r.id === excludeId) continue;
    let end = r.returnDate;
    if (r.status === "EM_EXECUCAO" && end < t) end = t; // devolução em atraso
    if (r.deliveryDate > to || end < from) continue;
    const back = returnedFor(db, r.id);
    for (const [pid, qty] of itemsNeed(r)) {
      const b = back.get(pid);
      const held = qty - (b ? b.good + b.damaged + b.missing : 0);
      if (held <= 0) continue;
      if (!map.has(pid)) map.set(pid, []);
      map.get(pid)!.push({ reservationId: r.id, number: r.number, from: r.deliveryDate, to: end, qty: held });
    }
  }
  return map;
}

export function peak(us: Usage[], from: string, to: string): number {
  if (!us.length) return 0;
  let best = 0;
  for (let d = new Date(from + "T00:00:00Z"); d.toISOString().slice(0, 10) <= to; d = addDays(d, 1)) {
    const s = d.toISOString().slice(0, 10);
    let sum = 0;
    for (const u of us) if (u.from <= s && u.to >= s) sum += u.qty;
    if (sum > best) best = sum;
  }
  return best;
}

export interface AvailRow { product: Product; capacity: number; used: number; available: number; conflicts: Usage[] }

export function availability(db: DB, from: string, to: string, excludeId?: string, productIds?: string[]): Map<string, AvailRow> {
  const q = quantities(db);
  const us = usages(db, from, to, excludeId);
  const out = new Map<string, AvailRow>();
  for (const p of db.products) {
    if (productIds && !productIds.includes(p.id)) continue;
    const cap = p.active ? Math.max(0, capacity(q.get(p.id)!)) : 0;
    const u = us.get(p.id) || [];
    const used = peak(u, from, to);
    out.set(p.id, { product: p, capacity: cap, used, available: Math.max(0, cap - used), conflicts: u });
  }
  return out;
}

/** Lança erro se alguma quantidade pedida não couber no período (regras 1 e 3). */
export function assertAvailable(db: DB, need: Map<string, number>, from: string, to: string, excludeId?: string) {
  const av = availability(db, from, to, excludeId, [...need.keys()]);
  const problems: string[] = [];
  for (const [pid, q] of need) {
    const a = av.get(pid);
    if (!a) { problems.push("Material não encontrado."); continue; }
    if (q > a.available) {
      const who = a.conflicts.length ? ` (ocupado por ${a.conflicts.map((c) => c.number).join(", ")})` : "";
      problems.push(`${a.product.name} [${a.product.code}]: pedido ${q}, disponível ${a.available} de ${a.capacity} entre ${fmtDate(from)} e ${fmtDate(to)}${who}.`);
    }
  }
  if (problems.length) throw new BusinessError("Quantidade indisponível para o período:\n" + problems.join("\n"));
}

/** Reservas que deixariam de caber se a capacidade baixar (ex.: dano ou abate). */
export function shortfall(db: DB, productId: string, newCapacity: number): string[] {
  const t = todayISO();
  const us = (usages(db, t, "9999-12-31").get(productId) || []);
  const horizon = us.reduce((m, u) => (u.to > m ? u.to : m), t);
  const need = peak(us, t, horizon);
  return need > newCapacity ? [...new Set(us.map((u) => u.number))] : [];
}

// ------------------------------------------------------------------ movimentos
const DELTAS: Record<MovementType, (q: number) => [number, number, number, number]> = {
  // [total, alugado, manutenção, danificado]
  ENTRADA: (q) => [q, 0, 0, 0],
  AJUSTE_POSITIVO: (q) => [q, 0, 0, 0],
  SAIDA: (q) => [-q, 0, 0, 0],
  AJUSTE_NEGATIVO: (q) => [-q, 0, 0, 0],
  ABATE: (q) => [-q, 0, 0, -q], // abate de danificados
  PERDA: (q) => [-q, -q, 0, 0], // perdido pelo cliente
  TRANSFERENCIA: () => [0, 0, 0, 0],
  ENVIO_MANUTENCAO: (q) => [0, 0, q, 0],
  RETORNO_MANUTENCAO: (q) => [0, 0, -q, 0],
  MARCAR_DANIFICADO: (q) => [0, 0, 0, q],
  REPARADO: (q) => [0, 0, 0, -q],
  SAIDA_ALUGUER: (q) => [0, q, 0, 0],
  DEVOLUCAO: (q) => [0, -q, 0, 0],
  DEVOLUCAO_DANIFICADO: (q) => [0, -q, 0, q],
  ENVIO_MANUTENCAO_DANIFICADO: (q) => [0, 0, q, -q],
  ABATE_MANUTENCAO: (q) => [-q, 0, -q, 0],
};

export function move(tx: Tx, productId: string, type: MovementType, qty: number, opts: { reason?: string; ref?: string; date?: string; fromLoc?: string; toLoc?: string; userId?: string; unitCost?: number } = {}): Movement {
  assert(Number.isInteger(qty) && qty > 0, "A quantidade tem de ser um número inteiro maior que zero.");
  const [dTotal, dRented, dMaint, dDamaged] = DELTAS[type](qty);
  const q = qtyOf(tx.db, productId);
  const after = { total: q.total + dTotal, rented: q.rented + dRented, maint: q.maint + dMaint, damaged: q.damaged + dDamaged };
  const p = tx.must("products", productId, "Material");
  assert(after.rented >= 0 && after.maint >= 0 && after.damaged >= 0, `${p.name}: quantidade insuficiente no estado de origem.`);
  assert(after.total - after.rented - after.maint - after.damaged >= 0, `${p.name}: só existem ${q.available} unidades disponíveis no armazém.`);
  return tx.insert("movements", {
    productId, type, qty, dTotal, dRented, dMaint, dDamaged, date: opts.date || todayISO(),
    ref: opts.ref || "", reason: opts.reason || "", userId: opts.userId || "", fromLoc: opts.fromLoc, toLoc: opts.toLoc, ...(opts.unitCost ? { unitCost: opts.unitCost } : {}),
  } as Omit<Movement, "id" | "_c" | "_u">);
}

export const STOCK_OPS: Partial<Record<MovementType, string>> = {
  ENTRADA: "Entrada de stock",
  SAIDA: "Saída definitiva / abate de bom estado",
  AJUSTE_POSITIVO: "Ajuste de inventário (+)",
  AJUSTE_NEGATIVO: "Ajuste de inventário (−)",
  MARCAR_DANIFICADO: "Marcar como danificado",
  REPARADO: "Reparado internamente (volta a disponível)",
  ABATE: "Abater danificados (sem reparação)",
};

/** Operações manuais de stock, com aviso se afectarem reservas já confirmadas. */
export function stockOperation(tx: Tx, productId: string, type: MovementType, qty: number, reason: string, date?: string) {
  assert(STOCK_OPS[type], "Operação não permitida.");
  assert(reason.trim() || type === "ENTRADA", "Indique o motivo.");
  const p = tx.must("products", productId, "Material");
  const mv = move(tx, productId, type, qty, { reason, date });
  if (["SAIDA", "AJUSTE_NEGATIVO", "MARCAR_DANIFICADO", "ABATE"].includes(type)) {
    const cap = capacity(qtyOf(tx.db, productId));
    const hit = shortfall(tx.db, productId, cap);
    if (hit.length) throw new BusinessError(`Esta operação deixa sem material reservas já confirmadas: ${hit.join(", ")}. Ajuste primeiro essas reservas.`);
  }
  tx.audit(STOCK_OPS[type]!, `${p.code} ${p.name}`, `${qty} un. ${reason}`);
  return mv;
}

export function transfer(tx: Tx, productId: string, toLoc: string, reason: string) {
  const p = tx.must("products", productId, "Material");
  assert(toLoc && toLoc !== p.locationId, "Escolha uma localização diferente da actual.");
  const q = qtyOf(tx.db, productId);
  tx.insert("movements", {
    productId, type: "TRANSFERENCIA", qty: Math.max(q.total, 0), dTotal: 0, dRented: 0, dMaint: 0, dDamaged: 0,
    date: todayISO(), ref: "", reason, userId: "", fromLoc: p.locationId, toLoc,
  } as Omit<Movement, "id" | "_c" | "_u">);
  tx.update("products", productId, { locationId: toLoc });
  tx.audit("Transferência", `${p.code} ${p.name}`, reason);
}

/** Produtos abaixo do stock mínimo (disponível no armazém). */
export function lowStock(db: DB) {
  const q = quantities(db);
  return db.products.filter((p) => p.active && p.minStock > 0 && (q.get(p.id)?.available ?? 0) < p.minStock);
}

/** Inspecções de brinquedos a vencer nos próximos `days` dias. */
export function inspectionsDue(db: DB, days = 7) {
  const lim = addDays(new Date(todayISO() + "T00:00:00Z"), days).toISOString().slice(0, 10);
  return db.products
    .filter((p) => p.active && p.inspectEveryDays > 0)
    .map((p) => ({ p, due: p.lastInspection ? addDays(new Date(p.lastInspection + "T00:00:00Z"), p.inspectEveryDays).toISOString().slice(0, 10) : todayISO() }))
    .filter((x) => x.due <= lim);
}
