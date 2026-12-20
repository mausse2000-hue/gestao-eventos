import { useState, useSyncExternalStore } from "react";
import { Plus, Copy, Download, Upload, Cloud, Trash2 } from "lucide-react";
import * as XLSX from "xlsx";
import { fmtDateTime, todayISO } from "../../lib/format";
import { ALL_PERMISSIONS, PERMISSIONS, type PermissionCode } from "../../lib/permissions";
import { hashPassword, newSalt, randomPassword } from "../../lib/auth";
import { BusinessError, emptyDB, getDB, normalize, replaceDB, transact, uid } from "../../lib/db";
import { merge } from "../../lib/sync";
import { connectSync, disconnectSync, onSyncChange, runSync, syncCfg, syncOn, syncState } from "../../lib/store";
import { download } from "../../lib/export";
import { loadDemo } from "../../lib/demo";
import { TABLES, type RoleCode, type User } from "../../lib/types";
import { Alert, Badge, Card, Empty, Field, PageHeader } from "../ui";
import { ConfirmButton, ModalButton, Num, Select, SearchBox, Tabs, matches, useAction, useDB, useForm, usePaged, useToast, useUser } from "../kit";
import { ROLE_NAME } from "../shell";
import { ChangePassword } from "../app";

export function Account() {
  const { user } = useUser();
  return <><PageHeader title="A minha conta" subtitle={`${user.name} · ${ROLE_NAME[user.role]}`} /><Card title="Mudar palavra-passe" className="max-w-md"><ChangePassword user={user} /></Card></>;
}

function UserForm({ u, close }: { u: User | null; close: () => void }) {
  const run = useAction(); const toast = useToast();
  const { v, set, bind } = useForm({ name: u?.name || "", login: u?.login || "", phone: u?.phone || "", role: (u?.role || "FUNCIONARIO") as RoleCode, active: u?.active ?? true });
  const [temp, setTemp] = useState("");
  if (temp) return (
    <div className="space-y-3 text-sm">
      <Alert tone="emerald">Utilizador criado. Entregue esta palavra-passe temporária à pessoa; ela terá de a mudar no primeiro acesso. Não volta a ser mostrada.</Alert>
      <div className="flex items-center gap-2 rounded-xl bg-stone-100 px-3 py-2 font-mono text-lg">{temp}<button type="button" className="btn-ghost btn-sm ml-auto" onClick={() => { navigator.clipboard?.writeText(temp); toast("Copiada."); }}><Copy className="h-4 w-4" /></button></div>
      <button type="button" className="btn-primary w-full" onClick={close}>Fechar</button>
    </div>
  );
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      const login = v.login.trim().toLowerCase();
      if (!u) {
        const pw = randomPassword(); const salt = newSalt(); const hash = await hashPassword(pw, salt);
        const ok = run((tx) => {
          if (!v.name.trim() || !login) throw new BusinessError("Preencha o nome e o utilizador.");
          if (tx.db.users.some((x) => x.login === login)) throw new BusinessError("Já existe esse utilizador.");
          tx.insert("users", { ...v, login, salt, hash, mustChange: true, failed: 0, lockedUntil: 0 });
          tx.audit("Utilizador criado", login, ROLE_NAME[v.role]);
          return true;
        });
        if (ok) setTemp(pw);
      } else if (run((tx) => {
        if (tx.db.users.some((x) => x.login === login && x.id !== u.id)) throw new BusinessError("Já existe esse utilizador.");
        if (u.role === "ADMIN" && (v.role !== "ADMIN" || !v.active) && tx.db.users.filter((x) => x.role === "ADMIN" && x.active).length < 2) throw new BusinessError("Tem de existir pelo menos um Administrador activo.");
        tx.update("users", u.id, { ...v, login }); tx.audit("Utilizador editado", login, ROLE_NAME[v.role]); return true;
      }, "Utilizador actualizado.")) close();
    }}>
      <Field label="Nome *"><input className="input" required {...bind("name")} /></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Utilizador *"><input className="input" required autoCapitalize="none" {...bind("login")} /></Field><Field label="Telefone"><input className="input" {...bind("phone")} /></Field></div>
      <Field label="Perfil"><Select value={v.role} onChange={(x) => set("role")(x as RoleCode)} options={Object.entries(ROLE_NAME)} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.active} onChange={(e) => set("active")(e.target.checked)} />Activo</label>
      <button className="btn-primary w-full">{u ? "Guardar" : "Criar e gerar palavra-passe"}</button>
    </form>
  );
}

