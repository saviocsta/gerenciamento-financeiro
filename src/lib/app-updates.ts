/**
 * Catálogo central de versões, novidades ("O que mudou") e metadados
 * de atualização do aplicativo Android (Meu Bolso).
 *
 * Ao lançar uma nova versão, adicione a entrada no topo de `APP_CHANGELOG`
 * e atualize `CURRENT_APP_VERSION`: o modal de novidades no app, a tela Conta
 * e o arquivo `android-version.json` do GitHub Releases são atualizados automaticamente.
 */

export interface AppReleaseEntry {
  version: string;
  date: string; // YYYY-MM-DD
  title: string;
  highlights: readonly string[];
}

export interface AndroidRemoteRelease {
  versionCode: number;
  versionName: string;
  publishedAt: string | null;
  downloadUrl: string;
  releaseUrl: string;
  notes: string[];
}

export interface AppVersionApiResponse {
  webVersion: string;
  latestRelease: AppReleaseEntry;
  changelog: readonly AppReleaseEntry[];
  android: AndroidRemoteRelease | null;
  fallbackDownloadUrl: string;
  fallbackReleaseUrl: string;
  checkedAt: string;
}

export const CURRENT_APP_VERSION = "2.4.2";

export const ANDROID_RELEASE_TAG = "android-latest";
export const ANDROID_REPO_SLUG = "saviocsta/gerenciamento-financeiro";
export const ANDROID_APK_DOWNLOAD_URL = `https://github.com/${ANDROID_REPO_SLUG}/releases/download/${ANDROID_RELEASE_TAG}/MeuBolso-Android.apk`;
export const ANDROID_VERSION_JSON_URL = `https://github.com/${ANDROID_REPO_SLUG}/releases/download/${ANDROID_RELEASE_TAG}/android-version.json`;
export const ANDROID_RELEASE_PAGE_URL = `https://github.com/${ANDROID_REPO_SLUG}/releases/tag/${ANDROID_RELEASE_TAG}`;

export const LAST_SEEN_VERSION_STORAGE_KEY = "meubolso:last-seen-version";
export const DISMISSED_ANDROID_BUILD_STORAGE_KEY =
  "meubolso:dismissed-android-build";
export const OPEN_WHATS_NEW_EVENT = "meubolso:open-whats-new";

