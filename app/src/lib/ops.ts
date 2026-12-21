// Cadastros e operações do armazém: materiais, clientes, fornecedores, compras, manutenção, decoração.
import { round2, todayISO } from "./format";
import { assert, type Tx } from "./db";
import { move, qtyOf } from "./stock";
import { registerExpense } from "./finance";
import type { Client, DecoPackage, DecoService, Product, Supplier } from "./types";

type NewRec<T> = Omit<T, "id" | "_c" | "_u">;

export const emptyProduct = (): NewRec<Product> & { initialQty: number } => ({
  code: "", name: "", categoryId: "", description: "", color: "", size: "", material: "", unit: "un.", condition: "BOM",
  purchaseCost: 0, replacementCost: 0, priceDay: 0, priceHour: 0, priceWholesale: 0, locationId: "loc-principal", minStock: 0, active: true, notes: "",
  ageMin: 0, ageMax: 0, capacity: 0, transportCost: 0, assemblyCost: 0, power: "", needsSupervisor: false, safety: "",
  inspectEveryDays: 0, lastInspection: "", initialQty: 0,
});

export function saveProduct(tx: Tx, id: string | null, data: NewRec<Product> & { initialQty?: number }, userId: string) {
  assert(data.name.trim(), "Indique o nome do material.");
  const cat = tx.must("categories", data.categoryId, "Categoria");
  assert(data.priceDay >= 0 && data.priceHour >= 0 && (data.priceWholesale || 0) >= 0 && data.replacementCost >= 0 && data.purchaseCost >= 0, "Os valores não podem ser negativos.");
  assert(data.minStock >= 0, "Stock mínimo inválido.");
  const { initialQty = 0, ...rest } = data;
  if (id) {
    const old = tx.must("products", id, "Material");
    const p = tx.update("products", id, { ...rest, code: old.code });
    tx.audit("Material editado", p.code, p.name);
    return p;
  }
  const code = tx.nextNumber(cat.prefix, "products", "code", false, 4);
  const p = tx.insert("products", { ...rest, code });
  if (initialQty > 0) move(tx, p.id, "ENTRADA", initialQty, { reason: "Quantidade inicial", userId, unitCost: p.purchaseCost });
  tx.audit("Material criado", code, `${p.name} · ${initialQty} un.`);
  return p;
}

export function deleteProduct(tx: Tx, id: string) {
  const p = tx.must("products", id, "Material");
  const used = tx.db.reservations.some((r) => r.items.some((i) => i.productId === id)) || tx.db.movements.some((m) => m.productId === id && m.type !== "ENTRADA");
  assert(!used, "Este material já tem histórico (reservas ou movimentos). Desactive-o em vez de o eliminar.");
  tx.db.movements.filter((m) => m.productId === id).forEach((m) => tx.remove("movements", m.id));
  tx.remove("products", id);
  tx.audit("Material eliminado", p.code, p.name);
}

/** Elimina um cliente sem reservas nem pagamentos (para não perder histórico). */
export function deleteClient(tx: Tx, id: string) {
  const c = tx.must("clients", id, "Cliente");
  assert(!tx.db.reservations.some((r) => r.clientId === id), "Este cliente tem reservas. Não pode ser eliminado, para não se perder o histórico.");
  assert(!tx.db.payments.some((p) => p.clientId === id), "Este cliente tem pagamentos registados. Não pode ser eliminado.");
  tx.remove("clients", id);
  tx.audit("Cliente eliminado", c.code, c.name);
  return true;
}

export function saveClient(tx: Tx, id: string | null, d: NewRec<Client>) {
  assert(d.name.trim(), "Indique o nome do cliente.");
  assert(d.phone.trim(), "Indique o telefone.");
  if (d.nuit) assert(/^\d{9}$/.test(d.nuit.trim()), "O NUIT deve ter 9 dígitos.");
  if (d.email) assert(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email.trim()), "E-mail inválido.");
  const dup = tx.db.clients.find((c) => c.id !== id && c.nuit && d.nuit && c.nuit === d.nuit.trim());
  assert(!dup, `Já existe um cliente com este NUIT (${dup?.name}).`);
  if (id) {
    const old = tx.must("clients", id, "Cliente");
    const c = tx.update("clients", id, { ...d, code: old.code });
    tx.audit("Cliente editado", c.code, c.name);
    return c;
  }
  const code = tx.nextNumber("CLI", "clients", "code", false, 5);
  const c = tx.insert("clients", { ...d, code });
  tx.audit("Cliente criado", code, c.name);
  return c;
}

