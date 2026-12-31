import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactElement } from "react";
import { api, isWebRuntime, type AppPreferences, type AuthUser, type DailyPlan, type StudyPlan, type WorkspaceSummary } from "../shared/api";
import { WebAuthView } from "../features/auth/WebAuthView";
import { useThemePreference } from "../shared/ui/theme";
import { dateKeyForTimezone } from "../shared/date";
import { TodayView } from "../features/today/TodayView";
import { usePersistentPomodoro } from "../features/today/usePersistentPomodoro";
import { CommandPalette } from "../shared/ui/CommandPalette";
import { PwaStatusBar } from "../shared/ui/PwaStatusBar";

const PlanView = lazy(() => import("../features/plan/PlanView").then((m) => ({ default: m.PlanView })));
const MaterialsView = lazy(() => import("../features/materials/MaterialsView").then((m) => ({ default: m.MaterialsView })));
const ProgressView = lazy(() => import("../features/progress/ProgressView").then((m) => ({ default: m.ProgressView })));
const PracticeView = lazy(() => import("../features/practice/PracticeView").then((m) => ({ default: m.PracticeView })));
const SimulationsView = lazy(() => import("../features/simulations/SimulationsView").then((m) => ({ default: m.SimulationsView })));
const DiscursiveView = lazy(() => import("../features/discursive/DiscursiveView").then((m) => ({ default: m.DiscursiveView })));
const ExploreView = lazy(() => import("../features/explore/ExploreView").then((m) => ({ default: m.ExploreView })));
const SettingsView = lazy(() => import("../features/settings/SettingsView").then((m) => ({ default: m.SettingsView })));
const FlashcardsView = lazy(() => import("../features/flashcards/FlashcardsView").then((m) => ({ default: m.FlashcardsView })));
import { OnboardingTour } from "../shared/ui/OnboardingTour";
import {
  initialStepIndexForView,
  markOnboardingTourSeen,
} from "../shared/ui/onboardingSteps";

import {
  BrandLockup,
  BrandMark,
  IconExplore,
  IconFlashcards,
  IconMaterials,
  IconPlan,
  IconPractice,
  IconProgress,
  IconSettings,
  IconSimulation,
  IconToday,
  IconWriting,
  ThemeToggle,
} from "../shared/ui/primitives";

type ViewId = "today" | "plan" | "materials" | "practice" | "flashcards" | "discursive" | "simulations" | "progress" | "explore" | "settings";
type PlanEntryAction = "preparation" | "subject" | "task";

const navigation: Array<{
  id: ViewId;
  label: string;
  note: string;
  badge?: string;
  icon: (props: { className?: string }) => ReactElement;
}> = [
  { id: "today", label: "Hoje", note: "sua próxima ação", icon: IconToday },
  { id: "plan", label: "Plano de estudo", note: "organize o que estudar", icon: IconPlan },
  { id: "progress", label: "Progresso", note: "acompanhe seus estudos", icon: IconProgress },
  { id: "materials", label: "Materiais", note: "apostilas & pdfs", icon: IconMaterials },
  { id: "practice", label: "Questões", note: "pratique questões", icon: IconPractice },
  { id: "flashcards", label: "Cartões de revisão", note: "revise o que estudou", icon: IconFlashcards },
  { id: "discursive", label: "Questões discursivas", note: "pratique respostas abertas", icon: IconWriting },
  { id: "simulations", label: "Simulados", note: "treine com uma prova", icon: IconSimulation },
  { id: "explore", label: "Explorar", note: "concursos e prazos", icon: IconExplore },
  { id: "settings", label: "Configurações", note: "preferências e conta", icon: IconSettings },
];

