import { useMemo, useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { fmtDate, mt, num, todayISO, addDays } from "../../lib/format";
import { CONDITION, MAINTENANCE_TYPE, MOVEMENT_TYPE, PAYMENT_METHOD } from "../../lib/labels";
import { availability, type AvailRow, quantities, STOCK_OPS, stockOperation, transfer } from "../../lib/stock";
import { concludeMaintenance, deleteCategory, deleteProduct, emptyProduct, recordInspection, registerPurchase, saveCategory, saveManyProducts, saveProduct, saveSupplier, sendToMaintenance } from "../../lib/ops";
import type { MovementType, Product, Supplier } from "../../lib/types";
import { Badge, Card, DL, Empty, Field, PageHeader, Alert } from "../ui";
import { ConfirmButton, ModalButton, Num, Select, SearchBox, go, matches, opts, useAction, useCan, useDB, useForm, usePaged, useRoute, useUser } from "../kit";

const nameOf = <T extends { id: string; name: string }>(l: T[], id: string) => l.find((x) => x.id === id)?.name || "—";

export function Stock({ toys }: { toys?: boolean }) {
  const db = useDB();
  const can = useCan();
  const { query } = useRoute();
  const [q, setQ] = useState(query.get("q") || "");
  const [cat, setCat] = useState("");
  const [state, setState] = useState("");
  const qty = quantities(db);
  const cats = db.categories.filter((c) => (toys ? c.kind === "BRINQUEDO" : true));
  const rows = db.products
    .filter((p) => cats.some((c) => c.id === p.categoryId))
    .filter((p) => !cat || p.categoryId === cat)
    .filter((p) => matches(q, p.name, p.code, p.color, p.description))
    .filter((p) => {
      const x = qty.get(p.id)!;
      if (state === "baixo") return p.minStock > 0 && x.available < p.minStock;
      if (state === "alugado") return x.rented > 0;
      if (state === "danificado") return x.damaged > 0;
      if (state === "manutencao") return x.maint > 0;
      if (state === "inactivo") return !p.active;
      return true;
    })
    .sort((a, b) => a.code.localeCompare(b.code));
  const { slice, pager } = usePaged(rows);
  return (
    <>
      <PageHeader title={toys ? "Brinquedos infantis" : "Materiais e stock"} subtitle={toys ? "Pula-pulas, escorregas, piscinas de bolas e outros equipamentos" : "Inventário com quantidades por estado"}
        actions={can("stock.manage") && <div className="flex flex-wrap gap-2"><a href="#/tipos" className="btn-ghost">Tipos</a><a href="#/stock/novo" className="btn-secondary"><Plus className="h-4 w-4" />Um {toys ? "brinquedo" : "material"}</a>
          <ModalButton label="Registar vários" icon={<Plus className="h-4 w-4" />} className="btn-primary" title="Registar vários de uma vez">{(close) => <ManyProductsForm close={close} toys={toys} />}</ModalButton></div>} />
      <Card pad={false}>
        <div className="flex flex-wrap gap-2 border-b border-stone-100 p-4">
          <SearchBox value={q} onChange={setQ} placeholder="Nome, código, cor…" />
          <Select className="max-w-[200px]" value={cat} onChange={setCat} placeholder="Todas as categorias" options={cats.map((c) => [c.id, c.name])} />
          <Select className="max-w-[200px]" value={state} onChange={setState} placeholder="Todos os estados" options={[["baixo", "Abaixo do mínimo"], ["alugado", "Com alugados"], ["danificado", "Com danificados"], ["manutencao", "Em manutenção"], ["inactivo", "Inactivos"]]} />
        </div>
        {rows.length === 0 ? <div className="p-5"><Empty>{db.products.length ? "Nenhum material corresponde à pesquisa." : "Ainda não há materiais. Registe o primeiro em \"Novo material\"."}</Empty></div> : (
          <div className="table-wrap"><table className="tbl">
            <thead><tr><th>Código</th><th>Material</th><th>Categoria</th><th className="num">Total</th><th className="num">Disponível</th><th className="num">Alugada</th><th className="num">Manut.</th><th className="num">Danif.</th><th className="num">Retalho/dia</th><th className="num">Grosso/dia</th></tr></thead>
            <tbody>{slice.map((p) => { const x = qty.get(p.id)!; const low = p.minStock > 0 && x.available < p.minStock; return (
              <tr key={p.id} className="cursor-pointer" onClick={() => go("/stock/" + p.id)}>
                <td className="font-mono text-xs">{p.code}</td>
                <td><a className="link" href={"#/stock/" + p.id}>{p.name}</a>{!p.active && <> <Badge>Inactivo</Badge></>}{p.color && <div className="text-xs text-stone-500">{p.color}{p.size ? ` · ${p.size}` : ""}</div>}</td>
                <td>{nameOf(db.categories, p.categoryId)}</td>
                <td className="num">{num(x.total)}</td>
                <td className="num">{low ? <Badge tone="rose">{num(x.available)}</Badge> : num(x.available)}</td>
                <td className="num">{num(x.rented)}</td><td className="num">{num(x.maint)}</td><td className="num">{num(x.damaged)}</td>
                <td className="num">{mt(p.priceDay)}{p.priceHour > 0 && <div className="text-xs text-stone-500">{mt(p.priceHour)}/h</div>}</td><td className="num">{p.priceWholesale ? mt(p.priceWholesale) : <span className="text-stone-400">—</span>}</td>
              </tr>); })}</tbody>
          </table></div>
        )}
        {pager}
      </Card>
    </>
  );
}

export function ProductForm({ id }: { id?: string }) {
  const db = useDB();
  const { user } = useUser();
  const run = useAction();
  const existing = id ? db.products.find((p) => p.id === id) : undefined;
  const init = existing ? { ...existing, initialQty: 0 } : { ...emptyProduct(), categoryId: "" };
  const { v, set, bind } = useForm(init as typeof init);
  const cat = db.categories.find((c) => c.id === v.categoryId);
  const toy = cat?.kind === "BRINQUEDO";
  if (id && !existing) return <Empty>Material não encontrado.</Empty>;
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const { id: _i, _c, _u, code: _code, ...data } = v as Product & { initialQty: number };
    void _i; void _c; void _u; void _code;
    const p = run((tx) => saveProduct(tx, id || null, { ...data, code: "" }, user.id), id ? "Material actualizado." : "Material registado.");
    if (p) go("/stock/" + p.id);
  };
  return (
    <>
      <PageHeader title={id ? `Editar ${existing!.code}` : "Novo material"} back={{ href: id ? "#/stock/" + id : "#/stock", label: "Voltar" }} />
      <form onSubmit={submit} className="space-y-5">
        <Card title="Identificação">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Nome *"><input className="input" required {...bind("name")} /></Field>
            <Field label="Categoria *" hint={id ? "O código não muda." : cat ? `Código automático: ${cat.prefix}-…` : undefined}><Select required value={v.categoryId} onChange={set("categoryId")} placeholder="Escolha…" options={db.categories.map((c) => [c.id, c.name])} /></Field>
            <Field label="Localização"><Select value={v.locationId} onChange={set("locationId")} options={db.locations.map((l) => [l.id, l.name])} /></Field>
            <Field label="Cor"><input className="input" {...bind("color")} /></Field>
            <Field label="Tamanho / dimensões"><input className="input" {...bind("size")} /></Field>
            <Field label="Material"><input className="input" {...bind("material")} /></Field>
            <Field label="Unidade"><input className="input" {...bind("unit")} /></Field>
            <Field label="Estado de conservação"><Select value={v.condition} onChange={set("condition")} options={opts(CONDITION)} /></Field>
            <Field label="Activo"><Select value={v.active ? "1" : "0"} onChange={(x) => set("active")(x === "1")} options={[["1", "Sim, disponível para aluguer"], ["0", "Não (inactivo)"]]} /></Field>
            <Field label="Descrição" className="sm:col-span-2 lg:col-span-3"><textarea className="input" rows={2} {...bind("description")} /></Field>
          </div>
        </Card>
        <Card title="Quantidades e valores">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {!id && <Field label="Quantidade inicial" hint="Fica registada como entrada no histórico."><Num value={v.initialQty} onChange={set("initialQty")} /></Field>}
            {id && <div className="text-sm text-stone-600 sm:col-span-2 lg:col-span-3">Para alterar quantidades use as operações na ficha do material (entradas, saídas, ajustes), para manter o histórico.</div>}
            <Field label="Stock mínimo (alerta)"><Num value={v.minStock} onChange={set("minStock")} /></Field>
            <Field label="Preço a retalho por dia (MT)" hint="Para clientes retalhistas."><Num step="0.01" value={v.priceDay} onChange={set("priceDay")} /></Field>
            <Field label="Preço por grosso por dia (MT)" hint="Para grossistas. Vazio = igual ao retalho."><Num step="0.01" value={v.priceWholesale || 0} onChange={set("priceWholesale")} /></Field>
            <Field label="Preço por hora (MT)" hint="Opcional (brinquedos)"><Num step="0.01" value={v.priceHour} onChange={set("priceHour")} /></Field>
            <Field label="Custo de aquisição (MT)"><Num step="0.01" value={v.purchaseCost} onChange={set("purchaseCost")} /></Field>
            <Field label="Custo de reposição (MT)" hint="Usado para cobrar danos e perdas."><Num step="0.01" value={v.replacementCost} onChange={set("replacementCost")} /></Field>
          </div>
        </Card>
        {toy && (
          <Card title="Brinquedo / equipamento infantil">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Idade mínima"><Num value={v.ageMin} onChange={set("ageMin")} /></Field>
              <Field label="Idade máxima"><Num value={v.ageMax} onChange={set("ageMax")} /></Field>
              <Field label="Capacidade (crianças)"><Num value={v.capacity} onChange={set("capacity")} /></Field>
              <Field label="Custo de transporte (MT)"><Num step="0.01" value={v.transportCost} onChange={set("transportCost")} /></Field>
              <Field label="Custo de montagem (MT)"><Num step="0.01" value={v.assemblyCost} onChange={set("assemblyCost")} /></Field>
              <Field label="Energia necessária"><input className="input" {...bind("power")} placeholder="ex.: 220V, 1 tomada" /></Field>
              <Field label="Inspecção a cada (dias)" hint="0 = sem alerta"><Num value={v.inspectEveryDays} onChange={set("inspectEveryDays")} /></Field>
              <Field label="Última inspecção"><input type="date" className="input" {...bind("lastInspection")} /></Field>
              <Field label="Precisa de vigilante"><Select value={v.needsSupervisor ? "1" : "0"} onChange={(x) => set("needsSupervisor")(x === "1")} options={[["0", "Não"], ["1", "Sim"]]} /></Field>
              <Field label="Regras de segurança" className="sm:col-span-2 lg:col-span-3"><textarea className="input" rows={2} {...bind("safety")} /></Field>
            </div>
          </Card>
        )}
        <Card><Field label="Observações"><textarea className="input" rows={2} {...bind("notes")} /></Field></Card>
        <div className="flex justify-end gap-2"><a href={id ? "#/stock/" + id : "#/stock"} className="btn-secondary">Cancelar</a><button className="btn-primary">Guardar</button></div>
      </form>
    </>
  );
}