export function saveSupplier(tx: Tx, id: string | null, d: NewRec<Supplier>) {
  assert(d.name.trim(), "Indique o nome do fornecedor.");
  if (d.nuit) assert(/^\d{9}$/.test(d.nuit.trim()), "O NUIT deve ter 9 dígitos.");
  const s = id ? tx.update("suppliers", id, d) : tx.insert("suppliers", d);
  tx.audit(id ? "Fornecedor editado" : "Fornecedor criado", s.name);
  return s;
}

/** Compra: dá entrada no stock e cria a despesa automaticamente. */
export function registerPurchase(tx: Tx, d: { date: string; supplierId: string; method: string; notes: string; lines: { productId: string; qty: number; unitCost: number }[] }, userId: string) {
  const lines = d.lines.filter((l) => l.productId && l.qty > 0);
  assert(lines.length, "Adicione pelo menos um material.");
  for (const l of lines) assert(Number.isInteger(l.qty) && l.unitCost >= 0, "Quantidades ou custos inválidos.");
  const number = tx.nextNumber("AQ", "purchases");
  const total = round2(lines.reduce((a, l) => a + l.qty * l.unitCost, 0));
  for (const l of lines) {
    move(tx, l.productId, "ENTRADA", l.qty, { ref: number, reason: "Aquisição", date: d.date, userId });
    if (l.unitCost > 0) tx.update("products", l.productId, { purchaseCost: l.unitCost });
  }
  const p = tx.insert("purchases", { number, date: d.date, supplierId: d.supplierId, lines, total, notes: d.notes, method: d.method });
  if (total > 0) registerExpense(tx, { category: "AQUISICAO_MATERIAIS", description: `Aquisição ${number}`, amount: total, date: d.date, method: d.method, supplierId: d.supplierId, ref: number }, userId);
  tx.audit("Aquisição registada", number, `${total.toFixed(2)} MT`);
  return p;
}

export function sendToMaintenance(tx: Tx, d: { productId: string; qty: number; fromDamaged: boolean; kind: string; supplierId: string; description: string; date: string }, userId: string) {
  const p = tx.must("products", d.productId, "Material");
  assert(d.description.trim(), "Descreva o problema ou o serviço.");
  const number = tx.nextNumber("MAN", "maintenance");
  move(tx, d.productId, d.fromDamaged ? "ENVIO_MANUTENCAO_DANIFICADO" : "ENVIO_MANUTENCAO", d.qty, { ref: number, reason: d.description, date: d.date, userId });
  const m = tx.insert("maintenance", { number, productId: d.productId, qty: d.qty, kind: d.kind, sentDate: d.date, supplierId: d.supplierId, description: d.description, cost: 0, status: "EM_CURSO", doneDate: "", fixed: 0, scrapped: 0 });
  tx.audit("Enviado para manutenção", number, `${d.qty} × ${p.name}`);
  return m;
}

/** Conclui: reparados voltam ao stock, irrecuperáveis saem do inventário; o custo vira despesa. */
export function concludeMaintenance(tx: Tx, id: string, d: { fixed: number; scrapped: number; cost: number; method: string; date: string }, userId: string) {
  const m = tx.must("maintenance", id, "Manutenção");
  assert(m.status === "EM_CURSO", "Esta manutenção já foi concluída.");
  assert(d.fixed >= 0 && d.scrapped >= 0 && d.fixed + d.scrapped === m.qty, `Indique o destino das ${m.qty} unidade(s): reparadas + abatidas = ${m.qty}.`);
  assert(d.cost >= 0, "Custo inválido.");
  if (d.fixed) move(tx, m.productId, "RETORNO_MANUTENCAO", d.fixed, { ref: m.number, date: d.date, userId });
  if (d.scrapped) move(tx, m.productId, "ABATE_MANUTENCAO", d.scrapped, { ref: m.number, reason: "Sem reparação", date: d.date, userId });
  tx.update("maintenance", id, { status: "CONCLUIDA", doneDate: d.date, cost: round2(d.cost), fixed: d.fixed, scrapped: d.scrapped });
  if (m.kind === "INSPECCAO") tx.update("products", m.productId, { lastInspection: d.date });
  if (d.cost > 0) registerExpense(tx, { category: "MANUTENCAO", description: `Manutenção ${m.number}`, amount: d.cost, date: d.date, method: d.method, supplierId: m.supplierId, ref: m.number }, userId);
  tx.audit("Manutenção concluída", m.number, `${d.fixed} reparada(s), ${d.scrapped} abatida(s)`);
}

export function recordInspection(tx: Tx, productId: string, date: string, notes: string) {
  const p = tx.must("products", productId, "Equipamento");
  tx.update("products", productId, { lastInspection: date || todayISO() });
  tx.audit("Inspecção registada", p.code, notes || p.name);
}

