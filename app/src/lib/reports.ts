// Relatórios (sempre calculados a partir dos dados registados), alertas e estatísticas.
import { addDays, fmtDate, MONTHS_PT, mt, round2, todayISO } from "./format";
import { CHARGE_TYPE, EXPENSE_CATEGORY, MOVEMENT_TYPE, RESERVATION_STATUS, REVENUE_CATEGORY } from "./labels";
import { expenseLabel } from "./finance";
import { capacity, HOLDING, inspectionsDue, lowStock, quantities, usages, peak } from "./stock";
import { balanceOf, periodSummary, receivables } from "./finance";
import { totals } from "./reservations";
import { contractOf } from "./contracts";
import type { DB } from "./types";
import type { PermissionCode } from "./permissions";

export type Col = { key: string; label: string; type?: "text" | "num" | "money" };
export type Report = { title: string; subtitle?: string; columns: Col[]; rows: Record<string, string | number>[]; totals?: Record<string, string | number> };
export type Filters = { from: string; to: string; categoryId: string; clientId: string; status: string };

export const REPORTS: Record<string, { label: string; finance?: boolean; filters: ("periodo" | "categoria" | "cliente" | "estado")[] }> = {
  inventario: { label: "Inventário geral", filters: ["categoria"] },
  disponivel: { label: "Stock disponível", filters: ["categoria"] },
  alugados: { label: "Materiais alugados", filters: ["categoria"] },
  danificados: { label: "Materiais danificados", filters: ["categoria"] },
  manutencao: { label: "Materiais em manutenção", filters: ["categoria"] },
  movimentos: { label: "Histórico de movimentações", filters: ["periodo", "categoria"] },
  reservas: { label: "Reservas por período", filters: ["periodo", "cliente", "estado"] },
  "alugueres-cliente": { label: "Alugueres por cliente", filters: ["periodo", "cliente"] },
  "mais-procurados": { label: "Materiais e serviços mais procurados", filters: ["periodo"] },
  eventos: { label: "Eventos realizados", filters: ["periodo", "cliente"] },
  financeiro: { label: "Receitas e despesas", finance: true, filters: ["periodo"] },
  investimento: { label: "Capital social e investimento", finance: true, filters: ["periodo"] },
  lucros: { label: "Lucros por mês", finance: true, filters: ["periodo"] },
  dividas: { label: "Dívidas de clientes", finance: true, filters: ["cliente"] },
  desempenho: { label: "Desempenho mensal", finance: true, filters: ["periodo"] },
};

const periodLabel = (f: Filters) => `Período: ${fmtDate(f.from)} a ${fmtDate(f.to)}`;
const name = <T extends { id: string; name: string }>(list: T[], id: string) => list.find((x) => x.id === id)?.name || "—";

function monthsBetween(from: string, to: string) {
  const out: { key: string; label: string; from: string; to: string }[] = [];
  let y = +from.slice(0, 4), m = +from.slice(5, 7) - 1;
  const ey = +to.slice(0, 4), em = +to.slice(5, 7) - 1;
  while (y < ey || (y === ey && m <= em)) {
    const f = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
    const t = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
    out.push({ key: f.slice(0, 7), label: `${MONTHS_PT[m]}/${y}`, from: f, to: t });
    if (++m > 11) { m = 0; y++; }
    if (out.length > 60) break;
  }
  return out;
}

