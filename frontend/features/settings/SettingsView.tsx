import { useEffect, useState } from "react";
import { FiCheck, FiMoon, FiRotateCcw, FiSun } from "react-icons/fi";
import { toast } from "sonner";
import {
  getDesktopErrorMessage,
  getStudyRoutine,
  saveAppPreferences,
  saveStudyRoutine,
} from "../../shared/api";
import type { AppPreferences } from "../../shared/desktop/contracts";
import {
  buttonPrimaryClass,
  buttonQuietClass,
  fieldClass,
  inputClass,
  selectClass,
} from "../../shared/ui/primitives";

type SettingsViewProps = {
  preferences: AppPreferences;
  onSaved: (preferences: AppPreferences) => void;
};

type StudyConfigDraft = {
  weeklyGoalHours: number;
  monthlyGoalHours: number;
  reviewIntervalsDays: number[];
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  pomodoroMuted: boolean;
  autoAddErrors: boolean;
};

const DEFAULT_STUDY_CONFIG: StudyConfigDraft = {
  weeklyGoalHours: 20,
  monthlyGoalHours: 80,
  reviewIntervalsDays: [1, 7, 30],
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  pomodoroMuted: false,
  autoAddErrors: false,
};

const REVIEW_PRESETS: Array<{ label: string; days: number[] }> = [
  { label: "1 · 7 · 30d", days: [1, 7, 30] },
  { label: "1 · 7 · 15 · 30d", days: [1, 7, 15, 30] },
  { label: "1 · 3 · 7 · 14 · 30d", days: [1, 3, 7, 14, 30] },
];

function applyVisualPreferences(prefs: Pick<AppPreferences, "theme" | "highContrast" | "reducedMotion">) {
  const root = document.documentElement;
  root.classList.toggle("dark", prefs.theme === "dark");
  root.classList.toggle("high-contrast", prefs.highContrast);
  root.classList.toggle("reduce-motion", prefs.reducedMotion);
}

