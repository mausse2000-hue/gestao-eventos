import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import clsx from "clsx";
import { Home as HomeI, BookMarked, Package, Users, Wallet, Menu, Cloud, CloudOff, Download } from "lucide-react";
import { change, getDB, hashPin, saveUser, setActor, useDB, userFields, UserError, type User } from "./data";
import { connectSync, flush, onSync, setSyncToast, sync, syncOn, saveError } from "./store";
import { Field, go, ToastProvider, useRoute, UserCtx, useToast, Empty } from "./kit";
import { BookingForm, Bookings, BookingView } from "./bookings";
import { Services, Stock } from "./stock";
import { Clients, ClientView, Company, DataPage, Home, Log, Money, More, MyPin, Reports, UsersPage } from "./pages";
import { PrintView } from "./print";

const SESSION = "eventos-simples.sessao";
const TRIES = "eventos-simples.tentativas";

// ------------------------------------------------------------------ primeiro uso
function Setup() {
  const toast = useToast();
  const [f, setF] = useState({ company: "", name: "", pin: "", pin2: "" });
  const [token, setToken] = useState(""); const [busy, setBusy] = useState(false);
  const create = async () => {
    try {
      if (!f.name.trim()) throw new UserError("Escreva o seu nome.");
      if (f.pin !== f.pin2) throw new UserError("Os dois PINs não são iguais.");
      const h = await userFields(f.pin);
      const u = change((d) => { d.settings = { ...d.settings, name: f.company.trim(), _u: Date.now() }; return saveUser(d, { name: f.name, role: "DONO", ...h }); });
      localStorage.setItem(SESSION, JSON.stringify({ id: u.id, until: Date.now() + 12 * 3600e3 }));
      await flush(); location.hash = "#/"; location.reload();
    } catch (e) { toast((e as Error).message, true); }
  };
  const join = async () => {
    setBusy(true);
    try { const found = await connectSync(token); if (!found || !getDB().users.length) throw new Error("Não encontrei dados com essa chave. Use a mesma chave do outro aparelho."); await flush(); location.reload(); }
    catch (e) { toast((e as Error).message, true); } finally { setBusy(false); }
  };
  return (
    <Center>
      <h1 className="mb-1 font-serif text-2xl font-semibold text-brand-950">Bem-vindo</h1>
      <p className="mb-4 text-sm text-stone-600">Crie a sua entrada. Vai entrar com o seu nome e um PIN.</p>
      <div className="space-y-3">
        <Field label="Nome da empresa"><input className="input" value={f.company} onChange={(e) => setF({ ...f, company: e.target.value })} /></Field>
        <Field label="O seu nome"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="PIN (4 a 8 números)"><input className="input" type="password" inputMode="numeric" autoComplete="new-password" value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, "") })} /></Field>
          <Field label="Repetir PIN"><input className="input" type="password" inputMode="numeric" autoComplete="new-password" value={f.pin2} onChange={(e) => setF({ ...f, pin2: e.target.value.replace(/\D/g, "") })} /></Field>
        </div>
        <button type="button" className="btn-primary w-full py-3" onClick={create}>Começar</button>
      </div>
      <details className="mt-5 rounded-xl border border-stone-200 p-3 text-sm">
        <summary className="cursor-pointer font-medium text-brand-800">Já uso o sistema noutro aparelho</summary>
        <p className="my-2 text-stone-600">Cole a chave do GitHub que usou no outro aparelho (em Mais › Sincronizar).</p>
        <input className="input font-mono" value={token} onChange={(e) => setToken(e.target.value)} placeholder="ghp_…" autoComplete="off" />
        <button type="button" className="btn-secondary mt-2 w-full" disabled={busy || !token.trim()} onClick={join}>{busy ? "A buscar dados…" : "Buscar os meus dados"}</button>
      </details>
    </Center>
  );
}
function Center({ children }: { children: ReactNode }) {
  return <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-950 to-brand-800 p-4"><div className="card w-full max-w-md p-6">
    <div className="mb-5 flex items-center gap-3"><img src="./icons/icon.svg" alt="" className="h-10 w-10" /><div><div className="font-serif text-lg font-semibold text-brand-950">Gestão de Eventos</div><div className="text-xs text-stone-500">Aluguer de material para eventos</div></div></div>
    {children}</div></div>;
}