export function saveDecoService(tx: Tx, id: string | null, d: NewRec<DecoService>) {
  assert(d.name.trim(), "Indique o nome do serviço.");
  assert(d.price >= 0, "Preço inválido.");
  for (const m of d.materials) assert(m.qty > 0 && Number.isInteger(m.qty), "Quantidades de materiais inválidas.");
  if (id) { const old = tx.must("decoServices", id); const s = tx.update("decoServices", id, { ...d, code: old.code }); tx.audit("Serviço de decoração editado", s.code, s.name); return s; }
  const s = tx.insert("decoServices", { ...d, code: tx.nextNumber("DECO", "decoServices", "code", false, 3) });
  tx.audit("Serviço de decoração criado", s.code, s.name);
  return s;
}
export function saveDecoPackage(tx: Tx, id: string | null, d: NewRec<DecoPackage>) {
  assert(d.name.trim(), "Indique o nome do pacote.");
  assert(d.price >= 0, "Preço inválido.");
  if (id) { const old = tx.must("decoPackages", id); const s = tx.update("decoPackages", id, { ...d, code: old.code }); tx.audit("Pacote editado", s.code, s.name); return s; }
  const s = tx.insert("decoPackages", { ...d, code: tx.nextNumber("PAC", "decoPackages", "code", false, 3) });
  tx.audit("Pacote criado", s.code, s.name);
  return s;
}

/** Materiais de um serviço/pacote de decoração (para reservar junto). */
export function decoMaterials(tx: { db: Tx["db"] }, serviceId?: string, packageId?: string) {
  const out = new Map<string, number>();
  const add = (list: { productId: string; qty: number }[]) => list.forEach((m) => out.set(m.productId, (out.get(m.productId) || 0) + m.qty));
  if (serviceId) add(tx.db.decoServices.find((s) => s.id === serviceId)?.materials || []);
  if (packageId) {
    const p = tx.db.decoPackages.find((x) => x.id === packageId);
    if (p) { add(p.materials); p.serviceIds.forEach((sid) => add(tx.db.decoServices.find((s) => s.id === sid)?.materials || [])); }
  }
  return out;
}

export { qtyOf };

// ------------------------------------------------------------------ tipos de material (categorias)
function makePrefix(db: Tx["db"], name: string, keep = "") {
  const base = (name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z]/g, "").toUpperCase() + "XXX").slice(0, 3);
  let p = base, n = 1;
  while (db.categories.some((c) => c.prefix === p && c.prefix !== keep)) p = base.slice(0, 2) + n++;
  return p;
}
export function saveCategory(tx: Tx, id: string | null, d: { name: string; kind: "MATERIAL" | "BRINQUEDO" }) {
  const name = d.name.trim();
  assert(name, "Indique o nome do tipo.");
  assert(!tx.db.categories.some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase()), "Esse tipo já existe.");
  if (id) { const c = tx.update("categories", id, { name, kind: d.kind }); tx.audit("Tipo de material editado", c.prefix, name); return c; }
  const c = tx.insert("categories", { name, kind: d.kind, prefix: makePrefix(tx.db, name) });
  tx.audit("Tipo de material criado", c.prefix, name);
  return c;
}
export function deleteCategory(tx: Tx, id: string) {
  const c = tx.must("categories", id, "Tipo");
  assert(!tx.db.products.some((p) => p.categoryId === id), "Há material deste tipo. Mude-o de tipo ou elimine-o primeiro.");
  tx.remove("categories", id);
  tx.audit("Tipo de material eliminado", c.prefix, c.name);
}
/** Registar vários materiais do mesmo tipo de uma vez (ex.: cadeiras azuis, cadeiras verdes). */
export function saveManyProducts(tx: Tx, categoryId: string, rows: { name: string; qty: number; priceDay: number; priceWholesale?: number; replacementCost: number }[], userId: string) {
  tx.must("categories", categoryId, "Tipo");
  const list = rows.filter((r) => r.name.trim());
  assert(list.length, "Escreva pelo menos um material.");
  for (const r of list) {
    assert(!tx.db.products.some((p) => p.name.trim().toLowerCase() === r.name.trim().toLowerCase()), `Já existe um material chamado «${r.name.trim()}».`);
    assert(r.qty >= 0, "A quantidade não pode ser negativa.");
    saveProduct(tx, null, { ...emptyProduct(), categoryId, name: r.name.trim(), initialQty: Math.round(r.qty), priceDay: r.priceDay, priceWholesale: r.priceWholesale || 0, replacementCost: r.replacementCost }, userId);
  }
  return list.length;
}
