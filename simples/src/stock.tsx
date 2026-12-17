import { useState } from "react";
import clsx from "clsx";
import { Plus, Trash2 } from "lucide-react";
import { deleteItem, deleteKind, freeQty, itemOp, kindNames, mt, outNow, remove, save, saveItem, saveKind, saveMany, todayISO, useDB, UserError, type Item, type ServiceType } from "./data";
import { Card, Confirm, Empty, Field, matches, Num, Page, Pop, csv, useOwner, useRun } from "./kit";

export function Stock() {
  const d = useDB();
  const [q, setQ] = useState(""); const [tab, setTab] = useState<"material" | "tipos">("material");
  const t = todayISO();
  const groups: Record<string, Item[]> = {};
  for (const it of d.items.filter((x) => matches(q, x.name, x.group)).sort((a, b) => a.name.localeCompare(b.name))) (groups[it.group || "Outros"] ||= []).push(it);
  const exp = () => csv("material.csv", ["Grupo", "Material", "Total", "Avariados", "Com clientes", "Livres hoje", "Preço aluguer", "Preço se perder"],
    d.items.map((i) => [i.group, i.name, i.qty, i.broken || 0, outNow(d, i.id), Math.max(0, freeQty(d, i.id, t, t)), i.price, i.lostPrice]));
  return (
    <Page title="Material" actions={<>
      <button type="button" className="btn-ghost btn-sm" onClick={exp}>Exportar Excel</button>
      <Pop className="btn-secondary" icon={<Plus className="h-4 w-4" />} label="Um material" title="Novo material">{(close) => <ItemForm close={close} />}</Pop>
      <Pop className="btn-primary" icon={<Plus className="h-4 w-4" />} label="Registar vários" title="Registar vários materiais">{(close) => <ManyForm close={close} />}</Pop></>}>
      <div className="mb-4 flex gap-1 rounded-xl bg-stone-100 p-1 text-sm">{([["material", `Material (${d.items.length})`], ["tipos", `Tipos (${kindNames(d).length})`]] as const).map(([k, l]) =>
        <button key={k} type="button" className={clsx("flex-1 rounded-lg py-2", tab === k ? "bg-white font-medium shadow" : "text-stone-600")} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === "tipos" ? <Kinds /> : <>
      <input type="search" className="input mb-4" placeholder="Procurar (ex.: garfos, talheres, cadeiras)…" value={q} onChange={(e) => setQ(e.target.value)} />
      {!d.items.length ? <Empty>Ainda não há material. Registe tudo o que aluga: talheres, pratos, copos, mesas, cadeiras, toalhas, tendas, brinquedos…</Empty> :
        <div className="space-y-4">{Object.entries(groups).sort(([a], [b]) => a.localeCompare(b)).map(([g, list]) => (
          <Card key={g} title={<>{g} <span className="font-normal text-stone-400">({list.length})</span></>}>
            <div className="divide-y divide-stone-100">{list.map((it) => <ItemRow key={it.id} it={it} />)}</div>
          </Card>))}</div>}
      </>}
    </Page>
  );
}

function ItemRow({ it }: { it: Item }) {
  const d = useDB(); const t = todayISO();
  const out = outNow(d, it.id), free = Math.max(0, freeQty(d, it.id, t, t));
  return (
    <Pop className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-brand-50/40" title={it.name} label={<>
      <div className="min-w-0 flex-1"><div className="font-medium">{it.name}</div><div className="text-xs text-stone-500">{mt(it.price)} por unidade{it.lostPrice ? ` · se perder ${mt(it.lostPrice)}` : ""}</div></div>
      <div className="grid grid-cols-3 gap-3 text-center text-xs">
        <div><div className="text-base font-semibold text-stone-800">{it.qty}</div>total</div>
        <div><div className={clsx("text-base font-semibold", free ? "text-emerald-700" : "text-rose-700")}>{free}</div>livres</div>
        <div><div className="text-base font-semibold text-amber-700">{out + (it.broken || 0)}</div>{it.broken ? "fora/avar." : "fora"}</div>
      </div></>}>{(close) => <ItemPanel it={it} close={close} />}</Pop>
  );
}

