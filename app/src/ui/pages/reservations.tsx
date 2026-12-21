import { useMemo, useState } from "react";
import { Plus, Pencil, Trash2, Printer, Truck, PackageCheck, FileSignature, Banknote, Camera } from "lucide-react";
import { fmtDate, fmtDateTime, mt, num, round2, todayISO } from "../../lib/format";
import { CHARGE_TYPE, EVENT_TYPES, EXECUTION_STATUS, PAYMENT_METHOD, PAYMENT_TYPE, RESERVATION_STATUS, REVENUE_CATEGORY, SERVICE_TYPE, CONTRACT_STATUS } from "../../lib/labels";
import { availability, HOLDING } from "../../lib/stock";
import { changeStatus, createReservation, dayPrice, lineTotal, PRICE_TIER, serviceTotal, setServiceStatus, totals, TRANSITIONS, updateReservation, type ResInput } from "../../lib/reservations";
import { addCharge, contractOf, createContract, logisticsState, registerDelivery, registerReturn, waiveCharge } from "../../lib/contracts";
import { balanceOf, defaultCategory, registerPayment, voidPayment } from "../../lib/finance";
import { decoMaterials } from "../../lib/ops";
import { savePhoto, photoURL } from "../../lib/store";
import type { PriceTier, Reservation, ResItem, ResService, ResStatus } from "../../lib/types";
import { Alert, Badge, Card, DL, Empty, Field, PageHeader, StatusBadge } from "../ui";
import { ConfirmButton, ModalButton, Num, Select, SearchBox, Tabs, go, matches, opts, useAction, useCan, useDB, useForm, usePaged, useRoute, useToast, useUser } from "../kit";
import { ClientForm } from "./clients";
import { useEffect } from "react";

const cname = (db: ReturnType<typeof useDB>, id: string) => db.clients.find((c) => c.id === id)?.name || "—";
const pname = (db: ReturnType<typeof useDB>, id: string) => db.products.find((c) => c.id === id)?.name || "—";

export function Reservations() {
  const db = useDB(); const can = useCan(); const { query } = useRoute();
  const [q, setQ] = useState(""); const [st, setSt] = useState(query.get("estado") || "");
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const rows = db.reservations
    .filter((r) => (!st || r.status === st) && (!from || r.eventDate >= from) && (!to || r.eventDate <= to))
    .filter((r) => matches(q, r.number, cname(db, r.clientId), r.venue, r.eventType, r.eventName))
    .sort((a, b) => (a.eventDate < b.eventDate ? 1 : -1));
  const { slice, pager } = usePaged(rows);
  return (
    <>
      <PageHeader title="Reservas e eventos" actions={can("reservations.manage") && <a className="btn-primary" href="#/reservas/nova"><Plus className="h-4 w-4" />Nova reserva</a>} />
      <Card pad={false}>
        <div className="flex flex-wrap gap-2 border-b border-stone-100 p-4">
          <SearchBox value={q} onChange={setQ} placeholder="N.º, cliente, local…" />
          <Select className="max-w-[180px]" value={st} onChange={setSt} placeholder="Todos os estados" options={Object.entries(RESERVATION_STATUS).map(([k, v]) => [k, v.label])} />
          <input type="date" className="input max-w-[160px]" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Evento a partir de" />
          <input type="date" className="input max-w-[160px]" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Evento até" />
        </div>
        {!rows.length ? <div className="p-5"><Empty>{db.reservations.length ? "Nenhuma reserva corresponde aos filtros." : "Ainda não há reservas."}</Empty></div> : <div className="table-wrap"><table className="tbl">
          <thead><tr><th>N.º</th><th>Cliente</th><th>Evento</th><th>Data</th><th>Local</th><th>Estado</th><th className="num">Total</th><th className="num">Saldo</th></tr></thead>
          <tbody>{slice.map((r) => { const b = balanceOf(db, r); return (
            <tr key={r.id} className="cursor-pointer" onClick={() => go("/reservas/" + r.id)}><td><a className="link font-mono text-xs" href={"#/reservas/" + r.id}>{r.number}</a></td><td>{cname(db, r.clientId)}</td><td>{r.eventType}{r.eventName && <div className="text-xs text-stone-500">{r.eventName}</div>}</td>
              <td className="whitespace-nowrap">{fmtDate(r.eventDate)}</td><td>{r.venue}</td><td><StatusBadge map={RESERVATION_STATUS} value={r.status} /></td><td className="num">{mt(b.due)}</td><td className="num">{b.balance > 0.004 ? <span className="text-rose-700">{mt(b.balance)}</span> : "—"}</td></tr>); })}</tbody>
        </table></div>}
        {pager}
      </Card>
    </>
  );
}