export function Users() {
  const db = useDB(); const run = useAction(); const { user } = useUser(); const toast = useToast();
  const [tab, setTab] = useState("lista");
  const [perms, setPerms] = useState(() => structuredClone(db.perms));
  const reset = async (u: User) => {
    const pw = randomPassword(); const salt = newSalt(); const hash = await hashPassword(pw, salt);
    if (run((tx) => { tx.update("users", u.id, { salt, hash, mustChange: true, failed: 0, lockedUntil: 0 }); tx.audit("Palavra-passe redefinida", u.login); return true; })) {
      navigator.clipboard?.writeText(pw).catch(() => {});
      toast(`Nova palavra-passe temporária de ${u.name}: ${pw}`, "good");
    }
  };
  return (
    <>
      <PageHeader title="Utilizadores" actions={<ModalButton label="Novo utilizador" icon={<Plus className="h-4 w-4" />} className="btn-primary" title="Novo utilizador">{(c) => <UserForm u={null} close={c} />}</ModalButton>} />
      <Tabs value={tab} onChange={setTab} tabs={[["lista", "Utilizadores"], ["perfis", "Permissões por perfil"]]} />
      {tab === "lista" ? <Card pad={false}><div className="table-wrap"><table className="tbl">
        <thead><tr><th>Nome</th><th>Utilizador</th><th>Perfil</th><th>Estado</th><th></th></tr></thead>
        <tbody>{db.users.map((u) => <tr key={u.id}><td className="font-medium">{u.name}</td><td>{u.login}</td><td>{ROLE_NAME[u.role]}</td><td>{u.active ? <Badge tone="emerald">Activo</Badge> : <Badge>Inactivo</Badge>}{u.mustChange && <> <Badge tone="amber">Senha temporária</Badge></>}{u.lockedUntil > Date.now() && <> <Badge tone="rose">Bloqueado</Badge></>}</td>
          <td className="whitespace-nowrap"><ModalButton label="Editar" className="btn-ghost btn-sm" title="Editar utilizador">{(c) => <UserForm u={u} close={c} />}</ModalButton>
            {u.id !== user.id && <ConfirmButton className="btn-ghost btn-sm" label="Redefinir senha" title={`Redefinir palavra-passe de ${u.name}`} message="É gerada uma palavra-passe temporária (mostrada uma vez e copiada). A pessoa terá de a mudar ao entrar." onConfirm={() => { reset(u); }} />}</td></tr>)}</tbody>
      </table></div></Card> : <Card pad={false} actions={null}>
        <div className="table-wrap"><table className="tbl"><thead><tr><th>Permissão</th>{(Object.keys(ROLE_NAME) as RoleCode[]).map((r) => <th key={r} className="text-center">{ROLE_NAME[r]}</th>)}</tr></thead>
          <tbody>{ALL_PERMISSIONS.map((p) => <tr key={p}><td>{PERMISSIONS[p].name}<div className="text-xs text-stone-400">{PERMISSIONS[p].module}</div></td>
            {(Object.keys(ROLE_NAME) as RoleCode[]).map((r) => <td key={r} className="text-center"><input type="checkbox" aria-label={`${ROLE_NAME[r]}: ${PERMISSIONS[p].name}`} disabled={r === "ADMIN"} checked={r === "ADMIN" || perms[r].includes(p)} onChange={(e) => setPerms((o) => ({ ...o, [r]: e.target.checked ? [...o[r], p] : o[r].filter((x: PermissionCode) => x !== p) }))} /></td>)}</tr>)}</tbody></table></div>
        <div className="flex justify-end border-t border-stone-100 p-4"><button type="button" className="btn-primary" onClick={() => run((tx) => { tx.db.perms = perms; tx.db._meta.perms = Date.now(); tx.audit("Permissões alteradas"); }, "Permissões guardadas.")}>Guardar permissões</button></div>
      </Card>}
    </>
  );
}

