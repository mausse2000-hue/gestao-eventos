import { useMemo, useState } from "react";
import { Plus, FileDown, FileSpreadsheet } from "lucide-react";
import { addDays, fmtDate, mt, todayISO } from "../../lib/format";
import { DEPOSIT_STATUS, EXPENSE_CATEGORY, PAYMENT_METHOD, PAYMENT_TYPE, RESERVATION_STATUS, REVENUE_CATEGORY } from "../../lib/labels";
import { periodSummary, receivables, registerExpense, registerPayment, voidExpense, voidPayment } from "../../lib/finance";
import { buildReport, REPORTS, type Filters } from "../../lib/reports";
import { reportPdf, reportXlsx } from "../../lib/export";
import { Alert, Card, Empty, Field, PageHeader, Stat, StatusBadge } from "../ui";
import { HBarChart } from "../charts";
import { ConfirmButton, ModalButton, Num, Select, SearchBox, go, matches, opts, useAction, useCan, useDB, useForm, usePaged, useToast, useUser } from "../kit";

const cname = (db: ReturnType<typeof useDB>, id: string) => db.clients.find((c) => c.id === id)?.name || "—";
const startOfMonth = () => todayISO().slice(0, 8) + "01";

function usePeriod() {
  const [preset, setPreset] = useState("mes");
  const [from, setFrom] = useState(startOfMonth());
  const [to, setTo] = useState(todayISO());
  const apply = (p: string) => {
    setPreset(p);
    const t = todayISO(); const y = +t.slice(0, 4); const m = +t.slice(5, 7) - 1;
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    if (p === "mes") { setFrom(startOfMonth()); setTo(t); }
    if (p === "trimestre") { const q = Math.floor(m / 3) * 3; setFrom(iso(new Date(Date.UTC(y, q, 1)))); setTo(iso(new Date(Date.UTC(y, q + 3, 0)))); }
    if (p === "ano") { setFrom(`${y}-01-01`); setTo(`${y}-12-31`); }
    if (p === "30") { setFrom(iso(addDays(new Date(t + "T00:00:00Z"), -30))); setTo(t); }
  };
  const ui = (
    <div className="mb-4 flex flex-wrap items-end gap-2">
      <Select className="max-w-[170px]" value={preset} onChange={apply} options={[["mes", "Este mês"], ["30", "Últimos 30 dias"], ["trimestre", "Este trimestre"], ["ano", "Este ano"], ["livre", "Período livre"]]} />
      <input type="date" className="input max-w-[160px]" value={from} onChange={(e) => { setFrom(e.target.value); setPreset("livre"); }} aria-label="De" />
      <input type="date" className="input max-w-[160px]" value={to} onChange={(e) => { setTo(e.target.value); setPreset("livre"); }} aria-label="Até" />
    </div>
  );
  return { from, to, ui };
}

export function Finance() {
  const db = useDB();
  const { from, to, ui } = usePeriod();
  const s = useMemo(() => periodSummary(db, from, to), [db, from, to]);
  const rec = useMemo(() => receivables(db), [db]);
  return (
    <>
      <PageHeader title="Resumo financeiro" subtitle="Sem IVA. Cauções não contam como receita até serem retidas." />
      {ui}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Receitas" value={mt(s.revenue)} hint={s.retained ? `inclui ${mt(s.retained)} de cauções retidas` : undefined} tone="emerald" href="#/recebimentos" />
        <Stat label="Despesas" value={mt(s.expenses)} tone="rose" href="#/despesas" />
        <Stat label="Lucro operacional" value={mt(s.profit)} tone={s.profit >= 0 ? "emerald" : "rose"} />
        <Stat label="Fluxo de caixa" value={mt(s.cashFlow)} hint="entradas − saídas, incluindo cauções" tone="sky" />
        <Stat label="Cauções recebidas" value={mt(s.depositsIn)} tone="gold" href="#/caucoes" />
        <Stat label="Cauções devolvidas" value={mt(s.depositsReturned)} tone="stone" href="#/caucoes" />
        <Stat label="A receber (hoje)" value={mt(rec.receivable)} tone="rose" href="#/dividas" />
        <Stat label="Cauções em posse (hoje)" value={mt(rec.depositsHeld)} tone="gold" href="#/caucoes" />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Receitas por categoria"><HBarChart money data={Object.entries(s.revenueByCat).map(([k, v]) => ({ nome: REVENUE_CATEGORY[k] || k, valor: v }))} /></Card>
        <Card title="Despesas por categoria"><HBarChart money data={Object.entries(s.expenseByCat).map(([k, v]) => ({ nome: EXPENSE_CATEGORY[k] || k, valor: v }))} /></Card>
      </div>
    </>
  );
}

