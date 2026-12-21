import { useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { fmtDate, mt } from "../../lib/format";
import { CLIENT_TYPE, RESERVATION_STATUS } from "../../lib/labels";
import { deleteClient, saveClient } from "../../lib/ops";
import { balanceOf } from "../../lib/finance";
import { PRICE_TIER } from "../../lib/reservations";
import type { Client, PriceTier } from "../../lib/types";
import { Card, DL, Empty, Field, PageHeader, StatusBadge, Stat } from "../ui";
import { ConfirmButton, ModalButton, Select, SearchBox, go, matches, opts, useAction, useCan, useDB, useForm, usePaged } from "../kit";

export function ClientForm({ c, close, onSaved }: { c: Client | null; close: () => void; onSaved?: (c: Client) => void }) {
  const run = useAction();
  const { v, set, bind } = useForm({
    name: c?.name || "", kind: c?.kind || "PARTICULAR", phone: c?.phone || "", phone2: c?.phone2 || "", email: c?.email || "",
    address: c?.address || "", nuit: c?.nuit || "", contact: c?.contact || "", notes: c?.notes || "", priceTier: (c?.priceTier || "RETALHO") as PriceTier,
  });
  return (
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault();
      const r = run((tx) => saveClient(tx, c?.id || null, { ...v, nuit: v.nuit.replace(/\D/g, ""), email: v.email.trim(), kind: v.kind as Client["kind"], code: "" }), c ? "Cliente actualizado." : "Cliente registado.");
      if (r) { close(); onSaved?.(r); }
    }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nome completo / empresa *" className="sm:col-span-2"><input className="input" required {...bind("name")} /></Field>
        <Field label="Tipo"><Select value={v.kind} onChange={(x) => set("kind")(x as Client["kind"])} options={opts(CLIENT_TYPE)} /></Field>
        <Field label="Preços" hint="Tabela usada ao fazer reservas deste cliente."><Select value={v.priceTier} onChange={(x) => set("priceTier")(x as PriceTier)} options={[["RETALHO", "Retalho (retalhista)"], ["GROSSO", "Grosso (grossista)"]]} /></Field>
        <Field label="NUIT" hint="9 dígitos (opcional)"><input className="input" inputMode="numeric" {...bind("nuit")} /></Field>
        <Field label="Telefone *"><input className="input" type="tel" required {...bind("phone")} /></Field>
        <Field label="Telefone alternativo"><input className="input" type="tel" {...bind("phone2")} /></Field>
        <Field label="E-mail"><input className="input" inputMode="email" {...bind("email")} /></Field>
        <Field label="Pessoa de contacto"><input className="input" {...bind("contact")} /></Field>
        <Field label="Endereço" className="sm:col-span-2"><input className="input" {...bind("address")} /></Field>
        <Field label="Observações" className="sm:col-span-2"><textarea className="input" rows={2} {...bind("notes")} /></Field>
      </div>
      <button className="btn-primary w-full">Guardar</button>
    </form>
  );
}

export function Clients() {
  const db = useDB(); const can = useCan();
  const [q, setQ] = useState("");
  const rows = db.clients.filter((c) => matches(q, c.name, c.code, c.phone, c.nuit, c.email)).sort((a, b) => a.name.localeCompare(b.name));
  const { slice, pager } = usePaged(rows);
  return (
    <>
      <PageHeader title="Clientes" actions={can("clients.manage") && <ModalButton label="Novo cliente" icon={<Plus className="h-4 w-4" />} className="btn-primary" title="Novo cliente" wide>{(close) => <ClientForm c={null} close={close} onSaved={(c) => go("/clientes/" + c.id)} />}</ModalButton>} />
      <Card pad={false}>
        <div className="border-b border-stone-100 p-4"><SearchBox value={q} onChange={setQ} placeholder="Nome, telefone, NUIT…" /></div>
        {!rows.length ? <div className="p-5"><Empty>{db.clients.length ? "Nenhum cliente encontrado." : "Ainda não há clientes."}</Empty></div> : <div className="table-wrap"><table className="tbl">
          <thead><tr><th>Código</th><th>Nome</th><th>Tipo</th><th>Telefone</th><th>NUIT</th><th className="num">Reservas</th><th className="num">Em dívida</th></tr></thead>
          <tbody>{slice.map((c) => {
            const rs = db.reservations.filter((r) => r.clientId === c.id);
            const debt = rs.reduce((a, r) => a + Math.max(0, balanceOf(db, r).balance), 0);
            return <tr key={c.id} className="cursor-pointer" onClick={() => go("/clientes/" + c.id)}><td className="font-mono text-xs">{c.code}</td><td><a className="link" href={"#/clientes/" + c.id}>{c.name}</a></td><td>{CLIENT_TYPE[c.kind]}{c.priceTier === "GROSSO" && <span className="ml-1 rounded bg-amber-100 px-1.5 text-xs text-amber-800">Grosso</span>}</td><td>{c.phone}</td><td>{c.nuit || "—"}</td><td className="num">{rs.length}</td><td className="num">{debt > 0 ? <span className="font-medium text-rose-700">{mt(debt)}</span> : "—"}</td></tr>;
          })}</tbody>
        </table></div>}
        {pager}
      </Card>
    </>
  );
}