function OpForm({ productId, close }: { productId: string; close: () => void }) {
  const run = useAction();
  const [type, setType] = useState<MovementType>("ENTRADA");
  const [qty, setQty] = useState(1);
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(todayISO());
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (run((tx) => stockOperation(tx, productId, type, qty, reason, date), "Operação registada.")) close(); }}>
      <Field label="Operação"><Select value={type} onChange={(x) => setType(x as MovementType)} options={Object.entries(STOCK_OPS) as [string, string][]} /></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Quantidade"><Num value={qty} onChange={setQty} min="1" /></Field><Field label="Data"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field></div>
      <Field label={type === "ENTRADA" ? "Observação" : "Motivo *"}><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <button className="btn-primary w-full">Registar</button>
    </form>
  );
}

function MaintForm({ productId, close, damagedAvail }: { productId: string; close: () => void; damagedAvail: number }) {
  const db = useDB(); const { user } = useUser(); const run = useAction();
  const { v, set, bind } = useForm({ qty: 1, fromDamaged: damagedAvail > 0, kind: "CORRECTIVA", supplierId: "", description: "", date: todayISO() });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (run((tx) => sendToMaintenance(tx, { ...v, productId }, user.id), "Enviado para manutenção.")) close(); }}>
      <div className="grid grid-cols-2 gap-3"><Field label="Quantidade"><Num value={v.qty} onChange={set("qty")} min="1" /></Field><Field label="Tipo"><Select value={v.kind} onChange={set("kind")} options={opts(MAINTENANCE_TYPE)} /></Field></div>
      <Field label="Origem"><Select value={v.fromDamaged ? "1" : "0"} onChange={(x) => set("fromDamaged")(x === "1")} options={[["1", `Unidades danificadas (${damagedAvail})`], ["0", "Unidades disponíveis"]]} /></Field>
      <Field label="Fornecedor / oficina"><Select value={v.supplierId} onChange={set("supplierId")} placeholder="Interna" options={db.suppliers.map((s) => [s.id, s.name])} /></Field>
      <Field label="Problema / serviço *"><input className="input" {...bind("description")} required /></Field>
      <Field label="Data de envio"><input type="date" className="input" {...bind("date")} /></Field>
      <button className="btn-primary w-full">Enviar para manutenção</button>
    </form>
  );
}

