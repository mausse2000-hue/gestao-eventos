import { beforeEach, describe, expect, it } from "vitest";
import { emptyDB, getDB, replaceDB, transact } from "../app/src/lib/db";
import { emptyProduct, saveClient, saveProduct, sendToMaintenance, concludeMaintenance, registerPurchase } from "../app/src/lib/ops";
import { qtyOf, availability, stockOperation } from "../app/src/lib/stock";
import { changeStatus, createReservation, totals, type ResInput } from "../app/src/lib/reservations";
import { createContract, registerDelivery, registerReturn } from "../app/src/lib/contracts";
import { balanceOf, periodSummary, registerExpense, registerPayment, voidPayment } from "../app/src/lib/finance";
import { merge } from "../app/src/lib/sync";
import { alerts, buildReport } from "../app/src/lib/reports";
import { addDays, todayISO } from "../app/src/lib/format";
import { hashPassword, passwordProblem } from "../app/src/lib/auth";

const day = (n: number) => addDays(new Date(todayISO() + "T00:00:00Z"), n).toISOString().slice(0, 10);

function product(name: string, qty: number, cat = "cat-cad", replacementCost = 1000) {
  return transact((tx) => saveProduct(tx, null, { ...emptyProduct(), name, categoryId: cat, priceDay: 50, replacementCost, initialQty: qty }, "u1"));
}
function client(name = "Cliente Teste") {
  return transact((tx) => saveClient(tx, null, { name, kind: "PARTICULAR", phone: "841234567", phone2: "", email: "", address: "", nuit: "", contact: "", notes: "", code: "" }));
}
function resInput(clientId: string, productId: string, qty: number, from = day(5), to = day(7)): ResInput {
  return {
    clientId, eventType: "Casamento", eventName: "", eventDate: from, startTime: "", endTime: "", venue: "Maputo", guests: 100, contact: "",
    deliveryDate: from, returnDate: to, items: [{ productId, qty, unit: "DIA", periods: 1, unitPrice: 50 }], services: [], discount: 0, advance: 0, notes: "",
  };
}

beforeEach(() => replaceDB(emptyDB(), { persist: false, silent: true }));

describe("stock", () => {
  it("códigos automáticos e entrada inicial com histórico", () => {
    const p = product("Cadeira", 10);
    expect(p.code).toBe("CAD-0001");
    expect(product("Cadeira B", 1).code).toBe("CAD-0002");
    expect(qtyOf(getDB(), p.id).available).toBe(10);
    expect(getDB().movements.filter((m) => m.productId === p.id)).toHaveLength(1);
  });
  it("não deixa sair mais do que existe", () => {
    const p = product("Mesa", 3, "cat-mes");
    expect(() => transact((tx) => stockOperation(tx, p.id, "SAIDA", 5, "teste"))).toThrow(/só existem 3/);
    expect(qtyOf(getDB(), p.id).total).toBe(3); // tudo ou nada
  });
  it("danificados e em manutenção não contam como disponíveis", () => {
    const p = product("Toalha", 10, "cat-tec");
    transact((tx) => stockOperation(tx, p.id, "MARCAR_DANIFICADO", 2, "rasgada"));
    transact((tx) => sendToMaintenance(tx, { productId: p.id, qty: 3, fromDamaged: false, kind: "CORRECTIVA", supplierId: "", description: "lavar", date: todayISO() }, "u1"));
    const q = qtyOf(getDB(), p.id);
    expect(q).toMatchObject({ total: 10, damaged: 2, maint: 3, available: 5 });
    expect(availability(getDB(), day(1), day(2)).get(p.id)!.available).toBe(5);
  });
  it("manutenção concluída: reparados voltam, abatidos saem e o custo vira despesa", () => {
    const p = product("Tenda", 4, "cat-ten");
    const m = transact((tx) => sendToMaintenance(tx, { productId: p.id, qty: 2, fromDamaged: false, kind: "CORRECTIVA", supplierId: "", description: "lona", date: todayISO() }, "u1"));
    transact((tx) => concludeMaintenance(tx, m.id, { fixed: 1, scrapped: 1, cost: 500, method: "NUMERARIO", date: todayISO() }, "u1"));
    expect(qtyOf(getDB(), p.id)).toMatchObject({ total: 3, maint: 0, available: 3 });
    expect(getDB().expenses[0]).toMatchObject({ category: "MANUTENCAO", amount: 500 });
  });
  it("compra dá entrada e cria despesa", () => {
    const p = product("Copo", 0, "cat-cop");
    transact((tx) => registerPurchase(tx, { date: todayISO(), supplierId: "", method: "NUMERARIO", notes: "", lines: [{ productId: p.id, qty: 100, unitCost: 15 }] }, "u1"));
    expect(qtyOf(getDB(), p.id).available).toBe(100);
    expect(getDB().expenses[0].amount).toBe(1500);
  });
});