export const APP_CHANGELOG: readonly AppReleaseEntry[] = [
  {
    version: "2.4.2",
    date: "2026-12-04",
    title: "Barra inferior em cápsula translúcida ultra-compacta com '+' central",
    highlights: [
      "Barra inferior redesenhada em formato de cápsula translúcida ultra-compacta (48dp) com brilho suave em degradê.",
      "Botão '+' integrado diretamente no centro da barra inferior, liberando mais espaço livre para o conteúdo.",
      "Aba ativa exibida em pílula horizontal compacta (ícone + nome) e abas inativas apenas com ícone discreto; Contas segue clean no cabeçalho.",
    ],
  },
  {
    version: "2.4.1",
    date: "2026-12-04",
    title: "Navegação clássica mais compacta com Contas bem clean no topo",
    highlights: [
      "Volta ao fluxo clássico mais prático com barra inferior compacta de 4 abas (Início, Salário, Gastos e Previsão) e botão '+' direto.",
      "Removida a aba Contas do menu inferior e adicionado um atalho discreto e clean para Contas no cabeçalho superior.",
      "Mantidos o seletor compacto de data (dd/mm/aaaa), o seletor de dia do mês (1 a 31), o Assistente IA revisado e o guia de introdução para novos usuários.",
    ],
  },
  {
    version: "2.4.0",
    date: "2026-12-03",
    title: "Navegação única no '+', calendário compacto, IA direta sem Markdown e guia para novos usuários",
    highlights: [
      "Nova navegação sem barra inferior: botão único '+' no canto inferior direito abrindo Gasto, Renda, Gasto no cartão, Meta e Mais (Previsão, Contas, Relatórios, Categorias, Assistente IA e Configurações), além do nome da tela tocável no topo e setas de mês sincronizadas.",
      "Seletor compacto de data em dd/mm/aaaa com ícone de calendário, atalhos Hoje e Ontem sempre visíveis, digitação com validação inline e seletor dedicado de dia do mês (1 a 31) para faturas e assinaturas.",
      "Assistente IA revisado: usa apenas os números reais do motor financeiro (sem inventar valores), responde 'posso comprar/assinar' com Sim/Não/Depende + 1 frase objetiva, mantém contexto entre turnos (ex.: 'e no PicPay?'), remove Markdown visível e avisa sem inventar resposta quando estiver offline.",
      "Guia de introdução interativo para novos usuários explicando Saldo atual, cadastro da primeira conta bancária, menu '+', seletor de datas/cartões e Assistente IA, acessível novamente em Configurações.",
    ],
  },
  {
    version: "2.3.1",
    date: "2026-12-03",
    title: "Correção ao salvar contas bancárias em perfis novos e foco no Saldo atual",
    highlights: [
      "Correção crítica no Android para perfis novos: ao criar ou abrir o aplicativo pela primeira vez, o planejamento padrão é garantido automaticamente online e offline, evitando que o salvamento de uma nova conta bancária fosse ignorado.",
      "Modal 'Nova conta bancária' melhorado: ajusta altura com teclado aberto (rolagem e padding automático), usa data em dd/mm/aaaa e valida o nome do banco diretamente no campo.",
      "Interface simplificada no Android (Início, Salário, Widget e Assistente) e na Web: removido 'Disponível por dia', deixando em destaque apenas o seu Saldo atual.",
    ],
  },
  {
    version: "2.3.0",
    date: "2026-12-03",
    title: "Novo visual esmeralda, Tema Claro/Escuro, Metas, Salário corrigido e Novo lançamento reorganizado",
    highlights: [
      "Formulário 'Novo lançamento' reorganizado: valor em destaque com R$ fixo no topo e teclado numérico, seções Quanto / Quando / Como pagou / Onde / Categoria, data em dd/mm/aaaa com atalhos Hoje e Ontem, Pendente/Pago ao lado da data, remoção de 'Pix no crédito', cartão de crédito ocultando Conta, campos próprios para Parcelado e Assinatura, grade de categorias em 3 colunas iguais e botão Salvar sempre ativo destacando erros no campo.",
      "Correção na aba Salário: tocar no botão '+' agora abre diretamente 'Novo evento de renda' em vez de gastos.",
      "Novo visual e mais gráficos: alerta de vencimento próximo e mini sparkline no Início, distribuição semanal (S1–S4) em Salário, rosca de Gastos por categoria em Gastos, Metas financeiras com anel de progresso circular em Contas e alternador de Tema Escuro/Claro em Configurações.",
    ],
  },
  {
    version: "2.2.0",
    date: "2026-12-03",
    title: "Paridade 100% completa no App Nativo: Parcelas Nx, CLT, Relatórios, IA, Categorias e Lembretes",
    highlights: [
      "Gastos completo: parcelamento em até 420x, painel de filtros (tipo, status e categoria), lixeira para restaurar/excluir definitivo e leitura de comprovante por foto da galeria com IA.",
      "Contas, Cartões e Categorias: editar/excluir contas e cartões, ajustar saldo, transferir entre contas, vincular lançamentos antigos, teto pessoal (80%/100%), fatura manual futura, melhor cartão do dia e aba completa de Categorias com limites mensais.",
      "Salário e CLT: criar/editar/excluir regras de salário com calculadora CLT automática (INSS, IRRF, descontos e empréstimo consignado) e confirmação de recebimento de eventos previstos.",
      "Novas telas nativas: Relatórios com gráfico de rosca animado + comparativo com mês anterior e Assistente Financeiro IA (online + análise local offline).",
      "Configurações avançadas: criar/arquivar planejamentos, feriados locais, lembretes agendados de vencimento e importar/exportar extratos (CSV, OFX e JSON).",
    ],
  },
  {
    version: "2.1.0",
    date: "2026-12-03",
    title: "Design refinado, correções visuais, animações 120fps e atualizador nativo",
    highlights: [
      "Visual mais profundo e contrastado: cards hero com gradiente sutil, cartões de crédito com cor e brilho da bandeira/banco, busca compacta alinhada e correção dos ícones da barra de status e posição do botão '+' sobre a navegação por gestos.",
      "Animações e transições nativas em 60/120fps: transição direcional inteligente entre as 5 abas, pílula deslizante em mola na barra inferior e nos seletores (Contas/Cartões, 6/12 meses), números financeiros com contagem fluida e retorno tátil (haptic).",
      "Gráfico de Previsão desenhado com curva suave animada, cards mensais com expansão fluida, troca de mês deslizante, ícone de sincronização girando ao vivo e ripple arredondado perfeito em todos os cards.",
      "Atualizador 100% nativo dentro do app: baixa futuras versões com barra de progresso real e abre direto o instalador do Android sem depender do Chrome.",
    ],
  },
  {
    version: "2.0.0",
    date: "2026-12-03",
    title: "Meu Bolso 2.0 — App Android 100% Nativo, Offline-First e Instantâneo",
    highlights: [
      "Reescrito 100% em Kotlin + Jetpack Compose + Material 3: abertura instantânea, troca de abas em 0ms e fluidez nativa de 60/120fps sem WebView.",
      "Funciona 100% offline com banco local SQLite (Room): consulte saldos, crie/edite gastos, marque contas pagas e lance compras no cartão sem internet, com sincronização automática bidirecional ao reconectar.",
      "Mesmas regras financeiras exatas do site: Em conta hoje + Disponível por dia unificados, compras no cartão com status \"No cartão\" → \"Paga\", faturas consolidadas, assinaturas com data fixa e estorno/crédito na fatura.",
      "Lançamento rápido por frase natural totalmente offline (ex.: \"Mercado 87,50 no Nubank\", \"Netflix 39,90 assinatura todo dia 15\") e calendário financeiro mensal interativo.",
      "Recursos nativos exclusivos do Android: bloqueio por biometria/PIN real, leitura opcional de notificações bancárias (Nubank, PicPay, Inter, Itaú e outros) 100% no aparelho com aprovação em 1 toque e Widget nativo \"Disponível por dia\" atualizado em tempo real.",
      "Atualiza direto por cima do APK anterior mantendo sua conta e todos os seus dados sincronizados com o site.",
    ],
  },
  {
    version: "1.7.0",
    date: "2026-12-01",
    title: "Animações fluidas em 60fps no Android, PC e site",
    highlights: [
      "Sistema único de curvas e tempos (toque 120ms, telas e painéis 240–280ms, valores e gráficos até 550ms), sempre respeitando \"Reduzir animações\".",
      "Navegação direcional entre telas seguindo a ordem do menu, destaque deslizante no menu inferior e abas internas com indicador deslizante.",
      "Toque responsivo (0,97) em todos os botões e cards, botão \"+\" com rotação suave, botão Salvar com carregamento/check/tremor de erro e olho de privacidade sem revelar números.",
      "Painéis com subida em mola, blur gradual e fechamento pela alça; pop-ups, calendários e seletores com escala suave; chaves e campos condicionais animados.",
      "Listas com entrada escalonada sem repetir ao atualizar, detalhes expansíveis, ações coloridas ao deslizar lançamentos e check desenhado ao marcar como pago.",
      "Valores com contagem animada apenas quando mudam, barras de limite/ciclo progressivas, carrossel de cartões com destaque central, deslizamento ao trocar de mês e gráficos animados com destaque de fatia.",
      "Splash com logo animado sem atrasar a abertura, skeleton com brilho suave, indicador de digitação na IA, avisos flutuantes que não empurram a tela e transições no primeiro uso.",
    ],
  },
  {
    version: "1.6.0",
    date: "2026-12-01",
    title: "Ciclo de salário preciso, faturas por vencimento, painéis travados e biometria corrigida",
    highlights: [
      "Próximo pagamento e ciclo corrigidos: Início e Salário agora consideram todas as datas de renda (incluindo quinzenas) para calcular dias restantes, contas pendentes e Disponível por dia.",
      "Faturas sempre pelo mês de vencimento (ex.: \"Fatura de jan/27\" e \"mar/27\"): informar fatura futura pede só cartão, mês e valor, sem reclassificação pelo fechamento.",
      "Assinaturas no cartão: pedem o dia da cobrança, entram na fatura conforme o fechamento e só ocupam limite quando o dia chegar (futuras ficam como previsão por mês); parcelas e faturas futuras continuam ocupando limite.",
      "Contagem única sem duplicidade: ao lançar uma compra num mês com fatura informada, o app pergunta se ela já está incluída; marcar fatura como paga libera o limite.",
      "Eventos marcados como \"Previsto\" em datas passadas não entram no saldo realizado e pedem confirmação de recebimento.",
      "Rolagem independente e trava do fundo em todos os painéis (inclusive Android WebView), forma de pagamento separando Pix / Cartão de crédito / Pix no crédito e botão \"+\" contextual em Gastos e Salário.",
      "Ocultar valores agora cobre Eventos, painéis, lembretes/notificações e widget; correção da detecção de biometria e bloqueio de tela no Android.",
    ],
  },
  {
    version: "1.5.0",
    date: "2026-12-01",
    title: "Contas, Cartões coloridos, Widget, Biometria, Lembretes e Abertura Direta",
    highlights: [
      "Abertura direta no APK: vai direto ao Início (ou login) sem exibir a página de apresentação e sem perder a sessão quando faltar internet.",
      "Contas bancárias com saldo válido a partir da data escolhida, ajuste de saldo, transferências sem duplicar gastos e vínculo opcional de lançamentos antigos.",
      "Cartões com cor personalizada, barra de limite usado e disponível, faturas (aberta/fechada/paga/atrasada), pagamento total ou parcial, teto pessoal (80%/100%), simulador e melhor cartão do dia.",
      "Painéis com efeito de vidro, formulário único de cartão em todo o app e ajuste automático de tela quando o teclado abrir.",
      "Novos recursos nativos no Android: Widget 'Disponível por dia' + botão '+' (respeitando ocultar valores), atalho 'Novo gasto' ao segurar o ícone, biometria ao abrir o app e lembretes de contas e faturas.",
      "Paridade de saldo entre meses: sobra acumulada do mês anterior passa automaticamente para o mês seguinte em Início, Gastos, Previsão e IA.",
    ],
  },
  {
    version: "1.4.0",
    date: "2026-11-30",
    title: "Visual totalmente renovado em todas as telas + correções importantes",
    highlights: [
      "Tela de Gastos mais limpa: card único de saldo com rótulo dinâmico (\"Saldo dos pagos\"), filtros recolhidos em painel de baixo para cima, mês simplificado, detalhes de salário ao tocar em \"Entradas ›\" e lixeira no topo.",
      "Salário e Renda em 3 abas (Resumo, Rendas e Eventos), cadastro de renda em 3 etapas com opções avançadas recolhidas e Feriados movidos para Configurações.",
      "Previsão redesenhada: alerta compacto de saldo negativo, gráfico com rótulos \"jun/27\" sem cortes, simulador recolhido no botão \"Simular\" e lista de meses expansível.",
      "Assistente IA em tela cheia sem rolagem dupla, 1 sugestão em destaque com \"Ver todas\", aviso de segurança no ícone ⓘ e categorização movida para Configurações.",
      "Início mais direto: 1 card único destacando \"Disponível por dia\", lista compacta de ferramentas e setas de reordenação escondidas atrás de \"Editar tela\".",
      "Correções: números da Previsão 100% alinhados com o chat da IA, sugestões da IA agora ignoram parcelas fixas assumidas (como parcela de moto) e correções em múltiplos empréstimos CLT.",
    ],
  },
  {
    version: "1.3.0",
    date: "2026-11-30",
    title: "Valor exato na quinzena e atualizações dentro do app",
    highlights: [
      "Valor exato (R$) na 1ª quinzena: na tela de Salário agora você pode escolher entre porcentagem (%) ou digitar o valor exato recebido na 1ª quinzena.",
      "Aviso automático de nova versão no app Android: quando sair atualização, aparece uma notificação no app para baixar e instalar por cima sem precisar pedir link.",
      "Botão \"Procurar por atualizações\" na tela Conta para checar manualmente a qualquer momento.",
      "Resumo automático de novidades (\"O que mudou\") exibido assim que o Meu Bolso é atualizado.",
      "Assinatura oficial fixa no APK Android para instalar futuras atualizações por cima sem perder dados.",
    ],
  },
  {
    version: "1.2.0",
    date: "2026-11-29",
    title: "App Android oficial e navegação renovada",
    highlights: [
      "Aplicativo Android oficial com login Google integrado via navegador seguro.",
      "Menu lateral e barra inferior em formato pílula com efeito blur e animações suaves.",
    ],
  },
  {
    version: "1.1.0",
    date: "2026-11-28",
    title: "Salário CLT completo, empréstimos e aumentos agendados",
    highlights: [
      "Cálculo automático de salário CLT (INSS, IRRF, descontos da empresa e múltiplos empréstimos consignados com início e término).",
      "Agendamento de aumentos salariais futuros e regra automática de férias.",
    ],
  },
];

