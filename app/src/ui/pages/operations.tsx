import { useMemo, useState } from "react";
import clsx from "clsx";
import { Plus, CalendarDays, Package, Wallet, AlertTriangle, Truck, PackageCheck, Users, HandCoins, ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, fmtDate, MONTHS_FULL_PT, mt, num, todayISO, round2 } from "../../lib/format";
import { DECORATION_ELEMENTS, RESERVATION_STATUS } from "../../lib/labels";
import { HOLDING, quantities, lowStock } from "../../lib/stock";
import { logisticsState, contractOf } from "../../lib/contracts";
import { periodSummary, receivables } from "../../lib/finance";
import { alerts, monthlyFinance, topProducts, topServices } from "../../lib/reports";
import { saveDecoPackage, saveDecoService } from "../../lib/ops";
import type { DecoPackage, DecoService, Reservation } from "../../lib/types";
import { can as canFn } from "../../lib/auth";
import { Badge, Card, Empty, Field, PageHeader, Stat, StatusBadge } from "../ui";
import { FinanceChart, HBarChart } from "../charts";
import { ModalButton, Num, Select, SearchBox, matches, useAction, useCan, useDB, useForm, useRoute, useUser } from "../kit";
import { DeliveryForm, ReturnForm } from "./reservations";

const cname = (db: ReturnType<typeof useDB>, id: string) => db.clients.find((c) => c.id === id)?.name || "—";

