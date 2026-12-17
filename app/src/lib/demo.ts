// DADOS DE DEMONSTRAÇÃO — opcionais, só para formação. Tudo fica marcado com "[DEMO]".
// São criados pelas mesmas regras do sistema (reservas, contratos, entregas, devoluções, pagamentos).
import { addDays, todayISO } from "./format";
import { BusinessError, type Tx } from "./db";
import { emptyProduct, saveClient, saveDecoService, saveProduct } from "./ops";
import { changeStatus, createReservation, type ResInput } from "./reservations";
import { createContract, registerDelivery, registerReturn } from "./contracts";
import { receiveDeposit, registerExpense, registerPayment } from "./finance";
import type { Product } from "./types";

export function loadDemo(tx: Tx, U: string) {
  if (tx.db.products.some((p) => p.name.startsWith("[DEMO]"))) throw new BusinessError("Os dados de demonstração já estão carregados.");
  const t = todayISO();
  const d = (n: number) => addDays(new Date(t + "T00:00:00Z"), n).toISOString().slice(0, 10);
  const cat = (prefix: string) => "cat-" + prefix.toLowerCase();
  const mk = (prefix: string, name: string, qty: number, priceDay: number, cost: number, extra: Partial<Product> = {}) =>
    saveProduct(tx, null, { ...emptyProduct(), name: `[DEMO] ${name}`, categoryId: cat(prefix), priceDay, purchaseCost: cost, replacementCost: cost, minStock: Math.ceil(qty * 0.1), initialQty: qty, ...extra }, U);
  const mesa = mk("MES", "Mesa redonda 10 lugares", 40, 350, 4500);
  const cadeira = mk("CAD", "Cadeira Tiffany dourada", 400, 60, 1200, { color: "Dourado" });
  const tenda = mk("TEN", "Tenda 10x20 m", 3, 15000, 180000);
  const toalha = mk("TEC", "Toalha redonda branca", 60, 120, 900, { color: "Branco" });
  const prato = mk("PRT", "Conjunto prato + talheres", 500, 25, 300);
  const luz = mk("ILU", "Cordão de luzes LED 10 m", 30, 200, 1500);
  const arco = mk("EST", "Arco floral metálico", 2, 2500, 18000);
  const pula = mk("PUL", "Pula-pula castelo 4x4 m", 2, 4500, 65000, { ageMin: 3, ageMax: 10, capacity: 8, priceHour: 800, transportCost: 1500, assemblyCost: 500, power: "220V, 1 tomada", needsSupervisor: true, inspectEveryDays: 30, lastInspection: d(-28) });
  mk("PIS", "Piscina de bolas 2x2 m", 2, 2500, 30000, { ageMin: 1, ageMax: 6, capacity: 6, priceHour: 500, transportCost: 1000, inspectEveryDays: 60, lastInspection: d(-10) });
  const deco = saveDecoService(tx, null, { code: "", name: "[DEMO] Mesa de honra clássica", description: "Branco e dourado, rosas brancas", elements: ["Mesas decorativas", "Arcos", "Iluminação", "Flores naturais"], price: 18000, durationHours: 4, staff: 3, materials: [{ productId: arco.id, qty: 1 }, { productId: luz.id, qty: 4 }], active: true });
  const cli = (name: string, phone: string, kind: "PARTICULAR" | "EMPRESA" = "PARTICULAR") => saveClient(tx, null, { code: "", name: `[DEMO] ${name}`, kind, phone, phone2: "", email: "", address: "Maputo", nuit: "", contact: "", notes: "Dados de demonstração" });
  const ana = cli("Ana Macuácua", "841110001");
  const esc = cli("Escola Primária Sol Nascente", "821110002", "EMPRESA");
  const joao = cli("João Tembe", "861110003");
  const base = (o: Partial<ResInput>): ResInput => ({ clientId: "", eventType: "", eventName: "", eventDate: t, startTime: "", endTime: "", venue: "", guests: 0, contact: "", deliveryDate: t, returnDate: t, items: [], services: [], discount: 0, advance: 0, notes: "[DEMO]", ...o });
  const it = (p: Product, qty: number, price: number, unit: "DIA" | "HORA" = "DIA", periods = 1) => ({ productId: p.id, qty, unit, periods, unitPrice: price });
  const sv = (type: string, description: string, qty: number, unitPrice: number, extra = {}) => ({ key: "demo" + Math.random().toString(36).slice(2, 8), type, description, qty, unitPrice, status: "PLANEADO", ...extra });

  // 1) Casamento concluído há 10 dias (2 cadeiras danificadas)
  const r1 = createReservation(tx, base({ clientId: ana.id, eventType: "Casamento", eventName: "[DEMO] Casamento Ana & Paulo", eventDate: d(-10), startTime: "15:00", endTime: "23:00", venue: "Quinta do Lago, Marracuene", guests: 150, deliveryDate: d(-11), returnDate: d(-9), discount: 1000, advance: 20000,
    items: [it(mesa, 15, 350), it(cadeira, 150, 60), it(toalha, 15, 120), it(tenda, 1, 15000), it(arco, 1, 0), it(luz, 4, 0)],
    services: [sv("ORNAMENTACAO", deco.name, 1, 18000, { decoServiceId: deco.id }), sv("TRANSPORTE", "Transporte Maputo–Marracuene", 1, 3500)] }), U);
  changeStatus(tx, r1.id, "CONFIRMADA", U);
  registerPayment(tx, { reservationId: r1.id, type: "SINAL", category: "ALUGUER_MATERIAIS", method: "MPESA", amount: 20000, date: d(-20), description: "DEMO-MP1" }, U);
  createContract(tx, r1.id, { deposit: 5000, terms: tx.db.settings.terms });
  receiveDeposit(tx, { reservationId: r1.id, amount: 5000, method: "NUMERARIO", date: d(-11), notes: "" });
  const all1 = tx.must("reservations", r1.id).items;
  registerDelivery(tx, r1.id, { lines: all1.map((i) => ({ productId: i.productId, qty: i.qty })), receivedBy: "Paulo (noivo)", notes: "", date: d(-11) }, U);
  registerReturn(tx, r1.id, { lines: all1.map((i) => ({ productId: i.productId, good: i.productId === cadeira.id ? i.qty - 2 : i.qty, damaged: i.productId === cadeira.id ? 2 : 0, missing: 0 })), notes: "2 cadeiras com pernas partidas", final: true, date: d(-9) }, U);

  // 2) Festa escolar em curso (entregue ontem, devolução amanhã)
  const r2 = createReservation(tx, base({ clientId: esc.id, eventType: "Festa escolar", eventDate: t, startTime: "09:00", endTime: "16:00", venue: "EP Sol Nascente, Matola", deliveryDate: d(-1), returnDate: d(1), advance: 5000,
    items: [it(pula, 1, 800, "HORA", 6), it(cadeira, 80, 60)], services: [sv("TRANSPORTE", "Transporte do pula-pula", 1, 1500), sv("ACOMPANHAMENTO", "Monitor durante o evento", 6, 300)] }), U);
  changeStatus(tx, r2.id, "CONFIRMADA", U);
  registerPayment(tx, { reservationId: r2.id, type: "SINAL", category: "BRINQUEDOS", method: "TRANSFERENCIA", amount: 5000, date: d(-3), description: "" }, U);
  createContract(tx, r2.id, { deposit: 2000, terms: tx.db.settings.terms });
  registerDelivery(tx, r2.id, { lines: tx.must("reservations", r2.id).items.map((i) => ({ productId: i.productId, qty: i.qty })), receivedBy: "Directora", notes: "", date: d(-1) }, U);

  // 3) Aniversário confirmado para a próxima semana e 4) baptizado pendente
  const r3 = createReservation(tx, base({ clientId: joao.id, eventType: "Aniversário", eventDate: d(6), startTime: "18:00", venue: "Residência, Sommerschield", deliveryDate: d(6), returnDate: d(7), advance: 3000,
    items: [it(mesa, 5, 350), it(cadeira, 50, 60), it(prato, 50, 25), it(luz, 6, 200)] }), U);
  changeStatus(tx, r3.id, "CONFIRMADA", U);
  createReservation(tx, base({ clientId: ana.id, eventType: "Baptizado", eventDate: d(20), venue: "Igreja e salão paroquial, Maputo", deliveryDate: d(20), returnDate: d(21), items: [it(mesa, 8, 350), it(cadeira, 80, 60)] }), U);

  for (const [category, description, amount, n] of [["COMBUSTIVEL", "[DEMO] Gasóleo carrinha", 4500, -5], ["SALARIOS", "[DEMO] Salários ajudantes", 25000, -2], ["ENERGIA", "[DEMO] EDM — armazém", 3200, -12]] as const)
    registerExpense(tx, { category, description, amount, date: d(n), method: "NUMERARIO" }, U);
  tx.audit("Dados de demonstração carregados");
}