export function ClientDetail({ id }: { id: string }) {
  const db = useDB(); const can = useCan(); const run = useAction();
  const c = db.clients.find((x) => x.id === id);
  if (!c) return <Empty>Cliente não encontrado.</Empty>;
  const rs = db.reservations.filter((r) => r.clientId === id).sort((a, b) => (a.eventDate < b.eventDate ? 1 : -1));
  const bal = rs.map((r) => ({ r, b: balanceOf(db, r) }));
  const total = bal.reduce((a, x) => a + x.b.due, 0), paid = bal.reduce((a, x) => a + x.b.paid, 0), debt = bal.reduce((a, x) => a + Math.max(0, x.b.balance), 0);
  return (
    <>
      <PageHeader title={c.name} subtitle={`${c.code} · ${CLIENT_TYPE[c.kind]}`} back={{ href: "#/clientes", label: "Clientes" }}
        actions={<>
          {can("reservations.manage") && <a className="btn-primary" href={`#/reservas/nova?cliente=${c.id}`}><Plus className="h-4 w-4" />Nova reserva</a>}
          {can("clients.manage") && <ModalButton label="Editar" icon={<Pencil className="h-4 w-4" />} title="Editar cliente" wide>{(close) => <ClientForm c={c} close={close} />}</ModalButton>}
          {can("clients.manage") && <ConfirmButton danger label={<><Trash2 className="h-4 w-4" />Eliminar</>} title="Eliminar cliente" confirmLabel="Eliminar"
            message={rs.length || db.payments.some((p) => p.clientId === c.id)
              ? <>Este cliente tem reservas ou pagamentos e <b>não pode ser eliminado</b>, para não se perder o histórico. Pode apenas editar os dados.</>
              : <>Eliminar <b>{c.name}</b>? Esta acção não pode ser desfeita.</>}
            onConfirm={() => { if (!run((tx) => deleteClient(tx, c.id), "Cliente eliminado.")) return false; go("/clientes"); }} />}
        </>} />
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Stat label="Total contratado" value={mt(total)} /><Stat label="Pago" value={mt(paid)} tone="emerald" /><Stat label="Em dívida" value={mt(debt)} tone={debt > 0 ? "rose" : "stone"} />
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Dados"><DL items={[["Telefone", c.phone], ["Alternativo", c.phone2 || "—"], ["E-mail", c.email || "—"], ["NUIT", c.nuit || "—"], ["Preços", PRICE_TIER[c.priceTier || "RETALHO"]], ["Contacto", c.contact || "—"], ["Endereço", c.address || "—"], ["Observações", c.notes || "—"]]} /></Card>
        <Card title="Histórico de alugueres" className="lg:col-span-2" pad={false}>
          {!rs.length ? <div className="p-5"><Empty>Sem reservas.</Empty></div> : <div className="table-wrap"><table className="tbl">
            <thead><tr><th>N.º</th><th>Evento</th><th>Data</th><th>Estado</th><th className="num">Total</th><th className="num">Saldo</th></tr></thead>
            <tbody>{bal.map(({ r, b }) => <tr key={r.id}><td><a className="link" href={"#/reservas/" + r.id}>{r.number}</a></td><td>{r.eventType}</td><td>{fmtDate(r.eventDate)}</td><td><StatusBadge map={RESERVATION_STATUS} value={r.status} /></td><td className="num">{mt(b.due)}</td><td className="num">{b.balance > 0 ? <span className="text-rose-700">{mt(b.balance)}</span> : "—"}</td></tr>)}</tbody>
          </table></div>}
        </Card>
      </div>
    </>
  );
}
