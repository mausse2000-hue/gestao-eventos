import { useState } from "react";
import clsx from "clsx";
import { Plus, Trash2, Truck, PackageCheck, CalendarDays, ChevronRight, Users as UsersIcon, Settings as Cog, Wrench, BarChart3, History, DatabaseBackup, Sparkles, KeyRound } from "lucide-react";
import {
  addDays, addExpense, debtors, deleteClient, fmtDate, month, mt, remove, saveClient, saveUser, todayISO, totals, useDB, userFields, setDB, normalize, getDB, emptyDB,
  merge, round2, type Client, type User,
} from "./data";
import { BookingRow, cname } from "./bookings";
import { Card, Confirm, csv, download, Empty, Field, go, matches, Num, Page, Pop, Stat, useOwner, useRun, useToast, useUser } from "./kit";
import { connectSync, disconnectSync, flush, runSync, sync, syncCfg, syncOn } from "./store";

// ------------------------------------------------------------------ início
export function Home() {
  const d = useDB(); const owner = useOwner();
  const t = todayISO(), tm = addDays(t, 1);
  const deliver = d.bookings.filter((b) => b.status === "CONFIRMADA" && b.deliver <= tm).sort((a, b) => (a.deliver < b.deliver ? -1 : 1));
  const collect = d.bookings.filter((b) => b.status === "ENTREGUE" && b.ret <= tm).sort((a, b) => (a.ret < b.ret ? -1 : 1));
  const next = d.bookings.filter((b) => ["ORCAMENTO", "CONFIRMADA"].includes(b.status) && b.eventDate >= t && b.eventDate <= addDays(t, 14)).sort((a, b) => (a.eventDate < b.eventDate ? -1 : 1));
  const owe = round2(debtors(d).reduce((a, x) => a + x.t.owe, 0));
  const m = month(d, t.slice(0, 7));
  const broken = d.items.reduce((a, i) => a + (i.broken || 0), 0);
  const when = (x: string) => (x < t ? "atrasado " + fmtDate(x) : x === t ? "hoje" : "amanhã");
  return (
    <Page title={d.settings.name || "Início"}>
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <a href="#/reservas/nova" className="card flex flex-col items-center gap-1 bg-brand-700 p-4 text-center text-white hover:bg-brand-800"><Plus className="h-6 w-6" /><span className="font-medium">Nova reserva</span></a>
        <a href="#/material" className="card flex flex-col items-center gap-1 p-4 text-center hover:border-brand-300"><Sparkles className="h-6 w-6 text-brand-700" /><span className="font-medium">Material</span></a>
        {owner ? <Stat label="A receber" value={mt(owe)} tone={owe ? "rose" : "stone"} href="#/dinheiro" /> : <Stat label="Eventos (14 dias)" value={next.length} />}
        {owner ? <Stat label="Lucro deste mês" value={mt(m.profit)} tone={m.profit >= 0 ? "emerald" : "rose"} href="#/dinheiro" /> : <Stat label="Material avariado" value={broken} tone={broken ? "amber" : "stone"} href="#/material" />}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={<span className="flex items-center gap-2"><Truck className="h-4 w-4 text-sky-700" />Entregar (hoje e amanhã)</span>}>
          {!deliver.length ? <p className="text-sm text-stone-500">Nada para entregar.</p> : <div className="space-y-2">{deliver.map((b) => <BookingRow key={b.id} b={b} note={"entregar " + when(b.deliver)} />)}</div>}
        </Card>
        <Card title={<span className="flex items-center gap-2"><PackageCheck className="h-4 w-4 text-amber-700" />Recolher (hoje, amanhã e atrasados)</span>}>
          {!collect.length ? <p className="text-sm text-stone-500">Nada para recolher.</p> : <div className="space-y-2">{collect.map((b) => <BookingRow key={b.id} b={b} note={"recolher " + when(b.ret)} />)}</div>}
        </Card>
        <Card title={<span className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-brand-700" />Próximos eventos (14 dias)</span>} className="lg:col-span-2">
          {!next.length ? <p className="text-sm text-stone-500">Sem eventos marcados.</p> : <div className="grid gap-2 lg:grid-cols-2">{next.map((b) => <BookingRow key={b.id} b={b} />)}</div>}
        </Card>
      </div>
    </Page>
  );
}

// ------------------------------------------------------------------ clientes
export function Clients() {
  const d = useDB(); const [q, setQ] = useState("");
  const rows = d.clients.filter((c) => matches(q, c.name, c.phone, c.nuit)).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Page title="Clientes" actions={<Pop className="btn-primary" icon={<Plus className="h-4 w-4" />} label="Novo cliente" title="Novo cliente">{(close) => <ClientForm close={close} />}</Pop>}>
      <input type="search" className="input mb-4" placeholder="Procurar por nome, telefone ou NUIT…" value={q} onChange={(e) => setQ(e.target.value)} />
      {!rows.length ? <Empty>{d.clients.length ? "Nenhum cliente encontrado." : "Ainda não há clientes. Também pode criá-los ao fazer uma reserva."}</Empty> :
        <Card><ul className="divide-y divide-stone-100">{rows.map((c) => { const bs = d.bookings.filter((b) => b.clientId === c.id && b.status !== "CANCELADA"); const owe = round2(bs.filter((b) => b.status !== "ORCAMENTO").reduce((a, b) => a + Math.max(0, totals(d, b).owe), 0)); return (
          <li key={c.id}><a href={"#/clientes/" + c.id} className="flex items-center gap-3 py-2.5 hover:bg-brand-50/40">
            <div className="min-w-0 flex-1"><div className="font-medium">{c.name}</div><div className="text-xs text-stone-500">{c.phone || "sem telefone"} · {bs.length} reserva(s)</div></div>
            {owe > 0 && <span className="text-sm font-medium text-rose-700">deve {mt(owe)}</span>}<ChevronRight className="h-4 w-4 text-stone-400" /></a></li>); })}</ul></Card>}
    </Page>
  );
}
export function ClientView({ id }: { id: string }) {
  const d = useDB(); const run = useRun();
  const c = d.clients.find((x) => x.id === id);
  if (!c) return <Page title="Cliente" back="/clientes"><Empty>Cliente não encontrado.</Empty></Page>;
  const bs = d.bookings.filter((b) => b.clientId === id).sort((a, b) => (a.eventDate < b.eventDate ? 1 : -1));
  const valid = bs.filter((b) => b.status !== "CANCELADA" && b.status !== "ORCAMENTO");
  const total = round2(valid.reduce((a, b) => a + totals(d, b).total, 0)), owe = round2(valid.reduce((a, b) => a + Math.max(0, totals(d, b).owe), 0));
  return (
    <Page title={c.name} back="/clientes" actions={<>
      <Pop className="btn-secondary" label="Editar" title="Editar cliente">{(close) => <ClientForm c={c} close={close} />}</Pop>
      <a className="btn-primary" href={"#/reservas/nova?cliente=" + c.id}><Plus className="h-4 w-4" />Nova reserva</a></>}>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Telefone" value={c.phone ? <a className="link text-base" href={"tel:" + c.phone}>{c.phone}</a> : "—"} />
        <Stat label="NUIT" value={c.nuit || "—"} />
        <Stat label="Total alugado" value={mt(total)} />
        <Stat label="Em dívida" value={mt(owe)} tone={owe ? "rose" : "stone"} />
      </div>
      {c.address && <p className="mb-4 text-sm text-stone-600">Morada: {c.address}</p>}
      <h2 className="mb-2 font-semibold">Reservas</h2>
      {!bs.length ? <Empty>Sem reservas.</Empty> : <div className="space-y-2">{bs.map((b) => <BookingRow key={b.id} b={b} />)}</div>}
      {!bs.length && <div className="mt-6"><Confirm className="btn-ghost btn-sm text-rose-700" label={<><Trash2 className="h-3.5 w-3.5" />Apagar cliente</>} title="Apagar cliente" message={`Apagar ${c.name}?`} yes="Apagar" onYes={() => { if (run((x) => deleteClient(x, id), "Cliente apagado.", `Cliente apagado: ${c.name}`) !== undefined) go("/clientes"); }} /></div>}
    </Page>
  );
}
function ClientForm({ c, close }: { c?: Client; close: () => void }) {
  const run = useRun();
  const [f, setF] = useState<Partial<Client>>(c ? { ...c } : { name: "", phone: "", nuit: "", address: "" });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (run((x) => saveClient(x, f), "Cliente guardado.", `${c ? "Cliente alterado" : "Cliente novo"}: ${f.name}`)) close(); }}>
      <Field label="Nome (pessoa ou empresa)"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus={!c} /></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Telefone"><input className="input" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="84 000 0000" /></Field>
        <Field label="NUIT (opcional)"><input className="input" inputMode="numeric" value={f.nuit} onChange={(e) => setF({ ...f, nuit: e.target.value })} placeholder="9 algarismos" /></Field></div>
      <Field label="Morada (opcional)"><input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
      <button className="btn-primary w-full">Guardar</button>
    </form>
  );
}