export function ProductDetail({ id }: { id: string }) {
  const db = useDB(); const can = useCan(); const run = useAction();
  const p = db.products.find((x) => x.id === id);
  const [loc, setLoc] = useState("");
  if (!p) return <Empty>Material não encontrado.</Empty>;
  const x = quantities(db).get(p.id)!;
  const cat = db.categories.find((c) => c.id === p.categoryId);
  const t = todayISO();
  const av = availability(db, t, addDays(new Date(t + "T00:00:00Z"), 30).toISOString().slice(0, 10)).get(p.id)!;
  const movs = db.movements.filter((m) => m.productId === p.id).sort((a, b) => b._c - a._c);
  const upcoming = [...new Map(av.conflicts.map((c) => [c.reservationId, c])).values()];
  return (
    <>
      <PageHeader title={p.name} subtitle={<>{p.code} · {cat?.name}{!p.active && " · inactivo"}</>} back={{ href: cat?.kind === "BRINQUEDO" ? "#/brinquedos" : "#/stock", label: "Materiais" }}
        actions={<>
          {can("stock.movements") && <ModalButton label="Entrada / saída / dano" title={`Operação de stock · ${p.name}`} className="btn-primary">{(c) => <OpForm productId={p.id} close={c} />}</ModalButton>}
          {can("stock.movements") && <ModalButton label="Manutenção" title="Enviar para manutenção">{(c) => <MaintForm productId={p.id} close={c} damagedAvail={x.damaged} />}</ModalButton>}
          {can("stock.movements") && p.inspectEveryDays > 0 && <ConfirmButton label="Registar inspecção" title="Inspecção feita hoje" message="Regista a inspecção de segurança com a data de hoje." requireReason="Observações da inspecção" onConfirm={(r) => !!run((tx) => recordInspection(tx, p.id, todayISO(), r), "Inspecção registada.")} />}
          {can("stock.manage") && <a className="btn-secondary" href={`#/stock/${p.id}/editar`}><Pencil className="h-4 w-4" />Editar</a>}
          {can("stock.delete") && <ConfirmButton danger label={<Trash2 className="h-4 w-4" />} className="btn-ghost" title="Eliminar material" message="Só é possível eliminar materiais sem histórico. Materiais com reservas ou movimentos devem ser desactivados." confirmLabel="Eliminar" onConfirm={() => { if (run((tx) => deleteProduct(tx, p.id), "Material eliminado.")) go("/stock"); }} />}
        </>} />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[["Total", x.total], ["Disponível", x.available], ["Reservada (30 dias)", av.used], ["Alugada", x.rented], ["Em manutenção", x.maint], ["Danificada", x.damaged]].map(([l, n]) => (
          <div key={l} className="card p-4"><div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">{l}</div><div className="mt-1 text-2xl font-semibold tabular-nums">{num(n as number)}</div></div>
        ))}
      </div>
      {p.minStock > 0 && x.available < p.minStock && <div className="mb-5"><Alert tone="rose">Abaixo do stock mínimo ({p.minStock}).</Alert></div>}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Ficha" className="lg:col-span-2">
          <DL items={[
            ["Preço a retalho / dia", mt(p.priceDay)], ["Preço por grosso / dia", p.priceWholesale ? mt(p.priceWholesale) : "Igual ao retalho"], ["Preço por hora", p.priceHour ? mt(p.priceHour) : "—"], ["Custo de aquisição", mt(p.purchaseCost)], ["Custo de reposição", mt(p.replacementCost)],
            ["Cor", p.color || "—"], ["Tamanho", p.size || "—"], ["Material", p.material || "—"], ["Conservação", CONDITION[p.condition] || "—"],
            ["Localização", nameOf(db.locations, p.locationId)], ["Stock mínimo", num(p.minStock)],
            ...(cat?.kind === "BRINQUEDO" ? [
              ["Idades", p.ageMin || p.ageMax ? `${p.ageMin} a ${p.ageMax} anos` : "—"], ["Capacidade", p.capacity ? `${p.capacity} crianças` : "—"],
              ["Transporte", mt(p.transportCost)], ["Montagem", mt(p.assemblyCost)], ["Energia", p.power || "—"], ["Vigilante", p.needsSupervisor ? "Necessário" : "Não"],
              ["Última inspecção", fmtDate(p.lastInspection)], ["Inspecção a cada", p.inspectEveryDays ? `${p.inspectEveryDays} dias` : "—"], ["Segurança", p.safety || "—"],
            ] as [string, string][] : []),
            ["Descrição", p.description || "—"], ["Observações", p.notes || "—"],
          ]} />
        </Card>
        <Card title="Próximas reservas">
          {upcoming.length ? <ul className="space-y-2 text-sm">{upcoming.map((u) => <li key={u.reservationId} className="flex justify-between gap-2"><a className="link" href={"#/reservas/" + u.reservationId}>{u.number}</a><span className="text-stone-500">{fmtDate(u.from)} – {fmtDate(u.to)} · {u.qty} un.</span></li>)}</ul> : <p className="text-sm text-stone-500">Sem reservas nos próximos 30 dias.</p>}
          {can("stock.movements") && db.locations.length > 1 && (
            <div className="mt-5 border-t border-stone-100 pt-4">
              <span className="label">Transferir para</span>
              <div className="flex gap-2"><Select value={loc} onChange={setLoc} placeholder="Localização…" options={db.locations.filter((l) => l.id !== p.locationId).map((l) => [l.id, l.name])} />
                <button type="button" className="btn-secondary" disabled={!loc} onClick={() => { if (run((tx) => transfer(tx, p.id, loc, "Transferência"), "Transferido.")) setLoc(""); }}>Mover</button></div>
            </div>
          )}
        </Card>
      </div>
      <div className="mt-5"><MovementTable rows={movs} /></div>
    </>
  );
}