export function Dashboard() {
  const db = useDB(); const can = useCan();
  const t = todayISO();
  const month = { from: t.slice(0, 8) + "01", to: t };
  const s = useMemo(() => periodSummary(db, month.from, month.to), [db, month.from, month.to]);
  const rec = useMemo(() => receivables(db), [db]);
  const q = quantities(db);
  const totalUnits = [...q.values()].reduce((a, x) => a + x.total, 0);
  const rented = [...q.values()].reduce((a, x) => a + x.rented, 0);
  const avail = [...q.values()].reduce((a, x) => a + Math.max(0, x.available), 0);
  const damaged = [...q.values()].reduce((a, x) => a + x.damaged + x.maint, 0);
  const week = addDays(new Date(t + "T00:00:00Z"), 7).toISOString().slice(0, 10);
  const upcoming = db.reservations.filter((r) => HOLDING.includes(r.status) && r.eventDate >= t && r.eventDate <= week).sort((a, b) => (a.eventDate < b.eventDate ? -1 : 1));
  const pending = db.reservations.filter((r) => r.status === "PENDENTE" || r.status === "EM_ANALISE").length;
  const overdue = db.reservations.filter((r) => r.status === "EM_EXECUCAO" && r.returnDate < t);
  const fin = can("finance.view");
  const isEmpty = !db.products.length && !db.reservations.length;
  return (
    <>
      <PageHeader title="Painel" subtitle={`Hoje, ${fmtDate(t)}`} actions={can("reservations.manage") && <a className="btn-primary" href="#/reservas/nova"><Plus className="h-4 w-4" />Nova reserva</a>} />
      {isEmpty && <Card className="mb-5"><div className="space-y-2 text-sm text-stone-700"><p className="font-medium text-brand-900">Bem-vindo! Para começar:</p><ol className="list-decimal space-y-1 pl-5"><li>Preencha os dados da empresa em <a className="link" href="#/configuracoes">Configurações</a>.</li><li>Registe os materiais em <a className="link" href="#/stock/novo">Materiais e stock</a>.</li><li>Registe clientes e crie a primeira reserva.</li><li>Ligue a sincronização em <a className="link" href="#/dados">Sincronizar e cópias</a> para usar no telemóvel e no portátil.</li></ol><p className="text-xs text-stone-500">Para experimentar primeiro, pode carregar dados de demonstração em Sincronizar e cópias.</p></div></Card>}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Unidades em stock" value={num(totalUnits)} hint={`${num(avail)} disponíveis · ${num(rented)} alugadas`} icon={<Package className="h-5 w-5" />} href="#/stock" />
        <Stat label="Danificadas / manutenção" value={num(damaged)} hint={`${lowStock(db).length} material(is) abaixo do mínimo`} icon={<AlertTriangle className="h-5 w-5" />} tone="rose" href="#/stock" />
        <Stat label="Eventos nos próximos 7 dias" value={num(upcoming.length)} hint={`${pending} reserva(s) por confirmar`} icon={<CalendarDays className="h-5 w-5" />} tone="sky" href="#/calendario" />
        <Stat label="Clientes" value={num(db.clients.length)} hint={`${db.reservations.filter((r) => r.status !== "CANCELADA").length} reservas no total`} icon={<Users className="h-5 w-5" />} tone="stone" href="#/clientes" />
        {fin && <>
          <Stat label="Receitas do mês" value={mt(s.revenue)} icon={<Wallet className="h-5 w-5" />} tone="emerald" href="#/financas" />
          <Stat label="Despesas do mês" value={mt(s.expenses)} icon={<Wallet className="h-5 w-5" />} tone="rose" href="#/despesas" />
          <Stat label="Lucro do mês" value={mt(s.profit)} icon={<Wallet className="h-5 w-5" />} tone={s.profit >= 0 ? "emerald" : "rose"} href="#/financas" />
          <Stat label="A receber de clientes" value={mt(rec.receivable)} hint={`Cauções em posse ${mt(rec.depositsHeld)}`} icon={<HandCoins className="h-5 w-5" />} tone="gold" href="#/dividas" />
        </>}
      </div>
      {overdue.length > 0 && <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"><b>Devoluções em atraso:</b> {overdue.map((r) => <a key={r.id} className="link ml-2" href={"#/reservas/" + r.id}>{r.number} ({cname(db, r.clientId)})</a>)}</div>}
      <div className="grid gap-5 lg:grid-cols-2">
        {fin && <Card title="Receitas, despesas e lucro (12 meses)" className="lg:col-span-2"><FinanceChart data={monthlyFinance(db).map((m) => ({ mes: m.label, receitas: m.receitas, despesas: m.despesas, lucro: m.lucro }))} /></Card>}
        <Card title="Próximos eventos" pad={false}>
          {!upcoming.length ? <div className="p-5"><Empty>Sem eventos confirmados nos próximos 7 dias.</Empty></div> : <ul className="divide-y divide-stone-100">{upcoming.map((r) => <li key={r.id} className="flex items-center justify-between gap-2 px-5 py-3 text-sm"><span><a className="link" href={"#/reservas/" + r.id}>{r.number}</a> · {r.eventType}<div className="text-xs text-stone-500">{cname(db, r.clientId)} · {r.venue}</div></span><span className="text-right"><b>{fmtDate(r.eventDate)}</b><div><StatusBadge map={RESERVATION_STATUS} value={r.status} /></div></span></li>)}</ul>}
        </Card>
        <Card title="Materiais mais alugados"><HBarChart data={topProducts(db, 8).map((x) => ({ nome: x.name, valor: x.qty }))} unit=" un." /></Card>
        <Card title="Serviços mais vendidos"><HBarChart data={topServices(db, 8).map((x) => ({ nome: x.name, valor: x.value }))} money /></Card>
        <Card title="Alertas" pad={false}><AlertList limit={8} /></Card>
      </div>
    </>
  );
}

export function AlertList({ limit }: { limit?: number }) {
  const db = useDB(); const { user } = useUser();
  const key = "eventos.lidas." + user.id;
  const [seen, setSeen] = useState<string[]>(() => JSON.parse(localStorage.getItem(key) || "[]"));
  const list = alerts(db).filter((a) => canFn(db, user, a.perm));
  const shown = limit ? list.slice(0, limit) : list;
  const mark = (keys: string[]) => { const n = [...new Set([...seen, ...keys])].slice(-500); localStorage.setItem(key, JSON.stringify(n)); setSeen(n); };
  if (!list.length) return <div className="p-5"><Empty>Sem alertas.</Empty></div>;
  return (
    <>
      {!limit && <div className="flex justify-end border-b border-stone-100 px-5 py-2"><button type="button" className="btn-ghost btn-sm" onClick={() => mark(list.map((a) => a.key))}>Marcar todas como lidas</button></div>}
      <ul className="divide-y divide-stone-100">{shown.map((a) => (
        <li key={a.key} className={clsx("flex items-start gap-3 px-5 py-3 text-sm", seen.includes(a.key) && "opacity-60")}>
          <span className={clsx("mt-1.5 h-2 w-2 shrink-0 rounded-full", a.tone === "bad" ? "bg-rose-600" : a.tone === "warn" ? "bg-amber-500" : "bg-sky-500")} aria-hidden />
          <a href={a.link} onClick={() => mark([a.key])} className="flex-1"><div className="font-medium text-stone-800">{a.title}</div><div className="text-xs text-stone-500">{a.message}</div></a>
          <span className="sr-only">{a.tone === "bad" ? "Urgente" : a.tone === "warn" ? "Atenção" : "Informação"}</span>
        </li>))}</ul>
    </>
  );
}

export function Notifications() {
  return <><PageHeader title="Notificações" subtitle="Alertas calculados a partir dos dados: reservas, entregas, devoluções, stock, inspecções e pagamentos" /><Card pad={false}><AlertList /></Card></>;
}

export function Tasks() {
  const db = useDB(); const can = useCan();
  const t = todayISO();
  const horizon = addDays(new Date(t + "T00:00:00Z"), 7).toISOString().slice(0, 10);
  const deliveries = db.reservations.filter((r) => ["CONFIRMADA", "EM_PREPARACAO", "EM_EXECUCAO"].includes(r.status) && r.deliveryDate <= horizon && logisticsState(db, r.id).some((s) => s.pending > 0)).sort((a, b) => (a.deliveryDate < b.deliveryDate ? -1 : 1));
  const returns = db.reservations.filter((r) => r.status === "EM_EXECUCAO" && r.returnDate <= horizon).sort((a, b) => (a.returnDate < b.returnDate ? -1 : 1));
  const services = db.reservations.filter((r) => HOLDING.includes(r.status) && r.eventDate >= t && r.eventDate <= horizon && r.services.some((s) => ["PLANEADO", "EM_EXECUCAO"].includes(s.status)));
  const row = (r: Reservation, date: string, kind: "e" | "d") => (
    <li key={r.id + kind} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
      <span><a className="link" href={"#/reservas/" + r.id}>{r.number}</a> · {cname(db, r.clientId)}<div className="text-xs text-stone-500">{r.venue}{!contractOf(db, r.id) && kind === "e" ? " · falta gerar o contrato" : ""}</div></span>
      <span className="flex items-center gap-2"><Badge tone={date < t ? "rose" : date === t ? "amber" : "sky"}>{date < t ? "Atrasado " : ""}{fmtDate(date)}</Badge>
        {can("logistics.operate") && kind === "e" && contractOf(db, r.id) && <ModalButton label="Entregar" className="btn-primary btn-sm" title={`Entrega · ${r.number}`} wide>{(c) => <DeliveryForm r={r} close={c} />}</ModalButton>}
        {can("logistics.operate") && kind === "d" && <ModalButton label="Receber" className="btn-primary btn-sm" title={`Devolução · ${r.number}`} wide>{(c) => <ReturnForm r={r} close={c} />}</ModalButton>}</span>
    </li>
  );
  return (
    <>
      <PageHeader title="As minhas tarefas" subtitle="Entregas, recolhas e serviços dos próximos 7 dias" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={<span className="flex items-center gap-2"><Truck className="h-5 w-5" />Entregas</span>} pad={false}>{deliveries.length ? <ul className="divide-y divide-stone-100">{deliveries.map((r) => row(r, r.deliveryDate, "e"))}</ul> : <div className="p-5"><Empty>Sem entregas.</Empty></div>}</Card>
        <Card title={<span className="flex items-center gap-2"><PackageCheck className="h-5 w-5" />Recolhas / devoluções</span>} pad={false}>{returns.length ? <ul className="divide-y divide-stone-100">{returns.map((r) => row(r, r.returnDate, "d"))}</ul> : <div className="p-5"><Empty>Sem recolhas.</Empty></div>}</Card>
        <Card title="Serviços a executar" className="lg:col-span-2" pad={false}>{services.length ? <ul className="divide-y divide-stone-100">{services.map((r) => <li key={r.id} className="px-5 py-3 text-sm"><a className="link" href={"#/reservas/" + r.id}>{r.number}</a> · {fmtDate(r.eventDate)} · {r.venue}<div className="text-xs text-stone-500">{r.services.filter((s) => s.status !== "CANCELADO").map((s) => s.description).join(", ")}</div></li>)}</ul> : <div className="p-5"><Empty>Sem serviços.</Empty></div>}</Card>
      </div>
    </>
  );
}

export function Logistics() {
  const db = useDB();
  const t = todayISO();
  const toDeliver = db.reservations.filter((r) => ["CONFIRMADA", "EM_PREPARACAO", "EM_EXECUCAO"].includes(r.status) && logisticsState(db, r.id).some((s) => s.pending > 0)).sort((a, b) => (a.deliveryDate < b.deliveryDate ? -1 : 1));
  const withClient = db.reservations.filter((r) => r.status === "EM_EXECUCAO" && logisticsState(db, r.id).some((s) => s.withClient > 0)).sort((a, b) => (a.returnDate < b.returnDate ? -1 : 1));
  const recent = [...db.deliveries.map((d) => ({ ...d, k: "Entrega" as const })), ...db.returns.map((d) => ({ ...d, k: "Devolução" as const }))].sort((a, b) => b._c - a._c).slice(0, 15);
  return (
    <>
      <PageHeader title="Entregas e devoluções" subtitle="Controlo do que sai e do que volta ao armazém" />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Por entregar" pad={false}>{!toDeliver.length ? <div className="p-5"><Empty>Nada por entregar.</Empty></div> : <ul className="divide-y divide-stone-100">{toDeliver.map((r) => { const c = contractOf(db, r.id); const pend = logisticsState(db, r.id).reduce((a, s) => a + Math.max(0, s.pending), 0); return (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm"><span><a className="link" href={"#/reservas/" + r.id}>{r.number}</a> · {cname(db, r.clientId)}<div className="text-xs text-stone-500">{pend} unidade(s) · {fmtDate(r.deliveryDate)} · {r.venue}</div></span>
            {c ? <ModalButton label="Entregar" className="btn-primary btn-sm" title={`Entrega · ${r.number}`} wide>{(cl) => <DeliveryForm r={r} close={cl} />}</ModalButton> : <a className="btn-secondary btn-sm" href={"#/reservas/" + r.id}>Gerar contrato</a>}</li>); })}</ul>}</Card>
        <Card title="Com clientes" pad={false}>{!withClient.length ? <div className="p-5"><Empty>Nenhum material com clientes.</Empty></div> : <ul className="divide-y divide-stone-100">{withClient.map((r) => { const n = logisticsState(db, r.id).reduce((a, s) => a + s.withClient, 0); return (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm"><span><a className="link" href={"#/reservas/" + r.id}>{r.number}</a> · {cname(db, r.clientId)}<div className="text-xs text-stone-500">{n} unidade(s) · devolução {fmtDate(r.returnDate)} {r.returnDate < t && <Badge tone="rose">Em atraso</Badge>}</div></span>
            <ModalButton label="Receber" className="btn-primary btn-sm" title={`Devolução · ${r.number}`} wide>{(cl) => <ReturnForm r={r} close={cl} />}</ModalButton></li>); })}</ul>}</Card>
        <Card title="Últimos registos" className="lg:col-span-2" pad={false}>{!recent.length ? <div className="p-5"><Empty>Sem registos.</Empty></div> : <div className="table-wrap"><table className="tbl"><thead><tr><th>N.º</th><th>Tipo</th><th>Data</th><th>Reserva</th><th></th></tr></thead>
          <tbody>{recent.map((x) => { const r = db.reservations.find((y) => y.id === x.reservationId); return <tr key={x.id}><td className="font-mono text-xs">{x.number}</td><td>{x.k}</td><td>{fmtDate(x.date)}</td><td><a className="link" href={"#/reservas/" + x.reservationId}>{r?.number}</a></td><td><a className="link text-xs" href={`#/imprimir/${x.k === "Entrega" ? "entrega" : "devolucao"}/${x.id}`}>Comprovativo</a></td></tr>; })}</tbody></table></div>}</Card>
      </div>
    </>
  );
}