// ------------------------------------------------------------------ dinheiro (só o Dono)
export function Money() {
  const d = useDB(); const run = useRun();
  const [ym, setYm] = useState(todayISO().slice(0, 7));
  const m = month(d, ym);
  const pays = d.payments.filter((p) => p.date.slice(0, 7) === ym).sort((a, b) => (a.date < b.date ? 1 : -1));
  const exps = d.expenses.filter((e) => e.date.slice(0, 7) === ym).sort((a, b) => (a.date < b.date ? 1 : -1));
  const debt = debtors(d).sort((a, b) => b.t.owe - a.t.owe);
  const shift = (n: number) => { const [y, mo] = ym.split("-").map(Number); const x = new Date(Date.UTC(y, mo - 1 + n, 1)); setYm(x.toISOString().slice(0, 7)); };
  const label = new Date(ym + "-01T00:00:00Z").toLocaleDateString("pt-PT", { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <Page title="Dinheiro" actions={<Pop className="btn-primary" icon={<Plus className="h-4 w-4" />} label="Nova despesa" title="Nova despesa">{(close) => <ExpenseForm close={close} />}</Pop>}>
      <div className="mb-4 flex items-center gap-2"><button type="button" className="btn-secondary btn-sm" onClick={() => shift(-1)}>‹</button><b className="min-w-[150px] text-center capitalize">{label}</b><button type="button" className="btn-secondary btn-sm" onClick={() => shift(1)}>›</button></div>
      <div className="mb-5 grid grid-cols-3 gap-3"><Stat label="Entrou" value={mt(m.income)} tone="emerald" /><Stat label="Gastou" value={mt(m.spent)} tone="rose" /><Stat label="Lucro" value={mt(m.profit)} tone={m.profit >= 0 ? "emerald" : "rose"} /></div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Pagamentos recebidos">{!pays.length ? <p className="text-sm text-stone-500">Nenhum neste mês.</p> : <ul className="divide-y divide-stone-100 text-sm">{pays.map((p) => { const b = d.bookings.find((x) => x.id === p.bookingId); return (
          <li key={p.id} className="flex items-center gap-2 py-1.5"><span className="w-20 shrink-0 text-stone-500">{fmtDate(p.date)}</span><a className="link min-w-0 flex-1 truncate" href={"#/reservas/" + p.bookingId}>{b ? cname(d, b.clientId) : "—"}</a><span className="text-xs text-stone-500">{p.method}</span><b className="tabular-nums">{mt(p.amount)}</b></li>); })}</ul>}</Card>
        <Card title="Despesas">{!exps.length ? <p className="text-sm text-stone-500">Nenhuma neste mês.</p> : <ul className="divide-y divide-stone-100 text-sm">{exps.map((e) => (
          <li key={e.id} className="flex items-center gap-2 py-1.5"><span className="w-20 shrink-0 text-stone-500">{fmtDate(e.date)}</span><span className="min-w-0 flex-1">{e.desc}</span><b className="tabular-nums">{mt(e.amount)}</b>
            <Confirm className="btn-ghost btn-sm px-1 text-rose-700" label={<Trash2 className="h-3.5 w-3.5" />} title="Apagar despesa" message={`Apagar «${e.desc}» (${mt(e.amount)})?`} yes="Apagar" onYes={() => !!run((x) => { remove(x, "expenses", e.id); return true; }, "Despesa apagada.", `Despesa apagada: ${e.desc} (${mt(e.amount)})`)} /></li>))}</ul>}</Card>
        <Card title="Quem deve" className="lg:col-span-2">{!debt.length ? <p className="text-sm text-stone-500">Ninguém deve nada.</p> : <ul className="divide-y divide-stone-100 text-sm">{debt.map(({ b, t }) => { const c = d.clients.find((x) => x.id === b.clientId); return (
          <li key={b.id} className="flex flex-wrap items-center gap-2 py-1.5"><a className="link min-w-0 flex-1" href={"#/reservas/" + b.id}>{c?.name} · {b.number} · {fmtDate(b.eventDate)}</a>{c?.phone && <a className="text-xs text-stone-500" href={"tel:" + c.phone}>{c.phone}</a>}<b className="tabular-nums text-rose-700">{mt(t.owe)}</b></li>); })}</ul>}</Card>
      </div>
    </Page>
  );
}
function ExpenseForm({ close }: { close: () => void }) {
  const run = useRun();
  const [f, setF] = useState({ desc: "", amount: 0, date: todayISO() });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (run((x) => addExpense(x, f), "Despesa registada.", `Despesa: ${f.desc} (${mt(f.amount)})`)) close(); }}>
      <Field label="Descrição"><input className="input" list="exp" value={f.desc} onChange={(e) => setF({ ...f, desc: e.target.value })} placeholder="ex.: Combustível" autoFocus /><datalist id="exp">{["Combustível", "Salários", "Transporte", "Aluguer do armazém", "Energia", "Água", "Lavandaria", "Reparações", "Crédito de telefone"].map((x) => <option key={x} value={x} />)}</datalist></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Valor (MT)"><Num step="0.01" value={f.amount} onChange={(v) => setF({ ...f, amount: v })} /></Field><Field label="Data"><input type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field></div>
      <button className="btn-primary w-full">Registar despesa</button>
    </form>
  );
}