// ------------------------------------------------------------------ contratos (lista e impressão)
export function Contracts() {
  const db = useDB();
  const [q, setQ] = useState(""); const [st, setSt] = useState("");
  const rows = db.contracts
    .map((c) => ({ c, r: db.reservations.find((x) => x.id === c.reservationId) }))
    .filter((x): x is { c: typeof x.c; r: Reservation } => !!x.r)
    .filter(({ c, r }) => (!st || c.status === st) && matches(q, c.number, r.number, cname(db, r.clientId), r.venue, r.eventType))
    .sort((a, b) => b.c._c - a.c._c);
  const { slice, pager } = usePaged(rows);
  const pending = db.reservations.filter((r) => r.status === "CONFIRMADA" && !contractOf(db, r.id));
  return (
    <>
      <PageHeader title="Contratos" subtitle="Imprima ou guarde em PDF qualquer contrato. Os contratos geram-se na ficha da reserva confirmada." />
      {pending.length > 0 && <Alert tone="sky">{pending.length === 1 ? "1 reserva confirmada ainda não tem contrato" : `${pending.length} reservas confirmadas ainda não têm contrato`}: {pending.map((r, i) => <span key={r.id}>{i ? ", " : ""}<a className="link" href={"#/reservas/" + r.id}>{r.number} ({cname(db, r.clientId)})</a></span>)}. Abra a reserva e clique em <b>Gerar contrato</b>.</Alert>}
      <Card pad={false} className="mt-4">
        <div className="flex flex-wrap gap-2 border-b border-stone-100 p-4">
          <SearchBox value={q} onChange={setQ} placeholder="N.º, cliente, reserva…" />
          <Select className="max-w-[200px]" value={st} onChange={setSt} placeholder="Todos os estados" options={Object.entries(CONTRACT_STATUS).map(([k, v]) => [k, v.label])} />
        </div>
        {!rows.length ? <div className="p-5"><Empty>{db.contracts.length ? "Nenhum contrato corresponde aos filtros." : "Ainda não há contratos."}</Empty></div> : <div className="table-wrap"><table className="tbl">
          <thead><tr><th>Contrato</th><th>Data</th><th>Cliente</th><th>Reserva</th><th>Evento</th><th>Estado</th><th className="num">Total</th><th></th></tr></thead>
          <tbody>{slice.map(({ c, r }) => <tr key={c.id}><td className="font-mono text-xs">{c.number}</td><td>{fmtDate(c.date)}</td><td>{cname(db, r.clientId)}</td>
            <td><a className="link font-mono text-xs" href={"#/reservas/" + r.id}>{r.number}</a></td><td>{r.eventType} · {fmtDate(r.eventDate)}</td>
            <td><StatusBadge map={CONTRACT_STATUS} value={c.status} /></td><td className="num">{mt(totals(r).total)}</td>
            <td><a className="btn-secondary btn-sm" href={`#/imprimir/contrato/${r.id}`}><Printer className="h-4 w-4" />Imprimir</a></td></tr>)}</tbody>
        </table></div>}
        {pager}
      </Card>
    </>
  );
}

// ------------------------------------------------------------------ formulário de reserva
const blank = (clientId = ""): ResInput => ({
  clientId, eventType: "", eventName: "", eventDate: "", startTime: "", endTime: "", venue: "", guests: 0, contact: "",
  deliveryDate: "", returnDate: "", items: [], services: [], discount: 0, advance: 0, notes: "",
});
let keySeq = 0;
const newKey = () => "s" + Date.now().toString(36) + (keySeq++).toString(36);

