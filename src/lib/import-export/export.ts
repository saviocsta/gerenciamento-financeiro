/**
 * Geradores determinísticos de exportação (CSV, XLSX, PDF e JSON)
 * com proteção contra injeção de fórmulas em planilhas e valores exatos em BRL.
 */

import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import Papa from "papaparse";
import { formatIsoDateBr } from "@/lib/finance/dates";
import { formatCentsToBrl, sumCents, type Cents } from "@/lib/finance/money";
import { neutralizeFormulaForExport } from "./parse";

export interface ExportableTransaction {
  id: string;
  date: string;
  description: string;
  type: "income" | "expense" | "savings";
  amountCents: Cents;
  categoryName: string;
  creditCardName: string;
  status: "paid" | "pending";
  isMandatory: boolean;
  installmentLabel: string;
  notes: string;
}

export interface ExportMetadata {
  planName: string;
  exportedAtIso: string;
  fromDate?: string;
  toDate?: string;
  categoryFilterName?: string;
}

function typeLabelPt(type: ExportableTransaction["type"]): string {
  if (type === "income") return "Entrada";
  if (type === "savings") return "Guardado";
  return "Saída";
}

function statusLabelPt(status: ExportableTransaction["status"]): string {
  return status === "paid" ? "Pago" : "Pendente";
}

function computeTotals(rows: readonly ExportableTransaction[]) {
  const totalIncomeCents = sumCents(
    rows.filter((r) => r.type === "income").map((r) => r.amountCents),
  );
  const totalExpenseCents = sumCents(
    rows.filter((r) => r.type === "expense").map((r) => r.amountCents),
  );
  const totalSavingsCents = sumCents(
    rows.filter((r) => r.type === "savings").map((r) => r.amountCents),
  );
  const netCents = totalIncomeCents - totalExpenseCents - totalSavingsCents;
  return {
    totalIncomeCents,
    totalExpenseCents,
    totalSavingsCents,
    netCents,
  };
}

export function generateCsvExport(rows: readonly ExportableTransaction[]): string {
  const data = rows.map((row) => ({
    Data: formatIsoDateBr(row.date),
    Descricao: neutralizeFormulaForExport(row.description),
    Tipo: typeLabelPt(row.type),
    Valor: formatCentsToBrl(
      row.type === "income" ? row.amountCents : -row.amountCents,
    ),
    ValorCentavos: row.amountCents,
    Categoria: neutralizeFormulaForExport(row.categoryName || "Sem categoria"),
    Cartao: neutralizeFormulaForExport(row.creditCardName || ""),
    Status: statusLabelPt(row.status),
    Obrigatorio: row.isMandatory ? "Sim" : "Não",
    Parcela: row.installmentLabel,
    Observacao: neutralizeFormulaForExport(row.notes),
  }));

  const csv = Papa.unparse(data, {
    delimiter: ";",
    newline: "\r\n",
  });

  // BOM UTF-8 para abertura correta de acentos no Excel pt-BR
  return `\uFEFF${csv}`;
}

export async function generateXlsxExport(
  rows: readonly ExportableTransaction[],
  meta: ExportMetadata,
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Meu Bolso";
  workbook.created = new Date(meta.exportedAtIso);

  const totals = computeTotals(rows);

  const summary = workbook.addWorksheet("Resumo");
  summary.columns = [
    { header: "Indicador", key: "label", width: 28 },
    { header: "Valor", key: "value", width: 32 },
  ];
  summary.addRows([
    { label: "Planejamento", value: neutralizeFormulaForExport(meta.planName) },
    {
      label: "Período",
      value:
        meta.fromDate || meta.toDate
          ? `${meta.fromDate ? formatIsoDateBr(meta.fromDate) : "Início"} até ${meta.toDate ? formatIsoDateBr(meta.toDate) : "Fim"}`
          : "Todo o período",
    },
    {
      label: "Categoria",
      value: meta.categoryFilterName
        ? neutralizeFormulaForExport(meta.categoryFilterName)
        : "Todas as categorias",
    },
    { label: "Total de lançamentos", value: rows.length },
    { label: "Entradas", value: formatCentsToBrl(totals.totalIncomeCents) },
    { label: "Saídas", value: formatCentsToBrl(totals.totalExpenseCents) },
    { label: "Guardado", value: formatCentsToBrl(totals.totalSavingsCents) },
    { label: "Resultado líquido", value: formatCentsToBrl(totals.netCents) },
  ]);
  summary.getRow(1).font = { bold: true };

  const sheet = workbook.addWorksheet("Lançamentos");
  sheet.columns = [
    { header: "Data", key: "date", width: 13 },
    { header: "Descrição", key: "description", width: 34 },
    { header: "Tipo", key: "type", width: 12 },
    { header: "Valor (R$)", key: "amount", width: 16 },
    { header: "Categoria", key: "category", width: 22 },
    { header: "Cartão", key: "card", width: 18 },
    { header: "Status", key: "status", width: 12 },
    { header: "Obrigatório", key: "mandatory", width: 13 },
    { header: "Parcela", key: "installment", width: 10 },
    { header: "Observação", key: "notes", width: 30 },
  ];

  for (const row of rows) {
    sheet.addRow({
      date: formatIsoDateBr(row.date),
      description: neutralizeFormulaForExport(row.description),
      type: typeLabelPt(row.type),
      amount: (row.type === "income" ? row.amountCents : -row.amountCents) / 100,
      category: neutralizeFormulaForExport(row.categoryName || "Sem categoria"),
      card: neutralizeFormulaForExport(row.creditCardName || ""),
      status: statusLabelPt(row.status),
      mandatory: row.isMandatory ? "Sim" : "Não",
      installment: row.installmentLabel,
      notes: neutralizeFormulaForExport(row.notes),
    });
  }

  sheet.getRow(1).font = { bold: true };
  sheet.getColumn("amount").numFmt = '"R$" #,##0.00;-"R$" #,##0.00';

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer);
}

