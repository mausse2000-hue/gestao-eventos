// Exportação de relatórios em PDF e Excel, feita no próprio aparelho.
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import type { Report } from "./reports";
import { fmtDateTime, mt } from "./format";

const cell = (v: unknown, type?: string) => (typeof v === "number" ? (type === "money" ? mt(v) : v.toLocaleString("pt-PT")) : String(v ?? ""));
const slug = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase();

export function download(blob: Blob, filename: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export function reportXlsx(r: Report, company: string) {
  const aoa: (string | number)[][] = [[company], [r.title], [`${r.subtitle ? r.subtitle + " · " : ""}Gerado a ${fmtDateTime(new Date())}`], []];
  aoa.push(r.columns.map((c) => c.label));
  for (const row of r.rows) aoa.push(r.columns.map((c) => row[c.key] ?? ""));
  if (r.totals) aoa.push(r.columns.map((c) => r.totals![c.key] ?? ""));
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = r.columns.map((c) => ({ wch: Math.min(45, Math.max(10, c.label.length + 2, ...r.rows.slice(0, 200).map((x) => String(x[c.key] ?? "").length + 2))) }));
  r.columns.forEach((c, ci) => {
    if (c.type !== "money") return;
    for (let ri = 5; ri < aoa.length; ri++) {
      const ref = XLSX.utils.encode_cell({ r: ri, c: ci });
      if (ws[ref] && typeof ws[ref].v === "number") ws[ref].z = '#,##0.00 "MT"';
    }
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, r.title.slice(0, 30));
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" });
  download(new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${slug(r.title)}.xlsx`);
}

export function reportPdf(r: Report, company: string) {
  const landscape = r.columns.length > 7;
  const doc = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "mm", format: "a4" });
  doc.setFont("helvetica", "bold"); doc.setFontSize(14); doc.setTextColor(75, 30, 48); doc.text(company || "Gestão de Eventos", 14, 15);
  doc.setFontSize(12); doc.setTextColor(30, 30, 30); doc.text(r.title, 14, 22);
  doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(120, 113, 108);
  doc.text(`${r.subtitle ? r.subtitle + " · " : ""}Gerado a ${fmtDateTime(new Date())}`, 14, 27);
  autoTable(doc, {
    startY: 31,
    head: [r.columns.map((c) => c.label)],
    body: r.rows.map((row) => r.columns.map((c) => cell(row[c.key], c.type))),
    foot: r.totals ? [r.columns.map((c) => cell(r.totals![c.key], c.type))] : undefined,
    styles: { fontSize: 7.5, cellPadding: 1.6 },
    headStyles: { fillColor: [95, 36, 59], textColor: 255 },
    footStyles: { fillColor: [244, 235, 207], textColor: 30, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [251, 249, 246] },
    columnStyles: Object.fromEntries(r.columns.map((c, i) => [i, c.type === "money" || c.type === "num" ? { halign: "right" as const } : {}])),
    didDrawPage: () => {
      doc.setFontSize(7); doc.setTextColor(150);
      doc.text(`Página ${doc.getNumberOfPages()}`, doc.internal.pageSize.getWidth() - 25, doc.internal.pageSize.getHeight() - 8);
    },
  });
  download(doc.output("blob"), `${slug(r.title)}.pdf`);
}