export function SettingsPage() {
  const db = useDB(); const run = useAction();
  const [s, setS] = useState(() => ({ ...db.settings }));
  const [tab, setTab] = useState("empresa");
  const b = (k: keyof typeof s) => ({ value: String(s[k] ?? ""), onChange: (e: { target: { value: string } }) => setS({ ...s, [k]: e.target.value }) });
  const save = () => run((tx) => { tx.db.settings = { ...s }; tx.db._meta.settings = Date.now(); tx.audit("Configuração alterada"); }, "Configuração guardada.");
  const [cat, setCat] = useState({ name: "", prefix: "", kind: "MATERIAL" as "MATERIAL" | "BRINQUEDO" });
  const [loc, setLoc] = useState("");
  return (
    <>
      <PageHeader title="Configurações" />
      <Tabs value={tab} onChange={setTab} tabs={[["empresa", "Empresa"], ["regras", "Regras e contrato"], ["categorias", "Categorias"], ["locais", "Localizações"]]} />
      {tab === "empresa" && <Card><div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome da empresa"><input className="input" {...b("name")} /></Field><Field label="NUIT"><input className="input" {...b("nuit")} /></Field>
        <Field label="Telefone"><input className="input" {...b("phone")} /></Field><Field label="E-mail"><input className="input" {...b("email")} /></Field>
        <Field label="Endereço" className="sm:col-span-2"><input className="input" {...b("address")} /></Field>
        <Field label="Capital social (MT)" hint="Aparece no relatório Capital social e investimento."><Num step="0.01" value={s.shareCapital || 0} onChange={(v) => setS({ ...s, shareCapital: v })} /></Field>
        <Field label="Data de constituição / entrada do capital"><input type="date" className="input" {...b("shareCapitalDate")} /></Field>
        <Field label="Dados bancários (aparecem nos documentos)"><textarea className="input" rows={2} {...b("bank")} /></Field><Field label="M-Pesa / e-Mola"><textarea className="input" rows={2} {...b("mobileMoney")} /></Field>
        <Field label="Logótipo" hint="Imagem pequena (PNG/JPG). Aparece nos documentos e no menu.">
          <div className="flex items-center gap-3">{s.logo && <img src={s.logo} alt="Logótipo" className="h-12 w-12 rounded-lg border object-contain" />}
            <input type="file" accept="image/*" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; const bmp = await createImageBitmap(f); const k = Math.min(1, 256 / Math.max(bmp.width, bmp.height)); const c = document.createElement("canvas"); c.width = bmp.width * k; c.height = bmp.height * k; c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height); setS({ ...s, logo: c.toDataURL("image/png") }); }} />
            {s.logo && <button type="button" className="btn-ghost btn-sm" onClick={() => setS({ ...s, logo: "" })}>Remover</button>}</div>
        </Field>
      </div><div className="mt-4 flex justify-end"><button type="button" className="btn-primary" onClick={save}>Guardar</button></div></Card>}
      {tab === "regras" && <Card><div className="grid gap-4 sm:grid-cols-4">
        <Field label="Sinal sugerido (%)"><Num value={s.signalPct} onChange={(v) => setS({ ...s, signalPct: v })} /></Field>
        <Field label="Multa por atraso (% por dia)"><Num value={s.lateFeePct} onChange={(v) => setS({ ...s, lateFeePct: v })} /></Field>
        <Field label="Encargo por dano (% do custo de reposição)"><Num value={s.damagePct} onChange={(v) => setS({ ...s, damagePct: v })} /></Field>
        <Field label="Condições do contrato (texto padrão)" className="sm:col-span-4"><textarea className="input" rows={9} {...b("terms")} /></Field>
      </div><p className="mt-2 text-xs text-stone-500">A empresa não cobra IVA: nenhum documento ou cálculo inclui impostos.</p><div className="mt-4 flex justify-end"><button type="button" className="btn-primary" onClick={save}>Guardar</button></div></Card>}
      {tab === "categorias" && <Card>
        <ul className="mb-4 divide-y divide-stone-100 text-sm">{db.categories.map((c) => <li key={c.id} className="flex items-center justify-between py-2"><span>{c.name} <span className="font-mono text-xs text-stone-400">{c.prefix}</span> {c.kind === "BRINQUEDO" && <Badge tone="violet">Brinquedo</Badge>}</span>
          {!db.products.some((p) => p.categoryId === c.id) && <button type="button" className="btn-ghost btn-sm" aria-label="Eliminar" onClick={() => run((tx) => { tx.remove("categories", c.id); tx.audit("Categoria eliminada", c.name); })}><Trash2 className="h-4 w-4" /></button>}</li>)}</ul>
        <form className="grid gap-2 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); if (run((tx) => { const prefix = cat.prefix.trim().toUpperCase(); if (!cat.name.trim() || !/^[A-Z]{2,5}$/.test(prefix)) throw new BusinessError("Indique o nome e um prefixo de 2 a 5 letras."); if (tx.db.categories.some((c) => c.prefix === prefix)) throw new BusinessError("Prefixo já usado."); tx.insert("categories", { name: cat.name.trim(), prefix, kind: cat.kind }); tx.audit("Categoria criada", cat.name); return true; }, "Categoria criada.")) setCat({ name: "", prefix: "", kind: "MATERIAL" }); }}>
          <input className="input" placeholder="Nome" value={cat.name} onChange={(e) => setCat({ ...cat, name: e.target.value })} /><input className="input" placeholder="Prefixo (ex.: LOU)" value={cat.prefix} onChange={(e) => setCat({ ...cat, prefix: e.target.value })} />
          <Select value={cat.kind} onChange={(v) => setCat({ ...cat, kind: v as "MATERIAL" })} options={[["MATERIAL", "Material"], ["BRINQUEDO", "Brinquedo infantil"]]} /><button className="btn-primary">Adicionar</button></form>
      </Card>}
      {tab === "locais" && <Card>
        <ul className="mb-4 divide-y divide-stone-100 text-sm">{db.locations.map((l) => <li key={l.id} className="flex justify-between py-2"><span>{l.name}</span>{!db.products.some((p) => p.locationId === l.id) && l.id !== "loc-principal" && <button type="button" className="btn-ghost btn-sm" aria-label="Eliminar" onClick={() => run((tx) => tx.remove("locations", l.id))}><Trash2 className="h-4 w-4" /></button>}</li>)}</ul>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (loc.trim() && run((tx) => tx.insert("locations", { name: loc.trim(), notes: "" }), "Localização criada.")) setLoc(""); }}><input className="input" placeholder="ex.: Armazém 2 · Prateleira A" value={loc} onChange={(e) => setLoc(e.target.value)} /><button className="btn-primary">Adicionar</button></form>
      </Card>}
    </>
  );
}