function ItemPanel({ it, close }: { it: Item; close: () => void }) {
  const run = useRun(); const owner = useOwner();
  const [tab, setTab] = useState<"editar" | "compra" | "avaria">("editar");
  return (
    <div>
      <div className="mb-4 flex gap-1 rounded-xl bg-stone-100 p-1 text-sm">{([["editar", "Dados"], ["compra", "Comprei mais"], ["avaria", "Avarias"]] as const).map(([k, l]) =>
        <button key={k} type="button" className={clsx("flex-1 rounded-lg py-1.5", tab === k ? "bg-white font-medium shadow" : "text-stone-600")} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === "editar" && <>
        <ItemForm it={it} close={close} />
        {owner && <div className="mt-4 border-t border-stone-200 pt-3"><Confirm className="btn-ghost btn-sm text-rose-700" label={<><Trash2 className="h-3.5 w-3.5" />Apagar material</>} title="Apagar material" message={`Apagar «${it.name}»?`} yes="Apagar" onYes={() => { if (run((x) => deleteItem(x, it.id), "Material apagado.", `Material apagado: ${it.name}`) !== undefined) close(); }} /></div>}
      </>}
      {tab === "compra" && <Buy it={it} close={close} />}
      {tab === "avaria" && <Broken it={it} close={close} />}
    </div>
  );
}

function Buy({ it, close }: { it: Item; close: () => void }) {
  const run = useRun();
  const [n, setN] = useState(1); const [cost, setCost] = useState(0); const [date, setDate] = useState(todayISO());
  return (
    <div className="space-y-3">
      <p className="text-sm text-stone-600">Tem agora {it.qty}. A quantidade comprada soma ao total e o custo entra nas despesas.</p>
      <div className="grid grid-cols-3 gap-3"><Field label="Quantidade"><Num value={n} onChange={setN} /></Field><Field label="Custo total (MT)"><Num step="0.01" value={cost} onChange={setCost} /></Field><Field label="Data"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field></div>
      <button type="button" className="btn-primary w-full" onClick={() => { if (run((x) => itemOp(x, it.id, "COMPRA", n, cost, date), "Compra registada.", `Compra: ${n} × ${it.name} (${mt(cost)})`) !== undefined) close(); }}>Registar compra</button>
    </div>
  );
}
function Broken({ it, close }: { it: Item; close: () => void }) {
  const run = useRun();
  const [n, setN] = useState(1);
  const op = (o: "AVARIA" | "REPARADO" | "ABATE", msg: string) => { if (run((x) => itemOp(x, it.id, o, n), msg, `${msg} ${n} × ${it.name}`) !== undefined) close(); };
  return (
    <div className="space-y-3">
      <p className="text-sm text-stone-600">Avariados agora: <b>{it.broken || 0}</b>. Material avariado não aparece como livre nas reservas.</p>
      <Field label="Quantidade"><Num value={n} onChange={setN} /></Field>
      <div className="grid gap-2 sm:grid-cols-3">
        <button type="button" className="btn-secondary" onClick={() => op("AVARIA", "Avariado:")}>Marcar avariado</button>
        <button type="button" className="btn-secondary" onClick={() => op("REPARADO", "Reparado:")}>Já está reparado</button>
        <button type="button" className="btn-secondary text-rose-700" onClick={() => op("ABATE", "Deitado fora:")}>Deitar fora</button>
      </div>
    </div>
  );
}

export function ItemForm({ it, close }: { it?: Item; close: () => void }) {
  const d = useDB(); const run = useRun();
  const [f, setF] = useState<Partial<Item>>(it ? { ...it } : { name: "", group: "", qty: 0, price: 0, lostPrice: 0 });

  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (run((x) => { if (f.group && !kindNames(x).includes(f.group)) saveKind(x, f.group); return saveItem(x, f); }, it ? "Material actualizado." : "Material registado.", `${it ? "Material alterado" : "Material novo"}: ${f.name}`)) close(); }}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nome" className="col-span-2"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="ex.: Cadeiras azuis" autoFocus={!it} /></Field>
        <Field label="Tipo"><KindSelect value={f.group || ""} onChange={(v) => setF({ ...f, group: v })} /></Field>
        <Field label="Quantidade que tem"><Num value={f.qty || 0} onChange={(v) => setF({ ...f, qty: Math.round(v) })} /></Field>
        <Field label="Preço de aluguer (MT)" hint="por unidade, por evento"><Num step="0.01" value={f.price || 0} onChange={(v) => setF({ ...f, price: v })} /></Field>
        <Field label="Preço se perder (MT)" hint="cobrado se faltar ou partir"><Num step="0.01" value={f.lostPrice || 0} onChange={(v) => setF({ ...f, lostPrice: v })} /></Field>
      </div>
      <button className="btn-primary w-full">{it ? "Guardar" : "Registar material"}</button>
    </form>
  );
}

