// Formatação para Moçambique: Metical (MT) e datas DD/MM/AAAA
export const TZ = "Africa/Maputo";

export function toNum(v: unknown): number {
  if (v === null || v === undefined || v === "") return 0;
  const n = typeof v === "number" ? v : Number(String(v));
  return Number.isFinite(n) ? n : 0;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

const mtFmt = new Intl.NumberFormat("pt-PT", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: "always" } as unknown as Intl.NumberFormatOptions);
export function mt(v: unknown): string {
  return `${mtFmt.format(toNum(v)).replace(/\u202f|\u00a0/g, " ")} MT`;
}
export function num(v: unknown): string {
  return new Intl.NumberFormat("pt-PT", { useGrouping: "always" } as unknown as Intl.NumberFormatOptions).format(toNum(v)).replace(/\u202f|\u00a0/g, " ");
}

/** Datas "só dia" (guardadas como meia-noite UTC) */
export function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const x = typeof d === "string" ? new Date(d) : d;
  const dd = String(x.getUTCDate()).padStart(2, "0");
  const mm = String(x.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${x.getUTCFullYear()}`;
}

/** Carimbos temporais (data e hora locais de Maputo) */
export function fmtDateTime(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const x = typeof d === "string" ? new Date(d) : d;
  return new Intl.DateTimeFormat("pt-PT", {
    timeZone: TZ, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(x);
}

/** Data de hoje em Maputo, como meia-noite UTC (compatível com colunas @db.Date) */
export function today(): Date {
  return parseDateInput(todayISO())!;
}
export function todayISO(): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return p; // YYYY-MM-DD
}

/** "YYYY-MM-DD" ou "DD/MM/YYYY" → Date (UTC meia-noite) */
export function parseDateInput(s: string | null | undefined): Date | null {
  if (!s) return null;
  const t = s.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  if (m) return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  return null;
}

export function isoDate(d: Date | null | undefined): string {
  if (!d) return "";
  return d.toISOString().slice(0, 10);
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * 86400000);
}

export function diffDays(a: Date, b: Date): number {
  return Math.round((a.getTime() - b.getTime()) / 86400000);
}

export function monthRange(year: number, month0: number): { from: Date; to: Date } {
  return { from: new Date(Date.UTC(year, month0, 1)), to: new Date(Date.UTC(year, month0 + 1, 0)) };
}

export const MONTHS_PT = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
export const MONTHS_FULL_PT = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

/** Lê números escritos à moçambicana: "1.500", "1 500", "1.500,50", "12,5", "12.5". */
export function parseNum(raw: string): number {
  let s = String(raw ?? "").trim().replace(/[\s\u00a0\u202f]/g, "").replace(/MT$/i, "");
  if (!s) return 0;
  if (s.includes(",") && s.includes(".")) s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (s.includes(",")) s = /^-?\d{1,3}(,\d{3})+$/.test(s) && !/,\d{1,2}$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}
