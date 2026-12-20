import { useEffect, useState, type ReactNode } from "react";
import { getDB, transact, setActor, uid } from "../lib/db";
import { can, clearSession, hashPassword, newSalt, passwordProblem, readSession, saveSession } from "../lib/auth";
import { setSyncToast, connectSync, flush, syncCfg } from "../lib/store";
import type { PermissionCode } from "../lib/permissions";
import type { User } from "../lib/types";
import { ToastProvider, UserCtx, useDB, useRoute, useToast, NoAccess, go } from "./kit";
import { Shell } from "./shell";
import { Alert } from "./ui";
import * as P from "./pages";

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-950 via-brand-900 to-brand-800 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-7 shadow-2xl">
        <div className="mb-6 flex items-center gap-3">
          <img src="./icons/icon-192.png" alt="" className="h-11 w-11 rounded-xl" />
          <div><div className="font-serif text-xl font-semibold text-brand-950">{getDB().settings.name || "Gestão de Eventos"}</div><div className="text-xs text-stone-500">Aluguer de materiais para eventos</div></div>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Primeiro uso neste aparelho: criar o Administrador ou receber os dados de outro aparelho. */
function Setup() {
  const toast = useToast();
  const [f, setF] = useState({ name: "", login: "", pw: "", pw2: "", company: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState("");
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (!f.name.trim() || !f.login.trim()) return setErr("Preencha o nome e o utilizador.");
    const p = passwordProblem(f.pw);
    if (p) return setErr(p);
    if (f.pw !== f.pw2) return setErr("As palavras-passe não coincidem.");
    setBusy(true);
    const salt = newSalt();
    const hash = await hashPassword(f.pw, salt);
    const newId = uid();
    saveSession(newId);
    transact((tx) => {
      const user = tx.insert("users", { id: newId, name: f.name.trim(), login: f.login.trim().toLowerCase(), phone: "", role: "ADMIN", active: true, salt, hash, mustChange: false, failed: 0, lockedUntil: 0 });
      if (f.company.trim()) { tx.db.settings.name = f.company.trim(); tx.db._meta.settings = Date.now(); }
      tx.audit("Administrador criado", user.login);
    });
    location.hash = "/";
  };
  const join = async () => {
    setErr(""); setBusy(true);
    try { await connectSync(token.trim(), ""); toast("Dados recebidos. Entre com o seu utilizador.", "good"); await flush(); location.reload(); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <Centered>
      <h1 className="font-serif text-lg font-semibold text-brand-950">Configuração inicial</h1>
      <p className="mb-4 mt-1 text-sm text-stone-600">Crie a conta do Administrador. A palavra-passe é escolhida por si e não fica escrita em lado nenhum.</p>
      <form className="space-y-3" onSubmit={create}>
        <label className="block"><span className="label">Nome da empresa</span><input className="input" value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} /></label>
        <label className="block"><span className="label">O seu nome</span><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label className="block"><span className="label">Utilizador (para entrar)</span><input className="input" required autoCapitalize="none" value={f.login} onChange={(e) => setF({ ...f, login: e.target.value })} placeholder="ex.: admin" /></label>
        <label className="block"><span className="label">Palavra-passe</span><input className="input" type="password" required value={f.pw} onChange={(e) => setF({ ...f, pw: e.target.value })} autoComplete="new-password" /></label>
        <label className="block"><span className="label">Repetir palavra-passe</span><input className="input" type="password" required value={f.pw2} onChange={(e) => setF({ ...f, pw2: e.target.value })} autoComplete="new-password" /></label>
        {err && <Alert tone="rose">{err}</Alert>}
        <button className="btn-primary w-full" disabled={busy}>Criar Administrador e começar</button>
      </form>
      <details className="mt-5 rounded-xl border border-stone-200 p-3 text-sm">
        <summary className="cursor-pointer font-medium text-brand-800">Já uso o sistema noutro aparelho</summary>
        <p className="mt-2 text-stone-600">Cole a chave GitHub usada no outro aparelho para receber os dados e os utilizadores.</p>
        <input className="input mt-2" type="password" placeholder="ghp_… ou github_pat_…" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" />
        <button type="button" className="btn-secondary mt-2 w-full" disabled={!token.trim() || busy} onClick={join}>Receber dados</button>
        <p className="mt-2 text-xs text-stone-500">Sem internet? No outro aparelho use “Sincronizar e cópias › Enviar para outro aparelho” e importe aqui depois de criar o Administrador.</p>
      </details>
    </Centered>
  );
}

function Login() {
  const db = useDB();
  const [login, setLogin] = useState("");
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setBusy(true);
    const u = db.users.find((x) => x.login === login.trim().toLowerCase());
    const fail = (m: string) => { setErr(m); setBusy(false); };
    if (!u || !u.active) return fail("Utilizador ou palavra-passe incorrectos.");
    if (u.lockedUntil > Date.now()) return fail(`Conta bloqueada por tentativas falhadas. Tente depois das ${new Date(u.lockedUntil).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" })}.`);
    const ok = (await hashPassword(pw, u.salt)) === u.hash;
    setActor(u.id);
    if (!ok) {
      const failed = u.failed + 1;
      transact((tx) => { tx.update("users", u.id, { failed: failed >= 5 ? 0 : failed, lockedUntil: failed >= 5 ? Date.now() + 15 * 60_000 : 0 }); tx.audit("Tentativa de entrada falhada", u.login); });
      return fail(failed >= 5 ? "Demasiadas tentativas. Conta bloqueada durante 15 minutos." : "Utilizador ou palavra-passe incorrectos.");
    }
    saveSession(u.id);
    location.hash = "/";
    transact((tx) => { tx.update("users", u.id, { failed: 0, lockedUntil: 0 }); tx.audit("Entrada no sistema", u.login); });
  };
  return (
    <Centered>
      <h1 className="font-serif text-lg font-semibold text-brand-950">Entrar</h1>
      <form className="mt-4 space-y-3" onSubmit={submit}>
        <label className="block"><span className="label">Utilizador</span><input className="input" autoCapitalize="none" autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} required /></label>
        <label className="block"><span className="label">Palavra-passe</span><input className="input" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></label>
        {err && <Alert tone="rose">{err}</Alert>}
        <button className="btn-primary w-full" disabled={busy}>Entrar</button>
      </form>
      <p className="mt-4 text-xs text-stone-500">Esqueceu-se da palavra-passe? Peça ao Administrador para a redefinir em Utilizadores.</p>
      <details className="mt-4 rounded-xl border border-stone-200 p-3 text-sm">
        <summary className="cursor-pointer font-medium text-brand-800">Sou o Administrador e esqueci a palavra-passe</summary>
        <RecoverAdmin />
      </details>
    </Centered>
  );
}

