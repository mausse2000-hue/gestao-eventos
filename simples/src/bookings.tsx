import { useMemo, useState } from "react";
import clsx from "clsx";
import { Plus, Printer, Truck, PackageCheck, CheckCircle2, Trash2, Pencil, X } from "lucide-react";
import {
  addDays, addPayment, deleteBooking, fmtDate, freeQty, METHODS, mt, registerReturn, round2, saveBooking, saveClient, setStatus,
  shortages, STATUS, todayISO, totals, useDB, type Booking, type BookingInput, type Status,
} from "./data";
import { Badge, Card, Confirm, Empty, Field, go, matches, Num, Page, Pop, useOwner, useRun, useToast } from "./kit";

export const cname = (d: ReturnType<typeof useDB>, id: string) => d.clients.find((c) => c.id === id)?.name || "—";
const EVENTS = ["Casamento", "Aniversário", "Baptizado", "Festa infantil", "Graduação", "Evento empresarial", "Funeral / cerimónia", "Outro"];

// ------------------------------------------------------------------ lista
export function Bookings() {
  const d = useDB();
  const [q, setQ] = useState("");
  const [f, setF] = useState<"activas" | Status | "todas">("activas");
  const rows = d.bookings
    .filter((b) => f === "todas" || (f === "activas" ? ["ORCAMENTO", "CONFIRMADA", "ENTREGUE"].includes(b.status) : b.status === f))
    .filter((b) => matches(q, b.number, cname(d, b.clientId), b.place, b.event))
    .sort((a, b) => (f === "activas" ? (a.eventDate < b.eventDate ? -1 : 1) : (a.eventDate < b.eventDate ? 1 : -1)));
  const chips: [typeof f, string][] = [["activas", "Activas"], ["ORCAMENTO", "Orçamentos"], ["CONFIRMADA", "Confirmadas"], ["ENTREGUE", "Com o cliente"], ["DEVOLVIDA", "Devolvidas"], ["CANCELADA", "Canceladas"], ["todas", "Todas"]];
  return (
    <Page title="Reservas" actions={<a className="btn-primary" href="#/reservas/nova"><Plus className="h-4 w-4" />Nova reserva</a>}>
      <input type="search" className="input mb-3" placeholder="Procurar por cliente, número, local…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">{chips.map(([k, l]) => <button key={k} type="button" onClick={() => setF(k)} className={clsx("chip shrink-0 border px-3 py-1.5 text-sm", f === k ? "border-brand-700 bg-brand-700 text-white" : "border-stone-300 bg-white text-stone-700")}>{l}</button>)}</div>
      {!rows.length ? <Empty>{d.bookings.length ? "Nenhuma reserva aqui." : "Ainda não há reservas. Toque em «Nova reserva»."}</Empty> :
        <div className="space-y-2">{rows.map((b) => <BookingRow key={b.id} b={b} />)}</div>}
    </Page>
  );
}
export function BookingRow({ b, note }: { b: Booking; note?: string }) {
  const d = useDB(); const t = totals(d, b);
  const late = b.status === "ENTREGUE" && b.ret < todayISO();
  return (
    <a href={"#/reservas/" + b.id} className="card flex items-center gap-3 p-3 hover:border-brand-300">
      <div className="w-14 shrink-0 rounded-xl bg-brand-50 py-1 text-center text-brand-900"><div className="text-lg font-semibold leading-tight">{b.eventDate.slice(8, 10)}</div><div className="text-[11px] uppercase">{new Date(b.eventDate + "T00:00:00Z").toLocaleDateString("pt-PT", { month: "short", timeZone: "UTC" })}</div></div>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{cname(d, b.clientId)} <span className="text-stone-400">· {b.event || "Evento"}</span></div>
        <div className="truncate text-xs text-stone-500">{b.number} · {b.place || "—"}{note && <> · <b className="text-stone-700">{note}</b></>}</div>
        <div className="mt-1 flex flex-wrap gap-1"><Badge s={b.status} />{late && <span className="chip bg-rose-600 text-white">Devolução atrasada</span>}</div>
      </div>
      <div className="shrink-0 text-right text-sm"><div className="font-semibold tabular-nums">{mt(t.total)}</div>{t.owe > 0.004 && b.status !== "ORCAMENTO" && b.status !== "CANCELADA" && <div className="text-xs text-rose-700">deve {mt(t.owe)}</div>}</div>
    </a>
  );
}