function OtherRevenueForm({ close }: { close: () => void }) {
  const db = useDB(); const { user } = useUser(); const run = useAction();
  const { v, set, bind } = useForm({ amount: 0, clientId: "", category: "OUTRAS", method: "NUMERARIO", date: todayISO(), description: "" });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); const p = run((tx) => registerPayment(tx, { ...v, type: "OUTRA_RECEITA" }, user.id), "Recebimento registado."); if (p) { close(); go(`/imprimir/recibo/${p.id}`); } }}>
      <p className="text-sm text-stone-600">Pagamentos de reservas registam-se na própria reserva. Aqui registe outras receitas.</p>
      <div className="grid grid-cols-2 gap-3"><Field label="Valor (MT)"><Num step="0.01" value={v.amount} onChange={set("amount")} /></Field><Field label="Data"><input type="date" className="input" {...bind("date")} /></Field></div>
      <Field label="Cliente (opcional)"><Select value={v.clientId} onChange={set("clientId")} placeholder="—" options={db.clients.map((c) => [c.id, c.name])} /></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Categoria"><Select value={v.category} onChange={set("category")} options={opts(REVENUE_CATEGORY)} /></Field><Field label="Forma"><Select value={v.method} onChange={set("method")} options={opts(PAYMENT_METHOD).filter(([k]) => k !== "CAUCAO")} /></Field></div>
      <Field label="Descrição"><input className="input" {...bind("description")} /></Field>
      <button className="btn-primary w-full">Registar</button>
    </form>
  );
}

export function Payments() {
  const db = useDB(); const can = useCan(); const run = useAction();
  const { from, to, ui } = usePeriod();
  const [q, setQ] = useState(""); const [m, setM] = useState("");
  const rows = db.payments.filter((p) => p.date >= from && p.date <= to && (!m || p.method === m) && matches(q, p.number, cname(db, p.clientId), p.description, db.reservations.find((r) => r.id === p.reservationId)?.number)).sort((a, b) => (a.date === b.date ? b._c - a._c : a.date < b.date ? 1 : -1));
  const { slice, pager } = usePaged(rows);
  const total = rows.filter((p) => !p.void).reduce((a, p) => a + p.amount, 0);
  return (
    <>
      <PageHeader title="Recebimentos" actions={can("finance.manage") && <ModalButton label="Outra receita" icon={<Plus className="h-4 w-4" />} className="btn-primary" title="Registar outra receita">{(c) => <OtherRevenueForm close={c} />}</ModalButton>} />
      {ui}
      <div className="mb-3 flex flex-wrap gap-2"><SearchBox value={q} onChange={setQ} /><Select className="max-w-[200px]" value={m} onChange={setM} placeholder="Todas as formas" options={opts(PAYMENT_METHOD)} /></div>
      <Card pad={false}>
        {!rows.length ? <div className="p-5"><Empty>Sem recebimentos no período.</Empty></div> : <div className="table-wrap"><table className="tbl">
          <thead><tr><th>Recibo</th><th>Data</th><th>Cliente</th><th>Reserva</th><th>Tipo</th><th>Forma</th><th className="num">Valor</th><th></th></tr></thead>
          <tbody>{slice.map((p) => { const r = db.reservations.find((x) => x.id === p.reservationId); return (
            <tr key={p.id} className={p.void ? "opacity-50" : ""}><td><a className="link" href={`#/imprimir/recibo/${p.id}`}>{p.number}</a></td><td>{fmtDate(p.date)}</td><td>{cname(db, p.clientId)}</td><td>{r ? <a className="link" href={"#/reservas/" + r.id}>{r.number}</a> : "—"}</td>
              <td>{PAYMENT_TYPE[p.type]}<div className="text-xs text-stone-500">{REVENUE_CATEGORY[p.category]}</div></td><td>{PAYMENT_METHOD[p.method]}</td>
              <td className="num">{p.void ? <><s>{mt(p.amount)}</s><div className="text-xs text-rose-700">Anulado: {p.voidReason}</div></> : mt(p.amount)}</td>
              <td>{!p.void && p.type !== "CAUCAO_RETIDA" && can("finance.void") && <ConfirmButton danger className="btn-ghost btn-sm" label="Anular" title={`Anular ${p.number}`} message="O recebimento não é apagado: fica marcado como anulado e registado na auditoria." requireReason="Motivo da anulação" confirmLabel="Anular" onConfirm={(why) => !!run((tx) => voidPayment(tx, p.id, why), "Recebimento anulado.")} />}</td></tr>); })}</tbody>
          <tfoot><tr><td colSpan={6} className="px-3 py-2.5 text-right font-medium">Total válido</td><td className="num px-3 font-semibold">{mt(total)}</td><td /></tr></tfoot>
        </table></div>}
        {pager}
      </Card>
    </>
  );
}