export function generatePdfExport(
  rows: readonly ExportableTransaction[],
  meta: ExportMetadata,
): Uint8Array {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const totals = computeTotals(rows);

  doc.setFontSize(16);
  doc.text(`Meu Bolso - ${meta.planName}`, 14, 16);

  doc.setFontSize(9);
  const periodText =
    meta.fromDate || meta.toDate
      ? `Periodo: ${meta.fromDate ? formatIsoDateBr(meta.fromDate) : "Inicio"} ate ${meta.toDate ? formatIsoDateBr(meta.toDate) : "Fim"}`
      : "Periodo: Completo";
  doc.text(
    `${periodText} | Categoria: ${meta.categoryFilterName || "Todas"} | Itens: ${rows.length}`,
    14,
    23,
  );
  doc.text(
    `Entradas: ${formatCentsToBrl(totals.totalIncomeCents)}   Saidas: ${formatCentsToBrl(totals.totalExpenseCents)}   Guardado: ${formatCentsToBrl(totals.totalSavingsCents)}   Saldo: ${formatCentsToBrl(totals.netCents)}`,
    14,
    29,
  );

  autoTable(doc, {
    startY: 35,
    head: [["Data", "Descricao", "Tipo", "Categoria", "Status", "Valor"]],
    body: rows.map((row) => [
      formatIsoDateBr(row.date),
      row.installmentLabel
        ? `${row.description} (${row.installmentLabel})`
        : row.description,
      typeLabelPt(row.type),
      row.categoryName || "Sem categoria",
      statusLabelPt(row.status),
      formatCentsToBrl(
        row.type === "income" ? row.amountCents : -row.amountCents,
      ),
    ]),
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [15, 118, 110] },
    columnStyles: {
      5: { halign: "right" },
    },
  });

  const arrayBuffer = doc.output("arraybuffer");
  return new Uint8Array(arrayBuffer);
}

export function generateJsonExport(
  rows: readonly ExportableTransaction[],
  meta: ExportMetadata,
): string {
  const totals = computeTotals(rows);
  return JSON.stringify(
    {
      schemaVersion: 5,
      application: "Meu Bolso",
      planName: meta.planName,
      exportedAt: meta.exportedAtIso,
      filters: {
        fromDate: meta.fromDate ?? null,
        toDate: meta.toDate ?? null,
        category: meta.categoryFilterName ?? null,
      },
      summary: {
        count: rows.length,
        totalIncomeCents: totals.totalIncomeCents,
        totalExpenseCents: totals.totalExpenseCents,
        totalSavingsCents: totals.totalSavingsCents,
        netCents: totals.netCents,
      },
      transactions: rows.map((row) => ({
        id: row.id,
        date: row.date,
        description: row.description,
        type: row.type,
        amount_cents: row.amountCents,
        category_name: row.categoryName,
        credit_card_name: row.creditCardName,
        status: row.status,
        is_mandatory: row.isMandatory,
        installment: row.installmentLabel || null,
        notes: row.notes,
      })),
    },
    null,
    2,
  );
}
