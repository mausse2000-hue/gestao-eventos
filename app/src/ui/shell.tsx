import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import clsx from "clsx";
import {
  LayoutDashboard, ClipboardList, CalendarDays, BookMarked, FileSignature, Truck, Users, Flower2, Package, Tags, Baby, SearchCheck, ArrowLeftRight,
  Wrench, ShoppingCart, Building2, Wallet, Banknote, Receipt, HandCoins, FileBarChart, UserCog, Settings, History,
  DatabaseBackup, Bell, LogOut, Menu, X, Cloud, CloudOff, Search, KeyRound, Download,
} from "lucide-react";
import { can } from "../lib/auth";
import { alerts } from "../lib/reports";
import { onSyncChange, syncCfg, syncOn, syncState, storageError } from "../lib/store";
import type { PermissionCode } from "../lib/permissions";
import { useDB, useRoute, useUser, go } from "./kit";

type Item = { href: string; label: string; icon: typeof LayoutDashboard; perm: PermissionCode };
const NAV: [string | undefined, Item[]][] = [
  [undefined, [
    { href: "/", label: "Painel", icon: LayoutDashboard, perm: "dashboard.view" },
    { href: "/tarefas", label: "As minhas tarefas", icon: ClipboardList, perm: "tasks.view" },
    { href: "/calendario", label: "Calendário", icon: CalendarDays, perm: "reservations.view" },
  ]],
  ["Operação", [
    { href: "/reservas", label: "Reservas e eventos", icon: BookMarked, perm: "reservations.view" },
    { href: "/contratos", label: "Contratos", icon: FileSignature, perm: "reservations.view" },
    { href: "/logistica", label: "Entregas e devoluções", icon: Truck, perm: "logistics.operate" },
    { href: "/clientes", label: "Clientes", icon: Users, perm: "clients.view" },
    { href: "/decoracao", label: "Ornamentação", icon: Flower2, perm: "decoration.view" },
  ]],
  ["Armazém", [
    { href: "/stock", label: "Materiais e stock", icon: Package, perm: "stock.view" },
    { href: "/tipos", label: "Tipos de material", icon: Tags, perm: "stock.view" },
    { href: "/brinquedos", label: "Brinquedos infantis", icon: Baby, perm: "stock.view" },
    { href: "/disponibilidade", label: "Disponibilidade", icon: SearchCheck, perm: "stock.view" },
    { href: "/movimentos", label: "Movimentações", icon: ArrowLeftRight, perm: "stock.view" },
    { href: "/manutencao", label: "Manutenção", icon: Wrench, perm: "stock.view" },
    { href: "/compras", label: "Aquisições", icon: ShoppingCart, perm: "stock.manage" },
    { href: "/fornecedores", label: "Fornecedores", icon: Building2, perm: "stock.manage" },
  ]],
  ["Finanças", [
    { href: "/financas", label: "Resumo financeiro", icon: Wallet, perm: "finance.view" },
    { href: "/recebimentos", label: "Recebimentos", icon: Banknote, perm: "finance.view" },
    { href: "/despesas", label: "Despesas", icon: Receipt, perm: "finance.view" },
    { href: "/dividas", label: "Dívidas de clientes", icon: HandCoins, perm: "finance.view" },
  ]],
  ["Gestão", [
    { href: "/relatorios", label: "Relatórios", icon: FileBarChart, perm: "reports.view" },
    { href: "/utilizadores", label: "Utilizadores", icon: UserCog, perm: "users.manage" },
    { href: "/configuracoes", label: "Configurações", icon: Settings, perm: "settings.manage" },
    { href: "/dados", label: "Sincronizar e cópias", icon: DatabaseBackup, perm: "backup.manage" },
    { href: "/auditoria", label: "Auditoria", icon: History, perm: "audit.view" },
  ]],
];

function useSync() {
  return useSyncExternalStore(onSyncChange, () => `${syncState.busy}|${syncState.status}|${syncState.msg}|${navigator.onLine}|${syncOn()}|${storageError()}`);
}

