// Contratos, entregas e devoluções (parciais ou totais) e encargos.
import { diffDays, round2, todayISO } from "./format";
import { BusinessError, assert, type Tx } from "./db";
import { deliveredFor, itemsNeed, move, qtyOf, returnedFor } from "./stock";
import type { Charge, DB } from "./types";

export function contractOf(db: DB, reservationId: string) {
  return db.contracts.find((c) => c.reservationId === reservationId && c.status !== "CANCELADO");
}

export function createContract(tx: Tx, reservationId: string, d: { deposit: number; terms: string }) {
  const r = tx.must("reservations", reservationId, "Reserva");
  const existing = contractOf(tx.db, reservationId);
  assert(!existing, `Esta reserva já tem o contrato ${existing?.number}.`);
  assert(r.status === "CONFIRMADA", "Só reservas confirmadas podem gerar contrato.");
  assert(d.deposit >= 0, "Caução inválida.");
  const number = tx.nextNumber("CTR", "contracts");
  const c = tx.insert("contracts", { number, reservationId, date: todayISO(), deposit: round2(d.deposit), terms: d.terms, status: "ACTIVO", closedAt: "" });
  tx.update("reservations", reservationId, { status: "EM_PREPARACAO", history: [...r.history, { at: tx.now, status: "EM_PREPARACAO", userId: "" }] });
  tx.audit("Contrato gerado", number, `a partir de ${r.number}`);
  return c;
}

/** O que ainda falta entregar e o que está com o cliente, por material. */
export function logisticsState(db: DB, reservationId: string) {
  const r = db.reservations.find((x) => x.id === reservationId)!;
  const need = itemsNeed(r);
  const del = deliveredFor(db, reservationId);
  const back = returnedFor(db, reservationId);
  return [...need.entries()].map(([productId, qty]) => {
    const delivered = del.get(productId) || 0;
    const b = back.get(productId) || { good: 0, damaged: 0, missing: 0 };
    return { productId, qty, delivered, ...b, pending: qty - delivered, withClient: delivered - b.good - b.damaged - b.missing };
  });
}

export function registerDelivery(tx: Tx, reservationId: string, d: { lines: { productId: string; qty: number }[]; receivedBy: string; notes: string; date?: string; photos?: string[] }, userId: string) {
  const r = tx.must("reservations", reservationId, "Reserva");
  const c = contractOf(tx.db, reservationId);
  assert(c && ["ACTIVO", "EM_CURSO"].includes(c.status), "É preciso um contrato activo para entregar materiais.");
  const lines = d.lines.filter((l) => l.qty > 0);
  assert(lines.length, "Indique a quantidade entregue de pelo menos um material.");
  const state = logisticsState(tx.db, reservationId);
  const number = tx.nextNumber("ENT", "deliveries");
  for (const l of lines) {
    const s = state.find((x) => x.productId === l.productId);
    assert(s, "Material não pertence a esta reserva.");
    assert(Number.isInteger(l.qty), "Quantidades devem ser inteiras.");
    const p = tx.must("products", l.productId, "Material");
    assert(l.qty <= s.pending, `${p.name}: só faltam entregar ${s.pending}.`);
    const phys = qtyOf(tx.db, l.productId).available;
    if (l.qty > phys) throw new BusinessError(`${p.name}: só existem ${phys} unidade(s) fisicamente no armazém (verifique devoluções em atraso).`);
    move(tx, l.productId, "SAIDA_ALUGUER", l.qty, { ref: `${number} · ${c.number}`, date: d.date, userId });
  }
  const del = tx.insert("deliveries", { number, reservationId, date: d.date || todayISO(), items: lines, receivedBy: d.receivedBy, notes: d.notes, userId, photos: d.photos || [] });
  tx.update("contracts", c.id, { status: "EM_CURSO" });
  if (r.status !== "EM_EXECUCAO")
    tx.update("reservations", reservationId, {
      status: "EM_EXECUCAO", history: [...r.history, { at: tx.now, status: "EM_EXECUCAO", userId }],
      services: r.services.map((s) => (s.status === "PLANEADO" ? { ...s, status: "EM_EXECUCAO" } : s)),
    });
  tx.audit("Entrega registada", number, `${c.number} · ${lines.reduce((a, l) => a + l.qty, 0)} unidades`);
  return del;
}

/**
 * Devolução: actualiza o stock, separa danificados e perdas e calcula encargos.
 * dano = unidades × custo de reposição × % de dano; perda = unidades × custo de reposição;
 * atraso = dias × % por dia × valor diário das unidades devolvidas.
 */