// ------------------------------------------------------------------ entrar
function Login({ onIn }: { onIn: (u: User) => void }) {
  const d = useDB(); const toast = useToast();
  const users = d.users.filter((u) => u.active);
  const [id, setId] = useState(users.length === 1 ? users[0].id : localStorage.getItem("eventos-simples.ultimo") || "");
  const [pin, setPin] = useState("");
  const go_ = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = JSON.parse(localStorage.getItem(TRIES) || '{"n":0,"until":0}');
    if (t.until > Date.now()) { toast(`Muitas tentativas. Espere ${Math.ceil((t.until - Date.now()) / 60000)} minuto(s).`, true); return; }
    const u = users.find((x) => x.id === id);
    if (!u) { toast("Escolha o seu nome.", true); return; }
    if ((await hashPin(pin, u.salt)) !== u.hash) {
      t.n++; if (t.n >= 5) { t.n = 0; t.until = Date.now() + 5 * 60e3; }
      localStorage.setItem(TRIES, JSON.stringify(t)); setPin(""); toast(t.until > Date.now() ? "PIN errado 5 vezes. Espere 5 minutos." : "PIN errado.", true); return;
    }
    localStorage.removeItem(TRIES); localStorage.setItem("eventos-simples.ultimo", u.id);
    localStorage.setItem(SESSION, JSON.stringify({ id: u.id, until: Date.now() + 12 * 3600e3 }));
    onIn(u);
  };
  return (
    <Center>
      <form className="space-y-3" onSubmit={go_}>
        <Field label="Quem é?"><select className="input" value={id} onChange={(e) => setId(e.target.value)}><option value="">— escolher —</option>{users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
        <Field label="PIN"><input className="input text-center text-2xl tracking-[0.5em]" type="password" inputMode="numeric" autoComplete="current-password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} autoFocus /></Field>
        <button className="btn-primary w-full py-3">Entrar</button>
        <p className="text-center text-xs text-stone-500">Esqueceu o PIN? Peça ao Dono para lhe dar um novo em Mais › Utilizadores.</p>
      </form>
    </Center>
  );
}

// ------------------------------------------------------------------ moldura
const NAV = [
  { h: "/", l: "Início", I: HomeI, owner: false },
  { h: "/reservas", l: "Reservas", I: BookMarked, owner: false },
  { h: "/material", l: "Material", I: Package, owner: false },
  { h: "/clientes", l: "Clientes", I: Users, owner: false },
  { h: "/dinheiro", l: "Dinheiro", I: Wallet, owner: true },
  { h: "/mais", l: "Mais", I: Menu, owner: false },
];
function SyncChip() {
  useSyncExternalStore(onSync, () => `${sync.busy}${sync.status}${navigator.onLine}${syncOn()}${saveError}`);
  if (saveError) return <span className="chip bg-rose-100 text-rose-700">Erro ao guardar</span>;
  if (!syncOn()) return null;
  if (!navigator.onLine) return <span className="chip bg-stone-100 text-stone-600"><CloudOff className="h-3 w-3" />Sem internet</span>;
  return <a href="#/dados" className={clsx("chip", sync.status === "err" ? "bg-rose-100 text-rose-700" : "bg-emerald-50 text-emerald-700")}><Cloud className="h-3 w-3" />{sync.busy ? "A sincronizar…" : sync.status === "err" ? "Erro na sincronização" : sync.status === "pend" ? "Por enviar" : "Sincronizado"}</a>;
}
type BIP = Event & { prompt: () => void };
function Install() {
  const [ev, setEv] = useState<BIP | null>(null);
  useEffect(() => { const f = (e: Event) => { e.preventDefault(); setEv(e as BIP); }; window.addEventListener("beforeinstallprompt", f); return () => window.removeEventListener("beforeinstallprompt", f); }, []);
  if (!ev) return null;
  return <button type="button" className="btn-gold btn-sm" onClick={() => { ev.prompt(); setEv(null); }}><Download className="h-3.5 w-3.5" />Instalar</button>;
}

