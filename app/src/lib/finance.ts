// Finanças: recebimentos, despesas, cauções, dívidas e resultados. Sem IVA (a empresa não paga impostos).
import { round2, todayISO } from "./format";
import { assert, type Tx } from "./db";
import { totals } from "./reservations";
import type { DB, Reservation } from "./types";

export interface Balance { total: number; charges: number; due: number; paid: number; balance: number }

/** Saldo da reserva = valor + encargos não perdoados − recebimentos válidos. Cauções não contam. */
export function balanceOf(db: DB, r: Reservation): Balance {
  const total = r.status === "CANCELADA" ? 0 : totals(r).total;
  const charges = round2(db.charges.filter((c) => c.reservationId === r.id && !c.waived).reduce((a, c) => a + c.amount, 0));
  const paid = round2(db.payments.filter((p) => p.reservationId === r.id && !p.void).reduce((a, p) => a + p.amount, 0));
  const due = round2(total + charges);
  return { total, charges, due, paid, balance: round2(due - paid) };
}

export function defaultCategory(db: DB, r: Reservation): string {
  const toyCats = new Set(db.categories.filter((c) => c.kind === "BRINQUEDO").map((c) => c.id));
  const kinds = r.items.map((i) => (toyCats.has(db.products.find((p) => p.id === i.productId)?.categoryId || "") ? "T" : "M"));
  const hasDeco = r.services.some((s) => s.type === "ORNAMENTACAO");
  if (hasDeco && !kinds.length) return "ORNAMENTACAO";
  if (kinds.length && kinds.every((k) => k === "T")) return "BRINQUEDOS";
  return "ALUGUER_MATERIAIS";
}

export function registerPayment(tx: Tx, d: { reservationId?: string; clientId?: string; type: string; category: string; method: string; amount: number; date: string; description: string }, userId: string) {
  assert(d.amount > 0, "O valor deve ser superior a zero.");
  assert(d.date, "Indique a data.");
  let clientId = d.clientId || "";
  if (d.reservationId) {
    const r = tx.must("reservations", d.reservationId, "Reserva");
    assert(r.status !== "CANCELADA", "Não é possível registar pagamentos numa reserva cancelada.");
    const b = balanceOf(tx.db, r);
    assert(round2(d.amount) <= round2(b.balance), `O valor excede o saldo em dívida (${b.balance.toFixed(2)} MT).`);
    clientId = r.clientId;
  } else {
    assert(d.type === "OUTRA_RECEITA" || clientId, "Associe o recebimento a uma reserva ou cliente.");
  }
  const number = tx.nextNumber("REC", "payments");
  const p = tx.insert("payments", {
    number, date: d.date, amount: round2(d.amount), method: d.method, type: d.type, category: d.category,
    reservationId: d.reservationId || "", clientId, description: d.description, userId, void: false, voidReason: "",
  });
  tx.audit("Recebimento registado", number, `${d.amount.toFixed(2)} MT (${d.type})`);
  return p;
}

export function registerExpense(tx: Tx, d: { category: string; description: string; amount: number; date: string; method: string; supplierId?: string; ref?: string }, userId: string) {
  assert(d.amount > 0, "O valor deve ser superior a zero.");
  assert(d.description.trim(), "Descreva a despesa.");
  assert(d.date, "Indique a data.");
  const number = tx.nextNumber("DESP", "expenses");
  const e = tx.insert("expenses", {
    number, date: d.date, category: d.category, description: d.description, amount: round2(d.amount), method: d.method,
    supplierId: d.supplierId || "", ref: d.ref || "", userId, void: false, voidReason: "",
  });
  tx.audit("Despesa registada", number, `${d.amount.toFixed(2)} MT (${d.category})`);
  return e;
}

/** Operações financeiras não se editam nem apagam: anulam-se com motivo e ficam na auditoria. */
export function voidPayment(tx: Tx, id: string, reason: string) {
  assert(reason.trim(), "Indique o motivo da anulação.");
  const p = tx.must("payments", id, "Recebimento");
  assert(!p.void, "Este recebimento já está anulado.");
  assert(p.type !== "CAUCAO_RETIDA", "Retenções de caução não se anulam aqui.");
  tx.update("payments", id, { void: true, voidReason: reason });
  tx.audit("Recebimento anulado", p.number, `${p.amount} MT · ${reason}`);
}
export function voidExpense(tx: Tx, id: string, reason: string) {
  assert(reason.trim(), "Indique o motivo da anulação.");
  const e = tx.must("expenses", id, "Despesa");
  assert(!e.void, "Esta despesa já está anulada.");
  tx.update("expenses", id, { void: true, voidReason: reason });
  tx.audit("Despesa anulada", e.number, `${e.amount} MT · ${reason}`);
}

