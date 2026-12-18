// Finanças: recebimentos, despesas, dívidas e resultados. Sem IVA (a empresa não paga impostos).
import { round2, todayISO } from "./format";
import { assert, type Tx } from "./db";
import { totals } from "./reservations";
import { EXPENSE_CATEGORY } from "./labels";
import type { DB, Reservation } from "./types";

export interface Balance { total: number; charges: number; due: number; paid: number; balance: number }

/** Saldo da reserva = valor + encargos não perdoados − recebimentos válidos. */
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

const inRange = (d: string, from: string, to: string) => d >= from && d <= to;

export function periodSummary(db: DB, from: string, to: string) {
  const pays = db.payments.filter((p) => !p.void && inRange(p.date, from, to));
  const exps = db.expenses.filter((e) => !e.void && inRange(e.date, from, to));
  const revenueByCat: Record<string, number> = {};
  for (const p of pays) revenueByCat[p.category] = round2((revenueByCat[p.category] || 0) + p.amount);
  const expenseByCat: Record<string, number> = {};
  for (const e of exps) expenseByCat[e.category] = round2((expenseByCat[e.category] || 0) + e.amount);
  const revenue = round2(pays.reduce((a, p) => a + p.amount, 0));
  const expenses = round2(exps.reduce((a, e) => a + e.amount, 0));
  return {
    revenue, expenses, profit: round2(revenue - expenses), cashFlow: round2(revenue - expenses),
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
  return { receivable: round2(receivable), billed: round2(billed), received: round2(received), debtors };
}

export { todayISO };

// ------------------------------------------------------------------ categorias de despesa (fixas + criadas pelo utilizador)
export function expenseCategories(db: DB): [string, string][] {
  return [...Object.entries(EXPENSE_CATEGORY), ...(db.settings.expenseCategories || []).map((n): [string, string] => [n, n])];
}
export const expenseLabel = (k: string) => EXPENSE_CATEGORY[k] || k;
export function addExpenseCategory(tx: Tx, name: string) {
  const n = name.trim();
  assert(n, "Escreva o nome da categoria.");
  const all = expenseCategories(tx.db).map(([, l]) => l.toLowerCase());
  assert(!all.includes(n.toLowerCase()), "Essa categoria já existe.");
  tx.db.settings = { ...tx.db.settings, expenseCategories: [...(tx.db.settings.expenseCategories || []), n] };
  tx.db._meta.settings = Date.now();
  tx.audit("Categoria de despesa criada", "", n);
  return n;
}
export function removeExpenseCategory(tx: Tx, name: string) {
  assert(!tx.db.expenses.some((e) => e.category === name), "Há despesas nesta categoria. Não pode ser apagada.");
  tx.db.settings = { ...tx.db.settings, expenseCategories: (tx.db.settings.expenseCategories || []).filter((x) => x !== name) };
  tx.db._meta.settings = Date.now();
}