/** Recuperação do Administrador: com a chave GitHub da sincronização, ou, sem sincronização, pela posse deste aparelho. */
function RecoverAdmin() {
  const db = useDB(); const toast = useToast();
  const admins = db.users.filter((u) => u.role === "ADMIN" && u.active);
  const stored = syncCfg().token || "";
  const [f, setF] = useState({ userId: admins[0]?.id || "", key: "", confirm: "", pw: "", pw2: "" });
  const [err, setErr] = useState("");
  if (!admins.length) return <p className="mt-2 text-stone-600">Não há nenhum Administrador activo neste aparelho.</p>;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    const u = admins.find((x) => x.id === f.userId);
    if (!u) return setErr("Escolha o Administrador.");
    if (stored ? f.key.trim() !== stored : f.confirm.trim().toUpperCase() !== "RECUPERAR") return setErr(stored ? "A chave GitHub não é a que está ligada neste aparelho." : "Escreva RECUPERAR para confirmar.");
    const p = passwordProblem(f.pw); if (p) return setErr(p);
    if (f.pw !== f.pw2) return setErr("As palavras-passe não coincidem.");
    const salt = newSalt(); const hash = await hashPassword(f.pw, salt);
    setActor(u.id);
    transact((tx) => { tx.update("users", u.id, { salt, hash, mustChange: false, failed: 0, lockedUntil: 0 }); tx.audit("Palavra-passe do Administrador recuperada", u.login, stored ? "com a chave GitHub" : "neste aparelho, sem sincronização"); });
    saveSession(u.id); location.hash = "/";
    toast("Palavra-passe nova guardada. Bem-vindo de volta.", "good");
  };
  return (
    <form className="mt-3 space-y-3" onSubmit={submit}>
      <label className="block"><span className="label">Administrador</span>
        <select className="input" value={f.userId} onChange={(e) => setF({ ...f, userId: e.target.value })}>{admins.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.login})</option>)}</select></label>
      {stored
        ? <label className="block"><span className="label">Chave GitHub da sincronização</span><input className="input" type="password" autoComplete="off" placeholder="ghp_… ou github_pat_…" value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })} required /></label>
        : <><p className="text-xs text-stone-600">A sincronização não está ligada neste aparelho, por isso a recuperação é feita aqui mesmo e fica registada na Auditoria. Depois de entrar, ligue a sincronização para proteger melhor o acesso.</p>
          <label className="block"><span className="label">Escreva RECUPERAR para confirmar</span><input className="input" autoCapitalize="characters" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} required /></label></>}
      <label className="block"><span className="label">Nova palavra-passe</span><input className="input" type="password" autoComplete="new-password" value={f.pw} onChange={(e) => setF({ ...f, pw: e.target.value })} required /></label>
      <label className="block"><span className="label">Repetir nova palavra-passe</span><input className="input" type="password" autoComplete="new-password" value={f.pw2} onChange={(e) => setF({ ...f, pw2: e.target.value })} required /></label>
      {err && <Alert tone="rose">{err}</Alert>}
      <button className="btn-primary w-full">Guardar nova palavra-passe e entrar</button>
    </form>
  );
}

