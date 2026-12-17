import type { ReactNode } from "react";
import { Printer } from "lucide-react";
import { fmtDate, fmtDateTime, mt, num } from "../../lib/format";
import { CHARGE_TYPE, PAYMENT_METHOD, PAYMENT_TYPE, SERVICE_TYPE } from "../../lib/labels";
import { lineTotal, serviceTotal, totals } from "../../lib/reservations";
import { contractOf, logisticsState } from "../../lib/contracts";
import { balanceOf } from "../../lib/finance";
import { Empty } from "../ui";
import { useDB } from "../kit";

function numberToWordsPt(n: number): string {
  const u = ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "catorze", "quinze", "dezasseis", "dezassete", "dezoito", "dezanove"];
  const d = ["", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
  const c = ["", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos", "seiscentos", "setecentos", "oitocentos", "novecentos"];
  const below1000 = (x: number): string => {
    if (x < 20) return u[x];
    if (x < 100) return d[Math.floor(x / 10)] + (x % 10 ? " e " + u[x % 10] : "");
    if (x === 100) return "cem";
    return c[Math.floor(x / 100)] + (x % 100 ? " e " + below1000(x % 100) : "");
  };
  const whole = Math.floor(n);
  const parts: string[] = [];
  const mi = Math.floor(whole / 1_000_000), th = Math.floor((whole % 1_000_000) / 1000), rest = whole % 1000;
  if (mi) parts.push(mi === 1 ? "um milhão" : below1000(mi) + " milhões");
  if (th) parts.push(th === 1 ? "mil" : below1000(th) + " mil");
  if (rest || !parts.length) parts.push(below1000(rest));
  let s = parts.length > 1 && rest && (rest < 100 || rest % 100 === 0) ? parts.slice(0, -1).join(" ") + " e " + parts[parts.length - 1] : parts.join(" ");
  s += whole === 1 ? " metical" : " meticais";
  const cents = Math.round((n - whole) * 100);
  if (cents) s += " e " + below1000(cents) + (cents === 1 ? " centavo" : " centavos");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function Doc({ title, number, date, children, back }: { title: string; number: string; date: string; children: ReactNode; back: string }) {
  const db = useDB(); const s = db.settings;
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap gap-2"><a className="btn-secondary" href={back}>← Voltar</a><button type="button" className="btn-primary" onClick={() => window.print()}><Printer className="h-4 w-4" />Imprimir / Guardar PDF</button></div>
      <div className="print-area card mx-auto max-w-[210mm] bg-white p-8 text-[13px] leading-relaxed text-stone-800">
        <header className="mb-6 flex items-start justify-between gap-6 border-b-2 border-brand-800 pb-4">
          <div className="flex items-center gap-3">{s.logo && <img src={s.logo} alt="" className="h-14 w-14 object-contain" />}
            <div><div className="font-serif text-xl font-semibold text-brand-950">{s.name || "A sua empresa"}</div><div className="text-xs text-stone-500">{[s.address, s.phone, s.email].filter(Boolean).join(" · ")}{s.nuit && <> · NUIT {s.nuit}</>}</div></div></div>
          <div className="text-right"><div className="text-lg font-semibold uppercase tracking-wide text-brand-800">{title}</div><div className="font-mono">{number}</div><div className="text-xs text-stone-500">{date}</div></div>
        </header>
        {children}
        <footer className="mt-8 border-t border-stone-200 pt-3 text-[11px] text-stone-500">{[s.bank, s.mobileMoney].filter(Boolean).join(" · ")}{(s.bank || s.mobileMoney) && " · "}Valores sem IVA · Emitido em {fmtDateTime(new Date())}</footer>
      </div>
    </div>
  );
}
const Sign = ({ left, right }: { left: string; right: string }) => (
  <div className="mt-12 grid grid-cols-2 gap-12 text-center text-xs">{[left, right].map((l) => <div key={l}><div className="mb-1 border-t border-stone-400 pt-1">{l}</div></div>)}</div>
);

export function PrintDoc({ kind, id }: { kind: string; id: string }) {
  const db = useDB();
  const client = (cid: string) => db.clients.find((c) => c.id === cid);
  const pname = (pid: string) => db.products.find((p) => p.id === pid)?.name || "—";
  const pcode = (pid: string) => db.products.find((p) => p.id === pid)?.code || "";
  const ClientBox = ({ cid }: { cid: string }) => { const c = client(cid); return <div className="mb-4 rounded-lg bg-stone-50 p-3"><b>Cliente:</b> {c?.name} · {c?.phone}{c?.nuit && <> · NUIT {c.nuit}</>}{c?.address && <div>{c.address}</div>}</div>; };

  if (kind === "orcamento" || kind === "contrato") {
    const r = db.reservations.find((x) => x.id === id);
    if (!r) return <Empty>Documento não encontrado.</Empty>;
    const t = totals(r); const ct = contractOf(db, r.id);
    if (kind === "contrato" && !ct) return <Empty>Esta reserva ainda não tem contrato.</Empty>;
    return (
      <Doc title={kind === "orcamento" ? "Orçamento" : "Contrato de aluguer"} number={kind === "orcamento" ? r.number : ct!.number} date={fmtDate(kind === "orcamento" ? new Date(r._c).toISOString() : ct!.date)} back={"#/reservas/" + r.id}>
        <ClientBox cid={r.clientId} />
        <p className="mb-3"><b>Evento:</b> {r.eventType}{r.eventName && ` · ${r.eventName}`} · {fmtDate(r.eventDate)}{r.startTime && ` às ${r.startTime}`} · {r.venue}{r.guests ? ` · ${num(r.guests)} convidados` : ""}<br /><b>Entrega:</b> {fmtDate(r.deliveryDate)} · <b>Devolução:</b> {fmtDate(r.returnDate)}</p>
        <table className="mb-3 w-full text-left"><thead className="border-b border-stone-300 text-xs uppercase text-stone-500"><tr><th className="py-1">Descrição</th><th className="text-right">Qtd.</th><th className="text-right">Preço</th><th className="text-right">Total</th></tr></thead>
          <tbody>{r.items.map((i, k) => <tr key={k} className="border-b border-stone-100"><td className="py-1">{pname(i.productId)}</td><td className="text-right">{i.qty}</td><td className="text-right">{mt(i.unitPrice)}/{i.unit === "HORA" ? "h" : "dia"} × {i.periods}</td><td className="text-right">{mt(lineTotal(i))}</td></tr>)}
            {r.services.map((s) => <tr key={s.key} className="border-b border-stone-100"><td className="py-1">{s.description} <span className="text-xs text-stone-500">({SERVICE_TYPE[s.type]})</span></td><td className="text-right">{s.qty}</td><td className="text-right">{mt(s.unitPrice)}</td><td className="text-right">{mt(serviceTotal(s))}</td></tr>)}</tbody></table>
        <div className="ml-auto w-64 space-y-1"><div className="flex justify-between"><span>Subtotal</span><span>{mt(t.gross)}</span></div>{r.discount > 0 && <div className="flex justify-between"><span>Desconto</span><span>−{mt(r.discount)}</span></div>}<div className="flex justify-between border-t border-stone-300 pt-1 text-base font-semibold"><span>Total</span><span>{mt(t.total)}</span></div>
          {r.advance > 0 && <div className="flex justify-between text-xs"><span>Sinal para garantir a reserva</span><span>{mt(r.advance)}</span></div>}{ct && <div className="flex justify-between text-xs"><span>Caução</span><span>{mt(ct.deposit)}</span></div>}</div>
        {kind === "orcamento" ? <p className="mt-6 text-xs text-stone-500">Orçamento sujeito à disponibilidade dos materiais na data da confirmação. A reserva só fica garantida após o pagamento do sinal.</p>
          : <><h3 className="mt-6 font-semibold">Condições</h3><div className="whitespace-pre-line text-xs">{ct!.terms}</div><Sign left="Pela empresa" right="O cliente" /></>}
      </Doc>
    );
  }
  if (kind === "ficha") {
    const r = db.reservations.find((x) => x.id === id);
    if (!r) return <Empty>Documento não encontrado.</Empty>;
    const ls = logisticsState(db, r.id);
    return (
      <Doc title="Ficha de entrega" number={contractOf(db, r.id)?.number || r.number} date={fmtDate(r.deliveryDate)} back={"#/reservas/" + r.id}>
        <ClientBox cid={r.clientId} />
        <p className="mb-3"><b>Local:</b> {r.venue} · <b>Contacto:</b> {r.contact || client(r.clientId)?.phone} · <b>Devolução prevista:</b> {fmtDate(r.returnDate)}</p>
        <table className="w-full text-left"><thead className="border-b border-stone-300 text-xs uppercase text-stone-500"><tr><th className="py-1">Código</th><th>Material</th><th className="text-right">Qtd.</th><th className="text-center">Saída ✓</th><th className="text-center">Entregue ✓</th><th className="text-center">Devolvido</th></tr></thead>
          <tbody>{ls.map((s) => <tr key={s.productId} className="border-b border-stone-200"><td className="py-2 font-mono text-xs">{pcode(s.productId)}</td><td>{pname(s.productId)}</td><td className="text-right">{s.qty}</td><td className="text-center">☐</td><td className="text-center">☐</td><td className="text-center">____</td></tr>)}</tbody></table>
        {r.services.length > 0 && <p className="mt-3 text-xs"><b>Serviços:</b> {r.services.map((s) => s.description).join(", ")}</p>}
        <Sign left="Entregue por" right="Recebido por (nome e assinatura)" />
      </Doc>
    );
  }
  if (kind === "entrega" || kind === "devolucao") {
    const doc = kind === "entrega" ? db.deliveries.find((x) => x.id === id) : db.returns.find((x) => x.id === id);
    if (!doc) return <Empty>Documento não encontrado.</Empty>;
    const r = db.reservations.find((x) => x.id === doc.reservationId)!;
    const charges = kind === "devolucao" ? db.charges.filter((c) => c.reservationId === r.id && c.date === doc.date) : [];
    return (
      <Doc title={kind === "entrega" ? "Comprovativo de entrega" : "Comprovativo de devolução"} number={doc.number} date={fmtDate(doc.date)} back={"#/reservas/" + r.id}>
        <ClientBox cid={r.clientId} />
        <p className="mb-3"><b>Reserva:</b> {r.number} · {r.eventType} · {r.venue}</p>
        {"receivedBy" in doc ? <table className="w-full text-left"><thead className="border-b text-xs uppercase text-stone-500"><tr><th className="py-1">Material</th><th className="text-right">Quantidade entregue</th></tr></thead><tbody>{doc.items.map((i) => <tr key={i.productId} className="border-b border-stone-100"><td className="py-1">{pname(i.productId)}</td><td className="text-right">{i.qty}</td></tr>)}</tbody></table>
          : <table className="w-full text-left"><thead className="border-b text-xs uppercase text-stone-500"><tr><th className="py-1">Material</th><th className="text-right">Bom estado</th><th className="text-right">Danificado</th><th className="text-right">Em falta</th></tr></thead><tbody>{doc.items.map((i) => <tr key={i.productId} className="border-b border-stone-100"><td className="py-1">{pname(i.productId)}</td><td className="text-right">{i.good}</td><td className="text-right">{i.damaged}</td><td className="text-right">{i.missing}</td></tr>)}</tbody></table>}
        {doc.notes && <p className="mt-3"><b>Observações:</b> {doc.notes}</p>}
        {charges.length > 0 && <div className="mt-3"><b>Encargos:</b><ul className="list-disc pl-5">{charges.map((c) => <li key={c.id}>{CHARGE_TYPE[c.type]}: {c.description} · {mt(c.amount)}</li>)}</ul></div>}
        <Sign left="Pela empresa" right={"receivedBy" in doc ? `Recebido por ${doc.receivedBy || ""}` : "O cliente"} />
      </Doc>
    );
  }
  if (kind === "recibo") {
    const p = db.payments.find((x) => x.id === id);
    if (!p) return <Empty>Recibo não encontrado.</Empty>;
    const r = db.reservations.find((x) => x.id === p.reservationId);
    const b = r ? balanceOf(db, r) : null;
    return (
      <Doc title="Recibo" number={p.number} date={fmtDate(p.date)} back={r ? "#/reservas/" + r.id : "#/recebimentos"}>
        {p.void && <div className="mb-4 rounded-lg border-2 border-rose-500 p-2 text-center font-bold uppercase text-rose-700">Anulado · {p.voidReason}</div>}
        {p.clientId && <ClientBox cid={p.clientId} />}
        <p className="mb-2">Recebemos a quantia de <b>{mt(p.amount)}</b> ({numberToWordsPt(p.amount)}), referente a {PAYMENT_TYPE[p.type]?.toLowerCase()}{r && <> da reserva <b>{r.number}</b> ({r.eventType}, {fmtDate(r.eventDate)})</>}{p.description && <> · {p.description}</>}.</p>
        <p>Forma de pagamento: {PAYMENT_METHOD[p.method]}</p>
        {b && <p className="mt-3 text-xs text-stone-600">Situação da reserva após este recibo: total {mt(b.due)} · pago {mt(b.paid)} · em dívida {mt(Math.max(0, b.balance))}</p>}
        <Sign left="Pela empresa" right="O cliente" />
      </Doc>
    );
  }
  return <Empty>Documento desconhecido.</Empty>;
}