export function Calendar() {
  const db = useDB();
  const t = todayISO();
  const [view, setView] = useState<"mes" | "semana" | "dia">("mes");
  const [cursor, setCursor] = useState(t);
  const d0 = new Date(cursor + "T00:00:00Z");
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  let days: string[] = [];
  if (view === "mes") {
    const first = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), 1));
    const start = addDays(first, -((first.getUTCDay() + 6) % 7));
    days = Array.from({ length: 42 }, (_, i) => iso(addDays(start, i)));
  } else if (view === "semana") {
    const start = addDays(d0, -((d0.getUTCDay() + 6) % 7));
    days = Array.from({ length: 7 }, (_, i) => iso(addDays(start, i)));
  } else days = [cursor];
  const step = (n: number) => {
    if (view === "mes") setCursor(iso(new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + n, 1))));
    else setCursor(iso(addDays(d0, n * (view === "semana" ? 7 : 1))));
  };
  const active = db.reservations.filter((r) => r.status !== "CANCELADA");
  const on = (d: string) => active.filter((r) => r.eventDate === d || (r.deliveryDate <= d && r.returnDate >= d));
  const title = view === "mes" ? `${MONTHS_FULL_PT[d0.getUTCMonth()]} ${d0.getUTCFullYear()}` : view === "semana" ? `Semana de ${fmtDate(days[0])} a ${fmtDate(days[6])}` : fmtDate(cursor);
  const TONE: Record<string, string> = { PENDENTE: "bg-amber-100 text-amber-900", EM_ANALISE: "bg-sky-100 text-sky-900", CONFIRMADA: "bg-emerald-100 text-emerald-900", EM_PREPARACAO: "bg-violet-100 text-violet-900", EM_EXECUCAO: "bg-brand-100 text-brand-900", CONCLUIDA: "bg-stone-100 text-stone-600" };
  return (
    <>
      <PageHeader title="Calendário de eventos" actions={<div className="flex gap-1">{(["dia", "semana", "mes"] as const).map((v) => <button key={v} type="button" className={view === v ? "btn-primary btn-sm" : "btn-secondary btn-sm"} onClick={() => setView(v)}>{v === "mes" ? "Mês" : v === "semana" ? "Semana" : "Dia"}</button>)}</div>} />
      <Card>
        <div className="mb-4 flex items-center justify-between">
          <button type="button" className="btn-secondary btn-sm" onClick={() => step(-1)} aria-label="Anterior"><ChevronLeft className="h-4 w-4" /></button>
          <div className="text-center"><div className="font-serif text-lg font-semibold text-brand-950">{title}</div><button type="button" className="link text-xs" onClick={() => setCursor(t)}>Hoje</button></div>
          <button type="button" className="btn-secondary btn-sm" onClick={() => step(1)} aria-label="Seguinte"><ChevronRight className="h-4 w-4" /></button>
        </div>
        {view === "dia" ? (
          <ul className="space-y-2">{on(cursor).length ? on(cursor).map((r) => <li key={r.id} className={clsx("rounded-xl p-3 text-sm", TONE[r.status])}><a href={"#/reservas/" + r.id} className="font-medium">{r.number} · {r.eventType}</a><div className="text-xs">{cname(db, r.clientId)} · {r.venue} · {r.eventDate === cursor ? `evento ${r.startTime || ""}` : `materiais fora (${fmtDate(r.deliveryDate)} – ${fmtDate(r.returnDate)})`}</div></li>) : <Empty>Sem eventos neste dia.</Empty>}</ul>
        ) : (
          <div className="overflow-x-auto"><div className={clsx("grid min-w-[640px] grid-cols-7 gap-px overflow-hidden rounded-xl bg-stone-200 text-xs")}>
            {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((d) => <div key={d} className="bg-stone-50 px-2 py-1.5 text-center font-semibold text-stone-500">{d}</div>)}
            {days.map((d) => { const evs = active.filter((r) => r.eventDate === d); const out = on(d).length - evs.length; const other = view === "mes" && d.slice(5, 7) !== cursor.slice(5, 7); return (
              <button type="button" key={d} onClick={() => { setCursor(d); setView("dia"); }} className={clsx("min-h-[88px] bg-white p-1.5 text-left align-top hover:bg-brand-50/40", other && "bg-stone-50 text-stone-400", view === "semana" && "min-h-[160px]")}>
                <div className={clsx("mb-1 font-semibold", d === t && "inline-block rounded-full bg-brand-700 px-1.5 text-white")}>{+d.slice(8)}</div>
                {evs.slice(0, view === "semana" ? 8 : 3).map((r) => <div key={r.id} className={clsx("mb-0.5 truncate rounded px-1 py-0.5", TONE[r.status])}>{r.eventType} · {cname(db, r.clientId)}</div>)}
                {evs.length > 3 && view === "mes" && <div className="text-stone-500">+{evs.length - 3}</div>}
                {out > 0 && <div className="text-[10px] text-stone-400">{out} com materiais fora</div>}
              </button>); })}
          </div></div>
        )}
        <div className="mt-3 flex flex-wrap gap-2 text-xs">{Object.entries(TONE).map(([k, c]) => <span key={k} className={clsx("rounded px-2 py-0.5", c)}>{RESERVATION_STATUS[k].label}</span>)}</div>
      </Card>
    </>
  );
}