export function registerReturn(tx: Tx, reservationId: string, d: { lines: { productId: string; good: number; damaged: number; missing: number }[]; notes: string; final: boolean; date?: string; photos?: string[] }, userId: string) {
  const r = tx.must("reservations", reservationId, "Reserva");
  const c = contractOf(tx.db, reservationId);
  assert(c && c.status === "EM_CURSO", "Só contratos em curso (com materiais entregues) aceitam devoluções.");
  const st = tx.db.settings;
  const lines = d.lines.filter((l) => l.good + l.damaged + l.missing > 0);
  assert(lines.length || d.final, "Indique as quantidades devolvidas.");
  const date = d.date || todayISO();
  const daysLate = Math.max(0, diffDays(new Date(date + "T00:00:00Z"), new Date(r.returnDate + "T00:00:00Z")));
  const number = tx.nextNumber("DEV", "returns");
  const state = logisticsState(tx.db, reservationId);
  let damage = 0, loss = 0, lateBase = 0;
  const dmgDesc: string[] = [], lossDesc: string[] = [];
  const ref = `${number} · ${c.number}`;
  for (const l of lines) {
    for (const q of [l.good, l.damaged, l.missing]) assert(Number.isInteger(q) && q >= 0, "Quantidades inválidas.");
    const s = state.find((x) => x.productId === l.productId);
    const p = tx.must("products", l.productId, "Material");
    assert(s, "Material não pertence a esta reserva.");
    const total = l.good + l.damaged + l.missing;
    assert(total <= s.withClient, `${p.name}: estão com o cliente ${s.withClient} unidade(s); indicou ${total}.`);
    if (l.good) move(tx, l.productId, "DEVOLUCAO", l.good, { ref, date, userId });
    if (l.damaged) {
      move(tx, l.productId, "DEVOLUCAO_DANIFICADO", l.damaged, { ref, date, userId });
      damage += round2(l.damaged * p.replacementCost * (st.damagePct / 100));
      dmgDesc.push(`${l.damaged} × ${p.name}`);
    }
    if (l.missing) {
      move(tx, l.productId, "PERDA", l.missing, { ref: ref + " · não devolvido", date, userId });
      loss += round2(l.missing * p.replacementCost);
      lossDesc.push(`${l.missing} × ${p.name}`);
    }
    const it = r.items.find((i) => i.productId === l.productId);
    const daily = it ? (it.unit === "HORA" ? it.unitPrice * it.periods : it.unitPrice) : 0;
    lateBase += total * daily;
  }
  const charges: Pick<Charge, "type" | "description" | "amount">[] = [];
  if (damage > 0) charges.push({ type: "DANO", description: `Danos: ${dmgDesc.join(", ")}`, amount: round2(damage) });
  if (loss > 0) charges.push({ type: "PERDA", description: `Materiais não devolvidos: ${lossDesc.join(", ")}`, amount: round2(loss) });
  if (daysLate > 0 && lateBase > 0) charges.push({ type: "ATRASO", description: `Atraso de ${daysLate} dia(s) na devolução`, amount: round2(daysLate * (st.lateFeePct / 100) * lateBase) });
  for (const ch of charges) tx.insert("charges", { ...ch, reservationId, date, waived: false, waiveReason: "" });
  const ret = tx.insert("returns", { number, reservationId, date, items: lines, notes: d.notes, userId, final: d.final, photos: d.photos || [] });
  const after = logisticsState(tx.db, reservationId);
  const outstanding = after.reduce((a, s) => a + s.withClient, 0);
  const fullyDelivered = after.every((s) => s.pending <= 0);
  let closed = false;
  if (d.final || (outstanding === 0 && fullyDelivered)) {
    assert(outstanding === 0, `Ainda há ${outstanding} unidade(s) com o cliente. Registe-as como devolvidas, danificadas ou em falta.`);
    tx.update("contracts", c.id, { status: "ENCERRADO", closedAt: date });
    tx.update("reservations", reservationId, {
      status: "CONCLUIDA", history: [...r.history, { at: tx.now, status: "CONCLUIDA", userId }],
      services: r.services.map((s) => (["PLANEADO", "EM_EXECUCAO"].includes(s.status) ? { ...s, status: "CONCLUIDO" } : s)),
    });
    closed = true;
  }
  tx.audit("Devolução registada", number, `${c.number}${charges.length ? ` · encargos ${charges.reduce((a, b) => a + b.amount, 0).toFixed(2)} MT` : ""}${closed ? " · contrato encerrado" : ""}`);
  return { ret, charges, closed };
}

export function addCharge(tx: Tx, reservationId: string, d: { type: Charge["type"]; description: string; amount: number }) {
  assert(d.amount > 0, "Valor inválido.");
  assert(d.description.trim(), "Descreva o encargo.");
  const r = tx.must("reservations", reservationId, "Reserva");
  tx.insert("charges", { ...d, amount: round2(d.amount), reservationId, date: todayISO(), waived: false, waiveReason: "" });
  tx.audit("Encargo adicionado", r.number, `${d.amount.toFixed(2)} MT: ${d.description}`);
}

export function waiveCharge(tx: Tx, chargeId: string, reason: string) {
  assert(reason.trim(), "Indique o motivo do perdão.");
  const ch = tx.must("charges", chargeId, "Encargo");
  assert(!ch.waived, "Este encargo já foi perdoado.");
  tx.update("charges", chargeId, { waived: true, waiveReason: reason });
  tx.audit("Encargo perdoado", ch.description, `${ch.amount} MT · ${reason}`);
}