function useSyncView() { return useSyncExternalStore(onSyncChange, () => `${syncState.busy}${syncState.status}${syncState.msg}${syncOn()}${syncCfg().last}`); }

export function DataPage() {
  useSyncView();
  const db = useDB(); const toast = useToast(); const { user } = useUser(); const run = useAction();
  const [token, setToken] = useState(""); const [vault, setVault] = useState(""); const [busy, setBusy] = useState(false);
  const cfg = syncCfg();
  const fileName = (k: string) => `gestao-eventos_${k}_${todayISO()}.json`;
  const exportJson = (k: string) => download(new Blob([JSON.stringify(getDB())], { type: "application/json" }), fileName(k));
  const importFile = (mode: "juntar" | "substituir") => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    try {
      const data = normalize(JSON.parse(await f.text()));
      if (!data.users.length) throw new Error("Ficheiro sem utilizadores: não parece uma cópia deste sistema.");
      if (mode === "substituir") { if (!confirm("Substituir TODOS os dados deste aparelho pelos do ficheiro?")) return; replaceDB(data); }
      else { const r = merge(getDB(), data); replaceDB(r.db); toast(`Dados juntados: ${r.stats.novos} novo(s), ${r.stats.alterados} alterado(s).`, "good"); }
      transact((tx) => tx.audit(mode === "substituir" ? "Cópia restaurada" : "Dados juntados de ficheiro", f.name));
    } catch (err) { toast("Ficheiro inválido: " + (err as Error).message, "bad"); }
  };
  const excelAll = () => {
    const wb = XLSX.utils.book_new();
    for (const t of TABLES) {
      if (t === "users") { XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(db.users.map(({ salt: _s, hash: _h, ...u }) => u)), "users"); continue; }
      const rows = (db[t] as unknown as Record<string, unknown>[]).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "object" ? JSON.stringify(v) : v])));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{}]), t.slice(0, 30));
    }
    download(new Blob([XLSX.write(wb, { type: "array", bookType: "xlsx" })]), `gestao-eventos_dados_${todayISO()}.xlsx`);
  };
  return (
    <>
      <PageHeader title="Sincronizar e cópias" subtitle="Os dados ficam guardados neste aparelho. Ligue a sincronização para usar o mesmo sistema no telemóvel e no portátil." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={<span className="flex items-center gap-2"><Cloud className="h-5 w-5" />Sincronização automática (pela internet)</span>}>
          <p className="mb-3 text-sm text-stone-600">Os dados ficam num cofre privado na <b>sua</b> conta GitHub (gratuita). Cada aparelho envia e recebe as alterações sozinho quando tem internet. Sem internet, continua a funcionar e sincroniza depois.</p>
          {syncOn() ? <div className="space-y-3 text-sm">
            <div>{syncState.status === "err" ? <Badge tone="rose">Erro: {syncState.msg}</Badge> : <Badge tone="emerald">Ligada</Badge>} {cfg.last && <span className="text-stone-500">· última sincronização {fmtDateTime(new Date(cfg.last))}</span>}</div>
            <Field label="Código do cofre (para o outro aparelho, opcional)"><input className="input font-mono text-xs" readOnly value={cfg.vault} /></Field>
            <div className="flex flex-wrap gap-2"><button type="button" className="btn-primary" disabled={syncState.busy} onClick={() => runSync(true)}>{syncState.busy ? "A sincronizar…" : "Sincronizar agora"}</button>
              <ConfirmButton danger label="Desligar neste aparelho" title="Desligar sincronização" message="Os dados ficam neste aparelho; deixam de ser enviados para o cofre." confirmLabel="Desligar" onConfirm={() => { disconnectSync(); }} /></div>
          </div> : <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { const joined = await connectSync(token.trim(), vault); toast(joined ? "Aparelho ligado e dados juntados." : "Sincronização ligada. No outro aparelho cole a mesma chave.", "good"); transact((tx) => tx.audit("Sincronização ligada")); setToken(""); } catch (err) { toast("Não foi possível ligar: " + (err as Error).message, "bad"); } setBusy(false); }}>
            <Field label="Chave de acesso GitHub (token)" hint="Crie em github.com › Settings › Developer settings › Tokens (classic), marcando só a permissão “gist”. Use a mesma chave em todos os aparelhos."><input className="input" type="password" required autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder="ghp_…" /></Field>
            <a className="link text-xs" href="https://github.com/settings/tokens/new?scopes=gist&description=Gestao%20de%20Eventos%20sincronizacao" target="_blank" rel="noopener noreferrer">Abrir a página para criar a chave</a>
            <Field label="Código do cofre (opcional)"><input className="input" value={vault} onChange={(e) => setVault(e.target.value)} placeholder="pode deixar vazio" /></Field>
            <button className="btn-primary w-full" disabled={busy}>{busy ? "A ligar…" : "Ligar sincronização"}</button>
            <ol className="list-decimal space-y-1 pl-5 text-xs text-stone-500"><li>Primeiro no aparelho que já tem os dados: cole a chave e carregue em Ligar.</li><li>Depois no outro aparelho, no ecrã inicial, escolha “Já uso o sistema noutro aparelho” e cole a mesma chave.</li></ol>
          </form>}
          <p className="mt-3 text-xs text-stone-500">As fotografias de entregas e devoluções ficam só no aparelho onde foram tiradas.</p>
        </Card>
        <Card title="Por ficheiro (sem internet, sem conta)">
          <p className="mb-3 text-sm text-stone-600">Envie um ficheiro de um aparelho para o outro (WhatsApp, e-mail, cabo, pen). No outro aparelho escolha “Juntar dados recebidos”: nada se perde.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary" onClick={() => exportJson("para-outro-aparelho")}><Download className="h-4 w-4" />Enviar para outro aparelho</button>
            <label className="btn-secondary cursor-pointer"><Upload className="h-4 w-4" />Juntar dados recebidos<input type="file" accept=".json,application/json" hidden onChange={importFile("juntar")} /></label>
          </div>
        </Card>
        <Card title="Cópias de segurança">
          <p className="mb-3 text-sm text-stone-600">Guarde uma cópia regularmente (por exemplo, todas as semanas) no computador, numa pen ou no e-mail.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary" onClick={() => { exportJson("copia"); transact((tx) => tx.audit("Cópia de segurança descarregada")); }}><Download className="h-4 w-4" />Descarregar cópia (.json)</button>
            <button type="button" className="btn-secondary" onClick={excelAll}><Download className="h-4 w-4" />Todos os dados em Excel</button>
            <label className="btn-secondary cursor-pointer"><Upload className="h-4 w-4" />Restaurar cópia<input type="file" accept=".json,application/json" hidden onChange={importFile("substituir")} /></label>
          </div>
        </Card>
        <Card title="Demonstração e limpeza">
          <p className="mb-3 text-sm text-stone-600">Dados de demonstração para formação: tudo fica marcado com <b>[DEMO]</b>. Antes de trabalhar a sério, apague-os.</p>
          <div className="flex flex-wrap gap-2">
            <ConfirmButton label="Carregar dados de demonstração" title="Dados de demonstração" message="São criados materiais, clientes e reservas marcados com [DEMO], usando as regras normais do sistema." onConfirm={() => !!run((tx) => loadDemo(tx, user.id), "Dados de demonstração carregados.")} />
            <ConfirmButton danger label="Apagar dados de demonstração" title="Apagar dados [DEMO]" message="Apaga todos os registos ligados a materiais e clientes [DEMO]. Os outros dados ficam." confirmLabel="Apagar" onConfirm={() => !!run((tx) => removeDemo(tx), "Dados de demonstração apagados.")} />
            <ConfirmButton danger label="Apagar tudo neste aparelho" title="Apagar todos os dados" message={<>Apaga <b>todos</b> os dados deste aparelho (excepto o seu utilizador). Se a sincronização estiver ligada, o apagamento passa para os outros aparelhos. Descarregue antes uma cópia.</>} requireReason="Escreva APAGAR para confirmar" confirmLabel="Apagar tudo" onConfirm={(w) => { if (w.trim().toUpperCase() !== "APAGAR") { toast("Escreva APAGAR para confirmar.", "bad"); return false; } wipe(user.id); toast("Dados apagados.", "good"); }} />
          </div>
        </Card>
      </div>
    </>
  );
}

