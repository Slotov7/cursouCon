import * as desktopCommands from "../desktop/commands";
import type { AuthLoginRequest, AuthRegisterRequest, AuthSessionResponse, AuthUser } from "./types";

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
};

export type CursouConApi = DesktopCommandsApi & WebAuthApi;