// ------------------------------------------------------------------ relatórios (só o Dono)
export function Reports() {
  const d = useDB();
  const [year, setYear] = useState(Number(todayISO().slice(0, 4)));
  const months = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
  const rows = months.map((ym) => ({ ym, ...month(d, ym), n: d.bookings.filter((b) => b.eventDate.slice(0, 7) === ym && !["CANCELADA", "ORCAMENTO"].includes(b.status)).length }));
  const tot = rows.reduce((a, r) => ({ income: a.income + r.income, spent: a.spent + r.spent, profit: a.profit + r.profit, n: a.n + r.n }), { income: 0, spent: 0, profit: 0, n: 0 });
  const inYear = d.bookings.filter((b) => b.eventDate.slice(0, 4) === String(year) && !["CANCELADA", "ORCAMENTO"].includes(b.status));
  const top: Record<string, { name: string; qty: number; value: number }> = {};
  for (const b of inYear) for (const l of b.lines) { const it = d.items.find((x) => x.id === l.itemId); const k = l.itemId; top[k] ||= { name: it?.name || "?", qty: 0, value: 0 }; top[k].qty += l.qty; top[k].value += l.qty * l.price; }
  const topItems = Object.values(top).sort((a, b) => b.value - a.value).slice(0, 15);
  const cl: Record<string, { name: string; n: number; value: number }> = {};
  for (const b of inYear) { cl[b.clientId] ||= { name: cname(d, b.clientId), n: 0, value: 0 }; cl[b.clientId].n++; cl[b.clientId].value += totals(d, b).total; }
  const topClients = Object.values(cl).sort((a, b) => b.value - a.value).slice(0, 15);
  const mname = (ym: string) => new Date(ym + "-01T00:00:00Z").toLocaleDateString("pt-PT", { month: "long", timeZone: "UTC" });
  const max = Math.max(1, ...rows.map((r) => Math.max(r.income, r.spent)));
  return (
    <Page title="Relatórios" back="/mais" actions={<button type="button" className="btn-secondary" onClick={() => window.print()}>Imprimir</button>}>
      <div className="no-print mb-4 flex items-center gap-2"><button type="button" className="btn-secondary btn-sm" onClick={() => setYear(year - 1)}>‹</button><b className="w-16 text-center">{year}</b><button type="button" className="btn-secondary btn-sm" onClick={() => setYear(year + 1)}>›</button></div>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4"><Stat label="Eventos" value={tot.n} /><Stat label="Entrou" value={mt(tot.income)} tone="emerald" /><Stat label="Gastou" value={mt(tot.spent)} tone="rose" /><Stat label="Lucro" value={mt(tot.profit)} tone={tot.profit >= 0 ? "emerald" : "rose"} /></div>
      <Card title="Mês a mês" actions={<button type="button" className="btn-ghost btn-sm no-print" onClick={() => csv(`resumo-${year}.csv`, ["Mês", "Eventos", "Entrou (MT)", "Gastou (MT)", "Lucro (MT)"], rows.map((r) => [mname(r.ym), r.n, r.income, r.spent, r.profit]))}>Exportar Excel</button>} className="mb-4">
        <div className="table-wrap"><table className="tbl"><thead><tr><th>Mês</th><th className="num">Eventos</th><th className="num">Entrou</th><th className="num">Gastou</th><th className="num">Lucro</th><th className="hidden w-1/3 sm:table-cell"></th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.ym}><td className="capitalize">{mname(r.ym)}</td><td className="num">{r.n}</td><td className="num">{mt(r.income)}</td><td className="num">{mt(r.spent)}</td><td className={clsx("num font-medium", r.profit < 0 && "text-rose-700")}>{mt(r.profit)}</td>
            <td className="hidden sm:table-cell"><div className="space-y-0.5" aria-hidden><div className="h-2 rounded-r bg-emerald-600" style={{ width: `${(r.income / max) * 100}%` }} /><div className="h-2 rounded-r bg-rose-400" style={{ width: `${(r.spent / max) * 100}%` }} /></div></td></tr>)}</tbody></table></div>
        <p className="mt-2 text-xs text-stone-500"><span className="inline-block h-2 w-3 bg-emerald-600" /> entrou · <span className="inline-block h-2 w-3 bg-rose-400" /> gastou</p>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Material mais alugado" actions={<button type="button" className="btn-ghost btn-sm no-print" onClick={() => csv(`material-mais-alugado-${year}.csv`, ["Material", "Unidades", "Valor (MT)"], topItems.map((x) => [x.name, x.qty, round2(x.value)]))}>Exportar</button>}>
          {!topItems.length ? <p className="text-sm text-stone-500">Sem dados neste ano.</p> : <table className="tbl"><thead><tr><th>Material</th><th className="num">Unid.</th><th className="num">Valor</th></tr></thead><tbody>{topItems.map((x) => <tr key={x.name}><td>{x.name}</td><td className="num">{x.qty}</td><td className="num">{mt(x.value)}</td></tr>)}</tbody></table>}
        </Card>
        <Card title="Melhores clientes" actions={<button type="button" className="btn-ghost btn-sm no-print" onClick={() => csv(`clientes-${year}.csv`, ["Cliente", "Reservas", "Valor (MT)"], topClients.map((x) => [x.name, x.n, round2(x.value)]))}>Exportar</button>}>
          {!topClients.length ? <p className="text-sm text-stone-500">Sem dados neste ano.</p> : <table className="tbl"><thead><tr><th>Cliente</th><th className="num">Reservas</th><th className="num">Valor</th></tr></thead><tbody>{topClients.map((x) => <tr key={x.name}><td>{x.name}</td><td className="num">{x.n}</td><td className="num">{mt(x.value)}</td></tr>)}</tbody></table>}
        </Card>
      </div>
      <div className="no-print mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn-secondary btn-sm" onClick={() => csv(`reservas-${year}.csv`, ["N.º", "Cliente", "Evento", "Data", "Local", "Estado", "Total", "Pago", "Em dívida"], d.bookings.filter((b) => b.eventDate.slice(0, 4) === String(year)).map((b) => { const t = totals(d, b); return [b.number, cname(d, b.clientId), b.event, fmtDate(b.eventDate), b.place, b.status, t.total, t.paid, Math.max(0, t.owe)]; }))}>Exportar todas as reservas do ano</button>
        <button type="button" className="btn-secondary btn-sm" onClick={() => csv(`pagamentos-${year}.csv`, ["N.º", "Data", "Reserva", "Cliente", "Forma", "Valor"], d.payments.filter((p) => p.date.slice(0, 4) === String(year)).map((p) => { const b = d.bookings.find((x) => x.id === p.bookingId); return [p.number, fmtDate(p.date), b?.number || "", b ? cname(d, b.clientId) : "", p.method, p.amount]; }))}>Exportar pagamentos</button>
        <button type="button" className="btn-secondary btn-sm" onClick={() => csv(`despesas-${year}.csv`, ["Data", "Descrição", "Valor"], d.expenses.filter((e) => e.date.slice(0, 4) === String(year)).map((e) => [fmtDate(e.date), e.desc, e.amount]))}>Exportar despesas</button>
      </div>
    </Page>
  );
}

