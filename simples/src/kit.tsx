import { createPortal } from "react-dom";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import clsx from "clsx";
import { X } from "lucide-react";
import { change, parseNum, UserError, type DB, type Status, STATUS, type User } from "./data";

// ------------------------------------------------------------------ rotas (#/caminho)
const parse = () => (location.hash.replace(/^#/, "") || "/").split("?")[0] || "/";
export function useRoute() {
  const [r, setR] = useState(parse);
  useEffect(() => {
    const f = () => { setR(parse()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  return r;
}
export const go = (p: string) => { location.hash = p; };

// ------------------------------------------------------------------ utilizador
export const UserCtx = createContext<{ user: User; logout: () => void }>(null!);
export const useUser = () => useContext(UserCtx);
export const useOwner = () => useUser().user.role === "DONO";

// ------------------------------------------------------------------ avisos
const ToastCtx = createContext<(m: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [list, setList] = useState<{ id: number; m: string; bad?: boolean }[]>([]);
  const push = (m: string, bad?: boolean) => {
    const id = Math.random();
    setList((l) => [...l.slice(-1), { id, m, bad }]);
    setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), bad ? 7000 : 3000);
  };
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="no-print fixed bottom-20 left-1/2 z-[100] flex w-[92vw] max-w-md -translate-x-1/2 flex-col gap-2 lg:bottom-6">
        {list.map((t) => <div key={t.id} role="status" className={clsx("rounded-xl px-4 py-3 text-sm text-white shadow-lg", t.bad ? "bg-rose-700" : "bg-stone-800")}>{t.m}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}

/** Executa uma alteração; mostra o erro de forma clara se não for possível. */
export function useRun() {
  const toast = useToast();
  return <T,>(fn: (d: DB) => T, ok?: string, log?: string): T | undefined => {
    try {
      const r = change(fn, log ?? ok ?? "");
      if (ok) toast(ok);
      return r;
    } catch (e) {
      toast(e instanceof UserError ? e.message : "Erro inesperado: " + (e as Error).message, true);
      return undefined;
    }
  };
}

// ------------------------------------------------------------------ peças
export function Page({ title, back, actions, children }: { title: string; back?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {back && <a href={"#" + back} className="btn-ghost -ml-2 px-2" aria-label="Voltar">←</a>}
        <h1 className="mr-auto font-serif text-2xl font-semibold text-brand-950">{title}</h1>
        {actions}
      </div>
      {children}
    </div>
  );
}
export function Card({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx("card p-4", className)}>
      {(title || actions) && <div className="mb-3 flex flex-wrap items-center gap-2"><h2 className="mr-auto font-semibold text-stone-800">{title}</h2>{actions}</div>}
      {children}
    </section>
  );
}
export function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return <label className={clsx("block", className)}><span className="label">{label}</span>{children}{hint && <span className="mt-1 block text-xs text-stone-500">{hint}</span>}</label>;
}
export function Num({ value, onChange, step = "1", min = "0", className, ...rest }: { value: number; onChange: (v: number) => void; step?: string; min?: string; className?: string; "aria-label"?: string }) {
  const [txt, setTxt] = useState(String(value ?? 0));
  useEffect(() => { if (parseNum(txt) !== value) setTxt(String(value ?? 0)); }, [value]); // eslint-disable-line
  void step; void min;
  const bad = txt.trim() !== "" && Number.isNaN(parseNum(txt));
  return <input {...rest} type="text" inputMode="decimal" autoComplete="off" className={clsx("input", bad && "border-rose-400", className)} value={txt}
    onFocus={(e) => e.target.select()}
    onChange={(e) => { setTxt(e.target.value); const n = parseNum(e.target.value); onChange(Number.isNaN(n) ? 0 : n); }} />;
}
export function Badge({ s }: { s: Status }) {
  return <span className={clsx("chip", STATUS[s].cls)}>{STATUS[s].label}</span>;
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-stone-300 p-5 text-center text-sm text-stone-500">{children}</p>;
}
export function Stat({ label, value, tone = "stone", href }: { label: string; value: ReactNode; tone?: "stone" | "rose" | "emerald" | "sky" | "amber"; href?: string }) {
  const cls = { stone: "text-stone-800", rose: "text-rose-700", emerald: "text-emerald-700", sky: "text-sky-700", amber: "text-amber-700" }[tone];
  const inner = <><div className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</div><div className={clsx("mt-1 text-xl font-semibold tabular-nums", cls)}>{value}</div></>;
  return href ? <a href={href} className="card block p-4 hover:border-brand-300">{inner}</a> : <div className="card p-4">{inner}</div>;
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", f);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", f); document.body.style.overflow = ""; };
  }, [onClose]);
  return createPortal(

    <div onSubmit={(e) => e.stopPropagation()} className="no-print fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label={title} className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:max-w-lg sm:rounded-2xl">
        <div className="mb-4 flex items-center gap-2"><h2 className="mr-auto text-lg font-semibold">{title}</h2><button type="button" className="btn-ghost px-2" onClick={onClose} aria-label="Fechar"><X className="h-5 w-5" /></button></div>
        {children}
      </div>
    </div>
  , document.body);
}
/** Botão que abre uma janela; o conteúdo recebe close(). */
export function Pop({ label, title, className = "btn-secondary", icon, children }: { label: ReactNode; title: string; className?: string; icon?: ReactNode; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={className} onClick={() => setOpen(true)}>{icon}{label}</button>
    {open && <Modal title={title} onClose={() => setOpen(false)}>{children(() => setOpen(false))}</Modal>}
  </>;
}
export function Confirm({ label, title, message, onYes, className = "btn-secondary", yes = "Sim, continuar" }: { label: ReactNode; title: string; message: ReactNode; onYes: () => boolean | void; className?: string; yes?: string }) {
  return <Pop label={label} title={title} className={className}>{(close) => <div className="space-y-4">
    <div className="text-sm text-stone-700">{message}</div>
    <div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={close}>Não</button><button type="button" className="btn-primary" onClick={() => { if (onYes() !== false) close(); }}>{yes}</button></div>
  </div>}</Pop>;
}

export const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const matches = (q: string, ...f: (string | undefined)[]) => !q.trim() || f.some((x) => x && norm(x).includes(norm(q.trim())));

export function download(name: string, content: string, type = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
/** CSV que o Excel abre bem (separador ;, acentos correctos). */
export function csv(name: string, header: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => { const s = typeof v === "number" ? String(v).replace(".", ",") : v; return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  download(name, "\ufeff" + [header, ...rows].map((r) => r.map(esc).join(";")).join("\r\n"), "text/csv;charset=utf-8");
}