function ExpenseForm({ close }: { close: () => void }) {
  const db = useDB(); const { user } = useUser(); const run = useAction();
  const { v, set, bind } = useForm({ amount: 0, category: "COMBUSTIVEL", description: "", method: "NUMERARIO", date: todayISO(), supplierId: "", ref: "" });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (run((tx) => registerExpense(tx, v, user.id), "Despesa registada.")) close(); }}>
      <div className="grid grid-cols-2 gap-3"><Field label="Valor (MT)"><Num step="0.01" value={v.amount} onChange={set("amount")} /></Field><Field label="Data"><input type="date" className="input" {...bind("date")} /></Field></div>
      <div className="grid grid-cols-2 gap-3"><Field label="Categoria"><Select value={v.category} onChange={set("category")} options={opts(EXPENSE_CATEGORY)} /></Field><Field label="Forma"><Select value={v.method} onChange={set("method")} options={opts(PAYMENT_METHOD).filter(([k]) => k !== "CAUCAO")} /></Field></div>
      <Field label="Descrição *"><input className="input" required {...bind("description")} /></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Fornecedor"><Select value={v.supplierId} onChange={set("supplierId")} placeholder="—" options={db.suppliers.map((s) => [s.id, s.name])} /></Field><Field label="Referência / factura"><input className="input" {...bind("ref")} /></Field></div>
      <button className="btn-primary w-full">Registar despesa</button>
    </form>
  );
}

export function Expenses() {
  const db = useDB(); const can = useCan(); const run = useAction();
  const { from, to, ui } = usePeriod();
  const [cat, setCat] = useState(""); const [q, setQ] = useState("");
  const rows = db.expenses.filter((e) => e.date >= from && e.date <= to && (!cat || e.category === cat) && matches(q, e.number, e.description, e.ref)).sort((a, b) => (a.date === b.date ? b._c - a._c : a.date < b.date ? 1 : -1));
  const { slice, pager } = usePaged(rows);
  const total = rows.filter((e) => !e.void).reduce((a, e) => a + e.amount, 0);
  return (
    <>
      <PageHeader title="Despesas" subtitle="Aquisições e manutenções entram aqui automaticamente" actions={can("finance.manage") && <ModalButton label="Nova despesa" icon={<Plus className="h-4 w-4" />} className="btn-primary" title="Nova despesa">{(c) => <ExpenseForm close={c} />}</ModalButton>} />
      {ui}
      <div className="mb-3 flex flex-wrap gap-2"><SearchBox value={q} onChange={setQ} /><Select className="max-w-[220px]" value={cat} onChange={setCat} placeholder="Todas as categorias" options={opts(EXPENSE_CATEGORY)} /></div>
      <Card pad={false}>
        {!rows.length ? <div className="p-5"><Empty>Sem despesas no período.</Empty></div> : <div className="table-wrap"><table className="tbl">
          <thead><tr><th>N.º</th><th>Data</th><th>Categoria</th><th>Descrição</th><th>Forma</th><th className="num">Valor</th><th></th></tr></thead>
          <tbody>{slice.map((e) => <tr key={e.id} className={e.void ? "opacity-50" : ""}><td className="font-mono text-xs">{e.number}</td><td>{fmtDate(e.date)}</td><td>{EXPENSE_CATEGORY[e.category]}</td><td>{e.description}{e.ref && <div className="text-xs text-stone-500">{e.ref}</div>}</td><td>{PAYMENT_METHOD[e.method]}</td>
            <td className="num">{e.void ? <><s>{mt(e.amount)}</s><div className="text-xs text-rose-700">Anulada: {e.voidReason}</div></> : mt(e.amount)}</td>
            <td>{!e.void && can("finance.void") && <ConfirmButton danger className="btn-ghost btn-sm" label="Anular" title={`Anular ${e.number}`} message="A despesa fica marcada como anulada e registada na auditoria." requireReason="Motivo da anulação" confirmLabel="Anular" onConfirm={(why) => !!run((tx) => voidExpense(tx, e.id, why), "Despesa anulada.")} />}</td></tr>)}</tbody>
          <tfoot><tr><td colSpan={5} className="px-3 py-2.5 text-right font-medium">Total válido</td><td className="num px-3 font-semibold">{mt(total)}</td><td /></tr></tfoot>
        </table></div>}
        {pager}
      </Card>
    </>
  );
}

