import type { ReactNode } from "react";
import { Printer } from "lucide-react";
import { fmtDate, mt, numberToWords, totals, useDB, type Booking } from "./data";
import { Empty } from "./kit";

function Doc({ title, number, date, back, children }: { title: string; number: string; date: string; back: string; children: ReactNode }) {
  const s = useDB().settings;
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap gap-2"><a className="btn-secondary" href={"#" + back}>← Voltar</a><button type="button" className="btn-primary" onClick={() => window.print()}><Printer className="h-4 w-4" />Imprimir / Guardar PDF</button></div>
      <div className="print-area card mx-auto max-w-[210mm] bg-white p-6 text-[13px] leading-relaxed text-stone-800 sm:p-8">
        <header className="mb-5 flex flex-wrap items-start justify-between gap-4 border-b-2 border-brand-800 pb-3">
          <div><div className="font-serif text-2xl font-semibold text-brand-900">{s.name || "A sua empresa"}</div>
            <div className="text-xs text-stone-600">{[s.address, s.phone && "Tel.: " + s.phone, s.nuit && "NUIT: " + s.nuit].filter(Boolean).join(" · ")}</div></div>
          <div className="text-right"><div className="text-lg font-semibold uppercase tracking-wide">{title}</div><div className="font-mono text-sm">{number}</div><div className="text-xs text-stone-600">{fmtDate(date)}</div></div>
        </header>
        {children}
        {s.bank && <p className="mt-6 border-t border-stone-200 pt-2 text-xs text-stone-500">Pagamentos: {s.bank}</p>}
      </div>
    </div>
  );
}
function Sign({ left, right }: { left: string; right: string }) {
  return <div className="mt-12 grid grid-cols-2 gap-10 text-center text-xs">{[left, right].map((x) => <div key={x}><div className="mb-1 border-t border-stone-500" />{x}</div>)}</div>;
}
function Who({ b }: { b: Booking }) {
  const d = useDB(); const c = d.clients.find((x) => x.id === b.clientId);
  return <p className="mb-3"><b>Cliente:</b> {c?.name}{c?.phone && ` · ${c.phone}`}{c?.nuit && ` · NUIT ${c.nuit}`}{c?.address && ` · ${c.address}`}<br />
    <b>Evento:</b> {b.event || "—"} · {fmtDate(b.eventDate)} · {b.place || "—"}<br /><b>Entrega:</b> {fmtDate(b.deliver)} · <b>Devolução:</b> {fmtDate(b.ret)}</p>;
}
function Lines({ b, prices = true }: { b: Booking; prices?: boolean }) {
  const d = useDB(); const t = totals(d, b);
  return <>
    <table className="mb-3 w-full text-left"><thead className="border-b border-stone-300 text-xs uppercase text-stone-500"><tr><th className="py-1">Descrição</th><th className="text-right">Qtd.</th>{prices && <><th className="text-right">Preço un.</th><th className="text-right">Total</th></>}</tr></thead>
      <tbody>{b.lines.map((l) => <tr key={l.itemId} className="border-b border-stone-100"><td className="py-1">{d.items.find((i) => i.id === l.itemId)?.name}</td><td className="text-right">{l.qty}</td>{prices && <><td className="text-right">{mt(l.price)}</td><td className="text-right">{mt(l.qty * l.price)}</td></>}</tr>)}
        {prices && b.services.map((s, i) => <tr key={i} className="border-b border-stone-100"><td className="py-1">{s.desc}</td><td className="text-right">1</td><td className="text-right">{mt(s.price)}</td><td className="text-right">{mt(s.price)}</td></tr>)}</tbody></table>
    {prices && <div className="ml-auto w-64 space-y-1">
      {b.discount > 0 && <div className="flex justify-between"><span>Desconto</span><span>−{mt(b.discount)}</span></div>}
      {b.extra > 0 && <div className="flex justify-between"><span>Danos / perdas</span><span>{mt(b.extra)}</span></div>}
      <div className="flex justify-between border-t border-stone-300 pt-1 text-base font-semibold"><span>Total</span><span>{mt(t.total)}</span></div>
      {t.paid > 0 && <><div className="flex justify-between text-xs"><span>Já pago</span><span>{mt(t.paid)}</span></div><div className="flex justify-between text-xs font-semibold"><span>Falta pagar</span><span>{mt(Math.max(0, t.owe))}</span></div></>}
      <div className="text-right text-[11px] text-stone-500">Valores sem IVA.</div>
    </div>}
  </>;
}