export function ReservationForm({ id }: { id?: string }) {
  const db = useDB(); const { user } = useUser(); const run = useAction(); const { query } = useRoute(); const toast = useToast();
  const existing = id ? db.reservations.find((r) => r.id === id) : undefined;
  const [f, setF] = useState<ResInput>(() => {
    if (existing) return structuredClone({ ...blank(), priceTier: "RETALHO" as PriceTier, ...existing });
    const cid = query.get("cliente") || "";
    return { ...blank(cid), priceTier: db.clients.find((c) => c.id === cid)?.priceTier || "RETALHO" };
  });
  const tier: PriceTier = f.priceTier || "RETALHO";
  const [pq, setPq] = useState(""); const [pcat, setPcat] = useState("");
  const set = <K extends keyof ResInput>(k: K, v: ResInput[K]) => setF((o) => ({ ...o, [k]: v }));
  const datesOk = !!(f.deliveryDate && f.returnDate && f.returnDate >= f.deliveryDate);
  const av = useMemo(() => (datesOk ? availability(db, f.deliveryDate, f.returnDate, id) : null), [db, f.deliveryDate, f.returnDate, id, datesOk]);
  const t = totals(f);
  const need = new Map<string, number>();
  f.items.forEach((i) => need.set(i.productId, (need.get(i.productId) || 0) + i.qty));
  const short = [...need.entries()].filter(([pid, q]) => av && q > (av.get(pid)?.available ?? 0));
  if (id && !existing) return <Empty>Reserva não encontrada.</Empty>;
  const days = datesOk ? Math.max(1, Math.round((Date.parse(f.returnDate) - Date.parse(f.deliveryDate)) / 86400000) + 0) : 1;

  const addProduct = (pid: string, qty = 1, price?: number) => {
    const p = db.products.find((x) => x.id === pid)!;
    setF((o) => {
      const ex = o.items.find((i) => i.productId === pid && (price === undefined || i.unitPrice === price));
      if (ex) return { ...o, items: o.items.map((i) => (i === ex ? { ...i, qty: i.qty + qty } : i)) };
      const items = [...o.items, { productId: pid, qty, unit: "DIA" as const, periods: days, unitPrice: price ?? dayPrice(p, o.priceTier) }];
      let services = o.services;
      if (price === undefined && p.transportCost > 0 && !o.services.some((s) => s.type === "TRANSPORTE" && s.description.includes(p.name)))
        services = [...services, { key: newKey(), type: "TRANSPORTE", description: `Transporte · ${p.name}`, qty: 1, unitPrice: p.transportCost, status: "PLANEADO" }];
      if (price === undefined && p.assemblyCost > 0 && !o.services.some((s) => s.type === "MONTAGEM" && s.description.includes(p.name)))
        services = [...services, { key: newKey(), type: "MONTAGEM", description: `Montagem · ${p.name}`, qty: 1, unitPrice: p.assemblyCost, status: "PLANEADO" }];
      return { ...o, items, services };
    });
  };
  /** Quantidade escrita ao lado do material: 0 tira, outro valor acrescenta ou actualiza. */
  const setQty = (pid: string, v: number) => {
    const q = Math.max(0, Math.round(v));
    const has = f.items.some((i) => i.productId === pid && i.unitPrice !== 0);
    if (!has) { if (q) addProduct(pid, q); return; }
    setF((o) => {
      if (!q) return { ...o, items: o.items.filter((i) => !(i.productId === pid && i.unitPrice !== 0)) };
      let done = false;
      return { ...o, items: o.items.flatMap((i) => { if (i.productId !== pid || i.unitPrice === 0) return [i]; if (done) return []; done = true; return [{ ...i, qty: q }]; }) };
    });
  };
  /** Muda a tabela (retalho/grosso) e actualiza o preço dos materiais cobrados por dia. */
  const applyTier = (t: PriceTier, clientId?: string) => setF((o) => ({
    ...o, ...(clientId !== undefined ? { clientId } : {}), priceTier: t,
    items: o.items.map((i) => { const p = db.products.find((x) => x.id === i.productId); return p && i.unit === "DIA" && i.unitPrice !== 0 ? { ...i, unitPrice: dayPrice(p, t) } : i; }),
  }));
  const updItem = (i: number, patch: Partial<ResItem>) => setF((o) => ({ ...o, items: o.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const updSvc = (i: number, patch: Partial<ResService>) => setF((o) => ({ ...o, services: o.services.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const addDeco = (kind: "s" | "p", did: string) => {
    if (!did) return;
    const d = kind === "s" ? db.decoServices.find((x) => x.id === did)! : db.decoPackages.find((x) => x.id === did)!;
    setF((o) => ({ ...o, services: [...o.services, { key: newKey(), type: "ORNAMENTACAO", description: d.name, qty: 1, unitPrice: d.price, status: "PLANEADO", ...(kind === "s" ? { decoServiceId: did } : { packageId: did }) }] }));
    const mats = decoMaterials({ db }, kind === "s" ? did : undefined, kind === "p" ? did : undefined);
    if (mats.size) toast(`Este serviço usa ${mats.size} material(is) do armazém. Use "Reservar materiais" na linha para os cativar.`);
  };
  const reserveDecoMaterials = (s: ResService) => {
    const mats = decoMaterials({ db }, s.decoServiceId, s.packageId);
    mats.forEach((q, pid) => addProduct(pid, q * s.qty, 0));
    toast("Materiais da decoração adicionados (sem custo extra).", "good");
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const data: ResInput = { ...f, guests: Number(f.guests) || 0 };
    const r = run((tx) => (id ? (updateReservation(tx, id, data), tx.must("reservations", id)) : createReservation(tx, data, user.id)), id ? "Reserva actualizada." : "Reserva criada.");
    if (r) go("/reservas/" + r.id);
  };
  const prods = db.products.filter((p) => p.active && (!pcat || p.categoryId === pcat) && matches(pq, p.name, p.code)).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 300);
  return (
    <>
      <PageHeader title={id ? `Editar ${existing!.number}` : "Nova reserva / orçamento"} back={{ href: id ? "#/reservas/" + id : "#/reservas", label: "Voltar" }} />
      <form onSubmit={submit} className="space-y-5">
        <Card title="Cliente e evento">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Cliente *" className="sm:col-span-2">
              <div className="flex gap-2">
                <Select required value={f.clientId} onChange={(v) => applyTier(db.clients.find((c) => c.id === v)?.priceTier || "RETALHO", v)} placeholder="Escolha o cliente…" options={db.clients.slice().sort((a, b) => a.name.localeCompare(b.name)).map((c) => [c.id, `${c.name} · ${c.phone}`])} />
                <ModalButton label={<Plus className="h-4 w-4" />} title="Novo cliente" wide>{(close) => <ClientForm c={null} close={close} onSaved={(c) => applyTier(c.priceTier || "RETALHO", c.id)} />}</ModalButton>
              </div>
            </Field>
            <Field label="Tipo de evento *"><Select required value={f.eventType} onChange={(v) => set("eventType", v)} placeholder="Escolha…" options={EVENT_TYPES.map((e) => [e, e])} /></Field>
            <Field label="Nome do evento"><input className="input" value={f.eventName} onChange={(e) => set("eventName", e.target.value)} placeholder="ex.: Casamento Ana & João" /></Field>
            <Field label="Data do evento *"><input type="date" required className="input" value={f.eventDate} onChange={(e) => { const v = e.target.value; setF((o) => ({ ...o, eventDate: v, deliveryDate: o.deliveryDate || v, returnDate: o.returnDate || v })); }} /></Field>
            <Field label="Hora de início"><input type="time" className="input" value={f.startTime} onChange={(e) => set("startTime", e.target.value)} /></Field>
            <Field label="Hora de fim"><input type="time" className="input" value={f.endTime} onChange={(e) => set("endTime", e.target.value)} /></Field>
            <Field label="N.º de convidados"><Num value={f.guests} onChange={(v) => set("guests", v)} /></Field>
            <Field label="Local do evento *" className="sm:col-span-2"><input className="input" required value={f.venue} onChange={(e) => set("venue", e.target.value)} /></Field>
            <Field label="Contacto no local"><input className="input" value={f.contact} onChange={(e) => set("contact", e.target.value)} /></Field>
            <div />
            <Field label="Entrega dos materiais *"><input type="date" required className="input" value={f.deliveryDate} onChange={(e) => set("deliveryDate", e.target.value)} /></Field>
            <Field label="Devolução dos materiais *"><input type="date" required className="input" value={f.returnDate} onChange={(e) => set("returnDate", e.target.value)} /></Field>
          </div>
          {f.deliveryDate && f.returnDate && f.returnDate < f.deliveryDate && <div className="mt-3"><Alert tone="rose">A devolução não pode ser antes da entrega.</Alert></div>}
        </Card>

        <Card title="Materiais e brinquedos">
          <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">Preços:</span>
            {(["RETALHO", "GROSSO"] as PriceTier[]).map((t) => (
              <button key={t} type="button" aria-pressed={tier === t} className={tier === t ? "btn-primary btn-sm" : "btn-secondary btn-sm"} onClick={() => applyTier(t)}>
                {t === "RETALHO" ? "Retalho (retalhista)" : "Grosso (grossista)"}
              </button>))}
            <span className="text-xs text-stone-500">Ao mudar, os preços por dia dos materiais já escolhidos são actualizados.</span>
          </div>
          {!datesOk ? <p className="text-sm text-stone-500">Indique as datas de entrega e devolução para ver a disponibilidade.</p> : (
            <div className="grid gap-5 lg:grid-cols-2">
              <div>
                <div className="mb-2 flex gap-2"><SearchBox value={pq} onChange={setPq} placeholder="Procurar material…" /><Select className="max-w-[160px]" value={pcat} onChange={setPcat} placeholder="Categoria" options={db.categories.map((c) => [c.id, c.name])} /></div>
                <div className="max-h-80 overflow-y-auto rounded-xl border border-stone-200">
                  {prods.map((p) => { const a = av!.get(p.id)!; const q = f.items.filter((i) => i.productId === p.id && i.unitPrice !== 0).reduce((x, i) => x + i.qty, 0); return (
                    <div key={p.id} className={"flex w-full items-center justify-between gap-2 border-b border-stone-100 px-3 py-2 text-sm " + (q > 0 ? "bg-brand-50" : "")}>
                      <span className="min-w-0"><span className="font-medium">{p.name}</span> <span className="text-xs text-stone-400">{p.code}</span><div className={"text-xs " + (q > a.available ? "font-semibold text-rose-700" : a.available > 0 ? "text-stone-500" : "text-rose-700")}>{a.available} livre(s) · {mt(dayPrice(p, tier))}/dia{tier === "GROSSO" && !p.priceWholesale && <span className="text-stone-400"> (sem preço de grosso)</span>}</div></span>
                      <Num aria-label={"Quantidade de " + p.name} className="w-20 shrink-0 text-center" value={q} onChange={(v) => setQty(p.id, v)} />
                    </div>); })}
                  {!prods.length && <div className="p-4 text-sm text-stone-500">Nenhum material.</div>}
                </div>
              </div>
              <div className="space-y-2">
                {!f.items.length && <Empty>Escreva a quantidade a alugar ao lado de cada material.</Empty>}
                {f.items.map((it, i) => { const p = db.products.find((x) => x.id === it.productId); const a = av!.get(it.productId); const over = (need.get(it.productId) || 0) > (a?.available ?? 0); return (
                  <div key={i} className={"rounded-xl border p-3 " + (over ? "border-rose-300 bg-rose-50" : "border-stone-200")}>
                    <div className="flex items-start justify-between gap-2"><div className="text-sm font-medium">{p?.name}<div className="text-xs font-normal text-stone-500">Disponível no período: {a?.available ?? 0}</div></div>
                      <button type="button" className="btn-ghost btn-sm" aria-label="Remover" onClick={() => setF((o) => ({ ...o, items: o.items.filter((_, j) => j !== i) }))}><Trash2 className="h-4 w-4" /></button></div>
                    <div className="mt-2 grid grid-cols-4 gap-2 text-xs">
                      <label>Qtd.<Num value={it.qty} min="1" onChange={(v) => updItem(i, { qty: Math.round(v) })} /></label>
                      <label>Cobrança<select className="input" value={it.unit} onChange={(e) => { const unit = e.target.value as "DIA" | "HORA"; updItem(i, { unit, unitPrice: unit === "HORA" ? p?.priceHour || 0 : p ? dayPrice(p, tier) : 0 }); }}><option value="DIA">Por dia</option><option value="HORA">Por hora</option></select></label>
                      <label>{it.unit === "HORA" ? "Horas" : "Dias"}<Num value={it.periods} min="1" onChange={(v) => updItem(i, { periods: v })} /></label>
                      <label>Preço (MT)<Num step="0.01" value={it.unitPrice} onChange={(v) => updItem(i, { unitPrice: v })} /></label>
                    </div>
                    <div className="mt-1 text-right text-sm tabular-nums">{mt(lineTotal(it))}</div>
                  </div>); })}
                {short.length > 0 && <Alert tone="rose">Quantidade indisponível para o período: {short.map(([pid, q]) => `${pname(db, pid)} (pedido ${q}, livre ${av!.get(pid)?.available ?? 0})`).join("; ")}. Não será possível gravar.</Alert>}
              </div>
            </div>
          )}
        </Card>

        <Card title="Serviços (decoração, transporte, montagem…)">
          <div className="mb-3 flex flex-wrap gap-2">
            <Select className="max-w-xs" value="" onChange={(v) => addDeco("s", v)} placeholder="+ Serviço de decoração…" options={db.decoServices.filter((s) => s.active).map((s) => [s.id, `${s.name} · ${mt(s.price)}`])} />
            <Select className="max-w-xs" value="" onChange={(v) => addDeco("p", v)} placeholder="+ Pacote de decoração…" options={db.decoPackages.filter((s) => s.active).map((s) => [s.id, `${s.name} · ${mt(s.price)}`])} />
            <button type="button" className="btn-secondary" onClick={() => setF((o) => ({ ...o, services: [...o.services, { key: newKey(), type: "TRANSPORTE", description: "Transporte", qty: 1, unitPrice: 0, status: "PLANEADO" }] }))}><Plus className="h-4 w-4" />Outro serviço</button>
          </div>
          {!f.services.length ? <p className="text-sm text-stone-500">Sem serviços.</p> : <div className="space-y-2">{f.services.map((s, i) => (
            <div key={s.key} className="grid grid-cols-12 items-end gap-2 rounded-xl border border-stone-200 p-3 text-xs">
              <label className="col-span-6 sm:col-span-2">Tipo<select className="input" value={s.type} onChange={(e) => updSvc(i, { type: e.target.value })}>{opts(SERVICE_TYPE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label className="col-span-6 sm:col-span-4">Descrição<input className="input" value={s.description} onChange={(e) => updSvc(i, { description: e.target.value })} /></label>
              <label className="col-span-3 sm:col-span-1">Qtd.<Num value={s.qty} onChange={(v) => updSvc(i, { qty: v })} /></label>
              <label className="col-span-5 sm:col-span-2">Preço (MT)<Num step="0.01" value={s.unitPrice} onChange={(v) => updSvc(i, { unitPrice: v })} /></label>
              <div className="col-span-4 text-right text-sm tabular-nums sm:col-span-2">{mt(serviceTotal(s))}</div>
              <button type="button" className="btn-ghost col-span-12 justify-self-end sm:col-span-1" aria-label="Remover" onClick={() => setF((o) => ({ ...o, services: o.services.filter((_, j) => j !== i) }))}><Trash2 className="h-4 w-4" /></button>
              {(s.decoServiceId || s.packageId) && decoMaterials({ db }, s.decoServiceId, s.packageId).size > 0 && datesOk &&
                <button type="button" className="btn-secondary btn-sm col-span-12 justify-self-start" onClick={() => reserveDecoMaterials(s)}>Reservar materiais desta decoração</button>}
            </div>))}</div>}
        </Card>

        <Card title="Valores">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div><span className="label">Materiais</span><div className="text-lg tabular-nums">{mt(t.itemsTotal)}</div></div>
            <div><span className="label">Serviços</span><div className="text-lg tabular-nums">{mt(t.servicesTotal)}</div></div>
            <Field label="Desconto (MT)"><Num step="0.01" value={f.discount} onChange={(v) => set("discount", v)} /></Field>
            <div><span className="label">Total</span><div className="text-2xl font-semibold tabular-nums text-brand-900">{mt(t.total)}</div><div className="text-xs text-stone-500">Sem IVA</div></div>
            <Field label="Sinal combinado (MT)" hint={`Sugestão: ${db.settings.signalPct}% = ${mt(round2((t.total * db.settings.signalPct) / 100))}`}><Num step="0.01" value={f.advance} onChange={(v) => set("advance", v)} /></Field>
            <Field label="Observações" className="sm:col-span-2 lg:col-span-3"><textarea className="input" rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
          </div>
        </Card>
        <div className="flex justify-end gap-2 pb-6"><a className="btn-secondary" href={id ? "#/reservas/" + id : "#/reservas"}>Cancelar</a><button className="btn-primary" disabled={short.length > 0}>{id ? "Guardar alterações" : "Criar reserva"}</button></div>
      </form>
    </>
  );
}

// ------------------------------------------------------------------ ficha da reserva
const NEXT_LABEL: Partial<Record<ResStatus, string>> = { EM_ANALISE: "Marcar em análise", CONFIRMADA: "Confirmar reserva", PENDENTE: "Voltar a pendente", CANCELADA: "Cancelar reserva" };

function Photos({ ids }: { ids: string[] }) {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => { let alive = true; Promise.all(ids.map(photoURL)).then((u) => alive && setUrls(u.filter(Boolean) as string[])); return () => { alive = false; }; }, [ids]);
  if (!ids.length) return null;
  if (!urls.length) return <span className="text-xs text-stone-400">{ids.length} foto(s) noutro aparelho</span>;
  return <div className="mt-1 flex flex-wrap gap-1">{urls.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="Fotografia" className="h-14 w-14 rounded-lg object-cover" /></a>)}</div>;
}
function PhotoPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <label className="btn-secondary btn-sm cursor-pointer"><Camera className="h-4 w-4" />Fotografias ({value.length})
      <input type="file" accept="image/*" capture="environment" multiple hidden onChange={async (e) => { const fs = [...(e.target.files || [])]; const ids = await Promise.all(fs.map(savePhoto)); onChange([...value, ...ids]); e.target.value = ""; }} />
    </label>
  );
}

export function DeliveryForm({ r, close }: { r: Reservation; close: () => void }) {
  const db = useDB(); const { user } = useUser(); const run = useAction();
  const st = logisticsState(db, r.id).filter((s) => s.pending > 0);
  const [lines, setLines] = useState(() => Object.fromEntries(st.map((s) => [s.productId, s.pending])));
  const { v, bind, set } = useForm({ receivedBy: "", notes: "", date: todayISO(), photos: [] as string[] });
  if (!st.length) return <p className="text-sm text-stone-600">Já foi tudo entregue.</p>;
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (run((tx) => registerDelivery(tx, r.id, { ...v, lines: st.map((s) => ({ productId: s.productId, qty: lines[s.productId] || 0 })) }, user.id), "Entrega registada.")) close(); }}>
      <table className="tbl"><thead><tr><th>Material</th><th className="num">Falta</th><th className="num">Entregar agora</th></tr></thead>
        <tbody>{st.map((s) => <tr key={s.productId}><td>{pname(db, s.productId)}</td><td className="num">{s.pending}</td><td className="w-28"><Num value={lines[s.productId]} onChange={(x) => setLines((o) => ({ ...o, [s.productId]: Math.round(x) }))} /></td></tr>)}</tbody></table>
      <div className="grid grid-cols-2 gap-3"><Field label="Recebido por"><input className="input" {...bind("receivedBy")} /></Field><Field label="Data"><input type="date" className="input" {...bind("date")} /></Field></div>
      <Field label="Estado dos materiais / observações"><textarea className="input" rows={2} {...bind("notes")} /></Field>
      <div className="flex items-center justify-between"><PhotoPicker value={v.photos} onChange={set("photos")} /><button className="btn-primary">Registar entrega</button></div>
    </form>
  );
}