// ------------------------------------------------------------------ mais
export function More() {
  const owner = useOwner(); const { logout } = useUser();
  const items: [string, string, typeof Cog, boolean][] = [
    ["/servicos", "Serviços (decoração, transporte…)", Wrench, true],
    ["/relatorios", "Relatórios", BarChart3, owner],
    ["/utilizadores", "Utilizadores e PINs", UsersIcon, owner],
    ["/empresa", "Dados da empresa e contrato", Cog, owner],
    ["/dados", "Telemóvel e portátil (sincronizar) e cópias", DatabaseBackup, true],
    ["/historico", "Histórico (quem fez o quê)", History, owner],
    ["/pin", "Mudar o meu PIN", KeyRound, true],
  ];
  return (
    <Page title="Mais">
      <Card><ul className="divide-y divide-stone-100">{items.filter((x) => x[3]).map(([h, l, I]) => <li key={h}><a href={"#" + h} className="flex items-center gap-3 py-3 hover:bg-brand-50/40"><I className="h-5 w-5 text-brand-700" /><span className="flex-1">{l}</span><ChevronRight className="h-4 w-4 text-stone-400" /></a></li>)}</ul></Card>
      <button type="button" className="btn-secondary mt-4 w-full" onClick={logout}>Sair</button>
    </Page>
  );
}