export function Deposits() {
  const db = useDB();
  const [st, setSt] = useState("EM_POSSE");
  const rows = db.deposits.filter((d) => !st || d.status === st).sort((a, b) => b._c - a._c);
  const held = db.deposits.filter((d) => d.status === "EM_POSSE").reduce((a, d) => a + d.amount, 0);
  return (
    <>
      <PageHeader title="Cauções" subtitle={`Em posse (a devolver ou reter): ${mt(held)}. Liquide-as na ficha da reserva.`} />
      <div className="mb-3"><Select className="max-w-[220px]" value={st} onChange={setSt} placeholder="Todas" options={Object.entries(DEPOSIT_STATUS).map(([k, v]) => [k, v.label])} /></div>
      <Card pad={false}>{!rows.length ? <div className="p-5"><Empty>Sem cauções.</Empty></div> : <div className="table-wrap"><table className="tbl">
        <thead><tr><th>N.º</th><th>Recebida</th><th>Reserva</th><th>Cliente</th><th>Estado</th><th className="num">Valor</th><th className="num">Retido</th><th className="num">Devolvido</th></tr></thead>
        <tbody>{rows.map((d) => { const r = db.reservations.find((x) => x.id === d.reservationId); return <tr key={d.id}><td className="font-mono text-xs">{d.number}</td><td>{fmtDate(d.date)}</td><td><a className="link" href={"#/reservas/" + d.reservationId}>{r?.number}</a></td><td>{r ? cname(db, r.clientId) : "—"}</td><td><StatusBadge map={DEPOSIT_STATUS} value={d.status} /></td><td className="num">{mt(d.amount)}</td><td className="num">{d.status !== "EM_POSSE" ? mt(d.retained) : "—"}</td><td className="num">{d.status !== "EM_POSSE" ? mt(d.returned) : "—"}</td></tr>; })}</tbody>
      </table></div>}</Card>
    </>
  );
}

export function Debts() {
  const db = useDB();
  const rec = receivables(db);
  return (
    <>
      <PageHeader title="Dívidas de clientes" subtitle={`Total a receber: ${mt(rec.receivable)}`} />
      <Card pad={false}>{!rec.debtors.length ? <div className="p-5"><Empty>Nenhum cliente com dívida.</Empty></div> : <div className="table-wrap"><table className="tbl">
        <thead><tr><th>Cliente</th><th>Telefone</th><th>Reserva</th><th>Evento</th><th>Estado</th><th className="num">Devido</th><th className="num">Pago</th><th className="num">Em dívida</th></tr></thead>
        <tbody>{rec.debtors.sort((a, b) => b.b.balance - a.b.balance).map(({ r, b }) => { const c = db.clients.find((x) => x.id === r.clientId); return <tr key={r.id}><td><a className="link" href={"#/clientes/" + r.clientId}>{c?.name}</a></td><td>{c?.phone}</td><td><a className="link" href={"#/reservas/" + r.id}>{r.number}</a></td><td>{r.eventType} · {fmtDate(r.eventDate)}</td><td><StatusBadge map={RESERVATION_STATUS} value={r.status} /></td><td className="num">{mt(b.due)}</td><td className="num">{mt(b.paid)}</td><td className="num font-semibold text-rose-700">{mt(b.balance)}</td></tr>; })}</tbody>
      </table></div>}</Card>
    </>
  );
}

