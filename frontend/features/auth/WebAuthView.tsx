import { useState, type FormEvent } from "react";
import { FiEye, FiEyeOff } from "react-icons/fi";
import { api, type AuthUser } from "../../shared/api";
import {
  BrandLockup,
  buttonPrimaryClass,
  buttonQuietClass,
  Eyebrow,
  fieldClass,
  inputClass,
  ThemeToggle,
} from "../../shared/ui/primitives";
import type { Theme } from "../../shared/ui/theme";

type WebAuthViewProps = {
  theme: Theme;
  onToggleTheme: () => void;
  onAuthenticated: (user: AuthUser) => void;
};

export function WebAuthView({ theme, onToggleTheme, onAuthenticated }: WebAuthViewProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    setError(null);
    setIsSubmitting(true);
    try {
      const session =
        mode === "login"
          ? await api.login({ email: email.trim(), password })
          : await api.register({ name: name.trim(), email: email.trim(), password });
      onAuthenticated(session.user);
    } catch (operationError: unknown) {
      setError(api.getDesktopErrorMessage(operationError));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="grid min-h-screen place-items-center bg-paper px-4 py-8 text-ink">
      <div className="w-full max-w-md rounded-3xl border border-line bg-card p-6 shadow-xl sm:p-8">
        <div className="flex items-center justify-between gap-3 border-b border-line pb-4">
          <BrandLockup />
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        </div>

        <div className="mt-5">
          <Eyebrow>Modo Web / PWA</Eyebrow>
          <h1 className="mt-1 font-heading text-2xl font-bold text-ink">
            {mode === "login" ? "Entrar na sua conta" : "Criar conta de estudos"}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Sincronize seu plano, sessões, questões e revisões entre PC, celular e tablet.
          </p>
        </div>

        {error && (
          <p className="mt-4 rounded-xl border border-danger-line bg-danger-soft p-3 text-xs text-danger" role="alert">
            {error}
          </p>
        )}

        <form className="mt-5 grid gap-4" onSubmit={handleSubmit}>
          {mode === "register" && (
            <label className={fieldClass}>
              Nome
              <input
                className={inputClass}
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Seu nome"
                disabled={isSubmitting}
              />
            </label>
          )}
          <label className={fieldClass}>
            E-mail
            <input
              className={inputClass}
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="voce@exemplo.com"
              disabled={isSubmitting}
            />
          </label>
          <label className={fieldClass}>
            Senha
            <div className="relative">
              <input
                className={`${inputClass} pr-11`}
                type={showPassword ? "text" : "password"}
                required
                minLength={6}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Mínimo 6 caracteres"
                disabled={isSubmitting}
              />
              <button
                type="button"
                className="absolute inset-y-0 right-1.5 my-auto inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                onClick={() => setShowPassword((current) => !current)}
                aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                aria-pressed={showPassword}
                disabled={isSubmitting}
              >
                {showPassword ? (
                  <FiEyeOff className="size-4" aria-hidden="true" />
                ) : (
                  <FiEye className="size-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </label>

          <button type="submit" className={`${buttonPrimaryClass} mt-1 w-full`} disabled={isSubmitting}>
            {isSubmitting ? "Aguarde..." : mode === "login" ? "Entrar" : "Criar conta"}
          </button>
        </form>

        <div className="mt-5 border-t border-line pt-4 text-center">
          <button
            type="button"
            className={`${buttonQuietClass} text-xs`}
            onClick={() => {
              setMode((current) => (current === "login" ? "register" : "login"));
              setError(null);
            }}
          >
            {mode === "login" ? "Ainda não tem conta? Cadastre-se" : "Já tem conta? Entrar"}
          </button>
        </div>
      </div>
    </main>
  );
}