// ------------------------------------------------------------------ utilizadores
export function UsersPage() {
  const d = useDB(); const run = useRun();
  return (
    <Page title="Utilizadores" back="/mais" actions={<Pop className="btn-primary" icon={<Plus className="h-4 w-4" />} label="Novo" title="Novo utilizador">{(close) => <UserForm close={close} />}</Pop>}>
      <p className="mb-4 text-sm text-stone-600"><b>Dono</b>: vê e faz tudo. <b>Funcionário</b>: reservas, material, clientes, entregas e recebimentos; não vê lucros, relatórios, utilizadores nem dados da empresa, e não apaga pagamentos.</p>
      <Card><ul className="divide-y divide-stone-100">{d.users.map((u) => <li key={u.id} className={clsx("flex flex-wrap items-center gap-2 py-2.5", !u.active && "opacity-50")}>
        <span className="mr-auto"><b>{u.name}</b> <span className="text-sm text-stone-500">· {u.role === "DONO" ? "Dono" : "Funcionário"}{!u.active && " · desactivado"}</span></span>
        <Pop className="btn-ghost btn-sm" label="Novo PIN" title={`Novo PIN para ${u.name}`}>{(close) => <PinForm u={u} close={close} />}</Pop>
        <button type="button" className="btn-ghost btn-sm" onClick={() => run((x) => saveUser(x, { id: u.id, name: u.name, role: u.role === "DONO" ? "FUNCIONARIO" : "DONO" }), "Perfil alterado.", `Perfil de ${u.name} alterado`)}>{u.role === "DONO" ? "Passar a Funcionário" : "Passar a Dono"}</button>
        <button type="button" className="btn-ghost btn-sm" onClick={() => run((x) => saveUser(x, { id: u.id, name: u.name, active: !u.active }), u.active ? "Utilizador desactivado." : "Utilizador activado.", `${u.name} ${u.active ? "desactivado" : "activado"}`)}>{u.active ? "Desactivar" : "Activar"}</button>
      </li>)}</ul></Card>
    </Page>
  );
}
function UserForm({ close }: { close: () => void }) {
  const run = useRun(); const toast = useToast();
  const [f, setF] = useState({ name: "", role: "FUNCIONARIO" as User["role"], pin: "" });
  return (
    <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); try { const h = await userFields(f.pin); if (run((x) => saveUser(x, { name: f.name, role: f.role, ...h }), "Utilizador criado.", `Utilizador criado: ${f.name}`)) close(); } catch (er) { toast((er as Error).message, true); } }}>
      <Field label="Nome"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></Field>
      <Field label="Perfil"><select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as User["role"] })}><option value="FUNCIONARIO">Funcionário</option><option value="DONO">Dono</option></select></Field>
      <Field label="PIN (4 a 8 algarismos)" hint="Diga o PIN à pessoa; ela pode mudá-lo depois em Mais › Mudar o meu PIN."><input className="input" inputMode="numeric" value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, "") })} /></Field>
      <button className="btn-primary w-full">Criar</button>
    </form>
  );
}
export function PinForm({ u, close }: { u: User; close: () => void }) {
  const run = useRun(); const toast = useToast();
  const [pin, setPin] = useState(""); const [pin2, setPin2] = useState("");
  return (
    <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (pin !== pin2) { toast("Os dois PINs não são iguais.", true); return; } try { const h = await userFields(pin); if (run((x) => saveUser(x, { id: u.id, name: u.name, ...h }), "PIN alterado.", `PIN de ${u.name} alterado`)) close(); } catch (er) { toast((er as Error).message, true); } }}>
      <Field label="PIN novo"><input className="input" type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} autoFocus /></Field>
      <Field label="Repetir PIN"><input className="input" type="password" inputMode="numeric" autoComplete="new-password" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ""))} /></Field>
      <button className="btn-primary w-full">Guardar PIN</button>
    </form>
  );
}
export function MyPin() {
  const { user } = useUser();
  return <Page title="Mudar o meu PIN" back="/mais"><Card className="max-w-md"><PinForm u={user} close={() => go("/mais")} /></Card></Page>;
}