function removeDemo(tx: Parameters<Parameters<typeof transact>[0]>[0]) {
  const isDemo = (s: string) => s.includes("[DEMO]");
  const prods = new Set(tx.db.products.filter((p) => isDemo(p.name)).map((p) => p.id));
  const clients = new Set(tx.db.clients.filter((c) => isDemo(c.name)).map((c) => c.id));
  const res = new Set(tx.db.reservations.filter((r) => clients.has(r.clientId) || r.items.some((i) => prods.has(i.productId))).map((r) => r.id));
  const del = <T extends (typeof TABLES)[number]>(t: T, f: (r: (typeof tx.db)[T][number]) => boolean) => (tx.db[t] as { id: string }[]).filter((r) => f(r as never)).forEach((r) => tx.remove(t, r.id));
  del("movements", (m) => prods.has(m.productId)); del("maintenance", (m) => prods.has(m.productId));
  del("purchases", (p) => p.lines.some((l) => prods.has(l.productId)));
  for (const t of ["contracts", "deliveries", "returns", "charges"] as const) del(t, (r) => res.has((r as { reservationId: string }).reservationId));
  del("payments", (p) => res.has(p.reservationId) || clients.has(p.clientId));
  del("expenses", (e) => isDemo(e.description));
  del("reservations", (r) => res.has(r.id)); del("clients", (c) => clients.has(c.id)); del("products", (p) => prods.has(p.id));
  del("decoServices", (s) => isDemo(s.name)); del("decoPackages", (s) => isDemo(s.name)); del("suppliers", (s) => isDemo(s.name));
  tx.audit("Dados de demonstração apagados");
}

