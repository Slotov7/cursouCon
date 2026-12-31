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