// ------------------------------------------------------------------ empresa
export function Company() {
  const d = useDB(); const run = useRun();
  const [s, setS] = useState(d.settings);
  const b = (k: keyof typeof s) => ({ value: s[k] as string, onChange: (e: { target: { value: string } }) => setS({ ...s, [k]: e.target.value }) });
  return (
    <Page title="Dados da empresa" back="/mais">
      <Card className="max-w-2xl">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome da empresa" className="sm:col-span-2"><input className="input" {...b("name")} /></Field>
          <Field label="Telefone"><input className="input" {...b("phone")} /></Field>
          <Field label="NUIT"><input className="input" {...b("nuit")} /></Field>
          <Field label="Morada" className="sm:col-span-2"><input className="input" {...b("address")} /></Field>
          <Field label="Contas para pagamento (aparece nos documentos)" className="sm:col-span-2"><input className="input" {...b("bank")} placeholder="ex.: M-Pesa 84 000 0000 · BCI 0000000000" /></Field>
          <Field label="Condições do contrato" className="sm:col-span-2"><textarea className="input" rows={8} {...b("terms")} /></Field>
        </div>
        <p className="mt-2 text-xs text-stone-500">A empresa não cobra IVA: nenhum documento inclui impostos.</p>
        <button type="button" className="btn-primary mt-4" onClick={() => run((x) => { x.settings = { ...s, _u: Date.now() }; }, "Dados guardados.", "Dados da empresa alterados")}>Guardar</button>
      </Card>
    </Page>
  );
}