function MovementTable({ rows, showProduct }: { rows: ReturnType<typeof useDB>["movements"]; showProduct?: boolean }) {
  const db = useDB();
  const { slice, pager } = usePaged(rows, 30);
  return (
    <Card title="Histórico de movimentações" pad={false}>
      {!rows.length ? <div className="p-5"><Empty>Sem movimentos.</Empty></div> : (
        <div className="table-wrap"><table className="tbl">
          <thead><tr><th>Data</th>{showProduct && <th>Material</th>}<th>Tipo</th><th className="num">Qtd.</th><th>Referência / motivo</th><th>Utilizador</th></tr></thead>
          <tbody>{slice.map((m) => { const p = db.products.find((x) => x.id === m.productId); return (
            <tr key={m.id}><td className="whitespace-nowrap">{fmtDate(m.date)}</td>{showProduct && <td><a className="link" href={"#/stock/" + m.productId}>{p?.name}</a> <span className="text-xs text-stone-400">{p?.code}</span></td>}
              <td>{MOVEMENT_TYPE[m.type]?.label || m.type}{m.type === "TRANSFERENCIA" && <div className="text-xs text-stone-500">{nameOf(db.locations, m.fromLoc || "")} → {nameOf(db.locations, m.toLoc || "")}</div>}</td>
              <td className="num">{num(m.qty)}</td><td className="text-stone-600">{[m.ref, m.reason].filter(Boolean).join(" · ") || "—"}</td><td>{nameOf(db.users, m.userId)}</td></tr>); })}</tbody>
        </table></div>
      )}
      {pager}
    </Card>
  );
}