// ------------------------------------------------------------------ ornamentação
function MaterialsEditor({ value, onChange }: { value: { productId: string; qty: number }[]; onChange: (v: { productId: string; qty: number }[]) => void }) {
  const db = useDB();
  return (
    <div className="space-y-2">
      {value.map((m, i) => <div key={i} className="flex gap-2"><Select value={m.productId} onChange={(x) => onChange(value.map((y, j) => (j === i ? { ...y, productId: x } : y)))} placeholder="Material…" options={db.products.map((p) => [p.id, `${p.code} · ${p.name}`])} />
        <div className="w-24"><Num value={m.qty} onChange={(x) => onChange(value.map((y, j) => (j === i ? { ...y, qty: Math.round(x) } : y)))} /></div>
        <button type="button" className="btn-ghost btn-sm" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Remover">×</button></div>)}
      <button type="button" className="btn-secondary btn-sm" onClick={() => onChange([...value, { productId: "", qty: 1 }])}><Plus className="h-4 w-4" />Material</button>
    </div>
  );
}
function DecoServiceForm({ s, close }: { s: DecoService | null; close: () => void }) {
  const run = useAction();
  const { v, set, bind } = useForm({ name: s?.name || "", description: s?.description || "", elements: s?.elements || [], price: s?.price || 0, durationHours: s?.durationHours || 0, staff: s?.staff || 0, materials: s?.materials || [], active: s?.active ?? true });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (run((tx) => saveDecoService(tx, s?.id || null, { ...v, code: "", materials: v.materials.filter((m) => m.productId) }), "Serviço guardado.")) close(); }}>
      <Field label="Nome *"><input className="input" required {...bind("name")} /></Field>
      <Field label="Descrição"><textarea className="input" rows={2} {...bind("description")} /></Field>
      <div><span className="label">Elementos decorativos</span><div className="flex flex-wrap gap-1.5">{DECORATION_ELEMENTS.map((el) => { const on = v.elements.includes(el); return <button type="button" key={el} onClick={() => set("elements")(on ? v.elements.filter((x) => x !== el) : [...v.elements, el])} className={clsx("rounded-full border px-2.5 py-1 text-xs", on ? "border-brand-600 bg-brand-50 text-brand-800" : "border-stone-300 text-stone-600")}>{el}</button>; })}</div></div>
      <div className="grid grid-cols-3 gap-3"><Field label="Preço (MT)"><Num step="0.01" value={v.price} onChange={set("price")} /></Field><Field label="Duração (h)"><Num value={v.durationHours} onChange={set("durationHours")} /></Field><Field label="Pessoas"><Num value={v.staff} onChange={set("staff")} /></Field></div>
      <div><span className="label">Materiais do armazém usados</span><MaterialsEditor value={v.materials} onChange={set("materials")} /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.active} onChange={(e) => set("active")(e.target.checked)} />Activo</label>
      <button className="btn-primary w-full">Guardar</button>
    </form>
  );
}
function DecoPackageForm({ p, close }: { p: DecoPackage | null; close: () => void }) {
  const db = useDB(); const run = useAction();
  const { v, set, bind } = useForm({ name: p?.name || "", description: p?.description || "", serviceIds: p?.serviceIds || [], price: p?.price || 0, materials: p?.materials || [], active: p?.active ?? true });
  const sum = round2(v.serviceIds.reduce((a, id) => a + (db.decoServices.find((s) => s.id === id)?.price || 0), 0));
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (run((tx) => saveDecoPackage(tx, p?.id || null, { ...v, code: "", materials: v.materials.filter((m) => m.productId) }), "Pacote guardado.")) close(); }}>
      <Field label="Nome *"><input className="input" required {...bind("name")} /></Field>
      <Field label="Descrição"><textarea className="input" rows={2} {...bind("description")} /></Field>
      <div><span className="label">Serviços incluídos</span><div className="space-y-1">{db.decoServices.map((s) => <label key={s.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.serviceIds.includes(s.id)} onChange={(e) => set("serviceIds")(e.target.checked ? [...v.serviceIds, s.id] : v.serviceIds.filter((x) => x !== s.id))} />{s.name} <span className="text-stone-400">{mt(s.price)}</span></label>)}{!db.decoServices.length && <p className="text-xs text-stone-500">Crie primeiro serviços.</p>}</div></div>
      <Field label="Preço do pacote (MT)" hint={`Soma dos serviços: ${mt(sum)}`}><Num step="0.01" value={v.price} onChange={set("price")} /></Field>
      <div><span className="label">Materiais adicionais</span><MaterialsEditor value={v.materials} onChange={set("materials")} /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.active} onChange={(e) => set("active")(e.target.checked)} />Activo</label>
      <button className="btn-primary w-full">Guardar</button>
    </form>
  );
}
export function Decoration() {
  const db = useDB(); const can = useCan();
  const used = (id: string, k: "decoServiceId" | "packageId") => db.reservations.filter((r) => r.status !== "CANCELADA" && r.services.some((s) => s[k] === id)).length;
  return (
    <>
      <PageHeader title="Ornamentação" subtitle="Serviços de decoração e pacotes, com os materiais que usam" actions={can("decoration.manage") && <>
        <ModalButton label="Novo serviço" icon={<Plus className="h-4 w-4" />} className="btn-primary" title="Novo serviço de decoração" wide>{(c) => <DecoServiceForm s={null} close={c} />}</ModalButton>
        <ModalButton label="Novo pacote" icon={<Plus className="h-4 w-4" />} title="Novo pacote" wide>{(c) => <DecoPackageForm p={null} close={c} />}</ModalButton></>} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Serviços" pad={false}>{!db.decoServices.length ? <div className="p-5"><Empty>Sem serviços.</Empty></div> : <ul className="divide-y divide-stone-100">{db.decoServices.map((s) => <li key={s.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
          <span><b>{s.name}</b> <span className="text-xs text-stone-400">{s.code}</span>{!s.active && <> <Badge>Inactivo</Badge></>}<div className="text-xs text-stone-500">{s.elements.join(", ") || s.description}</div><div className="text-xs text-stone-500">{s.materials.length} material(is) · {s.durationHours || "?"} h · {s.staff || "?"} pessoa(s) · usado em {used(s.id, "decoServiceId")} reserva(s)</div></span>
          <span className="text-right"><b className="tabular-nums">{mt(s.price)}</b>{can("decoration.manage") && <div><ModalButton label="Editar" className="btn-ghost btn-sm" title="Editar serviço" wide>{(c) => <DecoServiceForm s={s} close={c} />}</ModalButton></div>}</span></li>)}</ul>}</Card>
        <Card title="Pacotes" pad={false}>{!db.decoPackages.length ? <div className="p-5"><Empty>Sem pacotes.</Empty></div> : <ul className="divide-y divide-stone-100">{db.decoPackages.map((p) => <li key={p.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
          <span><b>{p.name}</b> <span className="text-xs text-stone-400">{p.code}</span><div className="text-xs text-stone-500">{p.serviceIds.map((id) => db.decoServices.find((s) => s.id === id)?.name).filter(Boolean).join(" + ")}</div><div className="text-xs text-stone-500">usado em {used(p.id, "packageId")} reserva(s)</div></span>
          <span className="text-right"><b className="tabular-nums">{mt(p.price)}</b>{can("decoration.manage") && <div><ModalButton label="Editar" className="btn-ghost btn-sm" title="Editar pacote" wide>{(c) => <DecoPackageForm p={p} close={c} />}</ModalButton></div>}</span></li>)}</ul>}</Card>
      </div>
    </>
  );
}