export function Log() {
  const d = useDB();
  const rows = [...d.log].sort((a, b) => b.at - a.at).slice(0, 400);
  return (
    <Page title="Histórico" back="/mais">
      {!rows.length ? <Empty>Ainda não há registos.</Empty> : <Card><ul className="divide-y divide-stone-100 text-sm">{rows.map((l) => <li key={l.id} className="flex gap-3 py-1.5"><span className="w-32 shrink-0 text-xs text-stone-500">{new Date(l.at).toLocaleString("pt-PT", { timeZone: "Africa/Maputo", dateStyle: "short", timeStyle: "short" })}</span><span className="flex-1">{l.text}</span><span className="text-xs text-stone-500">{l.user}</span></li>)}</ul></Card>}
    </Page>
  );
}

// ------------------------------------------------------------------ sincronizar e cópias
export function DataPage() {
  const owner = useOwner(); const toast = useToast();
  const [token, setToken] = useState(""); const [busy, setBusy] = useState(false);
  const on = syncOn(); const cfg = syncCfg();
  const connect = async () => {
    setBusy(true);
    try { const existed = await connectSync(token); toast(existed ? "Ligado. Os dados dos aparelhos foram juntados." : "Ligado. Agora faça o mesmo no outro aparelho."); setToken(""); }
    catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
  };
  const importFile = async (file: File) => {
    try {
      const raw = JSON.parse(await file.text());
      if (raw?.app !== "eventos-simples") throw new Error("Este ficheiro não é uma cópia deste sistema.");
      setDB(merge(getDB(), normalize(raw))); await flush();
      toast("Cópia juntada aos dados deste aparelho.");
    } catch (e) { toast("Não foi possível abrir a cópia: " + (e as Error).message, true); }
  };
  return (
    <Page title="Sincronizar e cópias" back="/mais">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Usar no telemóvel e no portátil">
          {on ? <>
            <p className="text-sm text-stone-700">Ligado. Os dados sincronizam sozinhos quando há internet.{cfg.last && <> Última vez: {new Date(cfg.last).toLocaleString("pt-PT", { timeZone: "Africa/Maputo", dateStyle: "short", timeStyle: "short" })}.</>}{sync.status === "err" && <span className="block text-rose-700">Último erro: {sync.msg}</span>}</p>
            <div className="mt-3 flex gap-2"><button type="button" className="btn-primary" onClick={() => runSync(true)}>Sincronizar agora</button>
              <Confirm className="btn-ghost" label="Desligar" title="Desligar sincronização" message="Este aparelho deixa de sincronizar. Os dados ficam no aparelho." yes="Desligar" onYes={() => { disconnectSync(); }} /></div>
          </> : <>
            <ol className="mb-3 list-decimal space-y-1 pl-5 text-sm text-stone-700">
              <li>No GitHub, abra <a className="link" href="https://github.com/settings/tokens/new?scopes=gist&description=Eventos" target="_blank" rel="noreferrer">criar chave (token)</a>, marque só <b>gist</b> e carregue em <i>Generate token</i>.</li>
              <li>Copie a chave e cole aqui. Faça o mesmo em cada aparelho, com a mesma chave.</li>
            </ol>
            <Field label="Chave do GitHub"><input className="input font-mono" value={token} onChange={(e) => setToken(e.target.value)} placeholder="ghp_…" autoComplete="off" /></Field>
            <button type="button" className="btn-primary mt-3" disabled={busy || !token.trim()} onClick={connect}>{busy ? "A ligar…" : "Ligar"}</button>
            <p className="mt-2 text-xs text-stone-500">Os dados vão para um cofre privado na sua conta GitHub. Só quem tem a chave lhes acede.</p>
          </>}
        </Card>
        <Card title="Cópia de segurança">
          <p className="mb-3 text-sm text-stone-700">Guarde uma cópia de vez em quando (ex.: no Google Drive ou e-mail).</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary" onClick={() => download(`eventos-copia-${todayISO()}.json`, JSON.stringify(getDB()), "application/json")}>Guardar cópia</button>
            <label className="btn-secondary cursor-pointer">Abrir cópia<input type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ""; }} /></label>
          </div>
          <p className="mt-2 text-xs text-stone-500">Abrir uma cópia junta-a aos dados actuais; não apaga nada.</p>
        </Card>
        {owner && <Card title="Apagar tudo neste aparelho" className="lg:col-span-2">
          <p className="mb-3 text-sm text-stone-600">Útil para começar do zero. Se a sincronização estiver ligada, desligue-a antes, senão os dados voltam do outro aparelho.</p>
          <Confirm className="btn-ghost text-rose-700" label="Apagar todos os dados" title="Apagar todos os dados" message="Tudo o que está neste aparelho será apagado: reservas, material, clientes, pagamentos e utilizadores. Guarde uma cópia antes. Não pode ser desfeito." yes="Apagar tudo" onYes={() => { disconnectSync(); setDB(emptyDB()); flush().then(() => location.reload()); }} />
        </Card>}
      </div>
      <p className="mt-6 text-center text-xs text-stone-400"><a className="link" href="./completo/">Versão completa (antiga)</a> · os dados dela são separados</p>
    </Page>
  );
}