export function Movements() {
  const db = useDB();
  const [type, setType] = useState(""); const [q, setQ] = useState("");
  const [from, setFrom] = useState(addDays(new Date(todayISO() + "T00:00:00Z"), -30).toISOString().slice(0, 10)); const [to, setTo] = useState(todayISO());
  const rows = db.movements.filter((m) => (!type || m.type === type) && m.date >= from && m.date <= to && matches(q, db.products.find((p) => p.id === m.productId)?.name, m.ref, m.reason)).sort((a, b) => (a.date === b.date ? b._c - a._c : a.date < b.date ? 1 : -1));
  return (
    <>
      <PageHeader title="Movimentações de stock" subtitle="Quem mexeu, quando, quanto e porquê" />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchBox value={q} onChange={setQ} placeholder="Material ou referência…" />
        <Select className="max-w-[220px]" value={type} onChange={setType} placeholder="Todos os tipos" options={Object.entries(MOVEMENT_TYPE).map(([k, v]) => [k, v.label])} />
        <input type="date" className="input max-w-[160px]" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="De" />
        <input type="date" className="input max-w-[160px]" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Até" />
      </div>
      <MovementTable rows={rows} showProduct />
    </>
  );
}

export function Availability() {
  const db = useDB();
  const t = todayISO();
  const [from, setFrom] = useState(t); const [to, setTo] = useState(t);
  const [cat, setCat] = useState(""); const [q, setQ] = useState("");
  const av = useMemo(() => (from && to && to >= from ? availability(db, from, to) : new Map<string, AvailRow>()), [db, from, to]);
  const rows = [...av.values()].filter((a) => a.product.active && (!cat || a.product.categoryId === cat) && matches(q, a.product.name, a.product.code)).sort((a, b) => a.product.code.localeCompare(b.product.code));
  return (
    <>
      <PageHeader title="Disponibilidade" subtitle="Quanto está livre num período, já descontando reservas confirmadas, danificados e manutenção" />
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <Field label="De"><input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="Até"><input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Select className="max-w-[200px]" value={cat} onChange={setCat} placeholder="Todas as categorias" options={db.categories.map((c) => [c.id, c.name])} />
        <SearchBox value={q} onChange={setQ} />
      </div>
      {to < from ? <Alert tone="rose">A data final não pode ser anterior à inicial.</Alert> : (
        <Card pad={false}><div className="table-wrap"><table className="tbl">
          <thead><tr><th>Código</th><th>Material</th><th className="num">Capacidade</th><th className="num">Ocupado (pico)</th><th className="num">Disponível</th><th>Reservas no período</th></tr></thead>
          <tbody>{rows.map((a) => (
            <tr key={a.product.id}><td className="font-mono text-xs">{a.product.code}</td><td><a className="link" href={"#/stock/" + a.product.id}>{a.product.name}</a></td>
              <td className="num">{num(a.capacity)}</td><td className="num">{num(a.used)}</td>
              <td className="num">{a.available === 0 ? <Badge tone="rose">0</Badge> : <Badge tone="emerald">{num(a.available)}</Badge>}</td>
              <td className="text-xs">{a.conflicts.length ? [...new Map(a.conflicts.map((c) => [c.reservationId, c] as const)).values()].map((c) => <a key={c.reservationId} className="link mr-2" href={"#/reservas/" + c.reservationId}>{c.number} ({c.qty})</a>) : "—"}</td></tr>
          ))}</tbody>
        </table></div>{!rows.length && <div className="p-5"><Empty>Sem materiais.</Empty></div>}</Card>
      )}
    </>
  );
}