export function buildReport(db: DB, kind: string, f: Filters): Report {
  const q = quantities(db);
  const t = todayISO();
  const prods = db.products.filter((p) => !f.categoryId || p.categoryId === f.categoryId);
  switch (kind) {
    case "inventario": case "disponivel": case "alugados": case "danificados": case "manutencao": {
      const us = usages(db, t, addDays(new Date(t + "T00:00:00Z"), 365).toISOString().slice(0, 10));
      let rows = prods.map((p) => {
        const x = q.get(p.id)!;
        const reserved = Math.max(0, peak(us.get(p.id) || [], t, t) - x.rented);
        return {
          codigo: p.code, material: p.name, categoria: name(db.categories, p.categoryId), localizacao: name(db.locations, p.locationId),
          total: x.total, disponivel: x.available, reservada: reserved, alugada: x.rented, manutencao: x.maint, danificada: x.damaged,
          preco: p.priceDay, valor: round2(x.total * p.purchaseCost),
        };
      });
      if (kind === "disponivel") rows = rows.filter((r) => r.disponivel > 0);
      if (kind === "alugados") rows = rows.filter((r) => r.alugada > 0);
      if (kind === "danificados") rows = rows.filter((r) => r.danificada > 0);
      if (kind === "manutencao") rows = rows.filter((r) => r.manutencao > 0);
      const cols: Col[] = [
        { key: "codigo", label: "Código" }, { key: "material", label: "Material" }, { key: "categoria", label: "Categoria" }, { key: "localizacao", label: "Localização" },
        { key: "total", label: "Total", type: "num" }, { key: "disponivel", label: "Disponível", type: "num" }, { key: "reservada", label: "Reservada hoje", type: "num" },
        { key: "alugada", label: "Alugada", type: "num" }, { key: "manutencao", label: "Manut.", type: "num" }, { key: "danificada", label: "Danif.", type: "num" },
        { key: "preco", label: "Preço/dia", type: "money" }, ...(kind === "inventario" ? [{ key: "valor", label: "Valor de aquisição", type: "money" as const }] : []),
      ];
      const sum = (k: keyof (typeof rows)[number]) => rows.reduce((a, r) => a + Number(r[k]), 0);
      return { title: REPORTS[kind].label, subtitle: `Situação em ${fmtDate(t)}`, columns: cols, rows,
        totals: { codigo: "Total", total: sum("total"), disponivel: sum("disponivel"), alugada: sum("alugada"), manutencao: sum("manutencao"), danificada: sum("danificada"), ...(kind === "inventario" ? { valor: round2(sum("valor")) } : {}) } };
    }
    case "movimentos": {
      const ids = new Set(prods.map((p) => p.id));
      const rows = db.movements.filter((m) => ids.has(m.productId) && m.date >= f.from && m.date <= f.to)
        .sort((a, b) => (a.date < b.date ? 1 : -1))
        .map((m) => {
          const p = db.products.find((x) => x.id === m.productId)!;
          return { data: fmtDate(m.date), codigo: p.code, material: p.name, tipo: MOVEMENT_TYPE[m.type]?.label || m.type, qtd: m.qty, motivo: [m.ref, m.reason].filter(Boolean).join(" · "), utilizador: name(db.users, m.userId) };
        });
      return { title: REPORTS.movimentos.label, subtitle: periodLabel(f), columns: [{ key: "data", label: "Data" }, { key: "codigo", label: "Código" }, { key: "material", label: "Material" }, { key: "tipo", label: "Tipo" }, { key: "qtd", label: "Qtd.", type: "num" }, { key: "motivo", label: "Referência / motivo" }, { key: "utilizador", label: "Utilizador" }], rows };
    }
    case "reservas": case "eventos": {
      const rows = db.reservations
        .filter((r) => r.eventDate >= f.from && r.eventDate <= f.to && (!f.clientId || r.clientId === f.clientId))
        .filter((r) => (kind === "eventos" ? r.status === "CONCLUIDA" : !f.status || r.status === f.status))
        .sort((a, b) => (a.eventDate < b.eventDate ? -1 : 1))
        .map((r) => { const b = balanceOf(db, r); return { numero: r.number, cliente: name(db.clients, r.clientId), evento: r.eventType + (r.eventName ? ` · ${r.eventName}` : ""), data: fmtDate(r.eventDate), local: r.venue, estado: RESERVATION_STATUS[r.status].label, total: b.due, pago: b.paid, saldo: b.balance }; });
      const s = (k: "total" | "pago" | "saldo") => round2(rows.reduce((a, r) => a + r[k], 0));
      return { title: REPORTS[kind].label, subtitle: periodLabel(f),
        columns: [{ key: "numero", label: "N.º" }, { key: "cliente", label: "Cliente" }, { key: "evento", label: "Evento" }, { key: "data", label: "Data" }, { key: "local", label: "Local" }, { key: "estado", label: "Estado" }, { key: "total", label: "Total", type: "money" }, { key: "pago", label: "Pago", type: "money" }, { key: "saldo", label: "Saldo", type: "money" }],
        rows, totals: { numero: `${rows.length} reserva(s)`, total: s("total"), pago: s("pago"), saldo: s("saldo") } };
    }
    case "alugueres-cliente": {
      const m = new Map<string, { n: number; total: number; pago: number; saldo: number }>();
      for (const r of db.reservations) {
        if (r.status === "CANCELADA" || r.eventDate < f.from || r.eventDate > f.to || (f.clientId && r.clientId !== f.clientId)) continue;
        const b = balanceOf(db, r);
        const x = m.get(r.clientId) || { n: 0, total: 0, pago: 0, saldo: 0 };
        x.n++; x.total += b.due; x.pago += b.paid; x.saldo += b.balance;
        m.set(r.clientId, x);
      }
      const rows = [...m.entries()].map(([cid, x]) => { const c = db.clients.find((y) => y.id === cid); return { cliente: c?.name || "—", telefone: c?.phone || "", alugueres: x.n, total: round2(x.total), pago: round2(x.pago), saldo: round2(x.saldo) }; }).sort((a, b) => b.total - a.total);
      return { title: REPORTS["alugueres-cliente"].label, subtitle: periodLabel(f), columns: [{ key: "cliente", label: "Cliente" }, { key: "telefone", label: "Telefone" }, { key: "alugueres", label: "Alugueres", type: "num" }, { key: "total", label: "Total", type: "money" }, { key: "pago", label: "Pago", type: "money" }, { key: "saldo", label: "Em dívida", type: "money" }], rows };
    }
    case "mais-procurados": {
      const tp = topProducts(db, 50, f.from, f.to), ts = topServices(db, 50, f.from, f.to);
      const rows = [...tp.map((x) => ({ tipo: "Material", nome: x.name, quantidade: x.qty, receita: x.value })), ...ts.map((x) => ({ tipo: "Serviço", nome: x.name, quantidade: x.qty, receita: x.value }))];
      return { title: REPORTS["mais-procurados"].label, subtitle: periodLabel(f), columns: [{ key: "tipo", label: "Tipo" }, { key: "nome", label: "Nome" }, { key: "quantidade", label: "Quantidade / vezes", type: "num" }, { key: "receita", label: "Valor contratado", type: "money" }], rows };
    }
    case "financeiro": {
      const s = periodSummary(db, f.from, f.to);
      const rows: Record<string, string | number>[] = [];
      for (const [k, v] of Object.entries(s.revenueByCat)) rows.push({ grupo: "Receitas", rubrica: REVENUE_CATEGORY[k] || k, valor: v });
      rows.push({ grupo: "Receitas", rubrica: "Total de receitas", valor: s.revenue });
      for (const [k, v] of Object.entries(s.expenseByCat)) rows.push({ grupo: "Despesas", rubrica: expenseLabel(k), valor: v });
      rows.push({ grupo: "Despesas", rubrica: "Total de despesas", valor: s.expenses });
      rows.push({ grupo: "Resultado", rubrica: "Lucro operacional (receitas − despesas)", valor: s.profit });
      rows.push({ grupo: "Caixa", rubrica: "Fluxo de caixa do período", valor: s.cashFlow });
      return { title: REPORTS.financeiro.label, subtitle: periodLabel(f), columns: [{ key: "grupo", label: "Grupo" }, { key: "rubrica", label: "Rubrica" }, { key: "valor", label: "Valor", type: "money" }], rows };
    }
    case "investimento": {
      const inv = investment(db);
      const capital = round2(db.settings.shareCapital || 0);
      const rows: Record<string, string | number>[] = [];
      rows.push({ grupo: "Capital", rubrica: "Capital social" + (db.settings.shareCapitalDate ? ` (desde ${fmtDate(db.settings.shareCapitalDate)})` : ""), qtd: "", valor: capital });
      const byCat = new Map<string, { qty: number; value: number }>();
      let periodTotal = 0, periodQty = 0, allTotal = 0;
      for (const e of inv) {
        if (e.date > f.to) continue;
        allTotal += e.value;
        if (e.date < f.from) continue;
        const x = byCat.get(e.categoryId) || { qty: 0, value: 0 };
        x.qty += e.qty; x.value += e.value; byCat.set(e.categoryId, x);
        periodTotal += e.value; periodQty += e.qty;
      }
      rows.push({ grupo: "Capital investido", rubrica: `Capital investido em material (desde o início até ${fmtDate(f.to)})`, qtd: "", valor: round2(allTotal) });
      for (const [cid, x] of [...byCat.entries()].sort((a, b) => b[1].value - a[1].value))
        rows.push({ grupo: "Investido no período", rubrica: name(db.categories, cid), qtd: x.qty, valor: round2(x.value) });
      rows.push({ grupo: "Investido no período", rubrica: "Total investido no período", qtd: periodQty, valor: round2(periodTotal) });
      const diff = round2(capital - allTotal);
      rows.push({ grupo: "Comparação", rubrica: diff >= 0 ? "Capital social ainda por investir" : "Investimento acima do capital social", qtd: "", valor: Math.abs(diff) });
      if (capital > 0) rows.push({ grupo: "Comparação", rubrica: "Percentagem do capital já investida", qtd: "", valor: `${round2((allTotal / capital) * 100).toLocaleString("pt-PT")} %` });
      const q = quantities(db);
      const stockValue = round2(db.products.reduce((a, p) => a + (q.get(p.id)?.total || 0) * p.purchaseCost, 0));
      rows.push({ grupo: "Património", rubrica: "Valor actual do material no armazém (a custo de aquisição)", qtd: "", valor: stockValue });
      return { title: REPORTS.investimento.label, subtitle: periodLabel(f),
        columns: [{ key: "grupo", label: "Grupo" }, { key: "rubrica", label: "Rubrica" }, { key: "qtd", label: "Unidades", type: "num" }, { key: "valor", label: "Valor", type: "money" }], rows };
    }
    case "lucros": case "desempenho": {
      const rows = monthsBetween(f.from, f.to).map((m) => {
        const s = periodSummary(db, m.from, m.to);
        const base = { mes: m.label, receitas: s.revenue, despesas: s.expenses, lucro: s.profit, margem: s.revenue ? round2((s.profit / s.revenue) * 100) : 0 };
        if (kind === "lucros") return base;
        const inM = (d: string) => d >= m.from && d <= m.to;
        return {
          ...base,
          novas: db.reservations.filter((r) => inM(new Date(r._c).toISOString().slice(0, 10))).length,
          eventos: db.reservations.filter((r) => r.status === "CONCLUIDA" && inM(r.eventDate)).length,
          canceladas: db.reservations.filter((r) => r.status === "CANCELADA" && inM(r.eventDate)).length,
        };
      });
      const sum = (k: string) => round2(rows.reduce((a, r) => a + Number((r as Record<string, unknown>)[k] || 0), 0));
      const cols: Col[] = [{ key: "mes", label: "Mês" }, ...(kind === "desempenho" ? [{ key: "novas", label: "Novas reservas", type: "num" as const }, { key: "eventos", label: "Eventos realizados", type: "num" as const }, { key: "canceladas", label: "Canceladas", type: "num" as const }] : []),
        { key: "receitas", label: "Receitas", type: "money" }, { key: "despesas", label: "Despesas", type: "money" }, { key: "lucro", label: "Lucro", type: "money" }, { key: "margem", label: "Margem %", type: "num" }];
      return { title: REPORTS[kind].label, subtitle: periodLabel(f), columns: cols, rows, totals: { mes: "Total", receitas: sum("receitas"), despesas: sum("despesas"), lucro: sum("lucro"), ...(kind === "desempenho" ? { novas: sum("novas"), eventos: sum("eventos"), canceladas: sum("canceladas") } : {}) } };
    }
    case "dividas": {
      const rows = receivables(db).debtors.filter((d) => !f.clientId || d.r.clientId === f.clientId).map(({ r, b }) => {
        const c = db.clients.find((x) => x.id === r.clientId);
        return { cliente: c?.name || "—", telefone: c?.phone || "", reserva: r.number, evento: `${r.eventType} · ${fmtDate(r.eventDate)}`, estado: RESERVATION_STATUS[r.status].label, devido: b.due, pago: b.paid, divida: b.balance };
      });
      return { title: REPORTS.dividas.label, subtitle: `Situação em ${fmtDate(t)}`,
        columns: [{ key: "cliente", label: "Cliente" }, { key: "telefone", label: "Telefone" }, { key: "reserva", label: "Reserva" }, { key: "evento", label: "Evento" }, { key: "estado", label: "Estado" }, { key: "devido", label: "Devido", type: "money" }, { key: "pago", label: "Pago", type: "money" }, { key: "divida", label: "Em dívida", type: "money" }],
        rows, totals: { cliente: "Total", divida: round2(rows.reduce((a, r) => a + r.divida, 0)) } };
    }
  }
  return { title: "Relatório", columns: [], rows: [] };
}