export function Reports() {
  const db = useDB(); const can = useCan(); const toast = useToast();
  const kinds = Object.entries(REPORTS).filter(([, r]) => !r.finance || can("reports.finance"));
  const [kind, setKind] = useState(kinds[0][0]);
  const t = todayISO();
  const [f, setF] = useState<Filters>({ from: t.slice(0, 5) + "01-01", to: t, categoryId: "", clientId: "", status: "" });
  const def = REPORTS[kind];
  const rep = useMemo(() => buildReport(db, kind, f), [db, kind, f]);
  const company = db.settings.name || "Gestão de Eventos";
  return (
    <>
      <PageHeader title="Relatórios" subtitle="Calculados a partir dos dados registados. Exporte em PDF ou Excel." />
      <Card className="mb-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Relatório" className="lg:col-span-2"><Select value={kind} onChange={setKind} options={kinds.map(([k, r]) => [k, r.label])} /></Field>
          {def.filters.includes("periodo") && <><Field label="De"><input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field><Field label="Até"><input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field></>}
          {def.filters.includes("categoria") && <Field label="Categoria"><Select value={f.categoryId} onChange={(v) => setF({ ...f, categoryId: v })} placeholder="Todas" options={db.categories.map((c) => [c.id, c.name])} /></Field>}
          {def.filters.includes("cliente") && <Field label="Cliente"><Select value={f.clientId} onChange={(v) => setF({ ...f, clientId: v })} placeholder="Todos" options={db.clients.map((c) => [c.id, c.name])} /></Field>}
          {def.filters.includes("estado") && <Field label="Estado"><Select value={f.status} onChange={(v) => setF({ ...f, status: v })} placeholder="Todos" options={Object.entries(RESERVATION_STATUS).map(([k, v]) => [k, v.label])} /></Field>}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="btn-primary" onClick={() => { reportPdf(rep, company); toast("PDF gerado.", "good"); }}><FileDown className="h-4 w-4" />Exportar PDF</button>
          <button type="button" className="btn-secondary" onClick={() => { reportXlsx(rep, company); toast("Excel gerado.", "good"); }}><FileSpreadsheet className="h-4 w-4" />Exportar Excel</button>
        </div>
      </Card>
      <Card title={rep.title} actions={<span className="text-xs text-stone-500">{rep.subtitle}</span>} pad={false}>
        {!rep.rows.length ? <div className="p-5"><Empty>Sem dados para estes filtros.</Empty></div> : <div className="table-wrap"><table className="tbl">
          <thead><tr>{rep.columns.map((c) => <th key={c.key} className={c.type ? "num" : ""}>{c.label}</th>)}</tr></thead>
          <tbody>{rep.rows.map((r, i) => <tr key={i}>{rep.columns.map((c) => <td key={c.key} className={c.type ? "num" : ""}>{typeof r[c.key] === "number" ? (c.type === "money" ? mt(r[c.key]) : (r[c.key] as number).toLocaleString("pt-PT")) : r[c.key]}</td>)}</tr>)}</tbody>
          {rep.totals && <tfoot><tr className="bg-gold-100/60 font-semibold">{rep.columns.map((c) => <td key={c.key} className={"px-3 py-2.5 " + (c.type ? "text-right tabular-nums" : "")}>{typeof rep.totals![c.key] === "number" ? (c.type === "money" ? mt(rep.totals![c.key]) : (rep.totals![c.key] as number).toLocaleString("pt-PT")) : rep.totals![c.key] ?? ""}</td>)}</tr></tfoot>}
        </table></div>}
      </Card>
      {!def.filters.length && <div className="mt-3"><Alert tone="sky">Este relatório mostra a situação actual.</Alert></div>}
    </>
  );
}
