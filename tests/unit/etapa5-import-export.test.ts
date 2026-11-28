import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  generateCsvExport,
  generateJsonExport,
  generatePdfExport,
  generateXlsxExport,
  type ExportableTransaction,
} from "@/lib/import-export/export";
import {
  buildCandidatesFromGrid,
  computeDedupHash,
  detectMonthColumnHeader,
  detectSheetLayout,
  isTotalRow,
  neutralizeFormulaForExport,
  parseBackupJsonToCandidates,
  parseCsvTextToGrid,
  parseOfxTextToCandidates,
  parseXlsxBufferToGrid,
} from "@/lib/import-export/parse";

describe("Etapa 5 — Importação (CSV, XLSX, OFX, JSON) e detecção inteligente", () => {
  it("reconhece layout em lista, ignora linhas de total e detecta duplicados", () => {
    const csv = [
      "Data;Descrição;Valor;Categoria;Status",
      "10/11/2026;Supermercado Central;-250,50;Alimentação;Pago",
      "10/11/2026;Supermercado Central;-250,50;Alimentação;Pago",
      "12/11/2026;Salário Empresa;5000,00;Salário;Pago",
      "TOTAL;;4749,50;;",
    ].join("\n");

    const grid = parseCsvTextToGrid(csv);
    expect(detectSheetLayout(grid.headers)).toBe("list");

    const existing = new Set<string>([
      computeDedupHash({
        date: "2026-11-12",
        type: "income",
        amountCents: 500000,
        description: "Salário Empresa",
      }),
    ]);

    const built = buildCandidatesFromGrid({
      headers: grid.headers,
      rows: grid.rows,
      existingHashes: existing,
    });

    expect(built.ignoredTotalRows).toBe(1);
    expect(built.candidates).toHaveLength(3);
    expect(built.candidates[0].amountCents).toBe(25050);
    expect(built.candidates[0].type).toBe("expense");
    expect(built.candidates[0].isDuplicate).toBe(false);
    expect(built.candidates[0].include).toBe(true);

    // Segunda linha igual no mesmo arquivo marcada como duplicada
    expect(built.candidates[1].isDuplicate).toBe(true);
    expect(built.candidates[1].duplicateReason).toBe("in_file");
    expect(built.candidates[1].include).toBe(false);

    // Salário já existente no banco marcado como duplicado
    expect(built.candidates[2].isDuplicate).toBe(true);
    expect(built.candidates[2].duplicateReason).toBe("database");
    expect(built.candidates[2].include).toBe(false);
  });

  it("reconhece planilha com meses em colunas (matriz mensal) e desdobra em lançamentos", () => {
    expect(detectMonthColumnHeader("Jan/2026")).toBe("2026-01");
    expect(detectMonthColumnHeader("Fevereiro 2026")).toBe("2026-02");
    expect(detectMonthColumnHeader("03/2026")).toBe("2026-03");
    expect(isTotalRow(["Total Geral", "1.500,00", "2.000,00"])).toBe(true);

    const headers = ["Conta", "Categoria", "Jan/2026", "Fev/2026", "Mar/2026"];
    const rows = [
      ["Aluguel", "Moradia", "1.800,00", "1.800,00", "1.850,00"],
      ["Salário", "Renda", "5.500,00", "5.500,00", ""],
      ["Subtotal", "", "7.300,00", "7.300,00", "1.850,00"],
    ];

    expect(detectSheetLayout(headers)).toBe("monthly_matrix");
    const built = buildCandidatesFromGrid({ headers, rows });

    expect(built.layout).toBe("monthly_matrix");
    expect(built.ignoredTotalRows).toBe(1);
    expect(built.candidates).toHaveLength(5);
    expect(built.candidates[0]).toMatchObject({
      description: "Aluguel",
      date: "2026-01-05",
      amountCents: 180000,
      type: "expense",
      categoryName: "Moradia",
    });
    expect(built.candidates[3]).toMatchObject({
      description: "Salário",
      date: "2026-01-05",
      amountCents: 550000,
      type: "income",
    });
  });

  it("interpreta arquivo XLSX real gerado com ExcelJS", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Extrato");
    ws.addRow(["Data", "Descrição", "Valor"]);
    ws.addRow(["2026-11-15", "Padaria Pão Quente", -32.4]);
    ws.addRow(["2026-11-16", "Freelance Design", 1200]);
    const buf = await wb.xlsx.writeBuffer();

    const grid = await parseXlsxBufferToGrid(new Uint8Array(buf));
    const built = buildCandidatesFromGrid({
      headers: grid.headers,
      rows: grid.rows,
    });

    expect(built.candidates).toHaveLength(2);
    expect(built.candidates[0].amountCents).toBe(3240);
    expect(built.candidates[0].type).toBe("expense");
    expect(built.candidates[1].amountCents).toBe(120000);
    expect(built.candidates[1].type).toBe("income");
  });

  it("interpreta extrato OFX bancário brasileiro", () => {
    const ofx = `
      OFXHEADER:100
      <OFX>
      <BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
      <STMTTRN>
        <TRNTYPE>DEBIT
        <DTPOSTED>20261118120000[-3:BRT]
        <TRNAMT>-89.90
        <MEMO>PIX FARMACIA VIDA
      </STMTTRN>
      <STMTTRN>
        <TRNTYPE>CREDIT
        <DTPOSTED>20261120080000[-3:BRT]
        <TRNAMT>3500.00
        <NAME>TED SALARIO
      </STMTTRN>
      </BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1>
      </OFX>
    `;

    const parsed = parseOfxTextToCandidates(ofx);
    expect(parsed.candidates).toHaveLength(2);
    expect(parsed.candidates[0]).toMatchObject({
      date: "2026-11-18",
      amountCents: 8990,
      type: "expense",
      description: "PIX FARMACIA VIDA",
    });
    expect(parsed.candidates[1]).toMatchObject({
      date: "2026-11-20",
      amountCents: 350000,
      type: "income",
      description: "TED SALARIO",
    });
  });

  it("reimporta backup JSON e neutraliza fórmulas na exportação", async () => {
    expect(neutralizeFormulaForExport("=SUM(A1:A10)")).toBe("'=SUM(A1:A10)");
    expect(neutralizeFormulaForExport("Mercado")).toBe("Mercado");

    const sample: ExportableTransaction[] = [
      {
        id: "tx-1",
        date: "2026-11-05",
        description: "=CMD|Mercado",
        type: "expense",
        amountCents: 15000,
        categoryName: "Alimentação",
        creditCardName: "Nubank",
        status: "paid",
        isMandatory: true,
        installmentLabel: "1/3",
        notes: "Compra mensal",
      },
      {
        id: "tx-2",
        date: "2026-11-05",
        description: "Salário",
        type: "income",
        amountCents: 600000,
        categoryName: "Renda",
        creditCardName: "",
        status: "paid",
        isMandatory: false,
        installmentLabel: "",
        notes: "",
      },
    ];

    const meta = {
      planName: "Pessoal",
      exportedAtIso: "2026-11-28T15:00:00.000Z",
    };

    const csv = generateCsvExport(sample);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("'=CMD|Mercado");

    const json = generateJsonExport(sample, meta);
    const reimported = parseBackupJsonToCandidates(json);
    expect(reimported.candidates).toHaveLength(2);
    expect(reimported.candidates[1].amountCents).toBe(600000);

    const xlsx = await generateXlsxExport(sample, meta);
    expect(xlsx.byteLength).toBeGreaterThan(1000);
    expect(xlsx[0]).toBe(0x50); // 'P'
    expect(xlsx[1]).toBe(0x4b); // 'K'

    const pdf = generatePdfExport(sample, meta);
    expect(pdf.byteLength).toBeGreaterThan(500);
    // Assinatura %PDF
    expect(String.fromCharCode(pdf[0], pdf[1], pdf[2], pdf[3])).toBe("%PDF");
  });
});
