/**
 * Motor determinístico de leitura e interpretação de arquivos importados
 * (XLSX, CSV, OFX e backup JSON) com detecção de layout (lista ou meses em colunas),
 * exclusão automática de linhas de total, proteção contra injeção de fórmulas
 * e detecção de duplicados.
 */

import ExcelJS from "exceljs";
import Papa from "papaparse";
import { parseBrlToCents, type Cents } from "@/lib/finance/money";

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export type ImportFormat = "xlsx" | "csv" | "ofx" | "json";
export type SheetLayout = "list" | "monthly_matrix";
export type ImportTxType = "income" | "expense" | "savings";
export type ImportTxStatus = "paid" | "pending";

export interface ColumnMapping {
  descriptionCol: number;
  dateCol: number;
  amountCol: number;
  typeCol: number; // -1 se ausente
  categoryCol: number; // -1 se ausente
  statusCol: number; // -1 se ausente
}

export interface ParsedImportCandidate {
  tempId: string;
  description: string;
  date: string; // YYYY-MM-DD
  amountCents: Cents; // sempre positivo
  type: ImportTxType;
  categoryName: string;
  status: ImportTxStatus;
  notes: string;
  dedupHash: string;
  isDuplicate: boolean;
  duplicateReason: "database" | "in_file" | null;
  include: boolean;
}

export interface ParsedImportPreview {
  format: ImportFormat;
  fileName: string;
  layout: SheetLayout;
  headers: string[];
  rawRows: string[][];
  suggestedMapping: ColumnMapping;
  ignoredTotalRows: number;
  skippedInvalidRows: number;
  candidates: ParsedImportCandidate[];
}

const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1,
  janeiro: 1,
  january: 1,
  fev: 2,
  fevereiro: 2,
  feb: 2,
  february: 2,
  mar: 3,
  marco: 3,
  march: 3,
  abr: 4,
  abril: 4,
  apr: 4,
  april: 4,
  mai: 5,
  maio: 5,
  may: 5,
  jun: 6,
  junho: 6,
  june: 6,
  jul: 7,
  julho: 7,
  july: 7,
  ago: 8,
  agosto: 8,
  aug: 8,
  august: 8,
  set: 9,
  setembro: 9,
  sep: 9,
  sept: 9,
  september: 9,
  out: 10,
  outubro: 10,
  oct: 10,
  october: 10,
  nov: 11,
  novembro: 11,
  november: 11,
  dez: 12,
  dezembro: 12,
  dec: 12,
  december: 12,
};

const TOTAL_KEYWORDS = [
  "total",
  "subtotal",
  "sub-total",
  "total geral",
  "soma",
  "saldo final",
  "saldo inicial",
  "saldo acumulado",
  "saldo do mes",
  "saldo mensal",
  "resumo",
  "totais",
  "total entradas",
  "total saidas",
  "total despesas",
  "total receitas",
];