describe("reservas", () => {
  it("bloqueia quando não há quantidade e não duplica reservas no mesmo período", () => {
    const p = product("Cadeira", 10); const c = client();
    expect(() => transact((tx) => createReservation(tx, resInput(c.id, p.id, 12), "u1"))).toThrow(/indisponível/);
    const a = transact((tx) => createReservation(tx, resInput(c.id, p.id, 8), "u1"));
    const b = transact((tx) => createReservation(tx, resInput(c.id, p.id, 8), "u1"));
    transact((tx) => changeStatus(tx, a.id, "CONFIRMADA", "u1"));
    expect(() => transact((tx) => changeStatus(tx, b.id, "CONFIRMADA", "u1"))).toThrow(/indisponível/);
    // noutro período já cabe
    const d = transact((tx) => createReservation(tx, resInput(c.id, p.id, 8, day(20), day(21)), "u1"));
    transact((tx) => changeStatus(tx, d.id, "CONFIRMADA", "u1"));
    expect(a.number).toBe(`RES-${new Date().getFullYear()}-0001`);
  });
  it("cancelar liberta o stock", () => {
    const p = product("Cadeira", 10); const c = client();
    const a = transact((tx) => createReservation(tx, resInput(c.id, p.id, 10), "u1"));
    transact((tx) => changeStatus(tx, a.id, "CONFIRMADA", "u1"));
    expect(availability(getDB(), day(5), day(7)).get(p.id)!.available).toBe(0);
    expect(() => transact((tx) => changeStatus(tx, a.id, "CANCELADA", "u1"))).toThrow(/motivo/);
    transact((tx) => changeStatus(tx, a.id, "CANCELADA", "u1", "cliente desistiu"));
    expect(availability(getDB(), day(5), day(7)).get(p.id)!.available).toBe(10);
  });
  it("totais com desconto", () => {
    expect(totals({ items: [{ productId: "x", qty: 10, unit: "DIA", periods: 2, unitPrice: 50 }], services: [{ key: "s", type: "TRANSPORTE", description: "T", qty: 1, unitPrice: 300, status: "PLANEADO" }], discount: 100 }).total).toBe(1200);
  });
});

describe("aluguer de ponta a ponta", () => {
  it("contrato, entrega parcial, devolução com danos e perdas, encargos e fecho", () => {
    const p = product("Cadeira", 10); const c = client();
    const r = transact((tx) => createReservation(tx, resInput(c.id, p.id, 8, day(0), day(0)), "u1"));
    transact((tx) => changeStatus(tx, r.id, "CONFIRMADA", "u1"));
    transact((tx) => createContract(tx, r.id, { terms: "x" }));
    expect(() => transact((tx) => changeStatus(tx, r.id, "CONFIRMADA", "u1"))).toThrow();
    transact((tx) => registerDelivery(tx, r.id, { lines: [{ productId: p.id, qty: 5 }], receivedBy: "Ana", notes: "" }, "u1"));
    expect(qtyOf(getDB(), p.id)).toMatchObject({ rented: 5, available: 5 });
    expect(() => transact((tx) => changeStatus(tx, r.id, "CANCELADA", "u1", "x"))).toThrow(/materiais com o cliente/);
    transact((tx) => registerDelivery(tx, r.id, { lines: [{ productId: p.id, qty: 3 }], receivedBy: "Ana", notes: "" }, "u1"));
    expect(() => transact((tx) => registerDelivery(tx, r.id, { lines: [{ productId: p.id, qty: 1 }], receivedBy: "", notes: "" }, "u1"))).toThrow(/só faltam entregar 0/);
    const res = transact((tx) => registerReturn(tx, r.id, { lines: [{ productId: p.id, good: 6, damaged: 1, missing: 1 }], notes: "", final: false }, "u1"));
    expect(res.closed).toBe(true);
    expect(res.charges.map((x) => [x.type, x.amount])).toEqual([["DANO", 500], ["PERDA", 1000]]);
    expect(qtyOf(getDB(), p.id)).toMatchObject({ total: 9, rented: 0, damaged: 1, available: 8 });
    const rr = getDB().reservations.find((x) => x.id === r.id)!;
    expect(rr.status).toBe("CONCLUIDA");
    expect(balanceOf(getDB(), rr)).toMatchObject({ total: 400, charges: 1500, balance: 1900 });
  });
});

