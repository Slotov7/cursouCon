export * from "../desktop/contracts";

export type RuntimeMode = "desktop" | "web";

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  createdAt: string;
};

export type AuthLoginRequest = {
  email: string;
  password: string;
};

export type AuthRegisterRequest = {
  name: string;
  email: string;
  password: string;
};

export type AuthSessionResponse = {
  user: AuthUser;
  accessToken?: string;
};

export type CloudWeeklyRoutineItem = {
  id: string;
  weekday: number;
  subjectId: string | null;
  subjectName: string;
  plannedMinutes: number;
};

export type CloudUiSettings = {
  sidebarCollapsed?: boolean;
  pomodoroSettings?: {
    focusMinutes: number;
    shortBreakMinutes: number;
    longBreakMinutes: number;
  };
  pomodoroMuted?: boolean;
  autoAddErrors?: boolean;
  onboardingTourSeen?: boolean;
};

export type StudyRoutineSettings = {
  items: CloudWeeklyRoutineItem[];
  weeklyGoalMinutes: number;
  monthlyGoalMinutes: number;
  reviewIntervalsDays: number[];
  uiSettings?: CloudUiSettings;
};

export type ProgressPeriodAnalytics = {
  periodDays: 7 | 30 | 90 | "all";
  effectiveSeconds: number;
  pausedSeconds: number;
  efficiencyPercent: number;
  sessionsCount: number;
  pagesRead: number;
  videoLessonsCount: number;
  byCategory: Array<{
    category: string;
    effectiveSeconds: number;
    sessions: number;
    percent: number;
  }>;
  weeklyGoalMinutes: number;
  monthlyGoalMinutes: number;
  currentMonthEffectiveSeconds: number;
};

export type ExternalSimulationSubjectScore = {
  subjectName: string;
  total: number;
  correct: number;
};

export type ExternalSimulationSummary = {
  id: string;
  title: string;
  board: string | null;
  takenOn: string;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  blankCount: number;
  netScore: number | null;
  notes: string | null;
  subjects: ExternalSimulationSubjectScore[];
  createdAt: string;
};

export type CreateExternalSimulationRequest = {
  title: string;
  board?: string | null;
  takenOn: string;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  blankCount?: number;
  netScore?: number | null;
  notes?: string | null;
  subjects?: ExternalSimulationSubjectScore[];
};
