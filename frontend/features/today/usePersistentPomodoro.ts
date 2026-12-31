import { useCallback, useEffect, useRef, useState } from "react";

export type PomodoroPhase = "focus" | "short_break" | "long_break";
export type StudySessionCategory = "Teoria" | "Questões" | "Revisão" | "Lei seca";

export type PomodoroSettings = {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
};

const POMODORO_STORAGE_KEY = "cursoucon.pomodoro.settings";
const POMODORO_MUTED_STORAGE_KEY = "cursoucon.pomodoro.muted";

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

function readPomodoroSettings(): PomodoroSettings {
  try {
    const raw = window.localStorage.getItem(POMODORO_STORAGE_KEY);
    if (!raw) return DEFAULT_POMODORO_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PomodoroSettings>;
    return {
      focusMinutes: clampPomodoroMinutes(parsed.focusMinutes, 25, 15, 180),
      shortBreakMinutes: clampPomodoroMinutes(parsed.shortBreakMinutes, 5, 3, 20),
      longBreakMinutes: clampPomodoroMinutes(parsed.longBreakMinutes, 15, 10, 45),
    };
  } catch {
    return DEFAULT_POMODORO_SETTINGS;
  }
}

function readPomodoroMuted(): boolean {
  try {
    return window.localStorage.getItem(POMODORO_MUTED_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function usePersistentPomodoro(
  activeSessionId: string | null,
  activeSessionStatus?: string | null,
  initialPausedSeconds = 0,
) {
  const [settings, setSettings] = useState<PomodoroSettings>(readPomodoroSettings);
  const [phase, setPhase] = useState<PomodoroPhase>("focus");
  const [secondsLeft, setSecondsLeftState] = useState<number>(() => settings.focusMinutes * 60);
  const [running, setRunning] = useState(false);
  const [linkedToSession, setLinkedToSession] = useState(false);
  const [muted, setMuted] = useState<boolean>(readPomodoroMuted);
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
    try {
      window.localStorage.setItem(POMODORO_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Restricted WebView storage should not block the timer.
    }
  }, [settings]);

  useEffect(() => {
    try {
      window.localStorage.setItem(POMODORO_MUTED_STORAGE_KEY, String(muted));
    } catch {
      // Ignore restricted storage.
    }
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