export function ReturnForm({ r, close }: { r: Reservation; close: () => void }) {
  const db = useDB(); const { user } = useUser(); const run = useAction(); const toast = useToast();
  const st = logisticsState(db, r.id).filter((s) => s.withClient > 0);
  const [lines, setLines] = useState(() => Object.fromEntries(st.map((s) => [s.productId, { good: s.withClient, damaged: 0, missing: 0 }])));
  const { v, bind, set } = useForm({ notes: "", date: todayISO(), final: logisticsState(db, r.id).every((s) => s.pending <= 0), photos: [] as string[] });
  if (!st.length) return <p className="text-sm text-stone-600">Não há materiais com o cliente.</p>;
  const upd = (pid: string, k: "good" | "damaged" | "missing", x: number) => setLines((o) => ({ ...o, [pid]: { ...o[pid], [k]: Math.round(x) } }));
  return (
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault();
      const res = run((tx) => registerReturn(tx, r.id, { ...v, lines: st.map((s) => ({ productId: s.productId, ...lines[s.productId] })) }, user.id), "Devolução registada.");
      if (res) { if (res.charges.length) toast(`Encargos criados: ${res.charges.map((c) => `${CHARGE_TYPE[c.type]} ${mt(c.amount)}`).join(", ")}`); close(); }
    }}>
      <div className="table-wrap"><table className="tbl"><thead><tr><th>Material</th><th className="num">Com o cliente</th><th className="num">Bom estado</th><th className="num">Danificado</th><th className="num">Em falta</th></tr></thead>
        <tbody>{st.map((s) => <tr key={s.productId}><td>{pname(db, s.productId)}</td><td className="num">{s.withClient}</td>
          {(["good", "damaged", "missing"] as const).map((k) => <td key={k} className="w-24"><Num value={lines[s.productId][k]} onChange={(x) => upd(s.productId, k, x)} /></td>)}</tr>)}</tbody></table></div>
      <p className="text-xs text-stone-500">Danos são cobrados a {db.settings.damagePct}% do custo de reposição; faltas ao custo de reposição; atraso a {db.settings.lateFeePct}% do valor diário por dia. Pode perdoar encargos depois.</p>
      <div className="grid grid-cols-2 gap-3"><Field label="Data da devolução"><input type="date" className="input" {...bind("date")} /></Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={v.final} onChange={(e) => set("final")(e.target.checked)} />Devolução final (encerra o contrato)</label></div>
      <Field label="Observações"><textarea className="input" rows={2} {...bind("notes")} /></Field>
      <div className="flex items-center justify-between"><PhotoPicker value={v.photos} onChange={set("photos")} /><button className="btn-primary">Registar devolução</button></div>
    </form>
  );
}