export function stripAccents(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Remove caracteres de controle e previne formula injection ao exibir/exportar células.
 */
export function sanitizeCellText(value: string): string {
  const cleaned = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  return cleaned.replace(/^[=+\-@]+(?=[A-Za-z(])/, "");
}

/**
 * Para exportação em CSV/XLSX: prefixa células perigosas com apóstrofo simples.
 */
export function neutralizeFormulaForExport(value: string): string {
  const trimmed = value.trim();
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return `'${trimmed}`;
  }
  return trimmed;
}

export function normalizeDescriptionForHash(description: string): string {
  return stripAccents(description)
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function computeDedupHash(input: {
  date: string;
  type: ImportTxType;
  amountCents: Cents;
  description: string;
}): string {
  const normalizedDesc = normalizeDescriptionForHash(input.description);
  return `${input.date}|${input.type}|${Math.abs(input.amountCents)}|${normalizedDesc}`;
}

export function isTotalRow(cells: readonly string[]): boolean {
  const nonEmpty = cells
    .map((c) => stripAccents(c))
    .filter((c) => c.length > 0);
  if (nonEmpty.length === 0) return false;

  const first = nonEmpty[0];
  for (const kw of TOTAL_KEYWORDS) {
    if (
      first === kw ||
      first.startsWith(`${kw} `) ||
      first.startsWith(`${kw}:`) ||
      first.endsWith(` ${kw}`)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Tenta interpretar um cabeçalho de coluna como competência YYYY-MM.
 * Suporta: "Jan/2026", "Janeiro 2026", "Fev-26", "03/2026", "2026-04", "Abr/2026".
 */
export function detectMonthColumnHeader(
  header: string,
  fallbackYear = 2026,
): string | null {
  const norm = stripAccents(header).replace(/\s+/g, " ");
  if (!norm) return null;

  // YYYY-MM ou YYYY/MM
  const isoMatch = /^(\d{4})[-/](\d{1,2})$/.exec(norm);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    if (year >= 2000 && year <= 2100 && month >= 1 && month <= 12) {
      return `${year}-${String(month).padStart(2, "0")}`;
    }
  }

  // MM/YYYY ou MM-YYYY
  const brNumMatch = /^(\d{1,2})[-/](\d{4})$/.exec(norm);
  if (brNumMatch) {
    const month = Number(brNumMatch[1]);
    const year = Number(brNumMatch[2]);
    if (year >= 2000 && year <= 2100 && month >= 1 && month <= 12) {
      return `${year}-${String(month).padStart(2, "0")}`;
    }
  }

  // "jan/2026", "jan 26", "janeiro-2026", "jan"
  const textMatch = /^([a-z]+)(?:[\s/\-.]+(\d{2,4}))?$/.exec(norm);
  if (textMatch) {
    const month = MONTH_NAME_MAP[textMatch[1]];
    if (month) {
      let year = fallbackYear;
      if (textMatch[2]) {
        const rawY = Number(textMatch[2]);
        year = textMatch[2].length === 2 ? 2000 + rawY : rawY;
      }
      if (year >= 2000 && year <= 2100) {
        return `${year}-${String(month).padStart(2, "0")}`;
      }
    }
  }

  return null;
}

export function detectSheetLayout(
  headers: readonly string[],
  fallbackYear?: number,
): SheetLayout {
  let monthCols = 0;
  for (const h of headers) {
    if (detectMonthColumnHeader(h, fallbackYear)) {
      monthCols += 1;
    }
  }
  return monthCols >= 2 ? "monthly_matrix" : "list";
}

export function suggestColumnMapping(headers: readonly string[]): ColumnMapping {
  const normHeaders = headers.map((h) => stripAccents(h));

  const findIndexByPatterns = (patterns: readonly string[]): number => {
    for (const pattern of patterns) {
      const idx = normHeaders.findIndex(
        (h) => h === pattern || h.includes(pattern),
      );
      if (idx !== -1) return idx;
    }
    return -1;
  };

  let descriptionCol = findIndexByPatterns([
    "descricao",
    "descri",
    "historico",
    "estabelecimento",
    "titulo",
    "item",
    "conta",
    "nome",
    "memo",
    "lancamento",
    "description",
  ]);
  let dateCol = findIndexByPatterns([
    "data",
    "vencimento",
    "pagamento",
    "competencia",
    "date",
    "dia",
  ]);
  let amountCol = findIndexByPatterns([
    "valor",
    "quantia",
    "montante",
    "preco",
    "amount",
    "value",
    "r$",
    "brl",
  ]);
  const typeCol = findIndexByPatterns(["tipo", "natureza", "movimento", "type"]);
  const categoryCol = findIndexByPatterns(["categoria", "grupo", "category"]);
  const statusCol = findIndexByPatterns(["status", "situacao", "pago", "state"]);

  if (descriptionCol === -1 && headers.length > 0) descriptionCol = 0;
  if (dateCol === -1 && headers.length > 1) dateCol = descriptionCol === 0 ? 1 : 0;
  if (amountCol === -1 && headers.length > 2) amountCol = 2;

  return {
    descriptionCol,
    dateCol,
    amountCol,
    typeCol,
    categoryCol,
    statusCol,
  };
}

export function parseFlexibleDate(
  raw: string | number | Date | null | undefined,
): string | null {
  if (raw === null || raw === undefined) return null;

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getUTCFullYear();
    const m = String(raw.getUTCMonth() + 1).padStart(2, "0");
    const d = String(raw.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  if (typeof raw === "number" && Number.isFinite(raw) && raw > 20000 && raw < 80000) {
    // Número serial de data do Excel (base 1899-12-30)
    const utcMs = Date.UTC(1899, 11, 30) + Math.round(raw) * 86400000;
    const dt = new Date(utcMs);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dt.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  const str = String(raw).trim();
  if (!str) return null;

  // YYYY-MM-DD (com ou sem hora)
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(str);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }

  // DD/MM/YYYY ou DD-MM-YYYY ou DD/MM/YY
  const br = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})/.exec(str);
  if (br) {
    const d = Number(br[1]);
    const m = Number(br[2]);
    let y = Number(br[3]);
    if (br[3].length === 2) y += 2000;
    if (y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }

  // YYYYMMDD (OFX)
  const compact = /^(\d{4})(\d{2})(\d{2})/.exec(str);
  if (compact) {
    const y = Number(compact[1]);
    const m = Number(compact[2]);
    const d = Number(compact[3]);
    if (y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }

  return null;
}

export function parseFlexibleSignedCents(
  raw: string | number | null | undefined,
): Cents | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;
    return Math.round(raw * 100);
  }
  const str = String(raw).trim();
  if (!str || str === "-" || str === "—") return null;

  // Trata parênteses contábeis ex: "(150,00)" -> "-150,00"
  let normalized = str;
  const isParenNeg = /^\(.*\)$/.test(normalized);
  if (isParenNeg) {
    normalized = `-${normalized.slice(1, -1)}`;
  }
  normalized = normalized.replace(/BRL/gi, "").trim();

  try {
    return parseBrlToCents(normalized);
  } catch {
    return null;
  }
}

function inferType(
  rawType: string | undefined,
  signedCents: Cents,
): ImportTxType {
  if (rawType) {
    const norm = stripAccents(rawType);
    if (
      norm.includes("receita") ||
      norm.includes("entrada") ||
      norm.includes("credito") ||
      norm.includes("income") ||
      norm === "c"
    ) {
      return "income";
    }
    if (
      norm.includes("guardado") ||
      norm.includes("poupanca") ||
      norm.includes("reserva") ||
      norm.includes("savings")
    ) {
      return "savings";
    }
    if (
      norm.includes("despesa") ||
      norm.includes("saida") ||
      norm.includes("debito") ||
      norm.includes("gasto") ||
      norm.includes("expense") ||
      norm === "d"
    ) {
      return "expense";
    }
  }
  // Sem coluna de tipo explícita: valores negativos são despesas; positivos podem ser despesas em planilhas simples,
  // mas em extratos com sinais (+/-) positivo é receita. O chamador pode passar a heurística.
  return signedCents < 0 ? "expense" : "income";
}

function inferStatus(rawStatus: string | undefined): ImportTxStatus {
  if (!rawStatus) return "paid";
  const norm = stripAccents(rawStatus);
  if (
    norm.includes("pend") ||
    norm.includes("aberto") ||
    norm.includes("agend") ||
    norm.includes("nao") ||
    norm === "false"
  ) {
    return "pending";
  }
  return "paid";
}

export function markDuplicates(
  candidates: readonly ParsedImportCandidate[],
  existingHashes: ReadonlySet<string>,
): ParsedImportCandidate[] {
  const seenInFile = new Set<string>();
  return candidates.map((item) => {
    const dedupHash = computeDedupHash({
      date: item.date,
      type: item.type,
      amountCents: item.amountCents,
      description: item.description,
    });

    if (existingHashes.has(dedupHash)) {
      return {
        ...item,
        dedupHash,
        isDuplicate: true,
        duplicateReason: "database",
        include: false,
      };
    }

    if (seenInFile.has(dedupHash)) {
      return {
        ...item,
        dedupHash,
        isDuplicate: true,
        duplicateReason: "in_file",
        include: false,
      };
    }

    seenInFile.add(dedupHash);
    return {
      ...item,
      dedupHash,
      isDuplicate: false,
      duplicateReason: null,
      include: true,
    };
  });
}

export function buildCandidatesFromGrid(params: {
  headers: string[];
  rows: string[][];
  layout?: SheetLayout;
  mapping?: ColumnMapping;
  defaultYear?: number;
  existingHashes?: ReadonlySet<string>;
}): {
  layout: SheetLayout;
  mapping: ColumnMapping;
  ignoredTotalRows: number;
  skippedInvalidRows: number;
  candidates: ParsedImportCandidate[];
} {
  const defaultYear = params.defaultYear ?? new Date().getFullYear();
  const layout =
    params.layout ?? detectSheetLayout(params.headers, defaultYear);
  const mapping = params.mapping ?? suggestColumnMapping(params.headers);

  let ignoredTotalRows = 0;
  let skippedInvalidRows = 0;
  const rawCandidates: ParsedImportCandidate[] = [];

  if (layout === "monthly_matrix") {
    const monthColumns: { colIndex: number; ym: string }[] = [];
    params.headers.forEach((h, idx) => {
      const ym = detectMonthColumnHeader(h, defaultYear);
      if (ym) monthColumns.push({ colIndex: idx, ym });
    });

    const descColIndex =
      mapping.descriptionCol >= 0 &&
      !monthColumns.some((mc) => mc.colIndex === mapping.descriptionCol)
        ? mapping.descriptionCol
        : params.headers.findIndex(
            (_, idx) => !monthColumns.some((mc) => mc.colIndex === idx),
          );

    const catColIndex =
      mapping.categoryCol >= 0 &&
      mapping.categoryCol !== descColIndex &&
      !monthColumns.some((mc) => mc.colIndex === mapping.categoryCol)
        ? mapping.categoryCol
        : -1;

    const typeColIndex =
      mapping.typeCol >= 0 &&
      !monthColumns.some((mc) => mc.colIndex === mapping.typeCol)
        ? mapping.typeCol
        : -1;

    params.rows.forEach((row, rowIdx) => {
      if (row.every((cell) => !cell.trim())) return;
      if (isTotalRow(row)) {
        ignoredTotalRows += 1;
        return;
      }

      const description = sanitizeCellText(
        descColIndex >= 0 ? (row[descColIndex] ?? "") : "",
      );
      if (!description) {
        skippedInvalidRows += 1;
        return;
      }

      const categoryName =
        catColIndex >= 0 ? sanitizeCellText(row[catColIndex] ?? "") : "";
      const rawType = typeColIndex >= 0 ? row[typeColIndex] : undefined;

      for (const mc of monthColumns) {
        const cellVal = row[mc.colIndex];
        if (!cellVal || !cellVal.trim()) continue;
        const signed = parseFlexibleSignedCents(cellVal);
        if (signed === null || signed === 0) continue;

        // Em planilhas de meses em colunas sem sinal negativo nem coluna de tipo,
        // entradas costumam ser marcadas como receita/salário ou despesas por padrão.
        let txType: ImportTxType;
        if (rawType) {
          txType = inferType(rawType, signed);
        } else if (signed < 0) {
          txType = "expense";
        } else {
          const normDesc = stripAccents(description);
          txType =
            normDesc.includes("salario") ||
            normDesc.includes("receita") ||
            normDesc.includes("renda") ||
            normDesc.includes("freelance") ||
            normDesc.includes("bonus")
              ? "income"
              : "expense";
        }

        const date = `${mc.ym}-05`;
        const amountCents = Math.abs(signed);

        rawCandidates.push({
          tempId: `m-${rowIdx}-${mc.colIndex}`,
          description,
          date,
          amountCents,
          type: txType,
          categoryName,
          status: "pending",
          notes: `Importado da coluna ${params.headers[mc.colIndex]}`,
          dedupHash: "",
          isDuplicate: false,
          duplicateReason: null,
          include: true,
        });
      }
    });
  } else {
    // Layout em lista
    // Verifica se a coluna de valor possui mistura de negativos e positivos
    let hasNegative = false;
    for (const row of params.rows) {
      const signed = parseFlexibleSignedCents(row[mapping.amountCol]);
      if (signed !== null && signed < 0) {
        hasNegative = true;
        break;
      }
    }

    params.rows.forEach((row, rowIdx) => {
      if (row.every((cell) => !cell.trim())) return;
      if (isTotalRow(row)) {
        ignoredTotalRows += 1;
        return;
      }

      const description = sanitizeCellText(row[mapping.descriptionCol] ?? "");
      const date = parseFlexibleDate(row[mapping.dateCol]);
      const signed = parseFlexibleSignedCents(row[mapping.amountCol]);

      if (!description || !date || signed === null || signed === 0) {
        skippedInvalidRows += 1;
        return;
      }

      const rawType = mapping.typeCol >= 0 ? row[mapping.typeCol] : undefined;
      let txType: ImportTxType;
      if (rawType) {
        txType = inferType(rawType, signed);
      } else if (hasNegative) {
        txType = signed < 0 ? "expense" : "income";
      } else {
        txType = "expense";
      }

      const categoryName =
        mapping.categoryCol >= 0
          ? sanitizeCellText(row[mapping.categoryCol] ?? "")
          : "";
      const status = inferStatus(
        mapping.statusCol >= 0 ? row[mapping.statusCol] : undefined,
      );

      rawCandidates.push({
        tempId: `l-${rowIdx}`,
        description,
        date,
        amountCents: Math.abs(signed),
        type: txType,
        categoryName,
        status,
        notes: "",
        dedupHash: "",
        isDuplicate: false,
        duplicateReason: null,
        include: true,
      });
    });
  }

  const candidates = markDuplicates(
    rawCandidates,
    params.existingHashes ?? new Set<string>(),
  );

  return {
    layout,
    mapping,
    ignoredTotalRows,
    skippedInvalidRows,
    candidates,
  };
}

export function parseCsvTextToGrid(csvText: string): {
  headers: string[];
  rows: string[][];
} {
  const cleaned = csvText.replace(/^\uFEFF/, "").trim();
  if (!cleaned) return { headers: [], rows: [] };

  const parsed = Papa.parse<string[]>(cleaned, {
    skipEmptyLines: "greedy",
    delimitersToGuess: [";", ",", "\t", "|"],
  });

  const matrix = (parsed.data ?? [])
    .map((row) => row.map((cell) => String(cell ?? "").trim()))
    .filter((row) => row.some((c) => c.length > 0));

  if (matrix.length === 0) return { headers: [], rows: [] };
  const [headers, ...rows] = matrix;
  return { headers, rows };
}

function cellValueToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) {
    return parseFlexibleDate(val) ?? "";
  }
  if (typeof val === "object") {
    if ("result" in val && val.result !== undefined) {
      return cellValueToString(val.result as ExcelJS.CellValue);
    }
    if ("richText" in val && Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text).join("");
    }
    if ("text" in val && typeof val.text === "string") {
      return val.text;
    }
    return "";
  }
  return String(val);
}