describe("finanças", () => {
  it("pagamentos abatem à dívida; não deixa pagar a mais; anulação repõe a dívida; lucro", () => {
    const p = product("Cadeira", 10); const c = client();
    const r = transact((tx) => createReservation(tx, resInput(c.id, p.id, 10), "u1"));
    expect(periodSummary(getDB(), day(-1), day(1)).revenue).toBe(0);
    transact((tx) => registerPayment(tx, { reservationId: r.id, type: "SINAL", category: "ALUGUER_MATERIAIS", method: "MPESA", amount: 200, date: todayISO(), description: "" }, "u1"));
    expect(() => transact((tx) => registerPayment(tx, { reservationId: r.id, type: "PAGAMENTO", category: "ALUGUER_MATERIAIS", method: "MPESA", amount: 600, date: todayISO(), description: "" }, "u1"))).toThrow(/excede/);
    const pay = transact((tx) => registerPayment(tx, { reservationId: r.id, type: "PAGAMENTO", category: "ALUGUER_MATERIAIS", method: "NUMERARIO", amount: 300, date: todayISO(), description: "" }, "u1"));
    const rr = () => getDB().reservations.find((x) => x.id === r.id)!;
    expect(balanceOf(getDB(), rr()).balance).toBe(0);
    expect(periodSummary(getDB(), day(-1), day(1))).toMatchObject({ revenue: 500, cashFlow: 500 });
    expect(() => transact((tx) => voidPayment(tx, pay.id, ""))).toThrow(/motivo/);
    transact((tx) => voidPayment(tx, pay.id, "erro"));
    expect(balanceOf(getDB(), rr()).balance).toBe(300);
    expect(getDB().audit.some((a) => a.action === "Recebimento anulado")).toBe(true);
    transact((tx) => registerExpense(tx, { category: "COMBUSTIVEL", description: "Gasóleo", amount: 100, date: todayISO(), method: "NUMERARIO" }, "u1"));
    expect(periodSummary(getDB(), day(-1), day(1)).profit).toBe(100);
  });
});

describe("sincronização entre aparelhos", () => {
  it("junta registos dos dois lados, fica a alteração mais recente e corrige números repetidos", () => {
    const p = product("Cadeira", 10); const c = client();
    const base = structuredClone(getDB());
    // aparelho A
    transact((tx) => createReservation(tx, resInput(c.id, p.id, 2), "u1"));
    const A = structuredClone(getDB());
    // aparelho B (a partir da mesma base)
    replaceDB(structuredClone(base), { persist: false, silent: true });
    transact((tx) => createReservation(tx, resInput(c.id, p.id, 3, day(10), day(11)), "u2"));
    transact((tx) => tx.update("clients", c.id, { phone: "829999999" }));
    const B = structuredClone(getDB());
    const { db, stats } = merge(A, B);
    expect(db.reservations).toHaveLength(2);
    expect(new Set(db.reservations.map((r) => r.number)).size).toBe(2);
    expect(stats.renumerados).toHaveLength(1);
    expect(db.clients[0].phone).toBe("829999999");
    // apagado num lado, desaparece no outro
    replaceDB(db, { persist: false, silent: true });
    transact((tx) => tx.remove("reservations", db.reservations[0].id));
    expect(merge(B, getDB()).db.reservations).toHaveLength(1);
    expect(merge(getDB(), B).db.reservations).toHaveLength(1);
    // o stock (soma de movimentos) continua certo
    expect(qtyOf(merge(A, B).db, p.id).total).toBe(10);
  });
});

describe("relatórios, alertas e segurança", () => {
  it("relatórios e alertas", () => {
    const p = product("Cadeira", 10); const c = client();
    transact((tx) => tx.update("products", p.id, { minStock: 20 }));
    transact((tx) => createReservation(tx, resInput(c.id, p.id, 2), "u1"));
    expect(buildReport(getDB(), "inventario", { from: day(-30), to: day(30), categoryId: "", clientId: "", status: "" }).rows).toHaveLength(1);
    expect(buildReport(getDB(), "reservas", { from: day(-30), to: day(30), categoryId: "", clientId: "", status: "" }).rows).toHaveLength(1);
    const keys = alerts(getDB()).map((a) => a.key.split("-")[0]);
    expect(keys).toContain("nova");
    expect(keys).toContain("min");
  });
  it("palavras-passe fortes e com hash", async () => {
    expect(passwordProblem("abc")).toBeTruthy();
    expect(passwordProblem("abcdefgh1")).toBeNull();
    const h = await hashPassword("Segredo123", "sal");
    expect(h).toHaveLength(64);
    expect(h).not.toContain("Segredo");
  });
});

