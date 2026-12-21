// Reservas / eventos: criação, edição, estados e totais.
import { round2 } from "./format";
import { BusinessError, assert, type Tx } from "./db";
import { assertAvailable, deliveredFor, itemsNeed } from "./stock";
import type { DB, PriceTier, Product, Reservation, ResItem, ResService, ResStatus } from "./types";

export const PRICE_TIER: Record<PriceTier, string> = { RETALHO: "Retalho", GROSSO: "Grosso" };

/** Preço por dia do material para a tabela escolhida. Sem preço de grosso, usa o de retalho. */
export function dayPrice(p: Pick<Product, "priceDay" | "priceWholesale">, tier: PriceTier = "RETALHO") {
  return tier === "GROSSO" && (p.priceWholesale || 0) > 0 ? p.priceWholesale! : p.priceDay;
}

export function lineTotal(i: ResItem) { return round2(i.qty * i.unitPrice * i.periods); }
export function serviceTotal(s: ResService) { return round2(s.qty * s.unitPrice); }

export function totals(r: Pick<Reservation, "items" | "services" | "discount">) {
  const itemsTotal = round2(r.items.reduce((a, i) => a + lineTotal(i), 0));
  const servicesTotal = round2(r.services.reduce((a, s) => a + serviceTotal(s), 0));
  const gross = round2(itemsTotal + servicesTotal);
  return { itemsTotal, servicesTotal, gross, total: round2(gross - (r.discount || 0)) };
}

export type ResInput = Pick<Reservation,
  "clientId" | "eventType" | "eventName" | "eventDate" | "startTime" | "endTime" | "venue" | "guests" | "contact" |
  "deliveryDate" | "returnDate" | "items" | "services" | "discount" | "advance" | "notes"> & { priceTier?: PriceTier };

function validate(db: DB, d: ResInput) {
  assert(d.clientId && db.clients.some((c) => c.id === d.clientId), "Seleccione o cliente.");
  assert(d.eventType, "Indique o tipo de evento.");
  assert(d.venue?.trim(), "Indique o local do evento.");
  assert(d.eventDate && d.deliveryDate && d.returnDate, "Preencha as datas do evento, da entrega e da devolução.");
  assert(d.returnDate >= d.deliveryDate, "A data de devolução não pode ser anterior à data de entrega.");
  assert(d.eventDate >= d.deliveryDate && d.eventDate <= d.returnDate, "A data do evento deve estar entre a entrega e a devolução dos materiais.");
  assert(d.items.length + d.services.length > 0, "Adicione pelo menos um material ou serviço.");
  for (const i of d.items) {
    assert(db.products.some((p) => p.id === i.productId), "Material não encontrado.");
    assert(Number.isInteger(i.qty) && i.qty > 0, "As quantidades devem ser números inteiros positivos.");
    assert(i.unitPrice >= 0 && i.periods > 0, "Preços e períodos inválidos.");
  }
  for (const s of d.services) {
    assert(s.description?.trim(), "Descreva todos os serviços adicionados.");
    assert(s.qty > 0 && s.unitPrice >= 0, "Quantidades ou preços de serviços inválidos.");
  }
  const t = totals(d);
  assert(d.discount >= 0 && d.discount <= t.gross, "O desconto não pode ser negativo nem superior ao valor bruto.");
  assert(d.advance >= 0 && d.advance <= t.total, "O sinal não pode ser negativo nem superior ao total.");
}

export function createReservation(tx: Tx, d: ResInput, userId: string): Reservation {
  validate(tx.db, d);
  // Não aceitar pedidos para quantidades que já não existem no período.
  assertAvailable(tx.db, itemsNeed(d), d.deliveryDate, d.returnDate);
  const number = tx.nextNumber("RES", "reservations");
  const r = tx.insert("reservations", {
    ...d, number, status: "PENDENTE", createdBy: userId, cancelReason: "", confirmedAt: 0,
    services: d.services.map((s) => ({ ...s, status: s.status || "PLANEADO" })),
    history: [{ at: tx.now, status: "PENDENTE", userId }],
  });
  const c = tx.get("clients", d.clientId);
  tx.audit("Reserva criada", number, `${c?.name} · ${totals(d).total} MT`);
  return r;
}

export function updateReservation(tx: Tx, id: string, d: ResInput) {
  const r = tx.must("reservations", id, "Reserva");
  assert(["PENDENTE", "EM_ANALISE", "CONFIRMADA"].includes(r.status) && !tx.db.contracts.some((c) => c.reservationId === id && c.status !== "CANCELADO"),
    "Só é possível editar reservas pendentes, em análise ou confirmadas sem contrato.");
  validate(tx.db, d);
  assertAvailable(tx.db, itemsNeed(d), d.deliveryDate, d.returnDate, id);
  tx.update("reservations", id, { ...d });
  tx.audit("Reserva editada", r.number, `Total ${totals(d).total} MT`);
}

export const TRANSITIONS: Record<ResStatus, ResStatus[]> = {
  PENDENTE: ["EM_ANALISE", "CONFIRMADA", "CANCELADA"],
  EM_ANALISE: ["PENDENTE", "CONFIRMADA", "CANCELADA"],
  CONFIRMADA: ["EM_ANALISE", "CANCELADA"],
  EM_PREPARACAO: ["CANCELADA"],
  EM_EXECUCAO: [],
  CONCLUIDA: [],
  CANCELADA: [],
};

export function changeStatus(tx: Tx, id: string, to: ResStatus, userId: string, reason = "") {
  const r = tx.must("reservations", id, "Reserva");
  if (!TRANSITIONS[r.status].includes(to)) {
    if (to === "CANCELADA" && r.status === "EM_EXECUCAO")
      throw new BusinessError("Não é possível cancelar: há materiais com o cliente. Registe primeiro a devolução.");
    throw new BusinessError("Esta mudança de estado não é permitida.");
  }
  const patch: Partial<Reservation> = { status: to, history: [...r.history, { at: tx.now, status: to, userId, note: reason || undefined }] };
  if (to === "CONFIRMADA") {
    assertAvailable(tx.db, itemsNeed(r), r.deliveryDate, r.returnDate, r.id);
    patch.confirmedAt = tx.now;
  }
  if (to === "CANCELADA") {
    assert(reason.trim(), "Indique o motivo do cancelamento.");
    const delivered = [...deliveredFor(tx.db, id).values()].some((q) => q > 0);
    assert(!delivered, "Não é possível cancelar: já foram entregues materiais desta reserva.");
    for (const c of tx.db.contracts.filter((c) => c.reservationId === id && c.status !== "CANCELADO"))
      tx.update("contracts", c.id, { status: "CANCELADO", closedAt: new Date().toISOString().slice(0, 10) });
    patch.services = r.services.map((s) => ({ ...s, status: "CANCELADO" }));
    patch.cancelReason = reason;
  }
  tx.update("reservations", id, patch);
  tx.audit("Estado da reserva", r.number, `${r.status} → ${to}${reason ? ` (${reason})` : ""}`);
}

export function setServiceStatus(tx: Tx, id: string, key: string, status: string) {
  const r = tx.must("reservations", id, "Reserva");
  tx.update("reservations", id, { services: r.services.map((s) => (s.key === key ? { ...s, status } : s)) });
  tx.audit("Serviço actualizado", r.number, status);
}
