import { useEffect, useLayoutEffect, useState } from "react";
import {
  buttonPrimaryClass,
  buttonQuietClass,
  buttonSecondaryClass,
  Eyebrow,
} from "./primitives";
import {
  ONBOARDING_STEPS,
  type TourViewId,
} from "./onboardingSteps";

type OnboardingTourProps = {
  isOpen: boolean;
  initialStepIndex: number;
  onClose: () => void;
  onNavigate: (view: TourViewId) => void;
};

type HighlightRect = {
  top: number;
  left: number;
  width: number;
  height: number;
};

const PADDING = 8;
const CARD_WIDTH = 380;
const CARD_ESTIMATED_HEIGHT = 270;

function findVisibleElement(selector?: string): HTMLElement | null {
  if (!selector) return null;
  const elements = Array.from(document.querySelectorAll(selector));
  for (const element of elements) {
    if (!(element instanceof HTMLElement)) continue;
    const rect = element.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return element;
    }
  }
  return null;
}

function computeVisibleRect(selector?: string): HighlightRect | null {
  const element = findVisibleElement(selector);
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  return {
    top: Math.max(4, rect.top - PADDING),
    left: Math.max(4, rect.left - PADDING),
    width: rect.width + PADDING * 2,
    height: rect.height + PADDING * 2,
  };
}

function computeTooltipPosition(rect: HighlightRect | null): {
  top: number;
  left: number;
  centered: boolean;
} {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cardWidth = Math.min(CARD_WIDTH, vw - 32);

  if (!rect) {
    return {
      top: Math.max(24, (vh - CARD_ESTIMATED_HEIGHT) / 2),
      left: Math.max(16, (vw - cardWidth) / 2),
      centered: true,
    };
  }

  const gap = 16;
  // Tenta posicionar à direita do elemento (ótimo para itens da barra lateral)
  if (rect.left + rect.width + gap + cardWidth <= vw - 16) {
    const top = Math.min(
      Math.max(16, rect.top),
      Math.max(16, vh - CARD_ESTIMATED_HEIGHT - 16),
    );
    return { top, left: rect.left + rect.width + gap, centered: false };
  }

  // Tenta posicionar abaixo do elemento (ótimo para botões do cabeçalho ou hero)
  if (rect.top + rect.height + gap + CARD_ESTIMATED_HEIGHT <= vh - 16) {
    const left = Math.min(
      Math.max(16, rect.left),
      Math.max(16, vw - cardWidth - 16),
    );
    return { top: rect.top + rect.height + gap, left, centered: false };
  }

  // Tenta posicionar acima do elemento
  if (rect.top - gap - CARD_ESTIMATED_HEIGHT >= 16) {
    const left = Math.min(
      Math.max(16, rect.left),
      Math.max(16, vw - cardWidth - 16),
    );
    return { top: rect.top - gap - CARD_ESTIMATED_HEIGHT, left, centered: false };
  }

  // Fallback centralizado em telas muito compactas
  return {
    top: Math.max(24, (vh - CARD_ESTIMATED_HEIGHT) / 2),
    left: Math.max(16, (vw - cardWidth) / 2),
    centered: true,
  };
}