export function MaintenancePage() {
  const db = useDB(); const can = useCan(); const { user } = useUser(); const run = useAction();
  const rows = db.maintenance.slice().sort((a, b) => (a.status === b.status ? b._c - a._c : a.status === "EM_CURSO" ? -1 : 1));
  return (
    <>
      <PageHeader title="Manutenção" subtitle="Materiais em reparação ou inspecção. Envie a partir da ficha do material." />
      <Card pad={false}>
        {!rows.length ? <div className="p-5"><Empty>Nenhuma manutenção registada.</Empty></div> : <div className="table-wrap"><table className="tbl">
          <thead><tr><th>N.º</th><th>Material</th><th>Tipo</th><th className="num">Qtd.</th><th>Enviado</th><th>Oficina</th><th>Problema</th><th>Estado</th><th className="num">Custo</th><th></th></tr></thead>
          <tbody>{rows.map((m) => { const p = db.products.find((x) => x.id === m.productId); return (
            <tr key={m.id}><td className="font-mono text-xs">{m.number}</td><td><a className="link" href={"#/stock/" + m.productId}>{p?.name}</a></td><td>{MAINTENANCE_TYPE[m.kind]}</td><td className="num">{m.qty}</td>
              <td>{fmtDate(m.sentDate)}</td><td>{m.supplierId ? nameOf(db.suppliers, m.supplierId) : "Interna"}</td><td>{m.description}</td>
              <td>{m.status === "EM_CURSO" ? <Badge tone="amber">Em curso</Badge> : <Badge tone="emerald">Concluída {fmtDate(m.doneDate)}</Badge>}{m.status === "CONCLUIDA" && <div className="text-xs text-stone-500">{m.fixed} reparada(s), {m.scrapped} abatida(s)</div>}</td>
              <td className="num">{m.cost ? mt(m.cost) : "—"}</td>
              <td>{m.status === "EM_CURSO" && can("stock.movements") && <ModalButton label="Concluir" className="btn-primary btn-sm" title={`Concluir ${m.number}`}>{(close) => <ConcludeForm id={m.id} qty={m.qty} close={close} run={run} userId={user.id} />}</ModalButton>}</td></tr>); })}</tbody>
        </table></div>}
      </Card>
    </>
  );
}
function ConcludeForm({ id, qty, close, run, userId }: { id: string; qty: number; close: () => void; run: ReturnType<typeof useAction>; userId: string }) {
  const { v, set, bind } = useForm({ fixed: qty, scrapped: 0, cost: 0, method: "NUMERARIO", date: todayISO() });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (run((tx) => concludeMaintenance(tx, id, v, userId), "Manutenção concluída.")) close(); }}>
      <div className="grid grid-cols-2 gap-3"><Field label="Reparadas (voltam ao stock)"><Num value={v.fixed} onChange={set("fixed")} /></Field><Field label="Abatidas (sem reparação)"><Num value={v.scrapped} onChange={set("scrapped")} /></Field></div>
      <div className="grid grid-cols-2 gap-3"><Field label="Custo (MT)" hint="Cria a despesa automaticamente."><Num step="0.01" value={v.cost} onChange={set("cost")} /></Field><Field label="Pago por"><Select value={v.method} onChange={set("method")} options={opts(PAYMENT_METHOD)} /></Field></div>
      <Field label="Data"><input type="date" className="input" {...bind("date")} /></Field>
      <button className="btn-primary w-full">Concluir</button>
    </form>
  );
}

