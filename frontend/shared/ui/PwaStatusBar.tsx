import { useEffect, useState } from "react";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export function PwaStatusBar() {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
    };
  }, []);

  if (isOnline && !installPrompt) return null;

  return (
    <div className="flex items-center gap-2">
      {!isOnline && (
        <span
          className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-300"
          role="status"
        >
          <span className="size-1.5 rounded-full bg-amber-500" />
          Offline
        </span>
      )}
      {installPrompt && (
        <button
          type="button"
          onClick={async () => {
            await installPrompt.prompt();
            await installPrompt.userChoice;
            setInstallPrompt(null);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-blue-500/35 bg-blue-600/15 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-600/25 dark:text-blue-300 cursor-pointer"
        >
          ↓ Instalar app
        </button>
      )}
    </div>
  );
}
