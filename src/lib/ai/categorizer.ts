/**
 * Categorizador determinístico que aprende com as correções do usuário
 * por planejamento, combinado com dicionário brasileiro de fallback.
 */

import { stripAccents } from "@/lib/import-export/parse";

export interface LearnedRuleInput {
  pattern: string;
  categoryId: string;
  hits: number;
}

export interface CategoryLookupInput {
  id: string;
  name: string;
  kind: "expense" | "income" | "savings";
}

const STOPWORDS = new Set([
  "pix",
  "ted",
  "doc",
  "compra",
  "pagamento",
  "pagto",
  "debito",
  "credito",
  "cartao",
  "fatura",
  "parcela",
  "mensal",
  "da",
  "de",
  "do",
  "das",
  "dos",
  "em",
  "no",
  "na",
  "para",
  "com",
]);

const BUILTIN_HINTS: { keywords: string[]; categoryHints: string[] }[] = [
  {
    keywords: [
      "mercado",
      "supermercado",
      "atacadao",
      "assai",
      "carrefour",
      "pao de acucar",
      "padaria",
      "ifood",
      "restaurante",
      "lanchonete",
      "acougue",
      "hortifruti",
      "cafe",
    ],
    categoryHints: ["alimentacao", "mercado", "supermercado"],
  },
  {
    keywords: [
      "aluguel",
      "condominio",
      "energia",
      "enel",
      "cemig",
      "copel",
      "light",
      "agua",
      "sabesp",
      "sanepar",
      "gas",
      "comgas",
      "iptu",
      "internet",
      "vivo fibra",
      "claro",
    ],
    categoryHints: ["moradia", "casa", "contas"],
  },
  {
    keywords: [
      "uber",
      "99",
      "combustivel",
      "posto",
      "gasolina",
      "etanol",
      "estacionamento",
      "pedagio",
      "sem parar",
      "metro",
      "onibus",
      "bilhete unico",
      "ipva",
    ],
    categoryHints: ["transporte", "mobilidade", "carro"],
  },
  {
    keywords: [
      "farmacia",
      "drogasil",
      "droga raia",
      "pague menos",
      "unimed",
      "amil",
      "sulamerica",
      "medico",
      "dentista",
      "exame",
      "laboratorio",
      "consulta",
      "academia",
    ],
    categoryHints: ["saude", "bem-estar"],
  },
  {
    keywords: [
      "escola",
      "faculdade",
      "curso",
      "alura",
      "udemy",
      "livro",
      "papelaria",
      "mensalidade",
      "ingles",
    ],
    categoryHints: ["educacao", "estudos"],
  },
  {
    keywords: [
      "netflix",
      "spotify",
      "disney",
      "prime video",
      "hbo",
      "cinema",
      "show",
      "teatro",
      "steam",
      "playstation",
      "xbox",
      "viagem",
      "hotel",
    ],
    categoryHints: ["lazer", "assinaturas", "entretenimento"],
  },
  {
    keywords: ["salario", "holerite", "pro-labore", "freelance", "dividendos", "reembolso"],
    categoryHints: ["salario", "renda", "receita"],
  },
];

/**
 * Extrai um padrão normalizado reutilizável a partir da descrição de um lançamento.
 */
export function extractPatternFromDescription(description: string): string {
  const cleaned = stripAccents(description)
    .replace(/\b\d+\s*\/\s*\d+\b/g, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "";

  const tokens = cleaned
    .split(" ")
    .filter((tok) => tok.length >= 2 && !/^\d+$/.test(tok) && !STOPWORDS.has(tok));

  if (tokens.length === 0) {
    return cleaned.slice(0, 40);
  }
  return tokens.slice(0, 3).join(" ").slice(0, 60);
}

/**
 * Sugere uma categoria para uma descrição usando:
 * 1) Regras aprendidas do usuário neste planejamento (prioridade por hits e tamanho do padrão)
 * 2) Dicionário brasileiro de estabelecimentos comuns (fallback)
 */
export function suggestCategoryForDescription(
  description: string,
  learnedRules: readonly LearnedRuleInput[],
  categories: readonly CategoryLookupInput[],
): { categoryId: string; source: "learned" | "builtin"; matchedPattern: string } | null {
  const normDesc = stripAccents(description);
  if (!normDesc) return null;

  const validCatIds = new Set(categories.map((c) => c.id));

  // 1. Regras aprendidas ordenadas por quantidade de usos (hits) e especificidade
  const sortedRules = [...learnedRules]
    .filter((r) => validCatIds.has(r.categoryId) && r.pattern.trim().length >= 2)
    .sort((a, b) => {
      if (b.hits !== a.hits) return b.hits - a.hits;
      return b.pattern.length - a.pattern.length;
    });

  for (const rule of sortedRules) {
    const normPattern = stripAccents(rule.pattern);
    if (normDesc.includes(normPattern)) {
      return {
        categoryId: rule.categoryId,
        source: "learned",
        matchedPattern: rule.pattern,
      };
    }
  }

  // 2. Fallback embutido em português
  const normCats = categories.map((c) => ({
    id: c.id,
    normName: stripAccents(c.name),
  }));

  for (const hint of BUILTIN_HINTS) {
    const matchedKw = hint.keywords.find((kw) => normDesc.includes(kw));
    if (!matchedKw) continue;

    const matchedCat = normCats.find((c) =>
      hint.categoryHints.some((ch) => c.normName.includes(ch)),
    );
    if (matchedCat) {
      return {
        categoryId: matchedCat.id,
        source: "builtin",
        matchedPattern: matchedKw,
      };
    }
  }

  return null;
}
