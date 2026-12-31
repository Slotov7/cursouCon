import * as desktopCommands from "../desktop/commands";
import type {
  AuthLoginRequest,
  AuthRegisterRequest,
  AuthSessionResponse,
  AuthUser,
  CreateExternalSimulationRequest,
  ExternalSimulationSummary,
  ProgressPeriodAnalytics,
  StudyProgressSummary,
  StudyRoutineSettings,
} from "./types";

export type DesktopCommandsApi = typeof desktopCommands;

export type WebAuthApi = {
  getCurrentUser: () => Promise<AuthUser | null>;
  login: (request: AuthLoginRequest) => Promise<AuthSessionResponse>;
  register: (request: AuthRegisterRequest) => Promise<AuthSessionResponse>;
  logout: () => Promise<void>;
  updateSubjectChecklist: (request: {
    subjectId: string;
    reviewDone?: boolean;
    questionsDone?: boolean;
  }) => Promise<void>;
  getStudyRoutine: () => Promise<StudyRoutineSettings>;
  saveStudyRoutine: (request: Partial<StudyRoutineSettings>) => Promise<StudyRoutineSettings>;
  getStudyProgressWithPeriod: (
    asOfDate: string,
    periodDays: 7 | 30 | 90 | "all",
  ) => Promise<StudyProgressSummary & { periodAnalytics?: ProgressPeriodAnalytics }>;
  getExternalSimulations: () => Promise<ExternalSimulationSummary[]>;
  createExternalSimulation: (
    request: CreateExternalSimulationRequest,
  ) => Promise<ExternalSimulationSummary>;
  deleteExternalSimulation: (id: string) => Promise<void>;
};

export type CursouConApi = DesktopCommandsApi & WebAuthApi;