const practiceSubViews: Array<{ id: ViewId; label: string }> = [
  { id: "practice", label: "Questões" },
  { id: "simulations", label: "Simulados" },
  { id: "flashcards", label: "Cartões de revisão" },
  { id: "discursive", label: "Discursivas" },
];
const practiceSubViewIds = new Set<ViewId>(practiceSubViews.map((item) => item.id));
const primaryNavigation = [
  navigation.find((item) => item.id === "today")!,
  navigation.find((item) => item.id === "plan")!,
  navigation.find((item) => item.id === "materials")!,
  { ...navigation.find((item) => item.id === "practice")!, label: "Praticar", note: "questões, simulados, cartões e discursivas" },
  navigation.find((item) => item.id === "progress")!,
  navigation.find((item) => item.id === "explore")!,
];

const DEFAULT_APP_PREFERENCES: AppPreferences = {
  theme: "dark",
  reducedMotion: false,
  highContrast: false,
  timezone: "system",
  gamificationVisible: false,
};

export function App() {
  const { theme, setTheme } = useThemePreference();
  const webMode = isWebRuntime();
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(!webMode);
  const [authError, setAuthError] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceSummary | null>(null);
  const [activeView, setActiveView] = useState<ViewId>("today");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [appPreferences, setAppPreferences] = useState<AppPreferences>(DEFAULT_APP_PREFERENCES);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [preferencesError, setPreferencesError] = useState<string | null>(null);
  const themeSaveInFlight = useRef(false);

  useEffect(() => {
    if (!webMode) return;
    let cancelled = false;
    void api.getCurrentUser()
      .then((user) => {
        if (!cancelled) {
          setAuthUser(user);
          setAuthError(null);
        }
      })
      .catch((operationError: unknown) => {
        if (!cancelled) {
          setAuthUser(null);
          setAuthError(api.getDesktopErrorMessage(operationError));
        }
      })
      .finally(() => {
        if (!cancelled) setAuthChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, [webMode]);

  useEffect(() => {
    if (webMode && !authUser) {
      setPreferencesLoaded(false);
      return;
    }
    let cancelled = false;
    setPreferencesLoaded(false);
    void api.getAppPreferences()
      .then((loadedPreferences) => {
        if (!cancelled) {
          setAppPreferences(loadedPreferences);
          setTheme(loadedPreferences.theme);
        }
      })
      .catch((operationError: unknown) => {
        if (!cancelled) {
          setPreferencesError(api.getDesktopErrorMessage(operationError));
        }
      })
      .finally(() => {
        if (!cancelled) setPreferencesLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [authUser, setTheme, webMode]);

  const handleToggleTheme = () => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    // When not authenticated (e.g. on WebAuthView), toggle locally without hitting PUT /api/preferences
    if (!authUser) {
      setTheme(nextTheme);
      setAppPreferences((current) => ({ ...current, theme: nextTheme }));
      return;
    }
    if (!preferencesLoaded || themeSaveInFlight.current) return;
    themeSaveInFlight.current = true;
    setPreferencesError(null);
    void api.saveAppPreferences({
      ...appPreferences,
      theme: nextTheme,
    })
      .then((saved) => {
        setAppPreferences(saved);
        setTheme(saved.theme);
      })
      .catch((operationError: unknown) => {
        setPreferencesError(api.getDesktopErrorMessage(operationError));
      })
      .finally(() => {
        themeSaveInFlight.current = false;
      });
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // Clear local session state even if network fails
    } finally {
      setAuthUser(null);
      setAuthError(null);
      setWorkspace(null);
      setAppPreferences(DEFAULT_APP_PREFERENCES);
      setPreferencesLoaded(false);
      setPreferencesError(null);
      setActiveView("today");
      setError(null);
    }
  };

  useLayoutEffect(() => {
    document.documentElement.classList.toggle("reduce-motion", appPreferences.reducedMotion);
    document.documentElement.classList.toggle("high-contrast", appPreferences.highContrast);
  }, [appPreferences.reducedMotion, appPreferences.highContrast]);

  useEffect(() => {
    if (webMode && (!authChecked || !authUser)) {
      if (authChecked) setIsLoading(false);
      return;
    }
    let cancelled = false;
    setIsLoading(true);

    api.getActiveWorkspace()
      .then((activeWorkspace) => {
        if (!cancelled) {
          setWorkspace(activeWorkspace);
        }
      })
      .catch((operationError: unknown) => {
        if (!cancelled) {
          setError(api.getDesktopErrorMessage(operationError));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authChecked, authUser, webMode]);

  if (!authChecked || isLoading) {
    return <LoadingScreen />;
  }

  if (webMode && authError && !authUser) {
    return (
      <main className="grid min-h-screen place-items-center bg-paper px-6 text-center">
        <div className="grid max-w-md justify-items-center gap-4 rounded-2xl border border-line bg-card p-6 shadow-xs">
          <BrandMark large />
          <h1 className="font-heading text-lg font-bold text-ink">Servidor indisponível</h1>
          <p className="text-sm text-muted">{authError}</p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 cursor-pointer"
            >
              Tentar novamente
            </button>
            <button
              type="button"
              onClick={() => setAuthError(null)}
              className="rounded-xl border border-line bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-card cursor-pointer"
            >
              Ir para login
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (webMode && !authUser) {
    return (
      <WebAuthView
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onAuthenticated={(user) => {
          setAuthUser(user);
          setError(null);
        }}
      />
    );
  }

  if (!workspace) {
    return (
      <main className="grid min-h-screen place-items-center bg-paper px-6 text-center">
        <div className="grid max-w-md justify-items-center gap-4 rounded-2xl border border-line bg-card p-6 shadow-xs">
          <BrandMark large />
          <h1 className="font-heading text-lg font-bold text-ink">Não foi possível abrir seu espaço</h1>
          <p className="text-sm text-muted">
            {error || "Verifique se o servidor da API está rodando e tente novamente."}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500 cursor-pointer"
            >
              Tentar novamente
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="rounded-xl border border-line bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-card cursor-pointer"
            >
              Sair da conta
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <AppShell
      key={workspace.workspaceId}
      activeView={activeView}
      workspace={workspace}
      authUser={authUser}
      theme={theme}
      appPreferences={appPreferences}
      preferencesError={preferencesError}
      onToggleTheme={handleToggleTheme}
      onLogout={() => void handleLogout()}
      onPreferencesSaved={(preferences) => {
        setAppPreferences(preferences);
        setTheme(preferences.theme);
        setPreferencesError(null);
      }}
      onNavigate={setActiveView}
    />
  );
}

function LoadingScreen() {
  return (
    <main className="grid min-h-screen place-items-center bg-paper px-6 text-center" aria-live="polite">
      <div className="grid justify-items-center gap-5">
        <BrandMark large />
        <p className="text-sm font-medium text-muted">Carregando espaço de estudos...</p>
      </div>
    </main>
  );
}

type AppShellProps = {
  activeView: ViewId;
  workspace: WorkspaceSummary;
  authUser: AuthUser | null;
  theme: "light" | "dark";
  appPreferences: AppPreferences;
  preferencesError: string | null;
  onToggleTheme: () => void;
  onLogout: () => void;
  onPreferencesSaved: (preferences: AppPreferences) => void;
  onNavigate: (view: ViewId) => void;
};

function AppShell({
  activeView,
  workspace,
  authUser,
  theme,
  appPreferences,
  preferencesError,
  onToggleTheme,
  onLogout,
  onPreferencesSaved,
  onNavigate,
}: AppShellProps) {
  const [studyPlan, setStudyPlan] = useState<StudyPlan | null>(null);
  const [dailyPlan, setDailyPlan] = useState<DailyPlan | null>(null);
  const [studyDataError, setStudyDataError] = useState<string | null>(null);
  const [isStudyDataLoading, setIsStudyDataLoading] = useState(true);
  const [refreshVersion, setRefreshVersion] = useState(0);

  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const [isTourOpen, setIsTourOpen] = useState(false);
  const [tourStartStep, setTourStartStep] = useState(0);
  const [planEntryAction, setPlanEntryAction] = useState<PlanEntryAction | null>(null);
  const [openErrorNotebook, setOpenErrorNotebook] = useState(false);
  const [practiceSubjectId, setPracticeSubjectId] = useState("");
  const pomodoro = usePersistentPomodoro(
    dailyPlan?.activeSession?.id ?? null,
    dailyPlan?.activeSession?.status ?? null,
    dailyPlan?.activeSession?.pausedSeconds ?? 0,
  );

  const openPlan = (step?: PlanEntryAction) => {
    setPlanEntryAction(step ?? null);
    onNavigate("plan");
  };

  const closeTour = () => {
    markOnboardingTourSeen(workspace.workspaceId, window.localStorage);
    setIsTourOpen(false);
  };

  const openContextualTour = () => {
    setTourStartStep(initialStepIndexForView(activeView));
    setIsTourOpen(true);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setIsStudyDataLoading(true);

    Promise.all([api.getStudyPlan(), api.getDailyPlan(dateKeyForTimezone(appPreferences.timezone))])
      .then(([loadedPlan, loadedDailyPlan]) => {
        if (!cancelled) {
          setStudyPlan(loadedPlan);
          setDailyPlan(loadedDailyPlan);
          setStudyDataError(null);
        }
      })
      .catch((operationError: unknown) => {
        if (!cancelled) {
          setStudyDataError(api.getDesktopErrorMessage(operationError));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsStudyDataLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [refreshVersion, workspace.workspaceId, appPreferences.timezone]);

  useEffect(() => {
    const activeSession = dailyPlan?.activeSession;
    if (!activeSession || activeSession.status !== "active") return;

    let cancelled = false;
    let heartbeatInFlight = false;
    let interruptionDetected = false;
    const sendHeartbeat = async () => {
      if (cancelled || heartbeatInFlight || interruptionDetected || document.visibilityState !== "visible") return;
      heartbeatInFlight = true;
      try {
        const updatedSession = await api.heartbeatStudySession({ sessionId: activeSession.id });
        if (!cancelled && updatedSession.status === "interrupted") {
          interruptionDetected = true;
          setRefreshVersion((currentVersion) => currentVersion + 1);
        }
      } catch (operationError: unknown) {
        if (!cancelled) {
          setStudyDataError(api.getDesktopErrorMessage(operationError));
        }
      } finally {
        heartbeatInFlight = false;
      }
    };

    const intervalId = window.setInterval(() => void sendHeartbeat(), 5_000);
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") void sendHeartbeat();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleVisibilityChange);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleVisibilityChange);
    };
  }, [dailyPlan?.activeSession?.id, dailyPlan?.activeSession?.status]);

  const refreshStudyData = () => {
    setRefreshVersion((currentVersion) => currentVersion + 1);
  };

  const currentSection = navigation.find((item) => item.id === activeView);
  const isSessionActive = dailyPlan?.activeSession?.status === "active";
  const isInPracticeHub = practiceSubViewIds.has(activeView);

  return (
    <div className="flex min-h-screen w-full min-w-0 bg-paper text-ink font-sans selection:bg-blue-600 selection:text-white">
      {/* Command Palette Modal */}
      <CommandPalette
        isOpen={isPaletteOpen}
        onClose={() => setIsPaletteOpen(false)}
        onNavigate={onNavigate}
        onToggleTheme={onToggleTheme}
        onOpenNewTask={() => openPlan("task")}
        onOpenNewSubject={() => openPlan("subject")}
        onOpenErrorNotebook={() => {
          setOpenErrorNotebook(true);
          onNavigate("practice");
        }}
        onOpenTour={openContextualTour}
      />

      {/* Sidebar Navigation - Fixed Desktop Shell */}
      <aside className="fixed inset-y-0 left-0 z-40 flex w-64 flex-col justify-between border-r border-line bg-card/95 backdrop-blur-md p-4 transition-all duration-200 hidden lg:flex">
        <div className="grid gap-5">
          {/* Brand Header */}
          <div className="flex items-center justify-between px-2 pt-1">
            <BrandLockup />
          </div>

          {/* Active Workspace Info Card */}
          <div className="flex items-center gap-3 rounded-xl border border-line bg-paper/60 p-2.5">
            <span className="relative flex size-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex size-2.5 rounded-full bg-emerald-500"></span>
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">Espaço Ativo</p>
              <p className="truncate text-xs font-bold text-ink">{workspace.name}</p>
            </div>
          </div>

          {/* Sidebar Menu Group */}
          <nav className="grid gap-1" aria-label="Menu Principal">
            <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted">
              Navegação
            </p>
            {primaryNavigation.map((item) => {
              const isActive = item.id === "practice" ? isInPracticeHub : activeView === item.id;
              const IconComponent = item.icon;
              return (
                <button
                  key={item.id}
                  data-tour={`nav-${item.id}`}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`group relative flex items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold whitespace-nowrap transition-all duration-150 ease-out active:scale-[0.98] cursor-pointer ${
                    isActive
                      ? "bg-blue-600 text-white shadow-xs font-bold"
                      : "text-muted hover:bg-paper hover:text-ink"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <IconComponent
                      className={`size-4.5 shrink-0 transition-transform duration-150 ease-out group-hover:scale-110 ${
                        isActive ? "text-white" : "text-muted group-hover:text-ink"
                      }`}
                    />
                    <span className="whitespace-nowrap truncate">{item.label}</span>
                  </div>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer & Action */}
        <div className="grid gap-3 pt-3 border-t border-line">
          {/* Quick Study Action CTA */}
          {activeView !== "today" && (
            <button
              type="button"
              onClick={() => onNavigate("today")}
              className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 p-2.5 text-xs font-bold text-white shadow-xs transition-all duration-150 ease-out active:scale-[0.97] cursor-pointer"
            >
              <span>⚡ Estudar Agora</span>
            </button>
          )}

          <button
            data-tour="nav-settings"
            type="button"
            onClick={() => onNavigate("settings")}
            aria-current={activeView === "settings" ? "page" : undefined}
            className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              activeView === "settings"
                ? "bg-blue-600 text-white font-bold"
                : "text-muted hover:bg-paper hover:text-ink"
            }`}
          >
            <IconSettings className={`size-4 shrink-0 ${activeView === "settings" ? "text-white" : "text-muted"}`} />
            <span>Configurações</span>
          </button>

          <div className="flex items-center justify-between gap-2 px-1 text-xs text-muted">
            <span className="truncate font-mono text-[11px]" title={authUser?.email ?? "Conta conectada"}>
              {authUser?.name || "Nuvem ativa"}
            </span>
            <div className="flex items-center gap-1.5">
              <ThemeToggle theme={theme} onToggle={onToggleTheme} />
              <button
                type="button"
                onClick={onLogout}
                className="rounded-lg border border-line bg-paper px-2 py-1 text-[11px] font-semibold text-muted hover:border-red-500/40 hover:text-red-500 transition-colors cursor-pointer"
                title="Sair da conta"
              >
                Sair
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Canvas Area */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        {/* Top Header Bar */}
        <header className="sticky top-0 z-30 flex min-h-14 items-center justify-between gap-2 border-b border-line bg-card/85 px-3 py-2 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            {/* Mobile Brand */}
            <div className="lg:hidden flex items-center gap-2 shrink-0">
              <BrandLockup />
            </div>

            <div className="hidden sm:block min-w-0">
              <h1 className="truncate font-heading text-base font-bold text-ink leading-tight">{currentSection?.label}</h1>
              {activeView !== "today" && <p className="truncate text-[11px] text-muted leading-tight">{currentSection?.note}</p>}
            </div>
          </div>

          {/* Quick Header Badges & Actions */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <PwaStatusBar />
            {isSessionActive && (
              <button
                type="button"
                onClick={() => onNavigate("today")}
                className="flex items-center gap-1.5 rounded-full border border-orange-500/30 bg-orange-500/10 px-2.5 py-1 text-xs font-bold text-orange-600 dark:text-orange-400 hover:bg-orange-500/20 active:scale-[0.97] transition-all cursor-pointer"
                title="Voltar para a sessão de estudos em andamento"
              >
                <span className="size-2 rounded-full bg-orange-500 animate-pulse" />
                <span className="hidden sm:inline">Sessão em Andamento →</span>
                <span className="sm:hidden">Ativa</span>
              </button>
            )}

            <button
              type="button"
              onClick={openContextualTour}
              aria-label="Abrir guia rápido de uso"
              className="hidden sm:flex items-center gap-1.5 rounded-xl border border-line bg-paper/80 px-2.5 py-1.5 text-xs font-semibold text-muted hover:border-blue-500/40 hover:bg-card hover:text-ink transition-all cursor-pointer"
              title="Abrir guia rápido de uso do CursouCon"
            >
              <span aria-hidden="true">?</span>
              <span className="hidden md:inline">Como usar</span>
            </button>

            <button
              type="button"
              onClick={() => setIsPaletteOpen(true)}
              className="hidden md:flex items-center gap-2 rounded-xl border border-line bg-paper/80 px-3 py-1.5 text-xs font-medium text-muted hover:text-ink hover:border-blue-500/40 hover:bg-card active:scale-[0.97] transition-all duration-150 ease-out cursor-pointer shadow-xs"
            >
              <span>Busca rápida:</span>
              <kbd className="rounded-md border border-line bg-card px-1.5 py-0.5 font-mono text-[10px] text-ink font-semibold">Ctrl + K</kbd>
            </button>

            <button
              type="button"
              onClick={() => onNavigate("settings")}
              aria-label="Configurações"
              aria-current={activeView === "settings" ? "page" : undefined}
              className={`lg:hidden flex items-center justify-center rounded-xl border px-2 py-1.5 transition-colors cursor-pointer ${
                activeView === "settings"
                  ? "border-blue-600 bg-blue-600 text-white"
                  : "border-line bg-paper/80 text-muted hover:text-ink"
              }`}
              title="Configurações"
            >
              <IconSettings className="size-4" />
            </button>

            <div className="lg:hidden flex items-center gap-1.5">
              <ThemeToggle theme={theme} onToggle={onToggleTheme} />
              <button
                type="button"
                onClick={onLogout}
                aria-label="Sair da conta"
                className="rounded-xl border border-line bg-paper/80 px-2 py-1.5 text-[11px] font-semibold text-muted hover:border-red-500/40 hover:text-red-500 transition-colors cursor-pointer"
                title="Sair da conta"
              >
                Sair
              </button>
            </div>
          </div>
        </header>

        {/* Main View Content Container */}
        <main className="mx-auto w-full max-w-7xl min-w-0 flex-1 overflow-x-hidden px-3 py-5 pb-24 sm:px-6 lg:px-8 lg:py-6 lg:pb-8">
          {isInPracticeHub && (
            <nav className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-card p-2 shadow-xs" aria-label="Modos de prática">
              {practiceSubViews.map((sub) => {
                const isSelected = activeView === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => onNavigate(sub.id)}
                    aria-current={isSelected ? "page" : undefined}
                    className={`rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-blue-600 text-white shadow-xs"
                        : "text-muted hover:bg-paper hover:text-ink"
                    }`}
                  >
                    {sub.label}
                  </button>
                );
              })}
            </nav>
          )}
          {preferencesError && (
            <p className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600" role="alert">
              Não foi possível carregar ou salvar as preferências: {preferencesError}
            </p>
          )}
          <Suspense
            fallback={
              <div className="rounded-2xl border border-line bg-card p-8 text-center text-sm text-muted" aria-live="polite">
                Carregando tela...
              </div>
            }
          >
          {activeView === "today" ? (
            <TodayView
              isLoading={isStudyDataLoading}
              plan={studyPlan}
              dailyPlan={dailyPlan}
              error={studyDataError}
              onOpenPlan={openPlan}
              onDataChanged={refreshStudyData}
              onOpenCards={() => onNavigate("flashcards")}
              onOpenQuestions={() => { setOpenErrorNotebook(true); onNavigate("practice"); }}
              onOpenSubjectQuestions={(subjectId) => { setPracticeSubjectId(subjectId); onNavigate("practice"); }}
              timezone={appPreferences.timezone}
              pomodoro={pomodoro}
            />
          ) : activeView === "plan" ? (
            <PlanView
              plan={studyPlan}
              isLoading={isStudyDataLoading}
              error={studyDataError}
              onRetry={refreshStudyData}
              onPlanChanged={refreshStudyData}
              onOpenToday={() => onNavigate("today")}
              timezone={appPreferences.timezone}
              entryAction={planEntryAction}
              onEntryActionHandled={() => setPlanEntryAction(null)}
              taskPreparationIdsToday={dailyPlan?.tasks.map((task) => task.preparationId) ?? []}
            />
          ) : activeView === "materials" ? (
            <MaterialsView plan={studyPlan} refreshKey={refreshVersion} />
          ) : activeView === "practice" ? (
            <PracticeView
              plan={studyPlan}
              refreshKey={refreshVersion}
              timezone={appPreferences.timezone}
              openErrorNotebook={openErrorNotebook}
              initialSubjectId={practiceSubjectId}
              onInitialIntentConsumed={() => {
                setOpenErrorNotebook(false);
                setPracticeSubjectId("");
              }}
            />
          ) : activeView === "flashcards" ? (
            <FlashcardsView key={workspace.workspaceId} plan={studyPlan} timezone={appPreferences.timezone} />
          ) : activeView === "discursive" ? (
            <DiscursiveView plan={studyPlan} refreshKey={refreshVersion} />
          ) : activeView === "simulations" ? (
            <SimulationsView plan={studyPlan} refreshKey={refreshVersion} timezone={appPreferences.timezone} onOpenQuestions={() => onNavigate("practice")} onDataChanged={refreshStudyData} />
          ) : activeView === "progress" ? (
            <ProgressView
              refreshKey={refreshVersion}
              showGamification={appPreferences.gamificationVisible}
              timezone={appPreferences.timezone}
              onOpenToday={() => onNavigate("today")}
              onDataChanged={refreshStudyData}
            />
          ) : activeView === "explore" ? (
            <ExploreView
              refreshKey={refreshVersion}
              timezone={appPreferences.timezone}
              onDataChanged={refreshStudyData}
              onOpenPlan={() => onNavigate("plan")}
            />
          ) : activeView === "settings" ? (
            <SettingsView preferences={appPreferences} onSaved={onPreferencesSaved} />
          ) : (
            <TodayView
              isLoading={isStudyDataLoading}
              plan={studyPlan}
              dailyPlan={dailyPlan}
              error={studyDataError}
              onOpenPlan={openPlan}
              onDataChanged={refreshStudyData}
              onOpenCards={() => onNavigate("flashcards")}
              onOpenQuestions={() => { setOpenErrorNotebook(true); onNavigate("practice"); }}
              onOpenSubjectQuestions={(subjectId) => { setPracticeSubjectId(subjectId); onNavigate("practice"); }}
              timezone={appPreferences.timezone}
              pomodoro={pomodoro}
            />
          )}
          </Suspense>
        </main>

        {/* Fixed Bottom Mobile Navigation Bar (touch-friendly for 360px-430px) */}
        <nav
          className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card/95 backdrop-blur-md lg:hidden"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
          aria-label="Navegação móvel"
        >
          <div className="grid grid-cols-6 gap-0.5 px-1 py-1.5">
            {primaryNavigation.map((item) => {
              const isActive = item.id === "practice" ? isInPracticeHub : activeView === item.id;
              const IconComponent = item.icon;
              return (
                <button
                  key={item.id}
                  data-tour={`nav-${item.id}`}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => onNavigate(item.id)}
                  className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-semibold transition-colors ${
                    isActive ? "bg-blue-600/15 text-blue-600 dark:text-blue-400 font-bold" : "text-muted"
                  }`}
                >
                  <IconComponent className="size-4.5 shrink-0" />
                  <span className="truncate max-w-full">{item.label.split(" ")[0]}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
      <OnboardingTour
        isOpen={isTourOpen}
        initialStepIndex={tourStartStep}
        onClose={closeTour}
        onNavigate={(view) => onNavigate(view)}
      />
    </div>
  );
}