export function Purchases() {
  const db = useDB(); const { user } = useUser(); const run = useAction();
  const rows = db.purchases.slice().sort((a, b) => b._c - a._c);
  return (
    <>
      <PageHeader title="Aquisições" subtitle="Compras de materiais: dão entrada no stock e criam a despesa"
        actions={<ModalButton label="Nova aquisição" icon={<Plus className="h-4 w-4" />} className="btn-primary" title="Nova aquisição" wide>{(close) => <PurchaseForm close={close} run={run} userId={user.id} />}</ModalButton>} />
      <Card pad={false}>
        {!rows.length ? <div className="p-5"><Empty>Sem aquisições registadas.</Empty></div> : <div className="table-wrap"><table className="tbl">
          <thead><tr><th>N.º</th><th>Data</th><th>Fornecedor</th><th>Materiais</th><th className="num">Total</th></tr></thead>
          <tbody>{rows.map((p) => <tr key={p.id}><td className="font-mono text-xs">{p.number}</td><td>{fmtDate(p.date)}</td><td>{p.supplierId ? nameOf(db.suppliers, p.supplierId) : "—"}</td>
            <td className="text-xs">{p.lines.map((l) => `${l.qty} × ${nameOf(db.products, l.productId)}`).join(", ")}</td><td className="num">{mt(p.total)}</td></tr>)}</tbody>
        </table></div>}
      </Card>
    </>
  );
}
function PurchaseForm({ close, run, userId }: { close: () => void; run: ReturnType<typeof useAction>; userId: string }) {
  const db = useDB();
  const { v, set, bind, setV } = useForm({ date: todayISO(), supplierId: "", method: "NUMERARIO", notes: "", lines: [{ productId: "", qty: 1, unitCost: 0 }] });
  const upd = (i: number, k: string, x: unknown) => setV((o) => ({ ...o, lines: o.lines.map((l, j) => (j === i ? { ...l, [k]: x } : l)) }));
  const total = v.lines.reduce((a, l) => a + l.qty * l.unitCost, 0);
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (run((tx) => registerPurchase(tx, v, userId), "Aquisição registada.")) close(); }}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Data"><input type="date" className="input" {...bind("date")} /></Field>
        <Field label="Fornecedor"><Select value={v.supplierId} onChange={set("supplierId")} placeholder="—" options={db.suppliers.map((s) => [s.id, s.name])} /></Field>
        <Field label="Pagamento"><Select value={v.method} onChange={set("method")} options={opts(PAYMENT_METHOD)} /></Field>
      </div>
      <div className="space-y-2">
        {v.lines.map((l, i) => (
          <div key={i} className="grid grid-cols-12 gap-2">
            <div className="col-span-12 sm:col-span-6"><Select value={l.productId} onChange={(x) => upd(i, "productId", x)} placeholder="Material…" options={db.products.map((p) => [p.id, `${p.code} · ${p.name}`])} /></div>
            <div className="col-span-4 sm:col-span-2"><Num value={l.qty} onChange={(x) => upd(i, "qty", x)} aria-label="Quantidade" /></div>
            <div className="col-span-6 sm:col-span-3"><Num step="0.01" value={l.unitCost} onChange={(x) => upd(i, "unitCost", x)} aria-label="Custo unitário" /></div>
            <button type="button" className="btn-ghost col-span-2 sm:col-span-1" aria-label="Remover linha" onClick={() => setV((o) => ({ ...o, lines: o.lines.filter((_, j) => j !== i) }))}><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
        <button type="button" className="btn-secondary btn-sm" onClick={() => setV((o) => ({ ...o, lines: [...o.lines, { productId: "", qty: 1, unitCost: 0 }] }))}><Plus className="h-4 w-4" />Linha</button>
        <p className="text-xs text-stone-500">Colunas: material · quantidade · custo unitário (MT). Para um material novo, registe-o primeiro com quantidade inicial 0.</p>
      </div>
      <Field label="Observações"><input className="input" {...bind("notes")} /></Field>
      <div className="flex items-center justify-between"><div className="text-sm">Total: <b>{mt(total)}</b></div><button className="btn-primary">Registar aquisição</button></div>
    </form>
  );
}

export function Suppliers() {
  const db = useDB(); const run = useAction();
  const form = (s: Supplier | null) => (close: () => void) => <SupplierForm s={s} close={close} run={run} />;
  return (
    <>
      <PageHeader title="Fornecedores" actions={<ModalButton label="Novo fornecedor" icon={<Plus className="h-4 w-4" />} className="btn-primary" title="Novo fornecedor">{form(null)}</ModalButton>} />
      <Card pad={false}>{!db.suppliers.length ? <div className="p-5"><Empty>Sem fornecedores.</Empty></div> : <div className="table-wrap"><table className="tbl">
        <thead><tr><th>Nome</th><th>Telefone</th><th>E-mail</th><th>NUIT</th><th>Endereço</th><th></th></tr></thead>
        <tbody>{db.suppliers.map((s) => <tr key={s.id}><td className="font-medium">{s.name}</td><td>{s.phone}</td><td>{s.email}</td><td>{s.nuit}</td><td>{s.address}</td><td><ModalButton label="Editar" className="btn-ghost btn-sm" title="Editar fornecedor">{form(s)}</ModalButton></td></tr>)}</tbody>
      </table></div>}</Card>
    </>
  );
}
function SupplierForm({ s, close, run }: { s: Supplier | null; close: () => void; run: ReturnType<typeof useAction> }) {
  const { v, bind } = useForm({ name: s?.name || "", phone: s?.phone || "", email: s?.email || "", address: s?.address || "", nuit: s?.nuit || "", notes: s?.notes || "" });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (run((tx) => saveSupplier(tx, s?.id || null, v), "Fornecedor guardado.")) close(); }}>
      <Field label="Nome *"><input className="input" required {...bind("name")} /></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Telefone"><input className="input" {...bind("phone")} /></Field><Field label="NUIT"><input className="input" inputMode="numeric" {...bind("nuit")} /></Field></div>
      <Field label="E-mail"><input className="input" inputMode="email" {...bind("email")} /></Field>
      <Field label="Endereço"><input className="input" {...bind("address")} /></Field>
      <Field label="Observações"><input className="input" {...bind("notes")} /></Field>
      <button className="btn-primary w-full">Guardar</button>
    </form>
  );
}