export function SettingsView({ preferences, onSaved }: SettingsViewProps) {
  const [draft, setDraft] = useState(preferences);
  const [savedStudyConfig, setSavedStudyConfig] = useState<StudyConfigDraft>(DEFAULT_STUDY_CONFIG);
  const [studyDraft, setStudyDraft] = useState<StudyConfigDraft>(DEFAULT_STUDY_CONFIG);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setDraft(preferences);
  }, [preferences]);

  useEffect(() => {
    applyVisualPreferences(draft);
    return () => {
      applyVisualPreferences(preferences);
    };
  }, [draft.theme, draft.highContrast, draft.reducedMotion, preferences]);

  useEffect(() => {
    let cancelled = false;
    void getStudyRoutine()
      .then((routine) => {
        if (cancelled) return;
        const loaded: StudyConfigDraft = {
          weeklyGoalHours: Math.max(1, Math.round(routine.weeklyGoalMinutes / 60)),
          monthlyGoalHours: Math.max(2, Math.round(routine.monthlyGoalMinutes / 60)),
          reviewIntervalsDays:
            routine.reviewIntervalsDays.length > 0 ? routine.reviewIntervalsDays : [1, 7, 30],
          focusMinutes: routine.uiSettings?.pomodoroSettings?.focusMinutes ?? 25,
          shortBreakMinutes: routine.uiSettings?.pomodoroSettings?.shortBreakMinutes ?? 5,
          longBreakMinutes: routine.uiSettings?.pomodoroSettings?.longBreakMinutes ?? 15,
          pomodoroMuted: Boolean(routine.uiSettings?.pomodoroMuted),
          autoAddErrors: Boolean(routine.uiSettings?.autoAddErrors),
        };
        setSavedStudyConfig(loaded);
        setStudyDraft(loaded);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const hasAppChanges =
    draft.theme !== preferences.theme ||
    draft.timezone !== preferences.timezone ||
    draft.reducedMotion !== preferences.reducedMotion ||
    draft.highContrast !== preferences.highContrast ||
    draft.gamificationVisible !== preferences.gamificationVisible;

  const hasStudyChanges =
    studyDraft.weeklyGoalHours !== savedStudyConfig.weeklyGoalHours ||
    studyDraft.monthlyGoalHours !== savedStudyConfig.monthlyGoalHours ||
    studyDraft.reviewIntervalsDays.join(",") !== savedStudyConfig.reviewIntervalsDays.join(",") ||
    studyDraft.focusMinutes !== savedStudyConfig.focusMinutes ||
    studyDraft.shortBreakMinutes !== savedStudyConfig.shortBreakMinutes ||
    studyDraft.longBreakMinutes !== savedStudyConfig.longBreakMinutes ||
    studyDraft.pomodoroMuted !== savedStudyConfig.pomodoroMuted ||
    studyDraft.autoAddErrors !== savedStudyConfig.autoAddErrors;

  const hasUnsavedChanges = hasAppChanges || hasStudyChanges;

  const handleDiscard = () => {
    setDraft(preferences);
    setStudyDraft(savedStudyConfig);
    applyVisualPreferences(preferences);
    toast.info("Alterações descartadas.");
  };

  const handleSave = async () => {
    if (isSaving || !hasUnsavedChanges) return;
    setIsSaving(true);
    try {
      if (hasAppChanges) {
        const saved = await saveAppPreferences(draft);
        onSaved(saved);
      }
      if (hasStudyChanges) {
        const nextSaved: StudyConfigDraft = {
          ...studyDraft,
          weeklyGoalHours: Math.min(168, Math.max(1, Math.round(studyDraft.weeklyGoalHours || 20))),
          monthlyGoalHours: Math.min(744, Math.max(2, Math.round(studyDraft.monthlyGoalHours || 80))),
          focusMinutes: Math.min(360, Math.max(1, Math.round(studyDraft.focusMinutes || 25))),
          shortBreakMinutes: Math.min(120, Math.max(1, Math.round(studyDraft.shortBreakMinutes || 5))),
          longBreakMinutes: Math.min(180, Math.max(1, Math.round(studyDraft.longBreakMinutes || 15))),
        };
        await saveStudyRoutine({
          weeklyGoalMinutes: nextSaved.weeklyGoalHours * 60,
          monthlyGoalMinutes: nextSaved.monthlyGoalHours * 60,
          reviewIntervalsDays: nextSaved.reviewIntervalsDays,
          uiSettings: {
            pomodoroSettings: {
              focusMinutes: nextSaved.focusMinutes,
              shortBreakMinutes: nextSaved.shortBreakMinutes,
              longBreakMinutes: nextSaved.longBreakMinutes,
            },
            pomodoroMuted: nextSaved.pomodoroMuted,
            autoAddErrors: nextSaved.autoAddErrors,
          },
        });
        setSavedStudyConfig(nextSaved);
        setStudyDraft(nextSaved);
      }
      toast.success("Configurações salvas.");
    } catch (operationError: unknown) {
      toast.error(getDesktopErrorMessage(operationError));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">
          Alterações de aparência têm prévia instantânea. Tudo sincroniza na sua conta ao salvar.
        </p>

        <div className="flex items-center gap-2">
          {hasUnsavedChanges && (
            <button
              type="button"
              className={`${buttonQuietClass} inline-flex items-center gap-1.5 text-xs`}
              onClick={handleDiscard}
              disabled={isSaving}
            >
              <FiRotateCcw className="size-3.5" aria-hidden="true" />
              <span>Descartar</span>
            </button>
          )}
          <button
            type="button"
            className={`${buttonPrimaryClass} inline-flex items-center gap-1.5 text-xs`}
            onClick={() => void handleSave()}
            disabled={isSaving || !hasUnsavedChanges}
          >
            <FiCheck className="size-3.5" aria-hidden="true" />
            <span>{isSaving ? "Salvando..." : "Salvar"}</span>
          </button>
        </div>
      </div>

      <div className="grid items-stretch gap-5 lg:grid-cols-2">
        {/* Coluna 1: Estudo */}
        <section className="flex flex-col gap-5 rounded-2xl border border-line bg-card p-5 shadow-xs">
          <h3 className="border-b border-line pb-3 font-heading text-base font-bold text-ink">Estudo</h3>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className={fieldClass}>
              Meta semanal (h)
              <input
                type="number"
                min={1}
                max={168}
                className={`${inputClass} tabular-nums`}
                value={studyDraft.weeklyGoalHours}
                onChange={(e) => setStudyDraft((prev) => ({ ...prev, weeklyGoalHours: Number(e.target.value) }))}
                disabled={isSaving}
              />
            </label>
            <label className={fieldClass}>
              Meta mensal (h)
              <input
                type="number"
                min={2}
                max={744}
                className={`${inputClass} tabular-nums`}
                value={studyDraft.monthlyGoalHours}
                onChange={(e) => setStudyDraft((prev) => ({ ...prev, monthlyGoalHours: Number(e.target.value) }))}
                disabled={isSaving}
              />
            </label>
          </div>

          <div className="grid gap-2 border-t border-line pt-4">
            <span className="text-xs font-semibold text-ink">Revisões automáticas</span>
            <div className="flex flex-wrap gap-2">
              {REVIEW_PRESETS.map((preset) => {
                const selected = preset.days.join(",") === studyDraft.reviewIntervalsDays.join(",");
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setStudyDraft((prev) => ({ ...prev, reviewIntervalsDays: preset.days }))}
                    className={`rounded-xl px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      selected
                        ? "bg-blue-600 text-white shadow-xs"
                        : "border border-line bg-paper text-muted hover:text-ink"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-3 border-t border-line pt-4">
            <span className="text-xs font-semibold text-ink">Pomodoro padrão (minutos)</span>
            <div className="grid grid-cols-3 gap-3">
              <label className={fieldClass}>
                Foco
                <input
                  type="number"
                  min={1}
                  max={360}
                  className={`${inputClass} tabular-nums`}
                  value={studyDraft.focusMinutes}
                  onChange={(e) => setStudyDraft((prev) => ({ ...prev, focusMinutes: Number(e.target.value) }))}
                  disabled={isSaving}
                />
              </label>
              <label className={fieldClass}>
                Pausa curta
                <input
                  type="number"
                  min={1}
                  max={120}
                  className={`${inputClass} tabular-nums`}
                  value={studyDraft.shortBreakMinutes}
                  onChange={(e) => setStudyDraft((prev) => ({ ...prev, shortBreakMinutes: Number(e.target.value) }))}
                  disabled={isSaving}
                />
              </label>
              <label className={fieldClass}>
                Pausa longa
                <input
                  type="number"
                  min={1}
                  max={180}
                  className={`${inputClass} tabular-nums`}
                  value={studyDraft.longBreakMinutes}
                  onChange={(e) => setStudyDraft((prev) => ({ ...prev, longBreakMinutes: Number(e.target.value) }))}
                  disabled={isSaving}
                />
              </label>
            </div>
          </div>

          <div className="grid gap-2.5 border-t border-line pt-4">
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-paper/50 px-3.5 py-2.5 text-xs font-semibold text-ink">
              <span>Enviar erros automaticamente ao Caderno de Erros</span>
              <input
                className="size-4 accent-blue-600"
                type="checkbox"
                checked={studyDraft.autoAddErrors}
                onChange={(e) => setStudyDraft((prev) => ({ ...prev, autoAddErrors: e.target.checked }))}
                disabled={isSaving}
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-paper/50 px-3.5 py-2.5 text-xs font-semibold text-ink">
              <span>Silenciar alarme do Pomodoro</span>
              <input
                className="size-4 accent-blue-600"
                type="checkbox"
                checked={studyDraft.pomodoroMuted}
                onChange={(e) => setStudyDraft((prev) => ({ ...prev, pomodoroMuted: e.target.checked }))}
                disabled={isSaving}
              />
            </label>
          </div>
        </section>

        {/* Coluna 2: Aparência */}
        <section className="flex flex-col gap-5 rounded-2xl border border-line bg-card p-5 shadow-xs">
          <h3 className="border-b border-line pb-3 font-heading text-base font-bold text-ink">Aparência</h3>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <span className="text-xs font-semibold text-ink">Tema</span>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tema">
                <button
                  type="button"
                  role="radio"
                  aria-checked={draft.theme === "dark"}
                  onClick={() => setDraft((c) => ({ ...c, theme: "dark" }))}
                  className={`flex items-center justify-center gap-2 rounded-xl border p-2.5 text-xs font-bold transition-colors cursor-pointer ${
                    draft.theme === "dark"
                      ? "border-blue-500 bg-blue-600/15 text-blue-500"
                      : "border-line bg-paper text-muted hover:text-ink"
                  }`}
                >
                  <FiMoon className="size-4" aria-hidden="true" />
                  <span>Escuro</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={draft.theme === "light"}
                  onClick={() => setDraft((c) => ({ ...c, theme: "light" }))}
                  className={`flex items-center justify-center gap-2 rounded-xl border p-2.5 text-xs font-bold transition-colors cursor-pointer ${
                    draft.theme === "light"
                      ? "border-blue-500 bg-blue-600/15 text-blue-600"
                      : "border-line bg-paper text-muted hover:text-ink"
                  }`}
                >
                  <FiSun className="size-4" aria-hidden="true" />
                  <span>Claro</span>
                </button>
              </div>
            </div>

            <label className={fieldClass}>
              Fuso horário
              <select
                className={selectClass}
                value={draft.timezone}
                onChange={(e) => setDraft((c) => ({ ...c, timezone: e.target.value }))}
                disabled={isSaving}
              >
                <option value="system">Automático (sistema)</option>
                <option value="America/Sao_Paulo">Brasília / São Paulo</option>
                <option value="America/Manaus">Amazonas / Cuiabá</option>
                <option value="America/Rio_Branco">Acre</option>
                <option value="America/Noronha">Fernando de Noronha</option>
                <option value="UTC">UTC</option>
              </select>
            </label>
          </div>

          <div className="grid gap-2.5 border-t border-line pt-4">
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-paper/50 px-3.5 py-2.5 text-xs font-semibold text-ink">
              <span>Alto contraste</span>
              <input
                className="size-4 accent-blue-600"
                type="checkbox"
                checked={draft.highContrast}
                onChange={(e) => setDraft((c) => ({ ...c, highContrast: e.target.checked }))}
                disabled={isSaving}
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-paper/50 px-3.5 py-2.5 text-xs font-semibold text-ink">
              <span>Reduzir animações</span>
              <input
                className="size-4 accent-blue-600"
                type="checkbox"
                checked={draft.reducedMotion}
                onChange={(e) => setDraft((c) => ({ ...c, reducedMotion: e.target.checked }))}
                disabled={isSaving}
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-paper/50 px-3.5 py-2.5 text-xs font-semibold text-ink">
              <span>Mostrar XP e conquistas</span>
              <input
                className="size-4 accent-blue-600"
                type="checkbox"
                checked={draft.gamificationVisible}
                onChange={(e) => setDraft((c) => ({ ...c, gamificationVisible: e.target.checked }))}
                disabled={isSaving}
              />
            </label>
          </div>
        </section>
      </div>
    </div>
  );
}