/**
 * Investimento em material: cada aquisição (ao custo pago) e cada entrada de stock fora de
 * aquisições (ex.: quantidade inicial ao registar o material), ao custo da altura (ou, em registos antigos, ao custo de aquisição actual).
 */
export function investment(db: DB) {
  const out: { date: string; categoryId: string; qty: number; value: number }[] = [];
  const cat = (id: string) => db.products.find((p) => p.id === id)?.categoryId || "";
  const fromPurchase = new Set(db.purchases.map((p) => p.number));
  for (const p of db.purchases) for (const l of p.lines) out.push({ date: p.date, categoryId: cat(l.productId), qty: l.qty, value: l.qty * l.unitCost });
  for (const m of db.movements) {
    if (m.type !== "ENTRADA" || (m.ref && fromPurchase.has(m.ref))) continue;
    const p = db.products.find((x) => x.id === m.productId);
    if (p) out.push({ date: m.date, categoryId: p.categoryId, qty: m.qty, value: m.qty * (m.unitCost || p.purchaseCost) });
  }
  return out;
}

// ------------------------------------------------------------------ estatísticas para o painel
export function topProducts(db: DB, limit = 8, from = "0000", to = "9999") {
  const m = new Map<string, { name: string; qty: number; value: number }>();
  for (const r of db.reservations) {
    if (r.status === "CANCELADA" || r.eventDate < from || r.eventDate > to) continue;
    for (const i of r.items) {
      const p = db.products.find((x) => x.id === i.productId);
      const x = m.get(i.productId) || { name: p?.name || "—", qty: 0, value: 0 };
      x.qty += i.qty; x.value = round2(x.value + i.qty * i.unitPrice * i.periods);
      m.set(i.productId, x);
    }
  }
  return [...m.values()].sort((a, b) => b.qty - a.qty).slice(0, limit);
}
export function topServices(db: DB, limit = 8, from = "0000", to = "9999") {
  const m = new Map<string, { name: string; qty: number; value: number }>();
  for (const r of db.reservations) {
    if (r.status === "CANCELADA" || r.eventDate < from || r.eventDate > to) continue;
    for (const s of r.services) {
      const k = s.decoServiceId || s.packageId || s.type + ":" + s.description;
      const x = m.get(k) || { name: s.description, qty: 0, value: 0 };
      x.qty += s.qty; x.value = round2(x.value + s.qty * s.unitPrice);
      m.set(k, x);
    }
  }
  return [...m.values()].sort((a, b) => b.value - a.value).slice(0, limit);
}
export function monthlyFinance(db: DB, months = 12) {
  const t = todayISO();
  const y = +t.slice(0, 4), mo = +t.slice(5, 7) - 1;
  const start = new Date(Date.UTC(y, mo - months + 1, 1)).toISOString().slice(0, 10);
  return monthsBetween(start, t).map((m) => { const s = periodSummary(db, m.from, m.to); return { label: m.label, receitas: s.revenue, despesas: s.expenses, lucro: s.profit }; });
}