function PaymentForm({ r, close }: { r: Reservation; close: () => void }) {
  const db = useDB(); const { user } = useUser(); const run = useAction();
  const b = balanceOf(db, r);
  const paidAny = db.payments.some((p) => p.reservationId === r.id && !p.void);
  const { v, set, bind } = useForm({ amount: !paidAny && r.advance > 0 ? Math.min(r.advance, b.balance) : b.balance, type: paidAny ? "PAGAMENTO" : "SINAL", method: "NUMERARIO", category: defaultCategory(db, r), date: todayISO(), description: "" });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); const p = run((tx) => registerPayment(tx, { ...v, reservationId: r.id }, user.id), "Pagamento registado."); if (p) { close(); go(`/imprimir/recibo/${p.id}`); } }}>
      <Alert tone="sky">Em dívida: <b>{mt(b.balance)}</b></Alert>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Valor (MT)"><Num step="0.01" value={v.amount} onChange={set("amount")} /></Field>
        <Field label="Data"><input type="date" className="input" {...bind("date")} /></Field>
        <Field label="Tipo"><Select value={v.type} onChange={set("type")} options={[["SINAL", PAYMENT_TYPE.SINAL], ["PAGAMENTO", PAYMENT_TYPE.PAGAMENTO], ["MULTA", PAYMENT_TYPE.MULTA]]} /></Field>
        <Field label="Forma de pagamento"><Select value={v.method} onChange={set("method")} options={opts(PAYMENT_METHOD)} /></Field>
        <Field label="Categoria de receita" className="col-span-2"><Select value={v.category} onChange={set("category")} options={opts(REVENUE_CATEGORY)} /></Field>
        <Field label="Referência / observação" className="col-span-2"><input className="input" {...bind("description")} placeholder="ex.: n.º da transacção M-Pesa" /></Field>
      </div>
      <button className="btn-primary w-full">Registar e emitir recibo</button>
    </form>
  );
}