export function ChangePassword({ user, forced }: { user: User; forced?: boolean }) {
  const toast = useToast();
  const [f, setF] = useState({ cur: "", pw: "", pw2: "" });
  const [err, setErr] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr("");
    if ((await hashPassword(f.cur, user.salt)) !== user.hash) return setErr("A palavra-passe actual está errada.");
    const p = passwordProblem(f.pw); if (p) return setErr(p);
    if (f.pw !== f.pw2) return setErr("As palavras-passe não coincidem.");
    if (f.pw === f.cur) return setErr("Escolha uma palavra-passe diferente da actual.");
    const salt = newSalt(); const hash = await hashPassword(f.pw, salt);
    setActor(user.id);
    transact((tx) => { tx.update("users", user.id, { salt, hash, mustChange: false }); tx.audit("Palavra-passe alterada", user.login); });
    toast("Palavra-passe alterada.", "good");
    setF({ cur: "", pw: "", pw2: "" });
    void forced;
  };
  const form = (
    <form className="space-y-3" onSubmit={submit}>
      <label className="block"><span className="label">Palavra-passe actual</span><input className="input" type="password" value={f.cur} onChange={(e) => setF({ ...f, cur: e.target.value })} autoComplete="current-password" required /></label>
      <label className="block"><span className="label">Nova palavra-passe</span><input className="input" type="password" value={f.pw} onChange={(e) => setF({ ...f, pw: e.target.value })} autoComplete="new-password" required /></label>
      <label className="block"><span className="label">Repetir nova palavra-passe</span><input className="input" type="password" value={f.pw2} onChange={(e) => setF({ ...f, pw2: e.target.value })} autoComplete="new-password" required /></label>
      {err && <Alert tone="rose">{err}</Alert>}
      <button className="btn-primary w-full">Guardar nova palavra-passe</button>
    </form>
  );
  if (!forced) return form;
  return <Centered><h1 className="font-serif text-lg font-semibold text-brand-950">Defina a sua palavra-passe</h1><p className="mb-4 mt-1 text-sm text-stone-600">Por segurança, troque a palavra-passe temporária antes de continuar.</p>{form}</Centered>;
}

