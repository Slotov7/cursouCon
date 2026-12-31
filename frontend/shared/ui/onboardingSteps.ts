export type TourViewId =
  | "today"
  | "plan"
  | "cycle"
  | "notice"
  | "materials"
  | "practice"
  | "flashcards"
  | "discursive"
  | "simulations"
  | "progress"
  | "explore"
  | "settings";

export type OnboardingStep = {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  tip: string;
  targetView: TourViewId;
  targetSelector?: string;
  actionLabel: string;
  relatedViews: TourViewId[];
};

export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  {
    id: "welcome",
    eyebrow: "Bem-vindo ao CursouCon",
    title: "Sua preparação sincronizada em um só lugar",
    description:
      "Organize disciplinas, estude com cronômetro líquido, revise automaticamente (1 · 7 · 30 dias), pratique questões e acompanhe seu desempenho. Tudo fica salvo na sua conta no banco de dados e sincroniza entre PC, celular e tablet.",
    tip: "Dica: use Ctrl + K para saltar rápido entre telas e o botão « no topo da sidebar para ganhar mais espaço.",
    targetView: "today",
    targetSelector: '[data-tour="today-hero-cta"]',
    actionLabel: "Ir para Hoje",
    relatedViews: ["today"],
  },
  {
    id: "plan",
    eyebrow: "Passo 1 · Disciplinas",
    title: "Cadastre matérias ou importe um edital pronto",
    description:
      "Digite uma disciplina na barra rápida ou use Modelos prontos (INSS, PF, PRF, Tribunais, Receita, OAB, ENEM) em 1 clique. Clique em qualquer disciplina para abrir o Hub completo dela com assuntos, questões, materiais, notas e flashcards.",
    tip: "Você não precisa configurar concurso nem pesos antes: basta adicionar a primeira disciplina.",
    targetView: "plan",
    targetSelector: '[data-tour="nav-plan"]',
    actionLabel: "Abrir Disciplinas",
    relatedViews: ["plan"],
  },
  {
    id: "today",
    eyebrow: "Passo 2 · Hoje e Rotina",
    title: "Estude agora ou fixe sua rotina semanal",
    description:
      "Na tela Hoje você pode clicar em Estudar agora para disparar o cronômetro na hora, ou configurar sua Rotina semanal (Seg–Dom) para cada matéria aparecer automaticamente no dia certo. Ao concluir, as revisões espaçadas são agendadas sozinhas.",
    tip: "O Pomodoro funciona com qualquer tempo digitado (ex.: 40 min) e pausa/retoma sem misturar pausas nas horas líquidas.",
    targetView: "today",
    targetSelector: '[data-tour="nav-today"]',
    actionLabel: "Ver tela Hoje",
    relatedViews: ["today"],
  },
  {
    id: "cycle-notice",
    eyebrow: "Passo 3 · Ciclo e Edital",
    title: "Ciclo contínuo e extração de edital em PDF",
    description:
      "Em Ciclo você monta sua rotação contínua de estudos com o Gerador rápido por nível de conhecimento (0–10). Em Edital você registra regras da prova, pesos por disciplina e extrai o Conteúdo Programático direto de um PDF.",
    tip: "Na Biblioteca você também centraliza links de aulas, apostilas e anotações ligadas às disciplinas.",
    targetView: "cycle",
    targetSelector: '[data-tour="nav-cycle"]',
    actionLabel: "Abrir Ciclo",
    relatedViews: ["cycle", "notice", "materials"],
  },
  {
    id: "practice",
    eyebrow: "Passo 4 · Treino",
    title: "Questões, Simulados e Flashcards",
    description:
      "Em Questões resolva baterias Objetivas ou Discursivas com atalhos de teclado e Caderno de Erros. Em Simulados faça provas cronometradas ou registre simulados externos com curva de evolução. Em Flashcards revise com repetição espaçada.",
    tip: "Ative o envio automático de erros ao Caderno de Erros em Configurações para nunca perder uma questão difícil.",
    targetView: "practice",
    targetSelector: '[data-tour="nav-practice"]',
    actionLabel: "Abrir Questões",
    relatedViews: ["practice", "flashcards", "discursive", "simulations"],
  },
  {
    id: "progress",
    eyebrow: "Passo 5 · Desempenho, Concursos e Configurações",
    title: "Acompanhe metas, prazos e personalize o app",
    description:
      "Em Desempenho filtre por 7d, 30d, 90d ou Tudo para ver horas líquidas, eficiência, distribuição por categoria (Teoria, Questões, Revisão, Lei seca) e metas. Em Concursos acompanhe prazos e em Configurações ajuste metas, revisões e tema com prévia ao vivo.",
    tip: "Todas as suas configurações e progresso ficam salvos na conta — basta fazer login em outro aparelho para continuar.",
    targetView: "progress",
    targetSelector: '[data-tour="nav-progress"]',
    actionLabel: "Ver Desempenho",
    relatedViews: ["progress", "explore", "settings"],
  },
];

export function initialStepIndexForView(view: TourViewId): number {
  const exactIndex = ONBOARDING_STEPS.findIndex(
    (step, index) => index > 0 && step.relatedViews.includes(view),
  );
  return exactIndex >= 0 ? exactIndex : 0;
}

export function tourStorageKey(workspaceId: string): string {
  return `cursoucon:onboarding-tour-seen:v1:${workspaceId}`;
}

export function hasSeenOnboardingTour(
  workspaceId: string,
  storage: Pick<Storage, "getItem"> | null,
): boolean {
  if (!storage) return true;
  try {
    return storage.getItem(tourStorageKey(workspaceId)) === "1";
  } catch {
    return true;
  }
}

export function markOnboardingTourSeen(
  workspaceId: string,
  storage: Pick<Storage, "setItem"> | null,
): void {
  if (!storage) return;
  try {
    storage.setItem(tourStorageKey(workspaceId), "1");
  } catch {
    // Ignora falha de armazenamento local para não bloquear o uso do app.
  }
}