// ------------------------------------------------------------------ nova / editar
export function BookingForm({ id }: { id?: string }) {
  const d = useDB(); const run = useRun(); const toast = useToast();
  const old = id ? d.bookings.find((b) => b.id === id) : undefined;
  const t0 = addDays(todayISO(), 7);
  const [f, setF] = useState<BookingInput>(() => old
    ? { clientId: old.clientId, event: old.event, eventDate: old.eventDate, place: old.place, deliver: old.deliver, ret: old.ret, lines: old.lines.map((l) => ({ ...l })), services: old.services.map((s) => ({ ...s })), discount: old.discount, notes: old.notes }
    : { clientId: new URLSearchParams(location.hash.split("?")[1] || "").get("cliente") || "", event: "", eventDate: t0, place: "", deliver: t0, ret: addDays(t0, 1), lines: [], services: [], discount: 0, notes: "" });
  const set = <K extends keyof BookingInput>(k: K, v: BookingInput[K]) => setF((x) => ({ ...x, [k]: v }));
  const [iq, setIq] = useState("");
  const [newClient, setNewClient] = useState<{ name: string; phone: string } | null>(null);


  const sum = round2(f.lines.reduce((a, l) => a + l.qty * l.price, 0) + f.services.reduce((a, s) => a + (s.price || 0), 0));
  const total = Math.max(0, round2(sum - f.discount));
  const free = (itemId: string) => freeQty(d, itemId, f.deliver, f.ret, id);
  const short = shortages(d, { id: id || "", lines: f.lines, deliver: f.deliver, ret: f.ret });
  const groups = useMemo(() => {
    const g: Record<string, typeof d.items> = {};
    for (const it of d.items.filter((x) => matches(iq, x.name, x.group)).sort((a, b) => a.name.localeCompare(b.name))) (g[it.group || "Outros"] ||= []).push(it);
    return Object.entries(g).sort(([a], [b]) => a.localeCompare(b));
  }, [d.items, iq]);

  if (id && !old) return <Empty>Reserva não encontrada.</Empty>;
  if (old && !["ORCAMENTO", "CONFIRMADA"].includes(old.status)) return <Page title="Editar reserva" back={"/reservas/" + id}><Empty>Esta reserva já não pode ser alterada.</Empty></Page>;

  const setQty = (itemId: string, v: number) => {
    const q = Math.max(0, Math.round(v));
    setF((x) => {
      const has = x.lines.some((l) => l.itemId === itemId);
      if (!q) return { ...x, lines: x.lines.filter((l) => l.itemId !== itemId) };
      if (has) return { ...x, lines: x.lines.map((l) => (l.itemId === itemId ? { ...l, qty: q } : l)) };
      return { ...x, lines: [...x.lines, { itemId, qty: q, price: d.items.find((i) => i.id === itemId)?.price || 0 }] };
    });
  };
  const submit = () => {
    let clientId = f.clientId;
    if (newClient) {
      const c = run((x) => saveClient(x, { name: newClient.name, phone: newClient.phone }), undefined, `Cliente criado: ${newClient.name}`);
      if (!c) return; clientId = c.id;
    }
    const b = run((x) => saveBooking(x, { ...f, clientId }, id), id ? "Reserva actualizada." : "Reserva criada.", id ? `Reserva alterada: ${old!.number}` : "Nova reserva");
    if (b) go("/reservas/" + b.id);
  };

  return (
    <Page title={old ? `Editar ${old.number}` : "Nova reserva"} back={old ? "/reservas/" + id : "/reservas"}>
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <Card title="1. Cliente e evento">
            <div className="grid gap-3 sm:grid-cols-2">
              {newClient ? <>
                <Field label="Nome do cliente novo"><input className="input" value={newClient.name} onChange={(e) => setNewClient({ ...newClient, name: e.target.value })} autoFocus /></Field>
                <Field label="Telefone"><div className="flex gap-2"><input className="input" inputMode="tel" value={newClient.phone} onChange={(e) => setNewClient({ ...newClient, phone: e.target.value })} /><button type="button" className="btn-ghost px-2" onClick={() => setNewClient(null)} aria-label="Escolher cliente existente"><X className="h-4 w-4" /></button></div></Field>
              </> : <Field label="Cliente" className="sm:col-span-2"><div className="flex gap-2">
                <select className="input" value={f.clientId} onChange={(e) => set("clientId", e.target.value)}><option value="">— escolher —</option>{[...d.clients].sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${c.phone}` : ""}</option>)}</select>
                <button type="button" className="btn-secondary shrink-0" onClick={() => setNewClient({ name: "", phone: "" })}><Plus className="h-4 w-4" />Novo</button></div></Field>}
              <Field label="Tipo de evento"><input className="input" list="ev" value={f.event} onChange={(e) => set("event", e.target.value)} placeholder="ex.: Casamento" /><datalist id="ev">{EVENTS.map((x) => <option key={x} value={x} />)}</datalist></Field>
              <Field label="Data do evento"><input type="date" className="input" value={f.eventDate} onChange={(e) => { const v = e.target.value; setF((x) => ({ ...x, eventDate: v, deliver: !old && v ? v : x.deliver, ret: !old && v ? addDays(v, 1) : x.ret })); }} /></Field>
              <Field label="Local" className="sm:col-span-2"><input className="input" value={f.place} onChange={(e) => set("place", e.target.value)} placeholder="ex.: Salão X, Matola" /></Field>
              <Field label="Entrega do material"><input type="date" className="input" value={f.deliver} onChange={(e) => set("deliver", e.target.value)} /></Field>
              <Field label="Devolução do material"><input type="date" className="input" value={f.ret} onChange={(e) => set("ret", e.target.value)} /></Field>
            </div>
          </Card>

          <Card title="2. Material">
            {!d.items.length ? <Empty>Ainda não há material registado. <a className="link" href="#/material">Registar material</a></Empty> : <>
              <input type="search" className="input mb-2" placeholder="Procurar material (ex.: garfos, cadeiras)…" value={iq} onChange={(e) => setIq(e.target.value)} />
              <p className="mb-2 text-xs text-stone-500">Escreva a quantidade a alugar ao lado de cada material. "Livres" já conta as outras reservas confirmadas nessas datas.</p>
              <div className="max-h-[28rem] space-y-3 overflow-y-auto rounded-xl border border-stone-200 p-2">
                {groups.map(([g, list]) => <div key={g}><div className="mb-1 px-1 text-xs font-semibold uppercase text-stone-500">{g}</div>
                  <div className="divide-y divide-stone-100">{list.map((it) => { const fr = free(it.id); const l = f.lines.find((x) => x.itemId === it.id); const q = l?.qty || 0; return (
                    <div key={it.id} className={clsx("grid grid-cols-[1fr_84px] items-center gap-2 rounded-lg px-1 py-1.5", q > 0 && "bg-brand-50")}>
                      <div className="min-w-0"><div className="truncate text-sm font-medium">{it.name}</div>
                        <div className={clsx("text-xs", q > fr ? "font-semibold text-rose-700" : fr <= 0 ? "text-rose-700" : "text-stone-500")}>{q > fr ? `Só há ${Math.max(0, fr)} livres` : `${fr} livres`} · {mt(l?.price ?? it.price)}/un.{q > 0 && <> · <b>{mt(q * (l?.price ?? it.price))}</b></>}</div></div>
                      <Num aria-label={"Quantidade de " + it.name} value={q} onChange={(v) => setQty(it.id, v)} className="text-center" />
                    </div>); })}</div></div>)}
              </div>
              {f.lines.length > 0 && <details className="mt-2 rounded-xl border border-stone-200 p-2 text-sm">
                <summary className="cursor-pointer font-medium">Escolhido: {f.lines.length} material(is) · {mt(f.lines.reduce((a, l) => a + l.qty * l.price, 0))} <span className="font-normal text-stone-500">(toque para mudar preços)</span></summary>
                <div className="mt-2 divide-y divide-stone-100">{f.lines.map((l, i) => <div key={l.itemId} className="grid grid-cols-[1fr_60px_100px] items-center gap-2 py-1.5">
                  <span className="truncate">{d.items.find((x) => x.id === l.itemId)?.name}</span><span className="text-right tabular-nums">{l.qty} ×</span>
                  <Num aria-label="Preço por unidade" step="0.01" value={l.price} onChange={(v) => set("lines", f.lines.map((x, k) => k === i ? { ...x, price: v } : x))} />
                </div>)}</div></details>}
            </>}
          </Card>

          <Card title="3. Serviços (decoração, transporte, montagem…)">
            {d.services.length > 0 && <div className="mb-3 flex flex-wrap gap-2">{d.services.map((s) => <button key={s.id} type="button" className="btn-secondary btn-sm" onClick={() => set("services", [...f.services, { desc: s.name, price: s.price }])}><Plus className="h-3 w-3" />{s.name} · {mt(s.price)}</button>)}</div>}
            {f.services.map((s, i) => <div key={i} className="mb-2 grid grid-cols-[1fr_110px_32px] gap-2">
              <input className="input" placeholder="Descrição do serviço" value={s.desc} onChange={(e) => set("services", f.services.map((x, k) => k === i ? { ...x, desc: e.target.value } : x))} />
              <Num aria-label="Valor do serviço" step="0.01" value={s.price} onChange={(v) => set("services", f.services.map((x, k) => k === i ? { ...x, price: v } : x))} />
              <button type="button" className="btn-ghost px-1" aria-label="Tirar serviço" onClick={() => set("services", f.services.filter((_, k) => k !== i))}><X className="h-4 w-4" /></button></div>)}
            <button type="button" className="btn-secondary btn-sm" onClick={() => set("services", [...f.services, { desc: "", price: 0 }])}><Plus className="h-3 w-3" />Outro serviço</button>
            {!d.services.length && <p className="mt-2 text-xs text-stone-500">Dica: registe os serviços que faz sempre em <a className="link" href="#/servicos">Serviços</a> para os adicionar com um toque.</p>}
          </Card>
        </div>

        <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Card title="4. Valor">
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><span>Material e serviços</span><span className="tabular-nums">{mt(sum)}</span></div>
              <Field label="Desconto (MT)"><Num step="0.01" value={f.discount} onChange={(v) => set("discount", v)} /></Field>
              <div className="flex justify-between border-t border-stone-200 pt-2 text-lg font-semibold"><span>Total</span><span className="tabular-nums">{mt(total)}</span></div>
              <p className="text-xs text-stone-500">Sem IVA.</p>
              <Field label="Observações"><textarea className="input" rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
            </div>
          </Card>
          {short.length > 0 && <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Falta material nessas datas: {short.map((s) => `${s.name} (pediu ${s.want}, livres ${s.free})`).join(", ")}. Pode guardar como orçamento, mas só confirma quando houver material.</div>}
          <button type="button" className="btn-primary w-full py-3 text-base" onClick={submit}>{old ? "Guardar alterações" : "Guardar reserva"}</button>
        </div>
      </div>
    </Page>
  );
}

// ------------------------------------------------------------------ ficha da reserva
export function BookingView({ id }: { id: string }) {
  const d = useDB(); const run = useRun(); const owner = useOwner();
  const b = d.bookings.find((x) => x.id === id);
  if (!b) return <Page title="Reserva" back="/reservas"><Empty>Reserva não encontrada.</Empty></Page>;
  const c = d.clients.find((x) => x.id === b.clientId);
  const t = totals(d, b);
  const pays = d.payments.filter((p) => p.bookingId === b.id).sort((a, z) => (a.date < z.date ? -1 : 1));
  const short = b.status === "ORCAMENTO" || b.status === "CONFIRMADA" ? shortages(d, b) : [];
  const st = (to: Status, msg: string) => run((x) => setStatus(x, b.id, to), msg, `${b.number}: ${STATUS[to].label}`);
  const late = b.status === "ENTREGUE" && b.ret < todayISO();

  return (
    <Page title={b.number} back="/reservas" actions={<Badge s={b.status} />}>
      {late && <div className="mb-3 rounded-xl bg-rose-600 p-3 text-sm text-white">A devolução estava marcada para {fmtDate(b.ret)}. O material ainda está com o cliente.</div>}
      {short.length > 0 && <div className="mb-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Falta material: {short.map((s) => `${s.name} (pediu ${s.want}, livres ${s.free})`).join(", ")}.</div>}

      <div className="mb-4 flex flex-wrap gap-2">
        {b.status === "ORCAMENTO" && <button type="button" className="btn-primary" onClick={() => st("CONFIRMADA", "Reserva confirmada. O material fica reservado.")}><CheckCircle2 className="h-4 w-4" />Confirmar reserva</button>}
        {b.status === "CONFIRMADA" && <Confirm className="btn-primary" label={<><Truck className="h-4 w-4" />Entregar material</>} title="Entregar material" yes="Sim, foi entregue"
          message={<>Confirma que o material desta reserva foi entregue ao cliente? <ul className="mt-2 list-disc pl-5">{b.lines.map((l) => <li key={l.itemId}>{l.qty} × {d.items.find((i) => i.id === l.itemId)?.name}</li>)}</ul></>}
          onYes={() => !!st("ENTREGUE", "Entrega registada.")} />}
        {b.status === "ENTREGUE" && <Pop className="btn-primary" icon={<PackageCheck className="h-4 w-4" />} label="Receber material de volta" title="Devolução">{(close) => <ReturnForm b={b} close={close} />}</Pop>}
        {["ORCAMENTO", "CONFIRMADA"].includes(b.status) && <a className="btn-secondary" href={`#/reservas/${b.id}/editar`}><Pencil className="h-4 w-4" />Editar</a>}
        {b.status !== "CANCELADA" && b.status !== "ORCAMENTO" && t.owe > 0.004 && <Pop className="btn-gold" label="Receber pagamento" title="Receber pagamento">{(close) => <PayForm b={b} owe={t.owe} close={close} />}</Pop>}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Cliente e evento">
          <dl className="grid grid-cols-[110px_1fr] gap-y-1 text-sm">
            <dt className="text-stone-500">Cliente</dt><dd><a className="link" href={"#/clientes/" + b.clientId}>{c?.name}</a>{c?.phone && <> · <a className="link" href={"tel:" + c.phone}>{c.phone}</a></>}</dd>
            <dt className="text-stone-500">Evento</dt><dd>{b.event || "—"} · {fmtDate(b.eventDate)}</dd>
            <dt className="text-stone-500">Local</dt><dd>{b.place || "—"}</dd>
            <dt className="text-stone-500">Entrega</dt><dd>{fmtDate(b.deliver)}</dd>
            <dt className="text-stone-500">Devolução</dt><dd>{fmtDate(b.ret)}</dd>
            {b.notes && <><dt className="text-stone-500">Notas</dt><dd className="whitespace-pre-line">{b.notes}</dd></>}
          </dl>
        </Card>
        <Card title="Valores">
          <div className="space-y-1 text-sm">
            <div className="flex justify-between"><span>Material</span><span>{mt(t.items)}</span></div>
            {t.services > 0 && <div className="flex justify-between"><span>Serviços</span><span>{mt(t.services)}</span></div>}
            {b.discount > 0 && <div className="flex justify-between"><span>Desconto</span><span>−{mt(b.discount)}</span></div>}
            {b.extra > 0 && <div className="flex justify-between text-rose-700"><span>Danos / perdas</span><span>{mt(b.extra)}</span></div>}
            <div className="flex justify-between border-t border-stone-200 pt-1 font-semibold"><span>Total</span><span>{mt(t.total)}</span></div>
            <div className="flex justify-between text-emerald-700"><span>Pago</span><span>{mt(t.paid)}</span></div>
            <div className={clsx("flex justify-between text-base font-semibold", t.owe > 0.004 ? "text-rose-700" : "text-stone-500")}><span>Falta pagar</span><span>{mt(Math.max(0, t.owe))}</span></div>
          </div>
        </Card>
        <Card title="Material e serviços">
          <ul className="divide-y divide-stone-100 text-sm">
            {b.lines.map((l) => { const it = d.items.find((x) => x.id === l.itemId); const m = b.missing[l.itemId] || 0, k = b.broken?.[l.itemId] || 0; return (
              <li key={l.itemId} className="flex justify-between gap-2 py-1.5"><span>{l.qty} × {it?.name || "?"}{(m > 0 || k > 0) && <span className="block text-xs text-rose-700">{m > 0 && `${m} em falta `}{k > 0 && `${k} partido(s)`}</span>}</span><span className="tabular-nums">{mt(l.qty * l.price)}</span></li>); })}
            {b.services.map((s, i) => <li key={i} className="flex justify-between gap-2 py-1.5"><span>{s.desc}</span><span className="tabular-nums">{mt(s.price)}</span></li>)}
          </ul>
        </Card>
        <Card title="Pagamentos">
          {!pays.length ? <p className="text-sm text-stone-500">{b.status === "ORCAMENTO" ? "Confirme a reserva para registar pagamentos." : "Ainda não há pagamentos."}</p> :
            <ul className="divide-y divide-stone-100 text-sm">{pays.map((p) => <li key={p.id} className="flex flex-wrap items-center gap-2 py-1.5">
              <span className="mr-auto">{fmtDate(p.date)} · {p.method}{p.note && <span className="text-stone-500"> · {p.note}</span>}</span><b className="tabular-nums">{mt(p.amount)}</b>
              <a className="btn-ghost btn-sm" href={"#/imprimir/recibo/" + p.id}><Printer className="h-3.5 w-3.5" />Recibo</a>
              {owner && <Confirm className="btn-ghost btn-sm text-rose-700" label={<Trash2 className="h-3.5 w-3.5" />} title="Apagar pagamento" message={`Apagar o pagamento ${p.number} de ${mt(p.amount)}? O valor volta a ficar em dívida.`} yes="Apagar" onYes={() => !!run((x) => { x.payments = x.payments.filter((y) => y.id !== p.id); x._del[p.id] = Date.now(); return true; }, "Pagamento apagado.", `Pagamento apagado: ${p.number} (${mt(p.amount)}) de ${b.number}`)} />}
            </li>)}</ul>}
        </Card>
      </div>

      <Card title="Imprimir ou guardar em PDF" className="mt-4">
        <div className="flex flex-wrap gap-2">
          <a className="btn-secondary" href={"#/imprimir/orcamento/" + b.id}><Printer className="h-4 w-4" />Orçamento</a>
          {b.status !== "ORCAMENTO" && b.status !== "CANCELADA" && <a className="btn-secondary" href={"#/imprimir/contrato/" + b.id}><Printer className="h-4 w-4" />Contrato</a>}
          {b.status !== "ORCAMENTO" && b.status !== "CANCELADA" && <a className="btn-secondary" href={"#/imprimir/guia/" + b.id}><Printer className="h-4 w-4" />Guia de entrega e devolução</a>}
        </div>
      </Card>

      <div className="mt-6 flex flex-wrap gap-2 border-t border-stone-200 pt-4">
        {b.status === "CONFIRMADA" && <button type="button" className="btn-ghost btn-sm" onClick={() => st("ORCAMENTO", "Voltou a orçamento. O material deixa de estar reservado.")}>Voltar a orçamento</button>}
        {["ORCAMENTO", "CONFIRMADA"].includes(b.status) && <Confirm className="btn-ghost btn-sm text-rose-700" label="Cancelar reserva" title="Cancelar reserva" message="A reserva fica cancelada e o material fica livre. Os pagamentos já feitos continuam registados." yes="Cancelar reserva" onYes={() => !!st("CANCELADA", "Reserva cancelada.")} />}
        {b.status === "CANCELADA" && <button type="button" className="btn-ghost btn-sm" onClick={() => st("ORCAMENTO", "Reserva reaberta como orçamento.")}>Reabrir como orçamento</button>}
        {(b.status === "ORCAMENTO" || b.status === "CANCELADA") && <Confirm className="btn-ghost btn-sm text-rose-700" label="Apagar" title="Apagar reserva" message={`Apagar ${b.number} para sempre?`} yes="Apagar" onYes={() => { if (run((x) => deleteBooking(x, b.id), "Reserva apagada.", `Reserva apagada: ${b.number}`) !== undefined) go("/reservas"); }} />}
      </div>
    </Page>
  );
}

function ReturnForm({ b, close }: { b: Booking; close: () => void }) {
  const d = useDB(); const run = useRun();
  const [miss, setMiss] = useState<Record<string, number>>({});
  const [brk, setBrk] = useState<Record<string, number>>({});
  const suggested = round2(b.lines.reduce((a, l) => a + ((miss[l.itemId] || 0) + (brk[l.itemId] || 0)) * (d.items.find((i) => i.id === l.itemId)?.lostPrice || 0), 0));
  const [extra, setExtra] = useState<number | null>(null);
  const value = extra ?? suggested;
  return (
    <div className="space-y-3">
      <p className="text-sm text-stone-600">Se voltou tudo bem, carregue logo em «Confirmar». Se não, indique o que falta ou veio partido.</p>
      <div className="divide-y divide-stone-100 rounded-xl border border-stone-200">{b.lines.map((l) => <div key={l.itemId} className="grid grid-cols-[1fr_70px_70px] items-center gap-2 p-2 text-sm">
        <span>{l.qty} × {d.items.find((i) => i.id === l.itemId)?.name}</span>
        <Num aria-label="Em falta" value={miss[l.itemId] || 0} onChange={(v) => setMiss({ ...miss, [l.itemId]: v })} />
        <Num aria-label="Partidos" value={brk[l.itemId] || 0} onChange={(v) => setBrk({ ...brk, [l.itemId]: v })} />
      </div>)}<div className="grid grid-cols-[1fr_70px_70px] gap-2 px-2 pb-1 text-[11px] uppercase text-stone-400"><span /><span>Em falta</span><span>Partidos</span></div></div>
      <Field label="Valor a cobrar ao cliente (MT)" hint={suggested ? `Sugestão pelo «preço se perder»: ${mt(suggested)}. Pode alterar.` : "Deixe 0 se não há nada a cobrar."}><Num step="0.01" value={value} onChange={setExtra} /></Field>
      <p className="text-xs text-stone-500">O que falta sai do stock. O que veio partido fica como «avariado» até ser reparado ou deitado fora.</p>
      <button type="button" className="btn-primary w-full" onClick={() => { if (run((x) => registerReturn(x, b.id, miss, brk, value), "Devolução registada.", `${b.number}: devolução registada`) !== undefined) close(); }}>Confirmar devolução</button>
    </div>
  );
}

function PayForm({ b, owe, close }: { b: Booking; owe: number; close: () => void }) {
  const run = useRun();
  const [f, setF] = useState({ amount: owe, date: todayISO(), method: METHODS[0], note: "" });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); const p = run((x) => addPayment(x, { ...f, bookingId: b.id }), "Pagamento registado.", `${b.number}: pagamento de ${mt(f.amount)}`); if (p) { close(); go("/imprimir/recibo/" + p.id); } }}>
      <p className="text-sm">Falta pagar: <b>{mt(owe)}</b></p>
      <div className="grid grid-cols-2 gap-3"><Field label="Valor (MT)"><Num step="0.01" value={f.amount} onChange={(v) => setF({ ...f, amount: v })} /></Field><Field label="Data"><input type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field></div>
      <Field label="Forma de pagamento"><select className="input" value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}>{METHODS.map((m) => <option key={m}>{m}</option>)}</select></Field>
      <Field label="Nota (opcional)"><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="ex.: sinal, referência M-Pesa" /></Field>
      <button className="btn-primary w-full">Registar e imprimir recibo</button>
    </form>
  );
}