export function SearchPage() {
  const db = useDB(); const can = useCan(); const { query } = useRoute();
  const [q, setQ] = useState(query.get("q") || "");
  const prods = can("stock.view") ? db.products.filter((p) => matches(q, p.name, p.code, p.color)) : [];
  const clients = can("clients.view") ? db.clients.filter((c) => matches(q, c.name, c.code, c.phone, c.nuit)) : [];
  const res = can("reservations.view") ? db.reservations.filter((r) => matches(q, r.number, r.venue, r.eventName, db.contracts.find((c) => c.reservationId === r.id)?.number)) : [];
  return (
    <>
      <PageHeader title="Pesquisa" />
      <div className="mb-4"><SearchBox value={q} onChange={setQ} /></div>
      {!q.trim() ? <Empty>Escreva o que procura.</Empty> : <div className="grid gap-5 lg:grid-cols-3">
        <Card title={`Materiais (${prods.length})`}><ul className="space-y-1 text-sm">{prods.slice(0, 30).map((p) => <li key={p.id}><a className="link" href={"#/stock/" + p.id}>{p.name}</a> <span className="text-xs text-stone-400">{p.code}</span></li>)}</ul></Card>
        <Card title={`Clientes (${clients.length})`}><ul className="space-y-1 text-sm">{clients.slice(0, 30).map((c) => <li key={c.id}><a className="link" href={"#/clientes/" + c.id}>{c.name}</a> <span className="text-xs text-stone-400">{c.phone}</span></li>)}</ul></Card>
        <Card title={`Reservas (${res.length})`}><ul className="space-y-1 text-sm">{res.slice(0, 30).map((r) => <li key={r.id}><a className="link" href={"#/reservas/" + r.id}>{r.number}</a> <span className="text-xs text-stone-400">{fmtDate(r.eventDate)} · {cname(db, r.clientId)}</span></li>)}</ul></Card>
      </div>}
    </>
  );
}
