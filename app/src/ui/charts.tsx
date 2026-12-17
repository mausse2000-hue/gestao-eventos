import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, LineChart, Line, ComposedChart } from "recharts";

// Paleta categórica validada (ordem fixa): 1 azul, 2 laranja, 3 verde-água. Série única: cor da marca.
const S1 = "#257de0", S2 = "#f47230", S3 = "#00b894", BRAND = "#8e3755";
const AXIS = { fontSize: 11, fill: "#78716c" };
const fmtK = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString("pt-PT", { maximumFractionDigits: 1 })} mil` : v.toLocaleString("pt-PT"));
const fmtMT = (v: number) => `${Number(v).toLocaleString("pt-PT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MT`;

function TableView({ rows, cols }: { rows: Record<string, string | number>[]; cols: [string, string, boolean?][] }) {
  return (
    <details className="mt-2 text-xs text-stone-500">
      <summary className="cursor-pointer select-none">Ver tabela</summary>
      <table className="tbl mt-2"><thead><tr>{cols.map(([, l]) => <th key={l}>{l}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{cols.map(([k, , money]) => <td key={k} className={typeof r[k] === "number" ? "num" : ""}>{typeof r[k] === "number" ? (money ? fmtMT(r[k] as number) : (r[k] as number).toLocaleString("pt-PT")) : r[k]}</td>)}</tr>)}</tbody></table>
    </details>
  );
}

export function FinanceChart({ data }: { data: { mes: string; receitas: number; despesas: number; lucro: number }[] }) {
  return (
    <div>
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
            <CartesianGrid stroke="#f0ebe7" vertical={false} />
            <XAxis dataKey="mes" tick={AXIS} axisLine={false} tickLine={false} />
            <YAxis tick={AXIS} axisLine={false} tickLine={false} tickFormatter={fmtK} width={56} />
            <Tooltip formatter={(v: number) => fmtMT(v)} cursor={{ fill: "rgba(0,0,0,.04)" }} contentStyle={{ borderRadius: 12, fontSize: 12 }} />
            <Legend wrapperStyle={{ fontSize: 12 }} iconType="circle" />
            <Bar isAnimationActive={false} dataKey="receitas" name="Receitas" fill={S1} radius={[4, 4, 0, 0]} maxBarSize={22} />
            <Bar isAnimationActive={false} dataKey="despesas" name="Despesas" fill={S2} radius={[4, 4, 0, 0]} maxBarSize={22} />
            <Line isAnimationActive={false} dataKey="lucro" name="Lucro" stroke={S3} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <TableView rows={data} cols={[["mes", "Mês"], ["receitas", "Receitas", true], ["despesas", "Despesas", true], ["lucro", "Lucro", true]]} />
    </div>
  );
}

export function HBarChart({ data, unit = "", money }: { data: { nome: string; valor: number }[]; unit?: string; money?: boolean }) {
  if (!data.length) return <p className="py-10 text-center text-sm text-stone-400">Ainda sem dados.</p>;
  return (
    <div>
      <div style={{ height: Math.max(160, data.length * 34) }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 56, left: 0, bottom: 0 }}>
            <XAxis type="number" hide />
            <YAxis type="category" dataKey="nome" tick={{ ...AXIS, fill: "#44403c" }} axisLine={false} tickLine={false} width={150} />
            <Tooltip formatter={(v: number) => (money ? fmtMT(v) : `${v.toLocaleString("pt-PT")} ${unit}`)} cursor={{ fill: "rgba(0,0,0,.04)" }} contentStyle={{ borderRadius: 12, fontSize: 12 }} />
            <Bar isAnimationActive={false} dataKey="valor" name={unit || "Valor"} fill={BRAND} radius={[0, 4, 4, 0]} maxBarSize={18} label={{ position: "right", fontSize: 11, fill: "#57534e", formatter: (v: number) => (money ? fmtK(v) : v) }} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <TableView rows={data} cols={[["nome", "Nome"], ["valor", unit || "Valor", money]]} />
    </div>
  );
}

export function TrendChart({ data, label }: { data: { mes: string; valor: number }[]; label: string }) {
  return (
    <div>
      <div className="h-56">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#f0ebe7" vertical={false} />
            <XAxis dataKey="mes" tick={AXIS} axisLine={false} tickLine={false} />
            <YAxis tick={AXIS} axisLine={false} tickLine={false} allowDecimals={false} width={32} />
            <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
            <Line isAnimationActive={false} dataKey="valor" name={label} stroke={BRAND} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: "#fff", fill: BRAND }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <TableView rows={data} cols={[["mes", "Mês"], ["valor", label]]} />
    </div>
  );
}