describe("relatório de capital social e investimento", () => {
  it("põe cada material do armazém na rubrica Investimento", () => {
    transact((tx) => { tx.db.settings.shareCapital = 100000; });
    const p = transact((tx) => saveProduct(tx, null, { ...emptyProduct(), name: "Cadeira", categoryId: "cat-cad", priceDay: 50, purchaseCost: 500, replacementCost: 600, initialQty: 10 }, "u1"));
    transact((tx) => registerPurchase(tx, { date: todayISO(), supplierId: "", method: "NUMERARIO", notes: "", lines: [{ productId: p.id, qty: 20, unitCost: 400 }] }, "u1"));
    const r = buildReport(getDB(), "investimento", { from: day(-30), to: todayISO(), categoryId: "", clientId: "", status: "" });
    const row = (rub: string) => r.rows.find((x) => String(x.rubrica).startsWith(rub));
    expect(row("Capital social")?.valor).toBe(100000);
    expect(row("Cadeira")).toMatchObject({ grupo: "Investimento", qtd: 30, custo: 400, valor: 12000 });
    expect(row("Total do investimento")?.valor).toBe(12000);
    expect(row("Capital social ainda por investir")?.valor).toBe(88000);
    const ontem = buildReport(getDB(), "investimento", { from: "", to: "", date: day(-1), categoryId: "", clientId: "", status: "" });
    expect(ontem.rows.find((x) => String(x.rubrica).startsWith("Cadeira"))).toBeUndefined();
  });
});

describe("preços retalho e grosso", () => {
  it("usa o preço de grosso quando existe, senão o de retalho", async () => {
    const { dayPrice } = await import("../app/src/lib/reservations");
    expect(dayPrice({ priceDay: 50, priceWholesale: 35 }, "GROSSO")).toBe(35);
    expect(dayPrice({ priceDay: 50, priceWholesale: 35 }, "RETALHO")).toBe(50);
    expect(dayPrice({ priceDay: 50, priceWholesale: 0 }, "GROSSO")).toBe(50);
    expect(dayPrice({ priceDay: 50 })).toBe(50);
  });
  it("guarda o preço de grosso do material, a tabela do cliente e da reserva", () => {
    const p = transact((tx) => saveProduct(tx, null, { ...emptyProduct(), name: "Cadeira G", categoryId: "cat-cad", priceDay: 50, priceWholesale: 35, initialQty: 10 }, "u1"));
    expect(getDB().products.find((x) => x.id === p.id)!.priceWholesale).toBe(35);
    const c = transact((tx) => saveClient(tx, null, { name: "Revenda", kind: "EMPRESA", phone: "841234567", phone2: "", email: "", address: "", nuit: "", contact: "", notes: "", code: "", priceTier: "GROSSO" }));
    expect(c.priceTier).toBe("GROSSO");
    const d = resInput(c.id, p.id, 4);
    d.priceTier = "GROSSO"; d.items[0].unitPrice = 35;
    const r = transact((tx) => createReservation(tx, d, "u1"));
    expect(r.priceTier).toBe("GROSSO");
    expect(totals(r).total).toBe(140);
    expect(() => transact((tx) => saveProduct(tx, null, { ...emptyProduct(), name: "X", categoryId: "cat-cad", priceWholesale: -1 }, "u1"))).toThrow();
  });
});

describe("eliminar cliente", () => {
  it("elimina cliente sem histórico e recusa com reservas", async () => {
    const { deleteClient } = await import("../app/src/lib/ops");
    const a = client("Sem nada");
    expect(transact((tx) => deleteClient(tx, a.id))).toBe(true);
    expect(getDB().clients.some((c) => c.id === a.id)).toBe(false);
    const b = client("Com reserva"); const p = product("Cadeira D", 10);
    transact((tx) => createReservation(tx, resInput(b.id, p.id, 2), "u1"));
    expect(() => transact((tx) => deleteClient(tx, b.id))).toThrow(/reservas/);
  });
});