// ------------------------------------------------------------------ alertas (notificações internas)
export interface Alert { key: string; tone: "info" | "warn" | "bad"; title: string; message: string; link: string; perm: PermissionCode }

export function alerts(db: DB): Alert[] {
  const t = todayISO();
  const in3 = addDays(new Date(t + "T00:00:00Z"), 3).toISOString().slice(0, 10);
  const out: Alert[] = [];
  const cname = (id: string) => db.clients.find((c) => c.id === id)?.name || "—";
  for (const r of db.reservations) {
    if (r.status === "PENDENTE" || r.status === "EM_ANALISE")
      out.push({ key: "nova-" + r.id, tone: "info", title: `Reserva ${r.number} por confirmar`, message: `${cname(r.clientId)} · ${r.eventType} · ${fmtDate(r.eventDate)}`, link: `#/reservas/${r.id}`, perm: "reservations.confirm" });
    if (HOLDING.includes(r.status) && r.eventDate >= t && r.eventDate <= in3)
      out.push({ key: "prox-" + r.id, tone: "info", title: `Evento próximo: ${r.number}`, message: `${cname(r.clientId)} · ${fmtDate(r.eventDate)} · ${r.venue}`, link: `#/reservas/${r.id}`, perm: "reservations.view" });
    if (["CONFIRMADA", "EM_PREPARACAO"].includes(r.status) && r.deliveryDate <= in3)
      out.push({ key: "ent-" + r.id, tone: r.deliveryDate < t ? "bad" : "warn", title: `Entrega ${r.deliveryDate < t ? "em atraso" : "a preparar"}: ${r.number}`, message: `${fmtDate(r.deliveryDate)} · ${r.venue}${contractOf(db, r.id) ? "" : " · falta gerar o contrato"}`, link: `#/reservas/${r.id}`, perm: "logistics.operate" });
    if (r.status === "EM_EXECUCAO" && r.returnDate <= in3)
      out.push({ key: "dev-" + r.id, tone: r.returnDate < t ? "bad" : "warn", title: r.returnDate < t ? `Devolução em atraso: ${r.number}` : `Recolha próxima: ${r.number}`, message: `${cname(r.clientId)} · previsto ${fmtDate(r.returnDate)}`, link: `#/reservas/${r.id}`, perm: "logistics.operate" });
    if (["EM_EXECUCAO", "CONCLUIDA"].includes(r.status)) {
      const b = balanceOf(db, r);
      if (b.balance > 0.004 && (r.status === "CONCLUIDA" || r.eventDate <= t))
        out.push({ key: "div-" + r.id, tone: "warn", title: `Pagamento pendente: ${r.number}`, message: `${cname(r.clientId)} deve ${mt(b.balance)}`, link: `#/reservas/${r.id}`, perm: "finance.view" });
    }
  }
  const q = quantities(db);
  for (const p of lowStock(db))
    out.push({ key: "min-" + p.id, tone: "warn", title: `Stock baixo: ${p.name}`, message: `Disponível ${q.get(p.id)!.available} (mínimo ${p.minStock})`, link: `#/stock/${p.id}`, perm: "stock.view" });
  for (const p of db.products) {
    const x = q.get(p.id)!;
    if (x.available < 0) out.push({ key: "neg-" + p.id, tone: "bad", title: `Conflito de stock: ${p.name}`, message: "Registos feitos em dois aparelhos sem ligação deixaram o stock negativo. Verifique os movimentos.", link: `#/stock/${p.id}`, perm: "stock.view" });
  }
  // Sobre-reservas (possíveis quando dois aparelhos reservam sem internet)
  const futureUs = usages(db, t, "9999-12-31");
  for (const [pid, us] of futureUs) {
    const p = db.products.find((x) => x.id === pid);
    if (!p) continue;
    const horizon = us.reduce((m, u) => (u.to > m ? u.to : m), t);
    if (peak(us, t, horizon) > capacity(q.get(pid)!))
      out.push({ key: "sobre-" + pid, tone: "bad", title: `Sobre-reserva: ${p.name}`, message: `Reservas ${[...new Set(us.map((u) => u.number))].join(", ")} precisam de mais do que existe.`, link: `#/disponibilidade`, perm: "reservations.view" });
  }
  for (const { p, due } of inspectionsDue(db, 7))
    out.push({ key: "insp-" + p.id, tone: due < t ? "bad" : "warn", title: `Inspecção ${due < t ? "vencida" : "próxima"}: ${p.name}`, message: `Data prevista ${fmtDate(due)}`, link: `#/stock/${p.id}`, perm: "stock.view" });
  const charges = db.charges.filter((c) => !c.waived && c.date === t);
  for (const c of charges) out.push({ key: "enc-" + c.id, tone: "info", title: `Encargo de ${CHARGE_TYPE[c.type]}`, message: `${c.description} · ${mt(c.amount)}`, link: `#/reservas/${c.reservationId}`, perm: "finance.view" });
  void totals;
  return out;
}