// ------------------------------------------------------------------ tipos de material e registo de vários
export function Types() {
  const db = useDB(); const run = useAction(); const can = useCan();
  const [name, setName] = useState(""); const [kind, setKind] = useState<"MATERIAL" | "BRINQUEDO">("MATERIAL");
  const cats = [...db.categories].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <PageHeader title="Tipos de material" subtitle="Os tipos arrumam o material. Ex.: tipo Cadeiras → cadeiras azuis, cadeiras verdes; tipo Talheres → garfos, facas, colheres." />
      {can("stock.manage") && <Card title="Registar tipo" className="mb-5">
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (run((tx) => saveCategory(tx, null, { name, kind }), "Tipo registado.")) setName(""); }}>
          <input className="input max-w-xs" value={name} onChange={(e) => setName(e.target.value)} placeholder="ex.: Talheres" aria-label="Nome do tipo" />
          <select className="input max-w-[180px]" value={kind} onChange={(e) => setKind(e.target.value as "MATERIAL" | "BRINQUEDO")} aria-label="Material ou brinquedo"><option value="MATERIAL">Material</option><option value="BRINQUEDO">Brinquedo infantil</option></select>
          <button className="btn-primary"><Plus className="h-4 w-4" />Registar</button>
        </form>
      </Card>}
      <Card pad={false}><div className="table-wrap"><table className="tbl">
        <thead><tr><th>Tipo</th><th>Código</th><th>Material registado</th><th></th></tr></thead>
        <tbody>{cats.map((c) => { const ps = db.products.filter((p) => p.categoryId === c.id); return <tr key={c.id}>
          <td className="font-medium">{c.name}{c.kind === "BRINQUEDO" && <span className="ml-1 text-xs text-stone-500">(brinquedo)</span>}</td><td className="font-mono text-xs">{c.prefix}</td>
          <td className="text-sm text-stone-600">{ps.length ? `${ps.length}: ${ps.slice(0, 5).map((p) => p.name).join(", ")}${ps.length > 5 ? "…" : ""}` : "—"}</td>
          <td className="whitespace-nowrap text-right">{can("stock.manage") && <>
            <ModalButton label="Adicionar material" icon={<Plus className="h-3.5 w-3.5" />} className="btn-ghost btn-sm" title={`Registar material do tipo ${c.name}`}>{(close) => <ManyProductsForm close={close} categoryId={c.id} />}</ModalButton>
            <ModalButton label="Mudar nome" className="btn-ghost btn-sm" title="Mudar nome do tipo">{(close) => <RenameType id={c.id} name={c.name} kind={c.kind} close={close} />}</ModalButton>
            {!ps.length && <ConfirmButton danger className="btn-ghost btn-sm" label="Eliminar" title={`Eliminar o tipo ${c.name}`} message="O tipo deixa de aparecer na lista." confirmLabel="Eliminar" onConfirm={() => !!run((tx) => deleteCategory(tx, c.id), "Tipo eliminado.")} />}
          </>}</td></tr>; })}</tbody></table></div></Card>
    </>
  );
}
function RenameType({ id, name, kind, close }: { id: string; name: string; kind: "MATERIAL" | "BRINQUEDO"; close: () => void }) {
  const run = useAction(); const [n, setN] = useState(name);
  return <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (run((tx) => saveCategory(tx, id, { name: n, kind }), "Nome alterado.")) close(); }}>
    <Field label="Nome"><input className="input" value={n} onChange={(e) => setN(e.target.value)} autoFocus /></Field>
    <p className="text-xs text-stone-500">Os códigos do material já registado não mudam.</p><button className="btn-primary w-full">Guardar</button></form>;
}
type ManyRow = { name: string; qty: number; priceDay: number; priceWholesale: number; replacementCost: number };
const blankRow = (): ManyRow => ({ name: "", qty: 0, priceDay: 0, priceWholesale: 0, replacementCost: 0 });
function ManyProductsForm({ close, categoryId = "", toys }: { close: () => void; categoryId?: string; toys?: boolean }) {
  const db = useDB(); const run = useAction(); const { user } = useUser();
  const [cat, setCat] = useState(categoryId);
  const [rows, setRows] = useState<ManyRow[]>([blankRow(), blankRow(), blankRow()]);
  const upd = (i: number, p: Partial<ManyRow>) => setRows(rows.map((r, k) => (k === i ? { ...r, ...p } : r)));
  const cats = db.categories.filter((c) => (toys ? c.kind === "BRINQUEDO" : true)).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); const n = run((tx) => saveManyProducts(tx, cat, rows, user.id), "Material registado."); if (n) close(); }}>
      <Field label="Tipo" hint="Não encontra o tipo? Registe-o primeiro em Tipos."><Select value={cat} onChange={setCat} placeholder="Escolha o tipo…" options={cats.map((c) => [c.id, c.name])} /></Field>
      {rows.map((r, i) => <div key={i} className="rounded-xl border border-stone-200 p-2">
        <div className="flex gap-2"><input className="input" aria-label={`Nome ${i + 1}`} placeholder={i === 0 ? "ex.: Cadeiras azuis" : i === 1 ? "ex.: Cadeiras verdes" : "Nome do material"} value={r.name} onChange={(e) => upd(i, { name: e.target.value })} />
          {rows.length > 1 && <button type="button" className="btn-ghost px-2" aria-label="Tirar linha" onClick={() => setRows(rows.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></button>}</div>
        <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-stone-500 sm:grid-cols-4">
          <label>Quantidade que tem<Num aria-label={`Quantidade ${i + 1}`} value={r.qty} onChange={(v) => upd(i, { qty: v })} /></label>
          <label>Retalho / dia (MT)<Num aria-label={`Preço ${i + 1}`} step="0.01" value={r.priceDay} onChange={(v) => upd(i, { priceDay: v })} /></label>
          <label>Grosso / dia (MT)<Num aria-label={`Preço grosso ${i + 1}`} step="0.01" value={r.priceWholesale} onChange={(v) => upd(i, { priceWholesale: v })} /></label>
          <label>Custo de reposição<Num aria-label={`Reposição ${i + 1}`} step="0.01" value={r.replacementCost} onChange={(v) => upd(i, { replacementCost: v })} /></label>
        </div></div>)}
      <button type="button" className="btn-secondary w-full" onClick={() => setRows([...rows, blankRow()])}><Plus className="h-4 w-4" />Mais uma linha</button>
      <p className="text-xs text-stone-500">Linhas sem nome são ignoradas. Cada material recebe um código automático. Os outros dados (cor, localização, fotos…) podem ser completados depois em Editar.</p>
      <button className="btn-primary w-full">Guardar todos</button>
    </form>
  );
}