export function getLatestRelease(): AppReleaseEntry {
  return APP_CHANGELOG[0]!;
}

export function isTrustedReleaseUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    if (parsed.hostname !== "github.com") return false;
    return parsed.pathname.startsWith(`/${ANDROID_REPO_SLUG}/releases/`);
  } catch {
    return false;
  }
}

export function parseAndroidVersionManifest(
  raw: unknown,
): AndroidRemoteRelease | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  const versionCode =
    typeof obj.versionCode === "number" &&
    Number.isSafeInteger(obj.versionCode) &&
    obj.versionCode > 0
      ? obj.versionCode
      : typeof obj.versionCode === "string" && /^\d+$/.test(obj.versionCode.trim())
        ? Number(obj.versionCode.trim())
        : 0;

  if (!Number.isSafeInteger(versionCode) || versionCode <= 0) {
    return null;
  }

  const versionName =
    typeof obj.versionName === "string" && obj.versionName.trim().length > 0
      ? obj.versionName.trim().slice(0, 40)
      : String(versionCode);

  const downloadUrl =
    typeof obj.downloadUrl === "string" && isTrustedReleaseUrl(obj.downloadUrl)
      ? obj.downloadUrl
      : ANDROID_APK_DOWNLOAD_URL;

  const releaseUrl =
    typeof obj.releaseUrl === "string" && isTrustedReleaseUrl(obj.releaseUrl)
      ? obj.releaseUrl
      : ANDROID_RELEASE_PAGE_URL;

  const publishedAt =
    typeof obj.publishedAt === "string" && obj.publishedAt.trim().length > 0
      ? obj.publishedAt.trim().slice(0, 40)
      : null;

  const notes = Array.isArray(obj.notes)
    ? obj.notes
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter((item) => item.length > 0)
        .slice(0, 12)
    : [];

  return {
    versionCode,
    versionName,
    publishedAt,
    downloadUrl,
    releaseUrl,
    notes,
  };
}

export function hasNewerAndroidVersion(
  installedVersionCode: number | null | undefined,
  remoteVersionCode: number | null | undefined,
): boolean {
  if (
    typeof installedVersionCode !== "number" ||
    !Number.isFinite(installedVersionCode) ||
    installedVersionCode <= 0
  ) {
    return false;
  }
  if (
    typeof remoteVersionCode !== "number" ||
    !Number.isFinite(remoteVersionCode) ||
    remoteVersionCode <= 0
  ) {
    return false;
  }
  return remoteVersionCode > installedVersionCode;
}

export function shouldShowWhatsNew(
  lastSeenVersion: string | null | undefined,
  currentVersion: string = CURRENT_APP_VERSION,
): boolean {
  return (lastSeenVersion ?? "").trim() !== currentVersion.trim();
}