type Page = { perm?: PermissionCode; render: (params: string[]) => ReactNode };
const ROUTES: [RegExp, Page][] = [
  [/^\/$/, { render: () => <P.Dashboard /> }],
  [/^\/tarefas$/, { perm: "tasks.view", render: () => <P.Tasks /> }],
  [/^\/calendario$/, { perm: "reservations.view", render: () => <P.Calendar /> }],
  [/^\/contratos$/, { perm: "reservations.view", render: () => <P.Contracts /> }],
  [/^\/reservas$/, { perm: "reservations.view", render: () => <P.Reservations /> }],
  [/^\/reservas\/nova$/, { perm: "reservations.manage", render: () => <P.ReservationForm /> }],
  [/^\/reservas\/([^/]+)\/editar$/, { perm: "reservations.manage", render: ([id]) => <P.ReservationForm id={id} /> }],
  [/^\/reservas\/([^/]+)$/, { perm: "reservations.view", render: ([id]) => <P.ReservationDetail id={id} /> }],
  [/^\/logistica$/, { perm: "logistics.operate", render: () => <P.Logistics /> }],
  [/^\/clientes$/, { perm: "clients.view", render: () => <P.Clients /> }],
  [/^\/clientes\/([^/]+)$/, { perm: "clients.view", render: ([id]) => <P.ClientDetail id={id} /> }],
  [/^\/decoracao$/, { perm: "decoration.view", render: () => <P.Decoration /> }],
  [/^\/stock$/, { perm: "stock.view", render: () => <P.Stock /> }],
  [/^\/brinquedos$/, { perm: "stock.view", render: () => <P.Stock toys /> }],
  [/^\/tipos$/, { perm: "stock.view", render: () => <P.Types /> }],
  [/^\/stock\/novo$/, { perm: "stock.manage", render: () => <P.ProductForm /> }],
  [/^\/stock\/([^/]+)\/editar$/, { perm: "stock.manage", render: ([id]) => <P.ProductForm id={id} /> }],
  [/^\/stock\/([^/]+)$/, { perm: "stock.view", render: ([id]) => <P.ProductDetail id={id} /> }],
  [/^\/disponibilidade$/, { perm: "stock.view", render: () => <P.Availability /> }],
  [/^\/movimentos$/, { perm: "stock.view", render: () => <P.Movements /> }],
  [/^\/manutencao$/, { perm: "stock.view", render: () => <P.MaintenancePage /> }],
  [/^\/compras$/, { perm: "stock.manage", render: () => <P.Purchases /> }],
  [/^\/fornecedores$/, { perm: "stock.manage", render: () => <P.Suppliers /> }],
  [/^\/financas$/, { perm: "finance.view", render: () => <P.Finance /> }],
  [/^\/recebimentos$/, { perm: "finance.view", render: () => <P.Payments /> }],
  [/^\/despesas$/, { perm: "finance.view", render: () => <P.Expenses /> }],
  [/^\/dividas$/, { perm: "finance.view", render: () => <P.Debts /> }],
  [/^\/relatorios$/, { perm: "reports.view", render: () => <P.Reports /> }],
  [/^\/notificacoes$/, { render: () => <P.Notifications /> }],
  [/^\/utilizadores$/, { perm: "users.manage", render: () => <P.Users /> }],
  [/^\/configuracoes$/, { perm: "settings.manage", render: () => <P.SettingsPage /> }],
  [/^\/dados$/, { perm: "backup.manage", render: () => <P.DataPage /> }],
  [/^\/auditoria$/, { perm: "audit.view", render: () => <P.AuditPage /> }],
  [/^\/pesquisa$/, { render: () => <P.SearchPage /> }],
  [/^\/conta$/, { render: () => <P.Account /> }],
  [/^\/imprimir\/([^/]+)\/([^/]+)$/, { render: ([kind, id]) => <P.PrintDoc kind={kind} id={id} /> }],
];

function Router() {
  const db = useDB();
  const { path } = useRoute();
  const { user } = useCtxUser();
  for (const [re, page] of ROUTES) {
    const m = re.exec(path);
    if (!m) continue;
    if (path === "/" && !can(db, user, "dashboard.view")) { go("/tarefas"); return null; }
    if (page.perm && !can(db, user, page.perm)) return <NoAccess />;
    return <>{page.render(m.slice(1))}</>;
  }
  return <div className="card p-8 text-center text-sm text-stone-600">Página não encontrada. <a className="link" href="#/">Voltar ao início</a></div>;
}
let ctxUser: User;
const useCtxUser = () => ({ user: ctxUser });

function Gate() {
  const db = useDB();
  const toast = useToast();
  useEffect(() => setSyncToast(toast), [toast]);
  const sid = readSession();
  const user = db.users.find((u) => u.id === sid && u.active);
  if (!db.users.length) return <Setup />;
  if (!user) return <Login />;
  setActor(user.id);
  if (user.mustChange) return <ChangePassword user={user} forced />;
  ctxUser = user;
  const logout = () => { setActor(user.id); clearSession(); location.hash = "/"; transact((tx) => tx.audit("Saída do sistema", user.login)); };
  return (
    <UserCtx.Provider value={{ user, logout }}>
      <Shell><Router /></Shell>
    </UserCtx.Provider>
  );
}

export function App() {
  return <ToastProvider><Gate /></ToastProvider>;
}
