import { createPortal } from "react-dom";
import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import clsx from "clsx";
import { X } from "lucide-react";
import { parseNum } from "../lib/format";
import { getDB, getVersion, subscribe, transact, BusinessError, setActor, type Tx } from "../lib/db";
import { can as canFn } from "../lib/auth";
import type { PermissionCode } from "../lib/permissions";
import type { DB, User } from "../lib/types";

// ------------------------------------------------------------------ dados
export function useDB(): DB {
  useSyncExternalStore(subscribe, getVersion);
  return getDB();
}

// ------------------------------------------------------------------ rotas (#/caminho?x=1)
function parseHash() {
  const h = location.hash.replace(/^#/, "") || "/";
  const [path, qs] = h.split("?");
  return { path: path || "/", query: new URLSearchParams(qs || "") };
}
export function useRoute() {
  const [r, setR] = useState(parseHash);
  useEffect(() => {
    const f = () => { setR(parseHash()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  return r;
}
export const go = (path: string) => { location.hash = path; };

// ------------------------------------------------------------------ utilizador
export const UserCtx = createContext<{ user: User; logout: () => void } | null>(null);
export function useUser() { return useContext(UserCtx)!; }
export function useCan() {
  const db = useDB();
  const { user } = useUser();
  return (p: PermissionCode) => canFn(db, user, p);
}

// ------------------------------------------------------------------ avisos
type ToastT = { id: number; msg: string; tone?: "good" | "bad" };
const ToastCtx = createContext<(msg: string, tone?: "good" | "bad") => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<ToastT[]>([]);
  const push = (msg: string, tone?: "good" | "bad") => {
    const id = Date.now() + Math.random();
    setList((l) => [...l, { id, msg, tone }]);
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), tone === "bad" ? 7000 : 3500);
  };
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="no-print fixed bottom-4 left-1/2 z-[100] flex w-[92vw] max-w-md -translate-x-1/2 flex-col gap-2">
        {list.map((t) => (
          <div key={t.id} role="status" className={clsx("whitespace-pre-line rounded-xl px-4 py-3 text-sm shadow-lg", t.tone === "bad" ? "bg-rose-700 text-white" : t.tone === "good" ? "bg-emerald-700 text-white" : "bg-stone-800 text-white")}>{t.msg}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/** Executa uma operação; mostra o erro de regra de negócio sem perder o que foi escrito. */
export function useAction() {
  const toast = useToast();
  const { user } = useUser();
  return function run<T>(fn: (tx: Tx) => T, ok?: string): T | undefined {
    try {
      setActor(user.id);
      const r = transact(fn);
      if (ok) toast(ok, "good");
      return r;
    } catch (e) {
      toast(e instanceof BusinessError ? e.message : "Erro inesperado: " + (e as Error).message, "bad");
      if (!(e instanceof BusinessError)) console.error(e);
      return undefined;
    }
  };
}

// ------------------------------------------------------------------ janela modal
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [onClose]);
  return createPortal(

    <div onSubmit={(e) => e.stopPropagation()} className="no-print fixed inset-0 z-50 flex items-end justify-center bg-stone-900/40 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={clsx("max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white shadow-xl sm:rounded-2xl", wide ? "sm:max-w-3xl" : "sm:max-w-lg")}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-stone-100 bg-white px-5 py-3.5">
          <h2 className="font-serif text-lg font-semibold text-brand-950">{title}</h2>
          <button type="button" className="btn-ghost btn-sm" onClick={onClose} aria-label="Fechar"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  , document.body);
}

/** Botão que abre uma janela com formulário. `onSubmit` devolve true para fechar. */
export function ModalButton({ label, title, className = "btn-secondary", children, wide, icon }: {
  label: ReactNode; title: string; className?: string; wide?: boolean; icon?: ReactNode;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{icon}{label}</button>
      {open && <Modal title={title} onClose={() => setOpen(false)} wide={wide}>{children(() => setOpen(false))}</Modal>}
    </>
  );
}

/** Confirmação (com motivo obrigatório quando pedido). */
export function ConfirmButton({ label, title, message, onConfirm, className = "btn-secondary", requireReason, confirmLabel = "Confirmar", danger }: {
  label: ReactNode; title: string; message: ReactNode; onConfirm: (reason: string) => boolean | void; className?: string;
  requireReason?: string; confirmLabel?: string; danger?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>
      {open && (
        <Modal title={title} onClose={() => setOpen(false)}>
          <div className="space-y-4 text-sm text-stone-700">
            <div>{message}</div>
            {requireReason && <label className="block"><span className="label">{requireReason}</span><textarea className="input" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></label>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>Voltar</button>
              <button type="button" className={danger ? "btn-danger" : "btn-primary"} disabled={!!requireReason && !reason.trim()}
                onClick={() => { if (onConfirm(reason) !== false) { setOpen(false); setReason(""); } }}>{confirmLabel}</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

// ------------------------------------------------------------------ campos
type InputProps = React.InputHTMLAttributes<HTMLInputElement>;
export function Num({ value, onChange, step = "1", min = "0", ...rest }: Omit<InputProps, "value" | "onChange"> & { value: number; onChange: (n: number) => void }) {
  const [txt, setTxt] = useState(String(value ?? 0));
  const last = useRef(value);
  useEffect(() => { if (value !== last.current) { setTxt(String(value)); last.current = value; } }, [value]);
  void step; void min;
  const bad = txt.trim() !== "" && Number.isNaN(parseNum(txt));
  return <input {...rest} type="text" inputMode="decimal" autoComplete="off" className={clsx("input", bad && "border-rose-400", rest.className)} value={txt} title={bad ? "Escreva só números, ex.: 1500 ou 1.500,50" : rest.title}
    onFocus={(e) => { if (txt === "0") e.target.select(); rest.onFocus?.(e); }}
    onBlur={(e) => { const n = parseNum(txt); if (!Number.isNaN(n) && txt.trim() !== "") setTxt(String(n)); rest.onBlur?.(e); }}
    onChange={(e) => { setTxt(e.target.value); const n = parseNum(e.target.value); last.current = Number.isNaN(n) ? 0 : n; onChange(last.current); }} />;
}
export function Select({ value, onChange, options, placeholder, className, required }: { value: string; onChange: (v: string) => void; options: [string, string][]; placeholder?: string; className?: string; required?: boolean }) {
  return (
    <select className={clsx("input", className)} value={value} onChange={(e) => onChange(e.target.value)} required={required}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}
export const opts = (m: Record<string, string>): [string, string][] => Object.entries(m);

/** Estado de formulário simples. */
export function useForm<T extends object>(init: T) {
  const [v, setV] = useState<T>(init);
  const set = <K extends keyof T>(k: K) => (x: T[K]) => setV((o) => ({ ...o, [k]: x }));
  const bind = (k: keyof T) => ({ value: String(v[k] ?? ""), onChange: (e: { target: { value: string } }) => setV((o) => ({ ...o, [k]: e.target.value })) });
  return { v, setV, set, bind };
}

export function Tabs({ tabs, value, onChange }: { tabs: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="no-print mb-4 flex gap-1 overflow-x-auto rounded-xl bg-stone-100 p-1">
      {tabs.map(([k, l]) => (
        <button key={k} type="button" onClick={() => onChange(k)} className={clsx("whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium", value === k ? "bg-white text-brand-800 shadow-sm" : "text-stone-600 hover:text-stone-900")}>{l}</button>
      ))}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder = "Pesquisar…" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <input type="search" className="input max-w-xs" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />;
}

export const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function matches(q: string, ...fields: (string | undefined)[]) {
  if (!q.trim()) return true;
  const n = norm(q.trim());
  return fields.some((f) => f && norm(f).includes(n));
}

/** Paginação simples no cliente. */
export function usePaged<T>(rows: T[], size = 25) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const p = Math.min(page, pages);
  const slice = useMemo(() => rows.slice((p - 1) * size, p * size), [rows, p, size]);
  const pager = pages > 1 ? (
    <div className="no-print mt-4 flex items-center justify-between px-1 text-sm">
      <span className="text-stone-500">Página {p} de {pages} · {rows.length} registos</span>
      <div className="flex gap-2">
        <button type="button" className="btn-secondary btn-sm" disabled={p <= 1} onClick={() => setPage(p - 1)}>Anterior</button>
        <button type="button" className="btn-secondary btn-sm" disabled={p >= pages} onClick={() => setPage(p + 1)}>Seguinte</button>
      </div>
    </div>
  ) : null;
  return { slice, pager, setPage };
}

export function NoAccess() {
  return <div className="card p-8 text-center text-sm text-stone-600">O seu perfil não tem acesso a esta área. Fale com o Administrador.</div>;
}