export async function parseXlsxBufferToGrid(
  buffer: ArrayBuffer | Uint8Array,
): Promise<{ headers: string[]; rows: string[][] }> {
  const workbook = new ExcelJS.Workbook();
  // ExcelJS aceita Buffer ou ArrayBuffer no Node
  const arrayBuf =
    buffer instanceof Uint8Array
      ? buffer.buffer.slice(
          buffer.byteOffset,
          buffer.byteOffset + buffer.byteLength,
        )
      : buffer;
  await workbook.xlsx.load(arrayBuf as ArrayBuffer);

  const sheet = workbook.worksheets.find((ws) => ws.rowCount > 0);
  if (!sheet) return { headers: [], rows: [] };

  const matrix: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values: string[] = [];
    const colCount = Math.max(row.cellCount, sheet.columnCount);
    for (let col = 1; col <= colCount; col += 1) {
      values.push(cellValueToString(row.getCell(col).value).trim());
    }
    if (values.some((v) => v.length > 0)) {
      matrix.push(values);
    }
  });

  if (matrix.length === 0) return { headers: [], rows: [] };
  const [headers, ...rows] = matrix;
  return { headers, rows };
}

function extractOfxTag(block: string, tag: string): string {
  const regex = new RegExp(`<${tag}>([^<\\r\\n]+)`, "i");
  const match = regex.exec(block);
  return match ? match[1].trim() : "";
}