export function receiveDeposit(tx: Tx, d: { reservationId: string; amount: number; method: string; date: string; notes: string }) {
  assert(d.amount > 0, "O valor deve ser superior a zero.");
  const r = tx.must("reservations", d.reservationId, "Reserva");
  assert(r.status !== "CANCELADA", "Reserva cancelada.");
  const number = tx.nextNumber("CAU", "deposits");
  const dep = tx.insert("deposits", { number, reservationId: r.id, date: d.date, amount: round2(d.amount), method: d.method, status: "EM_POSSE", retained: 0, returned: 0, settledDate: "", notes: d.notes });
  tx.audit("Caução recebida", number, `${d.amount.toFixed(2)} MT (${r.number})`);
  return dep;
}

/** A parte retida passa a receita (abate à dívida); o resto é devolvido ao cliente. */
export function settleDeposit(tx: Tx, id: string, retain: number, date: string, userId: string) {
  const dep = tx.must("deposits", id, "Caução");
  assert(dep.status === "EM_POSSE", "Esta caução já foi liquidada.");
  retain = round2(retain);
  assert(retain >= 0 && retain <= dep.amount, "O valor retido deve estar entre 0 e o valor da caução.");
  const r = tx.must("reservations", dep.reservationId, "Reserva");
  if (retain > 0) {
    const b = balanceOf(tx.db, r);
    assert(retain <= round2(b.balance), `Só pode reter até ao valor em dívida (${b.balance.toFixed(2)} MT).`);
    const number = tx.nextNumber("REC", "payments");
    tx.insert("payments", {
      number, date, amount: retain, method: "CAUCAO", type: "CAUCAO_RETIDA", category: "MULTAS_INDEMNIZACOES",
      reservationId: r.id, clientId: r.clientId, description: `Retenção da caução ${dep.number}`, userId, void: false, voidReason: "",
    });
  }
  tx.update("deposits", id, { status: retain > 0 ? "RETIDA" : "DEVOLVIDA", retained: retain, returned: round2(dep.amount - retain), settledDate: date });
  tx.audit("Caução liquidada", dep.number, `retido ${retain.toFixed(2)} MT, devolvido ${(dep.amount - retain).toFixed(2)} MT`);
}

const inRange = (d: string, from: string, to: string) => d >= from && d <= to;

export function periodSummary(db: DB, from: string, to: string) {
  const pays = db.payments.filter((p) => !p.void && inRange(p.date, from, to));
  const exps = db.expenses.filter((e) => !e.void && inRange(e.date, from, to));
  const revenueByCat: Record<string, number> = {};
  for (const p of pays) revenueByCat[p.category] = round2((revenueByCat[p.category] || 0) + p.amount);
  const expenseByCat: Record<string, number> = {};
  for (const e of exps) expenseByCat[e.category] = round2((expenseByCat[e.category] || 0) + e.amount);
  const revenue = round2(pays.reduce((a, p) => a + p.amount, 0));
  const retained = round2(pays.filter((p) => p.type === "CAUCAO_RETIDA").reduce((a, p) => a + p.amount, 0));
  const expenses = round2(exps.reduce((a, e) => a + e.amount, 0));
  const depositsIn = round2(db.deposits.filter((d) => inRange(d.date, from, to)).reduce((a, d) => a + d.amount, 0));
  const depositsReturned = round2(db.deposits.filter((d) => d.settledDate && inRange(d.settledDate, from, to)).reduce((a, d) => a + d.returned, 0));
  return {
    revenue, retained, cashRevenue: round2(revenue - retained), expenses, profit: round2(revenue - expenses),
    depositsIn, depositsReturned, cashFlow: round2(revenue - retained + depositsIn - expenses - depositsReturned),
    revenueByCat, expenseByCat,
  };
}

export function receivables(db: DB) {
  let receivable = 0, billed = 0, received = 0;
  const debtors: { r: Reservation; b: Balance }[] = [];
  for (const r of db.reservations) {
    if (r.status === "CANCELADA") continue;
    const b = balanceOf(db, r);
    billed += b.due; received += b.paid;
    if (b.balance > 0.004) { receivable += b.balance; debtors.push({ r, b }); }
  }
  const depositsHeld = round2(db.deposits.filter((d) => d.status === "EM_POSSE").reduce((a, d) => a + d.amount, 0));
  return { receivable: round2(receivable), billed: round2(billed), received: round2(received), depositsHeld, debtors };
}

export { todayISO };