export function OnboardingTour({
  isOpen,
  initialStepIndex,
  onClose,
  onNavigate,
}: OnboardingTourProps) {
  const [stepIndex, setStepIndex] = useState(initialStepIndex);
  const [highlightRect, setHighlightRect] = useState<HighlightRect | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ top: number; left: number; centered: boolean }>({
    top: 100,
    left: 100,
    centered: true,
  });

  useEffect(() => {
    if (isOpen) {
      setStepIndex(
        Math.max(0, Math.min(initialStepIndex, ONBOARDING_STEPS.length - 1)),
      );
    }
  }, [initialStepIndex, isOpen]);

  const step = ONBOARDING_STEPS[stepIndex];

  useLayoutEffect(() => {
    if (!isOpen) return;

    const updatePosition = () => {
      const target = findVisibleElement(step.targetSelector);
      if (target) {
        const rect = target.getBoundingClientRect();
        if (rect.top < 0 || rect.bottom > window.innerHeight) {
          target.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }
      const nextRect = computeVisibleRect(step.targetSelector);
      setHighlightRect(nextRect);
      setTooltipPos(computeTooltipPosition(nextRect));
    };

    updatePosition();
    const frameId = window.requestAnimationFrame(updatePosition);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [isOpen, step.targetSelector]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (event.key === "ArrowRight") {
        setStepIndex((current) => Math.min(current + 1, ONBOARDING_STEPS.length - 1));
      } else if (event.key === "ArrowLeft") {
        setStepIndex((current) => Math.max(current - 1, 0));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === ONBOARDING_STEPS.length - 1;

  return (
    <div
      className="fixed inset-0 z-50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-tour-title"
    >
      {/* Fundo clicável para fechar */}
      <div
        className={`fixed inset-0 transition-opacity duration-200 ${
          highlightRect ? "bg-transparent" : "bg-slate-950/70 backdrop-blur-xs"
        }`}
        onClick={onClose}
      />

      {/* Recorte Spotlight ao redor do componente destacado */}
      {highlightRect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-2xl border-2 border-blue-400 ring-4 ring-blue-500/30 transition-all duration-200 ease-out"
          style={{
            top: highlightRect.top,
            left: highlightRect.left,
            width: highlightRect.width,
            height: highlightRect.height,
            boxShadow: "0 0 0 9999px rgba(2, 6, 23, 0.72)",
          }}
        />
      )}

      {/* Balão explicativo posicionado ao lado do componente */}
      <div
        className="fixed z-10 w-[min(380px,calc(100vw-32px))] rounded-3xl border border-blue-500/35 bg-card p-5 shadow-2xl transition-all duration-200 ease-out"
        style={{
          top: tooltipPos.top,
          left: tooltipPos.left,
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
          <div>
            <Eyebrow>{step.eyebrow}</Eyebrow>
            <h2
              id="onboarding-tour-title"
              className="mt-1 font-heading text-lg font-bold text-ink"
            >
              {step.title}
            </h2>
          </div>
          <button
            type="button"
            className={buttonQuietClass}
            onClick={onClose}
            aria-label="Fechar tutorial"
          >
            Fechar
          </button>
        </div>

        <div className="mt-3 grid gap-3">
          <p className="text-xs leading-relaxed text-ink sm:text-sm">{step.description}</p>
          <p className="rounded-xl border border-blue-500/20 bg-blue-500/5 px-3 py-2 text-[11px] leading-relaxed text-muted">
            {step.tip}
          </p>

          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5" aria-label={`Passo ${stepIndex + 1} de ${ONBOARDING_STEPS.length}`}>
              {ONBOARDING_STEPS.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStepIndex(index)}
                  aria-label={`Ir para passo ${index + 1}: ${item.title}`}
                  className={`h-2 rounded-full transition-all cursor-pointer ${
                    index === stepIndex
                      ? "w-6 bg-blue-600"
                      : "w-2 bg-line hover:bg-muted"
                  }`}
                />
              ))}
            </div>
            <span className="text-[11px] font-semibold text-muted">
              Passo {stepIndex + 1} de {ONBOARDING_STEPS.length}
            </span>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          <button
            type="button"
            className={`${buttonSecondaryClass} px-3 py-1.5 text-xs`}
            onClick={() => {
              onNavigate(step.targetView);
              onClose();
            }}
          >
            {step.actionLabel}
          </button>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                className={`${buttonQuietClass} px-2.5 py-1.5 text-xs`}
                onClick={() => setStepIndex((current) => Math.max(0, current - 1))}
              >
                Anterior
              </button>
            )}
            {isLast ? (
              <button type="button" className={`${buttonPrimaryClass} px-3 py-1.5 text-xs`} onClick={onClose}>
                Começar a estudar
              </button>
            ) : (
              <button
                type="button"
                className={`${buttonPrimaryClass} px-3 py-1.5 text-xs`}
                onClick={() =>
                  setStepIndex((current) =>
                    Math.min(ONBOARDING_STEPS.length - 1, current + 1),
                  )
                }
              >
                Próximo →
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