export function parseOfxTextToCandidates(
  ofxText: string,
  existingHashes: ReadonlySet<string> = new Set(),
): { candidates: ParsedImportCandidate[]; skippedInvalidRows: number } {
  const blocks = ofxText.match(/<STMTTRN>[\s\S]*?(?:<\/STMTTRN>|(?=<STMTTRN>|<\/BANKTRANLIST>))/gi);
  if (!blocks || blocks.length === 0) {
    return { candidates: [], skippedInvalidRows: 0 };
  }

  let skippedInvalidRows = 0;
  const raw: ParsedImportCandidate[] = [];

  blocks.forEach((block, idx) => {
    const rawAmount = extractOfxTag(block, "TRNAMT");
    const rawDate = extractOfxTag(block, "DTPOSTED");
    const memo = extractOfxTag(block, "MEMO");
    const name = extractOfxTag(block, "NAME");
    const trnType = extractOfxTag(block, "TRNTYPE");

    const description = sanitizeCellText(memo || name || "Lançamento OFX");
    const date = parseFlexibleDate(rawDate);
    const signed = parseFlexibleSignedCents(rawAmount);

    if (!date || signed === null || signed === 0) {
      skippedInvalidRows += 1;
      return;
    }

    const type: ImportTxType =
      signed < 0 || trnType.toUpperCase() === "DEBIT" ? "expense" : "income";

    raw.push({
      tempId: `ofx-${idx}`,
      description,
      date,
      amountCents: Math.abs(signed),
      type,
      categoryName: "",
      status: "paid",
      notes: "Importado via extrato OFX",
      dedupHash: "",
      isDuplicate: false,
      duplicateReason: null,
      include: true,
    });
  });

  return {
    candidates: markDuplicates(raw, existingHashes),
    skippedInvalidRows,
  };
}