function wipe(userId: string) {
  const cur = getDB();
  const fresh = emptyDB();
  const now = Date.now();
  const del: Record<string, number> = { ...cur._del };
  for (const t of TABLES) for (const r of cur[t] as { id: string }[]) if (r.id !== userId) del[r.id] = now;
  fresh.users = cur.users.filter((u) => u.id === userId).map((u) => ({ ...u, _u: now }));
  for (const c of fresh.categories) delete del[c.id];
  delete del["loc-principal"];
  fresh._del = del; fresh.settings = cur.settings; fresh.perms = cur.perms; fresh._meta = cur._meta;
  fresh.audit = [{ id: uid(), _c: now, _u: now, at: now, userId, action: "Todos os dados apagados", entity: "", detail: "" }];
  replaceDB(fresh);
}

export function AuditPage() {
  const db = useDB();
  const [q, setQ] = useState("");
  const rows = db.audit.filter((a) => matches(q, a.action, a.entity, a.detail, db.users.find((u) => u.id === a.userId)?.name)).sort((a, b) => b.at - a.at);
  const { slice, pager } = usePaged(rows, 40);
  return (
    <>
      <PageHeader title="Auditoria" subtitle="Registo de todas as operações importantes. Não pode ser alterado." />
      <div className="mb-3"><SearchBox value={q} onChange={setQ} /></div>
      <Card pad={false}>{!rows.length ? <div className="p-5"><Empty>Sem registos.</Empty></div> : <div className="table-wrap"><table className="tbl">
        <thead><tr><th>Data e hora</th><th>Utilizador</th><th>Acção</th><th>Registo</th><th>Detalhe</th></tr></thead>
        <tbody>{slice.map((a) => <tr key={a.id}><td className="whitespace-nowrap">{fmtDateTime(new Date(a.at))}</td><td>{db.users.find((u) => u.id === a.userId)?.name || "—"}</td><td className="font-medium">{a.action}</td><td>{a.entity}</td><td className="text-stone-600">{a.detail}</td></tr>)}</tbody>
      </table></div>}{pager}</Card>
    </>
  );
}