export function PrintView({ kind, id }: { kind: string; id: string }) {
  const d = useDB();
  if (kind === "recibo") {
    const p = d.payments.find((x) => x.id === id);
    const b = p && d.bookings.find((x) => x.id === p.bookingId);
    if (!p || !b) return <Empty>Pagamento não encontrado.</Empty>;
    const c = d.clients.find((x) => x.id === b.clientId); const t = totals(d, b);
    return <Doc title="Recibo" number={p.number} date={p.date} back={"/reservas/" + b.id}>
      <p className="mb-4 text-base">Recebemos de <b>{c?.name}</b>{c?.nuit && ` (NUIT ${c.nuit})`} a quantia de <b>{mt(p.amount)}</b> ({numberToWords(p.amount)}), em {p.method}, referente à reserva <b>{b.number}</b> — {b.event || "evento"} de {fmtDate(b.eventDate)}.{p.note && ` ${p.note}.`}</p>
      <div className="ml-auto w-64 space-y-1 text-sm"><div className="flex justify-between"><span>Total da reserva</span><span>{mt(t.total)}</span></div><div className="flex justify-between"><span>Total pago até hoje</span><span>{mt(t.paid)}</span></div><div className="flex justify-between font-semibold"><span>Falta pagar</span><span>{mt(Math.max(0, t.owe))}</span></div></div>
      <Sign left="Recebi (pela empresa)" right="O cliente" />
    </Doc>;
  }
  const b = d.bookings.find((x) => x.id === id);
  if (!b) return <Empty>Reserva não encontrada.</Empty>;
  const back = "/reservas/" + b.id;
  if (kind === "orcamento") return <Doc title="Orçamento" number={b.number} date={new Date(b.created).toISOString().slice(0, 10)} back={back}>
    <Who b={b} /><Lines b={b} />
    <p className="mt-6 text-xs text-stone-500">Orçamento sujeito à disponibilidade do material na data da confirmação.</p>
  </Doc>;
  if (kind === "contrato") return <Doc title="Contrato de aluguer" number={b.number} date={new Date().toISOString().slice(0, 10)} back={back}>
    <Who b={b} /><Lines b={b} />
    <h3 className="mt-5 font-semibold">Condições</h3><div className="whitespace-pre-line text-xs">{d.settings.terms}</div>
    <Sign left="Pela empresa" right="O cliente" />
  </Doc>;
  if (kind === "guia") return <Doc title="Guia de entrega e devolução" number={b.number} date={b.deliver} back={back}>
    <Who b={b} />
    <table className="mb-3 w-full text-left"><thead className="border-b border-stone-300 text-xs uppercase text-stone-500"><tr><th className="py-1">Material</th><th className="text-right">Entregue</th><th className="w-24 text-right">Devolvido</th><th className="w-24 text-right">Falta / partido</th></tr></thead>
      <tbody>{b.lines.map((l) => { const m = b.missing[l.itemId] || 0, k = b.broken?.[l.itemId] || 0; const done = b.status === "DEVOLVIDA"; return <tr key={l.itemId} className="border-b border-stone-100"><td className="py-2">{d.items.find((i) => i.id === l.itemId)?.name}</td><td className="text-right">{l.qty}</td><td className="text-right">{done ? l.qty - m - k : "______"}</td><td className="text-right">{done ? `${m} / ${k}` : "______"}</td></tr>; })}</tbody></table>
    <div className="grid grid-cols-2 gap-10"><Sign left="Entregou" right="Recebeu (cliente)" /><Sign left="Devolveu (cliente)" right="Recebeu de volta" /></div>
  </Doc>;
  return <Empty>Documento desconhecido.</Empty>;
}