export function parseBackupJsonToCandidates(
  jsonText: string,
  existingHashes: ReadonlySet<string> = new Set(),
): { candidates: ParsedImportCandidate[]; skippedInvalidRows: number } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("Arquivo JSON inválido ou corrompido.");
  }

  let list: unknown[] = [];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (
    parsed &&
    typeof parsed === "object" &&
    "transactions" in parsed &&
    Array.isArray((parsed as { transactions: unknown }).transactions)
  ) {
    list = (parsed as { transactions: unknown[] }).transactions;
  } else {
    throw new Error(
      "Formato JSON não reconhecido. Envie um backup exportado pelo Meu Bolso ou uma lista de lançamentos.",
    );
  }

  let skippedInvalidRows = 0;
  const raw: ParsedImportCandidate[] = [];

  list.forEach((entry, idx) => {
    if (!entry || typeof entry !== "object") {
      skippedInvalidRows += 1;
      return;
    }
    const obj = entry as Record<string, unknown>;
    if (obj.deleted_at) return; // ignora itens já na lixeira

    const description = sanitizeCellText(
      String(obj.description ?? obj.descricao ?? ""),
    );
    const date = parseFlexibleDate(
      (obj.date ?? obj.data) as string | number | undefined,
    );

    let amountCents: Cents | null = null;
    if (typeof obj.amount_cents === "number" && Number.isSafeInteger(obj.amount_cents)) {
      amountCents = Math.abs(obj.amount_cents);
    } else if (typeof obj.amountCents === "number" && Number.isSafeInteger(obj.amountCents)) {
      amountCents = Math.abs(obj.amountCents);
    } else {
      const signed = parseFlexibleSignedCents(
        (obj.amount ?? obj.valor) as string | number | undefined,
      );
      if (signed !== null) amountCents = Math.abs(signed);
    }

    if (!description || !date || !amountCents || amountCents <= 0) {
      skippedInvalidRows += 1;
      return;
    }

    const rawType = String(obj.type ?? obj.tipo ?? "expense");
    const type: ImportTxType =
      rawType === "income" || rawType === "savings" || rawType === "expense"
        ? rawType
        : inferType(rawType, -amountCents);

    const status: ImportTxStatus =
      obj.status === "pending" ? "pending" : "paid";

    raw.push({
      tempId: `json-${idx}`,
      description,
      date,
      amountCents,
      type,
      categoryName: sanitizeCellText(
        String(obj.category_name ?? obj.categoryName ?? obj.categoria ?? ""),
      ),
      status,
      notes: sanitizeCellText(String(obj.notes ?? obj.observacao ?? "")),
      dedupHash: "",
      isDuplicate: false,
      duplicateReason: null,
      include: true,
    });
  });

  return {
    candidates: markDuplicates(raw, existingHashes),
    skippedInvalidRows,
  };
}