export function ReservationDetail({ id }: { id: string }) {
  const db = useDB(); const can = useCan(); const run = useAction(); const { user } = useUser();
  const [tab, setTab] = useState("resumo");
  const r = db.reservations.find((x) => x.id === id);
  if (!r) return <Empty>Reserva não encontrada.</Empty>;
  const c = db.clients.find((x) => x.id === r.clientId);
  const contract = contractOf(db, r.id);
  const t = totals(r); const b = balanceOf(db, r);
  const ls = logisticsState(db, r.id);
  const pays = db.payments.filter((p) => p.reservationId === r.id);
  const charges = db.charges.filter((x) => x.reservationId === r.id);
  const dels = db.deliveries.filter((x) => x.reservationId === r.id);
  const rets = db.returns.filter((x) => x.reservationId === r.id);
  const canDeliver = contract && ["ACTIVO", "EM_CURSO"].includes(contract.status) && ls.some((s) => s.pending > 0);
  const canReturn = contract?.status === "EM_CURSO" && ls.some((s) => s.withClient > 0);
  const transitions = TRANSITIONS[r.status].filter((s) => (s === "CANCELADA" || s === "CONFIRMADA" ? can("reservations.confirm") : can("reservations.manage")));
  return (
    <>
      <PageHeader title={`${r.number} · ${r.eventType}`} subtitle={<>{c?.name} · {fmtDate(r.eventDate)} · {r.venue} <StatusBadge map={RESERVATION_STATUS} value={r.status} /></>} back={{ href: "#/reservas", label: "Reservas" }}
        actions={<>
          {transitions.map((s) => s === "CANCELADA"
            ? <ConfirmButton key={s} danger label={NEXT_LABEL[s]} title="Cancelar reserva" message="Os materiais ficam livres para outras reservas. Pagamentos já feitos continuam registados (pode anulá-los nas Finanças)." requireReason="Motivo do cancelamento" confirmLabel="Cancelar reserva" onConfirm={(why) => !!run((tx) => changeStatus(tx, r.id, s, user.id, why), "Reserva cancelada.")} />
            : <button key={s} type="button" className={s === "CONFIRMADA" ? "btn-primary" : "btn-secondary"} onClick={() => run((tx) => changeStatus(tx, r.id, s, user.id), s === "CONFIRMADA" ? "Reserva confirmada: materiais cativos." : "Estado actualizado.")}>{NEXT_LABEL[s]}</button>)}
          {can("reservations.manage") && ["PENDENTE", "EM_ANALISE", "CONFIRMADA"].includes(r.status) && !contract && <a className="btn-secondary" href={`#/reservas/${r.id}/editar`}><Pencil className="h-4 w-4" />Editar</a>}
          {can("contracts.manage") && r.status === "CONFIRMADA" && !contract && <ModalButton label="Gerar contrato" icon={<FileSignature className="h-4 w-4" />} className="btn-primary" title="Gerar contrato de aluguer">{(close) => <ContractForm r={r} close={close} />}</ModalButton>}
          {can("logistics.operate") && canDeliver && <ModalButton label="Registar entrega" icon={<Truck className="h-4 w-4" />} className="btn-primary" title="Entrega de materiais" wide>{(close) => <DeliveryForm r={r} close={close} />}</ModalButton>}
          {can("logistics.operate") && canReturn && <ModalButton label="Registar devolução" icon={<PackageCheck className="h-4 w-4" />} className="btn-primary" title="Devolução de materiais" wide>{(close) => <ReturnForm r={r} close={close} />}</ModalButton>}
          {can("finance.manage") && r.status !== "CANCELADA" && b.balance > 0.004 && <ModalButton label="Registar pagamento" icon={<Banknote className="h-4 w-4" />} title="Registar pagamento">{(close) => <PaymentForm r={r} close={close} />}</ModalButton>}
        </>} />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[["Total", mt(t.total)], ["Encargos", mt(b.charges)], ["Pago", mt(b.paid)], ["Em dívida", mt(b.balance)]].map(([l, v]) => (
          <div key={l} className="card p-4"><div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">{l}</div><div className={"mt-1 text-lg font-semibold tabular-nums " + (l === "Em dívida" && b.balance > 0.004 ? "text-rose-700" : "")}>{v}</div></div>
        ))}
      </div>

      <div className="no-print mb-4 flex flex-wrap gap-2 text-sm">
        <a className="btn-secondary btn-sm" href={`#/imprimir/orcamento/${r.id}`}><Printer className="h-4 w-4" />Orçamento</a>
        {contract && <a className="btn-secondary btn-sm" href={`#/imprimir/contrato/${r.id}`}><Printer className="h-4 w-4" />Contrato {contract.number}</a>}
        {contract && <a className="btn-secondary btn-sm" href={`#/imprimir/ficha/${r.id}`}><Printer className="h-4 w-4" />Ficha de entrega</a>}
      </div>

      <Tabs value={tab} onChange={setTab} tabs={[["resumo", "Resumo"], ["logistica", `Entregas e devoluções (${dels.length + rets.length})`], ["financeiro", `Pagamentos (${pays.length})`], ["historico", "Histórico"]]} />

      {tab === "resumo" && <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Evento"><DL items={[
          ["Cliente", c ? <a className="link" href={"#/clientes/" + c.id}>{c.name}</a> : "—"], ["Telefone", c?.phone || "—"], ["Tipo", r.eventType], ["Nome", r.eventName || "—"],
          ["Data", fmtDate(r.eventDate)], ["Horário", r.startTime ? `${r.startTime}${r.endTime ? " – " + r.endTime : ""}` : "—"], ["Local", r.venue], ["Convidados", r.guests ? num(r.guests) : "—"],
          ["Entrega", fmtDate(r.deliveryDate)], ["Devolução", fmtDate(r.returnDate)], ["Contacto no local", r.contact || "—"], ["Contrato", contract ? <>{contract.number} <StatusBadge map={CONTRACT_STATUS} value={contract.status} /></> : "—"],
          ["Preços", PRICE_TIER[r.priceTier || "RETALHO"]], ["Sinal combinado", mt(r.advance)], ["Observações", r.notes || "—"], ...(r.cancelReason ? [["Motivo do cancelamento", r.cancelReason] as [string, string]] : []),
        ]} /></Card>
        <div className="space-y-5 lg:col-span-2">
          <Card title="Materiais" pad={false}>
            {!r.items.length ? <div className="p-5 text-sm text-stone-500">Sem materiais.</div> : <div className="table-wrap"><table className="tbl">
              <thead><tr><th>Material</th><th className="num">Qtd.</th><th className="num">Preço</th><th className="num">Subtotal</th><th className="num">Entregue</th><th className="num">Com cliente</th><th className="num">Devolvido</th></tr></thead>
              <tbody>{r.items.map((i, k) => { const s = ls.find((x) => x.productId === i.productId); return (
                <tr key={k}><td><a className="link" href={"#/stock/" + i.productId}>{pname(db, i.productId)}</a></td><td className="num">{i.qty}</td><td className="num">{mt(i.unitPrice)}/{i.unit === "HORA" ? "h" : "dia"} × {i.periods}</td><td className="num">{mt(lineTotal(i))}</td>
                  <td className="num">{s?.delivered ?? 0}</td><td className="num">{s?.withClient ?? 0}</td><td className="num text-xs">{s ? `${s.good} bom · ${s.damaged} danif. · ${s.missing} falta` : "—"}</td></tr>); })}</tbody>
            </table></div>}
          </Card>
          <Card title="Serviços" pad={false}>
            {!r.services.length ? <div className="p-5 text-sm text-stone-500">Sem serviços.</div> : <div className="table-wrap"><table className="tbl">
              <thead><tr><th>Serviço</th><th className="num">Qtd.</th><th className="num">Subtotal</th><th>Execução</th></tr></thead>
              <tbody>{r.services.map((s) => <tr key={s.key}><td>{s.description}<div className="text-xs text-stone-500">{SERVICE_TYPE[s.type]}</div></td><td className="num">{s.qty}</td><td className="num">{mt(serviceTotal(s))}</td>
                <td>{can("decoration.manage") && HOLDING.includes(r.status) ? <Select className="max-w-[160px]" value={s.status} onChange={(v) => run((tx) => setServiceStatus(tx, r.id, s.key, v))} options={Object.entries(EXECUTION_STATUS).map(([k, x]) => [k, x.label])} /> : <StatusBadge map={EXECUTION_STATUS} value={s.status} />}</td></tr>)}</tbody>
            </table></div>}
            <div className="flex justify-end gap-6 border-t border-stone-100 px-5 py-3 text-sm"><span>Bruto {mt(t.gross)}</span>{r.discount > 0 && <span>Desconto −{mt(r.discount)}</span>}<b>Total {mt(t.total)}</b></div>
          </Card>
        </div>
      </div>}

      {tab === "logistica" && <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Entregas">{!dels.length ? <p className="text-sm text-stone-500">Sem entregas.</p> : <ul className="space-y-3">{dels.map((d) => <li key={d.id} className="rounded-xl border border-stone-200 p-3 text-sm">
          <div className="flex justify-between"><b>{d.number}</b><span className="text-stone-500">{fmtDate(d.date)}</span></div>
          <div className="text-stone-600">{d.items.map((i) => `${i.qty} × ${pname(db, i.productId)}`).join(", ")}</div>
          {d.receivedBy && <div className="text-xs text-stone-500">Recebido por {d.receivedBy}</div>}{d.notes && <div className="text-xs text-stone-500">{d.notes}</div>}
          <Photos ids={d.photos} /><a className="link mt-1 inline-block text-xs" href={`#/imprimir/entrega/${d.id}`}>Comprovativo</a></li>)}</ul>}</Card>
        <Card title="Devoluções">{!rets.length ? <p className="text-sm text-stone-500">Sem devoluções.</p> : <ul className="space-y-3">{rets.map((d) => <li key={d.id} className="rounded-xl border border-stone-200 p-3 text-sm">
          <div className="flex justify-between"><b>{d.number}</b><span className="text-stone-500">{fmtDate(d.date)}</span></div>
          <div className="text-stone-600">{d.items.map((i) => `${pname(db, i.productId)}: ${i.good} bom, ${i.damaged} danif., ${i.missing} falta`).join(" · ")}</div>
          {d.notes && <div className="text-xs text-stone-500">{d.notes}</div>}<Photos ids={d.photos} /><a className="link mt-1 inline-block text-xs" href={`#/imprimir/devolucao/${d.id}`}>Comprovativo</a></li>)}</ul>}</Card>
      </div>}

      {tab === "financeiro" && <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Pagamentos" pad={false} className="lg:col-span-2">
          {!pays.length ? <div className="p-5 text-sm text-stone-500">Sem pagamentos.</div> : <div className="table-wrap"><table className="tbl"><thead><tr><th>Recibo</th><th>Data</th><th>Tipo</th><th className="num">Valor</th><th></th></tr></thead>
            <tbody>{pays.map((p) => <tr key={p.id} className={p.void ? "opacity-50" : ""}><td><a className="link" href={`#/imprimir/recibo/${p.id}`}>{p.number}</a></td><td>{fmtDate(p.date)}</td><td>{PAYMENT_TYPE[p.type]}<div className="text-xs text-stone-500">{PAYMENT_METHOD[p.method]}</div></td>
              <td className="num">{p.void ? <s>{mt(p.amount)}</s> : mt(p.amount)}{p.void && <div className="text-xs text-rose-700">Anulado: {p.voidReason}</div>}</td>
              <td>{!p.void && can("finance.void") && <ConfirmButton danger className="btn-ghost btn-sm" label="Anular" title={`Anular ${p.number}`} message="O recebimento fica registado como anulado e o valor volta a estar em dívida." requireReason="Motivo da anulação" confirmLabel="Anular" onConfirm={(why) => !!run((tx) => voidPayment(tx, p.id, why), "Recebimento anulado.")} />}</td></tr>)}</tbody></table></div>}
        </Card>
        <Card title="Encargos (danos, perdas, atrasos)" className="lg:col-span-2" actions={can("contracts.manage") && contract && <ModalButton label="Adicionar encargo" className="btn-secondary btn-sm" title="Adicionar encargo">{(close) => <ChargeForm r={r} close={close} />}</ModalButton>}>
          {!charges.length ? <p className="text-sm text-stone-500">Sem encargos.</p> : <table className="tbl"><thead><tr><th>Data</th><th>Tipo</th><th>Descrição</th><th className="num">Valor</th><th></th></tr></thead>
            <tbody>{charges.map((ch) => <tr key={ch.id} className={ch.waived ? "opacity-50" : ""}><td>{fmtDate(ch.date)}</td><td>{CHARGE_TYPE[ch.type]}</td><td>{ch.description}{ch.waived && <div className="text-xs">Perdoado: {ch.waiveReason}</div>}</td><td className="num">{mt(ch.amount)}</td>
              <td>{!ch.waived && can("contracts.manage") && <ConfirmButton className="btn-ghost btn-sm" label="Perdoar" title="Perdoar encargo" message="O valor deixa de contar na dívida do cliente." requireReason="Motivo" onConfirm={(why) => !!run((tx) => waiveCharge(tx, ch.id, why), "Encargo perdoado.")} />}</td></tr>)}</tbody></table>}
        </Card>
      </div>}

      {tab === "historico" && <Card title="Histórico de estados"><ul className="space-y-2 text-sm">{r.history.map((h, i) => <li key={i} className="flex flex-wrap gap-2"><span className="text-stone-500">{fmtDateTime(new Date(h.at))}</span><StatusBadge map={RESERVATION_STATUS} value={h.status} /><span>{db.users.find((u) => u.id === h.userId)?.name || ""}</span>{h.note && <span className="text-stone-500">· {h.note}</span>}</li>)}</ul></Card>}
    </>
  );
}