function Shell({ user, children }: { user: User; children: ReactNode }) {
  const path = useRoute(); const d = useDB();
  const nav = NAV.filter((n) => !n.owner || user.role === "DONO");
  const active = (h: string) => (h === "/" ? path === "/" : path.startsWith(h) || (h === "/mais" && ["/servicos", "/relatorios", "/utilizadores", "/empresa", "/dados", "/historico", "/pin"].some((x) => path.startsWith(x))));
  return (
    <div className="min-h-screen lg:pl-56">
      <aside className="no-print fixed inset-y-0 left-0 hidden w-56 flex-col bg-brand-950 p-3 text-brand-100 lg:flex">
        <div className="mb-6 flex items-center gap-2 px-2 pt-2"><img src="./icons/icon.svg" alt="" className="h-8 w-8" /><div className="min-w-0"><div className="truncate font-serif font-semibold text-white">{d.settings.name || "Gestão de Eventos"}</div><div className="text-xs text-brand-300">{user.name}</div></div></div>
        {nav.map(({ h, l, I }) => <a key={h} href={"#" + h} className={clsx("mb-1 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm", active(h) ? "bg-white/10 font-medium text-white" : "hover:bg-white/5")}><I className="h-5 w-5" />{l}</a>)}
      </aside>
      <header className="no-print sticky top-0 z-30 flex items-center gap-2 border-b border-stone-200 bg-white/90 px-4 py-2 backdrop-blur lg:px-8">
        <span className="truncate font-serif font-semibold text-brand-950 lg:hidden">{d.settings.name || "Eventos"}</span>
        <span className="ml-auto" /><Install /><SyncChip /><span className="hidden text-sm text-stone-500 sm:inline">{user.name}</span>
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-28 pt-5 lg:px-8 lg:pb-10">{children}</main>
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 grid border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden" style={{ gridTemplateColumns: `repeat(${nav.length}, 1fr)` }}>
        {nav.map(({ h, l, I }) => <a key={h} href={"#" + h} className={clsx("flex flex-col items-center gap-0.5 py-2 text-[11px]", active(h) ? "text-brand-700" : "text-stone-500")}><I className="h-5 w-5" />{l}</a>)}
      </nav>
    </div>
  );
}

function Router({ owner }: { owner: boolean }) {
  const p = useRoute();
  const m = (re: RegExp) => p.match(re);
  let r: RegExpMatchArray | null;
  const only = (x: ReactNode) => (owner ? x : <Empty>Só o Dono pode ver esta página.</Empty>);
  if (p === "/") return <Home />;
  if (p === "/reservas") return <Bookings />;
  if (p === "/reservas/nova") return <BookingForm />;
  if ((r = m(/^\/reservas\/([^/]+)\/editar$/))) return <BookingForm id={r[1]} />;
  if ((r = m(/^\/reservas\/([^/]+)$/))) return <BookingView id={r[1]} />;
  if ((r = m(/^\/imprimir\/(\w+)\/([^/]+)$/))) return <PrintView kind={r[1]} id={r[2]} />;
  if (p === "/material") return <Stock />;
  if (p === "/servicos") return <Services />;
  if (p === "/clientes") return <Clients />;
  if ((r = m(/^\/clientes\/([^/]+)$/))) return <ClientView id={r[1]} />;
  if (p === "/mais") return <More />;
  if (p === "/dados") return <DataPage />;
  if (p === "/pin") return <MyPin />;
  if (p === "/dinheiro") return only(<Money />);
  if (p === "/relatorios") return only(<Reports />);
  if (p === "/utilizadores") return only(<UsersPage />);
  if (p === "/empresa") return only(<Company />);
  if (p === "/historico") return only(<Log />);
  return <Empty>Página não encontrada. <a className="link" href="#/">Voltar ao início</a></Empty>;
}

function Gate() {
  const d = useDB(); const toast = useToast();
  useEffect(() => setSyncToast(toast), [toast]);
  const [sid, setSid] = useState<string>(() => { try { const s = JSON.parse(localStorage.getItem(SESSION) || "null"); return s && s.until > Date.now() ? s.id : ""; } catch { return ""; } });
  if (!d.users.length) return <Setup />;
  const user = d.users.find((u) => u.id === sid && u.active);
  if (!user) return <Login onIn={(u) => setSid(u.id)} />;
  setActor(user.name);
  const logout = () => { localStorage.removeItem(SESSION); setSid(""); go("/"); };
  return <UserCtx.Provider value={{ user, logout }}><Shell user={user}><Router owner={user.role === "DONO"} /></Shell></UserCtx.Provider>;
}

export function App() {
  return <ToastProvider><Gate /></ToastProvider>;
}
