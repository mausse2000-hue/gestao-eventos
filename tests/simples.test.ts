import { describe, expect, it, beforeEach } from "vitest";
import { addPayment, change, emptyDB, freeQty, getDB, itemOp, merge, month, registerReturn, saveBooking, saveClient, saveItem, setDB, setStatus, totals, todayISO, addDays, debtors } from "../simples/src/data";

const t = todayISO();
beforeEach(() => setDB(emptyDB(), { save: false, silent: true }));
const setup = () => change((d) => {
  const g = saveItem(d, { name: "Garfos", group: "Talheres", qty: 100, price: 5, lostPrice: 50 });
  const c = saveClient(d, { name: "Ana", phone: "840000000" });
  return { g, c };
});
const book = (cId: string, gId: string, qty: number, from = t, to = addDays(t, 1)) =>
  change((d) => saveBooking(d, { clientId: cId, event: "Casamento", eventDate: from, place: "Maputo", deliver: from, ret: to, lines: [{ itemId: gId, qty, price: 5 }], services: [{ desc: "Decoração", price: 1000 }], discount: 100, notes: "" }));

describe("versão simples", () => {
  it("disponibilidade: só reservas confirmadas ocupam; não deixa confirmar sem material", () => {
    const { g, c } = setup();
    const a = book(c.id, g.id, 80);
    expect(freeQty(getDB(), g.id, t, t)).toBe(100);
    change((d) => setStatus(d, a.id, "CONFIRMADA"));
    expect(freeQty(getDB(), g.id, t, t)).toBe(20);
    expect(freeQty(getDB(), g.id, addDays(t, 5), addDays(t, 6))).toBe(100);
    const b = book(c.id, g.id, 30);
    expect(() => change((d) => setStatus(d, b.id, "CONFIRMADA"))).toThrow(/suficiente/);
    change((d) => setStatus(d, a.id, "CANCELADA"));
    change((d) => setStatus(d, b.id, "CONFIRMADA"));
  });
  it("totais, pagamentos, devolução com faltas e partidos, avarias e compras", () => {
    const { g, c } = setup();
    const a = book(c.id, g.id, 10);
    expect(totals(getDB(), a).total).toBe(950);
    expect(() => change((d) => addPayment(d, { bookingId: a.id, amount: 2000, date: t, method: "M-Pesa", note: "" }))).toThrow(/maior/);
    change((d) => setStatus(d, a.id, "CONFIRMADA"));
    change((d) => addPayment(d, { bookingId: a.id, amount: 500, date: t, method: "M-Pesa", note: "" }));
    change((d) => setStatus(d, a.id, "ENTREGUE"));
    change((d) => registerReturn(d, a.id, { [g.id]: 2 }, { [g.id]: 1 }, 150));
    const d = getDB(); const it = d.items[0];
    expect(it.qty).toBe(98); expect(it.broken).toBe(1);
    expect(freeQty(d, g.id, t, t)).toBe(97);
    expect(totals(d, d.bookings[0]).owe).toBe(600);
    expect(debtors(d).length).toBe(1);
    change((x) => itemOp(x, g.id, "REPARADO", 1));
    change((x) => itemOp(x, g.id, "COMPRA", 10, 400, t));
    expect(getDB().items[0].qty).toBe(108);
    expect(month(getDB(), t.slice(0, 7))).toEqual({ income: 500, spent: 400, profit: 100 });
  });
  it("juntar aparelhos: edição mais recente ganha, apagados não voltam, números repetidos corrigidos", () => {
    const { g, c } = setup();
    const base = structuredClone(getDB());
    book(c.id, g.id, 1);
    const devA = structuredClone(getDB());
    setDB(structuredClone(base), { save: false, silent: true });
    book(c.id, g.id, 2);
    const devB = structuredClone(getDB());
    const m = merge(devA, devB);
    expect(m.bookings.length).toBe(2);
    expect(new Set(m.bookings.map((b) => b.number)).size).toBe(2);
    devB.items = []; devB._del[g.id] = Date.now();
    expect(merge(devA, devB).items.length).toBe(0);
  });
  it("NUIT e nomes repetidos", () => {
    setup();
    expect(() => change((d) => saveClient(d, { name: "X", nuit: "123" }))).toThrow(/9/);
    expect(() => change((d) => saveItem(d, { name: "garfos", qty: 1 }))).toThrow(/Já existe/);
  });
});
