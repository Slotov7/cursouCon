import { useEffect, useState } from "react";

export type PomodoroPhase = "focus" | "short_break" | "long_break";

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

function clampPomodoroMinutes(value: unknown, fallback: number, min: number, max: number): number {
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
      focusMinutes: clampPomodoroMinutes(parsed.focusMinutes, 25, 15, 90),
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

export function usePersistentPomodoro(activeSessionId: string | null) {
  const [settings, setSettings] = useState<PomodoroSettings>(readPomodoroSettings);
  const [phase, setPhase] = useState<PomodoroPhase>("focus");
  const [secondsLeft, setSecondsLeft] = useState<number>(() => settings.focusMinutes * 60);
  const [running, setRunning] = useState(false);
  const [linkedToSession, setLinkedToSession] = useState(false);
  const [muted, setMuted] = useState<boolean>(readPomodoroMuted);
  const [completedFocusCount, setCompletedFocusCount] = useState(0);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setLinkedToSession(false);
  }, [activeSessionId]);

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
    if (!running) return;
    const intervalId = window.setInterval(() => {
      setSecondsLeft((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [running]);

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
  };
}

export type PersistentPomodoroState = ReturnType<typeof usePersistentPomodoro>;