export function SyncChip() {
  useSync();
  if (!syncOn()) return null;
  const off = !navigator.onLine;
  const [cls, text] = off ? ["bg-stone-100 text-stone-600", "Sem internet · guardado no aparelho"]
    : syncState.busy ? ["bg-sky-50 text-sky-700", "A sincronizar…"]
    : syncState.status === "err" ? ["bg-rose-50 text-rose-700", "Erro: " + syncState.msg]
    : syncState.status === "pend" ? ["bg-amber-50 text-amber-800", "Alterações por enviar"]
    : ["bg-emerald-50 text-emerald-700", syncCfg().last ? "Sincronizado " + new Date(syncCfg().last!).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" }) : "Sincronização ligada"];
  return (
    <a href="#/dados" title={text} className={clsx("hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium sm:inline-flex", cls)}>
      {off ? <CloudOff className="h-3.5 w-3.5" /> : <Cloud className="h-3.5 w-3.5" />}<span className="max-w-[180px] truncate">{text}</span>
    </a>
  );
}

type BIP = Event & { prompt: () => Promise<void> };
function InstallBanner() {
  const [evt, setEvt] = useState<BIP | null>(null);
  const [hidden, setHidden] = useState(() => !!localStorage.getItem("eventos.instalar.fechado"));
  const [ios] = useState(() => /iphone|ipad|ipod/i.test(navigator.userAgent) && !(navigator as unknown as { standalone?: boolean }).standalone);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setEvt(e as BIP); };
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);
  if (hidden || window.matchMedia("(display-mode: standalone)").matches || (!evt && !ios)) return null;
  return (
    <div className="no-print mb-4 flex items-start gap-3 rounded-xl border border-gold-300 bg-white p-3 text-sm shadow-sm">
      <Download className="mt-0.5 h-5 w-5 shrink-0 text-brand-700" />
      <div className="flex-1">
        <p className="font-medium text-brand-950">Instale o sistema neste aparelho</p>
        <p className="text-stone-600">Abre como uma aplicação e funciona sem internet.</p>
        {help && <p className="mt-1 text-xs text-stone-600">No iPhone/iPad: toque em <b>Partilhar</b> e depois em <b>Adicionar ao ecrã principal</b>.</p>}
        <button type="button" className="btn-primary btn-sm mt-2" onClick={async () => { if (evt) { await evt.prompt(); setEvt(null); } else setHelp(true); }}>Instalar</button>
      </div>
      <button type="button" aria-label="Fechar" className="text-stone-400" onClick={() => { localStorage.setItem("eventos.instalar.fechado", "1"); setHidden(true); }}><X className="h-4 w-4" /></button>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const db = useDB();
  const { user, logout } = useUser();
  const { path } = useRoute();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  useEffect(() => setOpen(false), [path]);
  useSync();
  const seen: string[] = JSON.parse(localStorage.getItem("eventos.lidas." + user.id) || "[]");
  const unread = alerts(db).filter((a) => can(db, user, a.perm) && !seen.includes(a.key)).length;
  const groups = NAV.map(([t, items]) => [t, items.filter((i) => can(db, user, i.perm))] as const).filter(([, i]) => i.length);
  const active = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  const company = db.settings.name || "Gestão de Eventos";
  const nav = (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {groups.map(([t, items]) => (
        <div key={t || "main"}>
          {t && <div className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-brand-200/60">{t}</div>}
          {items.map((i) => (
            <a key={i.href} href={"#" + i.href} className={clsx("flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition", active(i.href) ? "bg-white/10 font-medium text-white" : "text-brand-100/80 hover:bg-white/5 hover:text-white")}>
              <i.icon className="h-4 w-4 shrink-0" />{i.label}
            </a>
          ))}
        </div>
      ))}
    </nav>
  );
  const brand = (
    <div className="flex items-center gap-3 px-5 py-5">
      {db.settings.logo ? <img src={db.settings.logo} alt="" className="h-9 w-9 rounded-lg bg-white object-contain" /> :
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gold-400 font-serif text-lg font-bold text-brand-950">{company.charAt(0)}</div>}
      <div className="min-w-0"><div className="truncate font-serif text-base font-semibold text-white">{company}</div><div className="text-[11px] text-brand-200/70">Aluguer para eventos</div></div>
    </div>
  );
  return (
    <div className="flex min-h-screen">
      <aside className="no-print sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-brand-950 lg:flex">{brand}{nav}</aside>
      {open && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col bg-brand-950">{brand}{nav}</aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex items-center gap-2 border-b border-stone-200 bg-white/90 px-3 py-2.5 backdrop-blur sm:px-6">
          <button type="button" className="btn-ghost btn-sm lg:hidden" aria-label="Abrir menu" onClick={() => setOpen(true)}><Menu className="h-5 w-5" /></button>
          <form className="relative min-w-0 flex-1 sm:max-w-md" onSubmit={(e) => { e.preventDefault(); if (q.trim()) go("/pesquisa?q=" + encodeURIComponent(q.trim())); }}>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar material, cliente, reserva…" className="input pl-9" />
          </form>
          <div className="ml-auto flex items-center gap-1.5">
            <SyncChip />
            <a href="#/notificacoes" className="btn-ghost btn-sm relative" aria-label="Notificações">
              <Bell className="h-5 w-5" />
              {unread > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-rose-600 px-1.5 text-[10px] font-bold text-white">{unread > 99 ? "99+" : unread}</span>}
            </a>
            <div className="hidden text-right text-xs leading-tight md:block"><div className="font-medium text-stone-800">{user.name}</div><div className="text-stone-500">{ROLE_NAME[user.role]}</div></div>
            <a href="#/conta" className="btn-ghost btn-sm" aria-label="A minha conta" title="Mudar palavra-passe"><KeyRound className="h-4 w-4" /></a>
            <button type="button" className="btn-ghost btn-sm" onClick={logout} aria-label="Sair" title="Sair"><LogOut className="h-4 w-4" /></button>
          </div>
        </header>
        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {storageError() && <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{storageError()}</div>}
          <InstallBanner />
          {children}
        </main>
      </div>
    </div>
  );
}

export const ROLE_NAME: Record<string, string> = { ADMIN: "Administrador", GESTOR: "Gestor", ARMAZEM: "Responsável do armazém", FINANCEIRO: "Financeiro", FUNCIONARIO: "Funcionário" };
