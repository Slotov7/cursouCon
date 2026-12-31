export type TourViewId =
  | "today"
  | "plan"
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
    title: "Seu ciclo de estudos em um só lugar",
    description:
      "Aqui você organiza o edital, estuda com cronômetro e materiais, resolve questões e acompanha revisões. Seus dados ficam sincronizados na sua conta e acessíveis no PC ou celular via PWA.",
    tip: "Dica: use Ctrl + K a qualquer momento para saltar rápido entre telas.",
    targetView: "today",
    targetSelector: '[data-tour="today-hero-cta"]',
    actionLabel: "Ir para Hoje",
    relatedViews: ["today"],
  },
  {
    id: "plan",
    eyebrow: "Passo 1 · Plano de estudo",
    title: "Cadastre seu concurso e disciplinas",
    description:
      "Adicione o concurso que você vai prestar, crie suas disciplinas manualmente ou use a extração assistida de edital em PDF. Se quiser, monte seu ciclo ou veja a agenda semanal.",
    tip: "Você não precisa preencher tudo agora: basta 1 concurso e 1 disciplina para começar.",
    targetView: "plan",
    targetSelector: '[data-tour="nav-plan"]',
    actionLabel: "Abrir Plano de estudo",
    relatedViews: ["plan"],
  },
  {
    id: "today",
    eyebrow: "Passo 2 · Tela Hoje",
    title: "Abra Hoje e clique em Começar",
    description:
      "A tela Hoje mostra o que estudar agora, suas revisões vencidas e o cronômetro com Pomodoro. Se o dia apertar, você pode adaptar o plano para menos tempo sem perder o histórico.",
    tip: "Pausas não entram no tempo estudado e o progresso é salvo automaticamente.",
    targetView: "today",
    targetSelector: '[data-tour="nav-today"]',
    actionLabel: "Ver tela Hoje",
    relatedViews: ["today"],
  },
  {
    id: "materials",
    eyebrow: "Passo 3 · Materiais e Notas",
    title: "Guarde apostilas, PDFs e resumos",
    description:
      "Importe PDFs para dentro do espaço: eles continuam abrindo mesmo se você apagar o arquivo original. O leitor integrado lembra a página em que você parou e mantém suas notas ao lado.",
    tip: "Você pode vincular o mesmo material a vários assuntos sem duplicar o arquivo.",
    targetView: "materials",
    targetSelector: '[data-tour="nav-materials"]',
    actionLabel: "Abrir Materiais",
    relatedViews: ["materials"],
  },
  {
    id: "practice",
    eyebrow: "Passo 4 · Questões, Cartões e Simulados",
    title: "Pratique e transforme erros em revisão",
    description:
      "Resolva questões objetivas ou discursivas, monte simulados e use o Caderno de Erros. Sempre que errar ou acertar com dúvida, crie um cartão de revisão (flashcard) em um clique.",
    tip: "Cartões de revisão e questões funcionam 100% offline.",
    targetView: "practice",
    targetSelector: '[data-tour="nav-practice"]',
    actionLabel: "Abrir Questões",
    relatedViews: ["practice", "flashcards", "discursive", "simulations"],
  },
  {
    id: "progress",
    eyebrow: "Passo 5 · Progresso, Explorar e Backups",
    title: "Acompanhe sua evolução e proteja seus dados",
    description:
      "Em Progresso você vê tempo líquido, acertos por assunto, conquistas semanais e exporta relatórios CSV. No menu Explorar você busca novos concursos e configura seu perfil de interesse.",
    tip: "Use o botão de backup no topo para guardar uma cópia segura dos seus estudos.",
    targetView: "progress",
    targetSelector: '[data-tour="header-data-actions"]',
    actionLabel: "Ver Progresso",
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
