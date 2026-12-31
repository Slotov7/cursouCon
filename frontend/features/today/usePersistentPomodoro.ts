import { useCallback, useEffect, useRef, useState } from "react";
import { getStudyRoutine, saveStudyRoutine } from "../../shared/api";

export type PomodoroPhase = "focus" | "short_break" | "long_break";
export type StudySessionCategory = "Teoria" | "Questões" | "Revisão" | "Lei seca";

export type PomodoroSettings = {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
};

export const DEFAULT_POMODORO_SETTINGS: PomodoroSettings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
};

export function clampPomodoroMinutes(value: unknown, fallback: number, min: number, max: number): number {
  const numeric = typeof value === "number" ? Math.round(value) : fallback;
  if (!Number.isFinite(numeric)) return fallback;
  return Math.min(max, Math.max(min, numeric));
}

export function usePersistentPomodoro(
  activeSessionId: string | null,
  activeSessionStatus?: string | null,
  initialPausedSeconds = 0,
) {
  const [settings, setSettings] = useState<PomodoroSettings>(DEFAULT_POMODORO_SETTINGS);
  const [phase, setPhase] = useState<PomodoroPhase>("focus");
  const [secondsLeft, setSecondsLeftState] = useState<number>(() => DEFAULT_POMODORO_SETTINGS.focusMinutes * 60);
  const [running, setRunning] = useState(false);
  const [linkedToSession, setLinkedToSession] = useState(false);
  const [muted, setMuted] = useState<boolean>(false);
  const hydratedFromDbRef = useRef(false);
  const [completedFocusCount, setCompletedFocusCount] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [pausedSeconds, setPausedSeconds] = useState(initialPausedSeconds);
  const [sessionCategory, setSessionCategory] = useState<StudySessionCategory>("Teoria");
  const [sessionStopPoint, setSessionStopPoint] = useState("");
  const [timerRevision, setTimerRevision] = useState(0);

  const secondsLeftRef = useRef<number>(secondsLeft);
  secondsLeftRef.current = secondsLeft;
  const endsAtRef = useRef<number | null>(null);
  const pausedSinceRef = useRef<number | null>(null);
  const pausedBaseRef = useRef<number>(initialPausedSeconds);

  const setSecondsLeft = useCallback((next: number | ((prev: number) => number)) => {
    setSecondsLeftState((prev) => {
      const resolved = Math.max(0, typeof next === "function" ? next(prev) : next);
      secondsLeftRef.current = resolved;
      return resolved;
    });
    setTimerRevision((rev) => rev + 1);
  }, []);

  useEffect(() => {
    setLinkedToSession(false);
    const hydrated = Math.max(0, initialPausedSeconds);
    setPausedSeconds(hydrated);
    pausedBaseRef.current = hydrated;
    pausedSinceRef.current = null;
    setSessionCategory("Teoria");
    setSessionStopPoint("");
  }, [activeSessionId, initialPausedSeconds]);

  useEffect(() => {
    if (!activeSessionId || activeSessionStatus !== "paused") {
      if (pausedSinceRef.current !== null) {
        const elapsed = Math.max(0, Math.floor((Date.now() - pausedSinceRef.current) / 1000));
        pausedBaseRef.current += elapsed;
        setPausedSeconds(pausedBaseRef.current);
        pausedSinceRef.current = null;
      }
      return;
    }

    pausedSinceRef.current = Date.now();
    const tick = () => {
      if (pausedSinceRef.current === null) return;
      const elapsed = Math.max(0, Math.floor((Date.now() - pausedSinceRef.current) / 1000));
      setPausedSeconds(pausedBaseRef.current + elapsed);
    };
    const intervalId = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [activeSessionId, activeSessionStatus]);

  useEffect(() => {
    let cancelled = false;
    void getStudyRoutine()
      .then((routine) => {
        if (cancelled) return;
        const ui = routine.uiSettings;
        if (ui?.pomodoroSettings) {
          const loaded: PomodoroSettings = {
            focusMinutes: clampPomodoroMinutes(ui.pomodoroSettings.focusMinutes, 25, 1, 360),
            shortBreakMinutes: clampPomodoroMinutes(ui.pomodoroSettings.shortBreakMinutes, 5, 1, 120),
            longBreakMinutes: clampPomodoroMinutes(ui.pomodoroSettings.longBreakMinutes, 15, 1, 180),
          };
          setSettings(loaded);
          if (!running) {
            setSecondsLeftState(loaded.focusMinutes * 60);
            secondsLeftRef.current = loaded.focusMinutes * 60;
          }
        }
        if (typeof ui?.pomodoroMuted === "boolean") {
          setMuted(ui.pomodoroMuted);
        }
        hydratedFromDbRef.current = true;
      })
      .catch(() => {
        hydratedFromDbRef.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hydratedFromDbRef.current) return;
    void saveStudyRoutine({ uiSettings: { pomodoroSettings: settings } }).catch(() => undefined);
  }, [settings]);

  useEffect(() => {
    if (!hydratedFromDbRef.current) return;
    void saveStudyRoutine({ uiSettings: { pomodoroMuted: muted } }).catch(() => undefined);
  }, [muted]);

  useEffect(() => {
    if (!running) {
      endsAtRef.current = null;
      return;
    }
    endsAtRef.current = Date.now() + secondsLeftRef.current * 1000;
    const syncRemaining = () => {
      if (endsAtRef.current === null) return;
      const remaining = Math.max(0, Math.ceil((endsAtRef.current - Date.now()) / 1000));
      secondsLeftRef.current = remaining;
      setSecondsLeftState(remaining);
    };
    const intervalId = window.setInterval(syncRemaining, 500);
    document.addEventListener("visibilitychange", syncRemaining);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", syncRemaining);
    };
  }, [running, timerRevision]);

  return {
    settings,
    setSettings,
    phase,
    setPhase,
    secondsLeft,
    setSecondsLeft,
    running,
    setRunning,
    linkedToSession,
    setLinkedToSession,
    muted,
    setMuted,
    completedFocusCount,
    setCompletedFocusCount,
    message,
    setMessage,
    pausedSeconds,
    sessionCategory,
    setSessionCategory,
    sessionStopPoint,
    setSessionStopPoint,
  };
}

export type PersistentPomodoroState = ReturnType<typeof usePersistentPomodoro>;