// ------------------------------------------------------------------ serviços
export function Services() {
  const d = useDB(); const run = useRun();
  return (
    <Page title="Serviços" back="/mais" actions={<Pop className="btn-primary" icon={<Plus className="h-4 w-4" />} label="Novo serviço" title="Novo serviço">{(close) => <ServiceForm close={close} />}</Pop>}>
      <p className="mb-4 text-sm text-stone-600">Serviços que faz muitas vezes (decoração, transporte, montagem…). Na reserva, aparecem como botões para adicionar com um toque. O preço pode ser alterado em cada reserva.</p>
      {!d.services.length ? <Empty>Ainda não há serviços registados.</Empty> :
        <Card><ul className="divide-y divide-stone-100">{[...d.services].sort((a, b) => a.name.localeCompare(b.name)).map((s) => <li key={s.id} className="flex items-center gap-2 py-2">
          <span className="mr-auto">{s.name}</span><b className="tabular-nums">{mt(s.price)}</b>
          <Pop className="btn-ghost btn-sm" label="Editar" title="Editar serviço">{(close) => <ServiceForm s={s} close={close} />}</Pop>
          <Confirm className="btn-ghost btn-sm text-rose-700" label={<Trash2 className="h-3.5 w-3.5" />} title="Apagar serviço" message={`Apagar «${s.name}» da lista? As reservas já feitas não mudam.`} yes="Apagar" onYes={() => !!run((x) => { remove(x, "services", s.id); return true; }, "Serviço apagado.")} />
        </li>)}</ul></Card>}
    </Page>
  );
}
function ServiceForm({ s, close }: { s?: ServiceType; close: () => void }) {
  const run = useRun();
  const [f, setF] = useState({ name: s?.name || "", price: s?.price || 0 });
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (run((x) => { if (!f.name.trim()) throw new UserError("Escreva o nome."); return save(x, "services", { ...f, name: f.name.trim(), id: s?.id }); }, "Serviço guardado.")) close(); }}>
      <Field label="Nome"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="ex.: Decoração de mesa principal" /></Field>
      <Field label="Preço habitual (MT)"><Num step="0.01" value={f.price} onChange={(v) => setF({ ...f, price: v })} /></Field>
      <button className="btn-primary w-full">Guardar</button>
    </form>
  );
}

// ------------------------------------------------------------------ tipos e registo de vários
const SUGGEST = ["Cadeiras", "Mesas", "Talheres", "Pratos", "Copos", "Toalhas e panos", "Decoração", "Tendas", "Iluminação", "Brinquedos"];
function KindSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const d = useDB();
  const names = kindNames(d);
  const [typing, setTyping] = useState(false);
  if (typing || (value && !names.includes(value))) return <div className="flex gap-2"><input className="input" value={value} onChange={(e) => onChange(e.target.value)} placeholder="Nome do tipo novo" autoFocus list="sug" /><datalist id="sug">{SUGGEST.filter((x) => !names.includes(x)).map((x) => <option key={x} value={x} />)}</datalist>{names.length > 0 && <button type="button" className="btn-ghost px-2" onClick={() => { setTyping(false); onChange(""); }}>Lista</button>}</div>;
  return <select className="input" value={value} onChange={(e) => { if (e.target.value === "__novo") { setTyping(true); onChange(""); } else onChange(e.target.value); }}>
    <option value="">— sem tipo —</option>{names.map((n) => <option key={n} value={n}>{n}</option>)}<option value="__novo">+ Novo tipo…</option></select>;
}