function ContractForm({ r, close }: { r: Reservation; close: () => void }) {
  const db = useDB(); const run = useAction();
  const { v, set, bind } = useForm({ terms: db.settings.terms });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (run((tx) => createContract(tx, r.id, v), "Contrato gerado. Pode imprimi-lo agora.")) { close(); go("/imprimir/contrato/" + r.id); } }}>
      <Field label="Condições do contrato"><textarea className="input" rows={8} {...bind("terms")} /></Field>
      <button className="btn-primary w-full">Gerar contrato</button>
    </form>
  );
}
function ChargeForm({ r, close }: { r: Reservation; close: () => void }) {
  const run = useAction();
  const { v, set, bind } = useForm({ type: "OUTRO", description: "", amount: 0 });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (run((tx) => addCharge(tx, r.id, { ...v, type: v.type as "OUTRO" }), "Encargo adicionado.")) close(); }}>
      <Field label="Tipo"><Select value={v.type} onChange={set("type")} options={opts(CHARGE_TYPE)} /></Field>
      <Field label="Descrição *"><input className="input" required {...bind("description")} /></Field>
      <Field label="Valor (MT)"><Num step="0.01" value={v.amount} onChange={set("amount")} /></Field>
      <button className="btn-primary w-full">Adicionar</button>
    </form>
  );
}
