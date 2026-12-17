import clsx from "clsx";
import type { Tone } from "../lib/labels";

export function PageHeader({ title, subtitle, actions, back }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {back && <a href={back.href} className="mb-1 inline-block text-xs font-medium text-stone-500 hover:text-brand-700">← {back.label}</a>}
        <h1 className="font-serif text-2xl font-semibold text-brand-950 sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-stone-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 no-print">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className, pad = true }: { title?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={clsx("card", className)}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-3 border-b border-stone-100 px-5 py-3.5">
          <h2 className="font-serif text-lg font-semibold text-brand-950">{title}</h2>
          {actions && <div className="flex flex-wrap gap-2 no-print">{actions}</div>}
        </div>
      )}
      <div className={clsx(pad && "p-5")}>{children}</div>
    </section>
  );
}

const TONES: Record<Tone, string> = {
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  sky: "bg-sky-50 text-sky-800 ring-sky-200",
  emerald: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  violet: "bg-violet-50 text-violet-800 ring-violet-200",
  brand: "bg-brand-50 text-brand-800 ring-brand-200",
  slate: "bg-stone-100 text-stone-700 ring-stone-200",
  rose: "bg-rose-50 text-rose-800 ring-rose-200",
  gold: "bg-gold-100 text-gold-700 ring-gold-300",
};
export function Badge({ tone = "slate", children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className={clsx("inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset", TONES[tone])}>{children}</span>;
}
export function StatusBadge({ map, value }: { map: Record<string, { label: string; tone: Tone }>; value: string }) {
  const s = map[value] ?? { label: value, tone: "slate" as Tone };
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export function Stat({ label, value, hint, icon, tone = "brand", href }: { label: string; value: React.ReactNode; hint?: React.ReactNode; icon?: React.ReactNode; tone?: "brand" | "gold" | "emerald" | "rose" | "sky" | "stone"; href?: string }) {
  const toneCls = { brand: "bg-brand-50 text-brand-700", gold: "bg-gold-100 text-gold-700", emerald: "bg-emerald-50 text-emerald-700", rose: "bg-rose-50 text-rose-700", sky: "bg-sky-50 text-sky-700", stone: "bg-stone-100 text-stone-600" }[tone];
  const body = (
    <div className="card flex h-full items-start gap-3 p-4 transition hover:shadow-md">
      {icon && <div className={clsx("rounded-xl p-2.5", toneCls)}>{icon}</div>}
      <div className="min-w-0">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">{label}</div>
        <div className="mt-0.5 break-words text-lg font-semibold leading-tight tabular-nums text-stone-900 xl:text-xl">{value}</div>
        {hint && <div className="mt-0.5 text-xs text-stone-500">{hint}</div>}
      </div>
    </div>
  );
  return href ? <a href={href} className="block">{body}</a> : body;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50/50 px-4 py-10 text-center text-sm text-stone-500">{children}</div>;
}

export function Field({ label, children, hint, className }: { label: string; children: React.ReactNode; hint?: string; className?: string }) {
  return (
    <label className={clsx("block", className)}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-stone-400">{hint}</span>}
    </label>
  );
}

export function DL({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">{k}</dt>
          <dd className="mt-0.5 text-sm text-stone-800">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Alert({ tone = "amber", children }: { tone?: "amber" | "rose" | "emerald" | "sky"; children: React.ReactNode }) {
  const c = { amber: "border-amber-200 bg-amber-50 text-amber-900", rose: "border-rose-200 bg-rose-50 text-rose-900", emerald: "border-emerald-200 bg-emerald-50 text-emerald-900", sky: "border-sky-200 bg-sky-50 text-sky-900" }[tone];
  return <div className={clsx("rounded-xl border px-4 py-3 text-sm", c)}>{children}</div>;
}