function Kinds() {
  const d = useDB(); const run = useRun();
  const names = kindNames(d);
  const [n, setN] = useState("");
  return (
    <div className="space-y-4">
      <Card title="Registar tipo">
        <p className="mb-2 text-sm text-stone-600">Os tipos arrumam o material. Ex.: tipo <b>Cadeiras</b> → cadeiras azuis, cadeiras verdes; tipo <b>Talheres</b> → garfos, facas, colheres.</p>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (run((x) => saveKind(x, n), "Tipo registado.", `Tipo novo: ${n}`) !== undefined) setN(""); }}>
          <input className="input" value={n} onChange={(e) => setN(e.target.value)} placeholder="ex.: Cadeiras" list="sug2" /><datalist id="sug2">{SUGGEST.filter((x) => !names.includes(x)).map((x) => <option key={x} value={x} />)}</datalist>
          <button className="btn-primary shrink-0"><Plus className="h-4 w-4" />Registar</button>
        </form>
      </Card>
      {!names.length ? <Empty>Ainda não há tipos.</Empty> : <Card><ul className="divide-y divide-stone-100">{names.map((k) => { const c = d.items.filter((i) => i.group === k); return (
        <li key={k} className="flex flex-wrap items-center gap-2 py-2.5">
          <span className="mr-auto"><b>{k}</b> <span className="text-sm text-stone-500">· {c.length} material(is){c.length ? `: ${c.slice(0, 4).map((i) => i.name).join(", ")}${c.length > 4 ? "…" : ""}` : ""}</span></span>
          <Pop className="btn-ghost btn-sm" icon={<Plus className="h-3.5 w-3.5" />} label="Adicionar material" title={`Registar material do tipo ${k}`}>{(close) => <ManyForm group={k} close={close} />}</Pop>
          <Pop className="btn-ghost btn-sm" label="Mudar nome" title="Mudar nome do tipo">{(close) => <RenameKind old={k} close={close} />}</Pop>
          {!c.length && <Confirm className="btn-ghost btn-sm text-rose-700" label={<Trash2 className="h-3.5 w-3.5" />} title="Apagar tipo" message={`Apagar o tipo «${k}»?`} yes="Apagar" onYes={() => !!run((x) => { deleteKind(x, k); return true; }, "Tipo apagado.")} />}
        </li>); })}</ul></Card>}
    </div>
  );
}
function RenameKind({ old, close }: { old: string; close: () => void }) {
  const run = useRun(); const [n, setN] = useState(old);
  return <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (run((x) => saveKind(x, n, old), "Nome alterado.", `Tipo ${old} → ${n}`) !== undefined) close(); }}>
    <Field label="Nome"><input className="input" value={n} onChange={(e) => setN(e.target.value)} autoFocus /></Field>
    <p className="text-xs text-stone-500">Todo o material deste tipo passa para o nome novo.</p><button className="btn-primary w-full">Guardar</button></form>;
}

type Row = { name: string; qty: number; price: number; lostPrice: number };
const blankRow = (): Row => ({ name: "", qty: 0, price: 0, lostPrice: 0 });
function ManyForm({ group = "", close }: { group?: string; close: () => void }) {
  const run = useRun();
  const [g, setG] = useState(group);
  const [rows, setRows] = useState<Row[]>([blankRow(), blankRow(), blankRow()]);
  const upd = (i: number, p: Partial<Row>) => setRows(rows.map((r, k) => (k === i ? { ...r, ...p } : r)));
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); const n = run((x) => saveMany(x, g, rows), "Material registado.", `Material registado (${g || "sem tipo"})`); if (n) { close(); } }}>
      <Field label="Tipo"><KindSelect value={g} onChange={setG} /></Field>
      <div className="space-y-2">
        {rows.map((r, i) => <div key={i} className="rounded-xl border border-stone-200 p-2">
          <div className="flex gap-2"><input className="input" placeholder={i === 0 ? "ex.: Cadeiras azuis" : i === 1 ? "ex.: Cadeiras verdes" : "Nome do material"} value={r.name} onChange={(e) => upd(i, { name: e.target.value })} aria-label={`Nome ${i + 1}`} />
            {rows.length > 1 && <button type="button" className="btn-ghost px-2" aria-label="Tirar linha" onClick={() => setRows(rows.filter((_, k) => k !== i))}>×</button>}</div>
          <div className="mt-2 grid grid-cols-3 gap-2 text-xs text-stone-500">
            <label>Quantidade que tem<Num value={r.qty} onChange={(v) => upd(i, { qty: Math.round(v) })} aria-label={`Quantidade ${i + 1}`} /></label>
            <label>Preço aluguer (MT)<Num step="0.01" value={r.price} onChange={(v) => upd(i, { price: v })} aria-label={`Preço ${i + 1}`} /></label>
            <label>Se perder (MT)<Num step="0.01" value={r.lostPrice} onChange={(v) => upd(i, { lostPrice: v })} aria-label={`Se perder ${i + 1}`} /></label>
          </div></div>)}
      </div>
      <button type="button" className="btn-secondary w-full" onClick={() => setRows([...rows, blankRow()])}><Plus className="h-4 w-4" />Mais uma linha</button>
      <p className="text-xs text-stone-500">Linhas sem nome são ignoradas. O preço de aluguer é por unidade, por evento.</p>
      <button className="btn-primary w-full py-3">Guardar todos</button>
    </form>
  );
}
