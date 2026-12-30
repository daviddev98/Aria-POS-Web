"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  getTourForPathname,
  GuidedTourStep,
  PageTourDefinition,
  TourSide,
} from "@/lib/guided-tours";

const SEEN_TOURS_STORAGE_KEY = "aria_guided_tours_seen_v1";
const SPOTLIGHT_PADDING = 8;
const POPOVER_WIDTH = 360;
const POPOVER_ESTIMATED_HEIGHT = 210;
const VIEWPORT_MARGIN = 14;

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface TourSessionState {
  tourKey: string;
  steps: GuidedTourStep[];
  stepIndex: number;
}

interface GuidedTourContextValue {
  isActive: boolean;
  currentTour: PageTourDefinition | null;
  startCurrentPageTour: () => void;
  resetAllTours: () => void;
  dismissTour: () => void;
}

const GuidedTourContext = createContext<GuidedTourContextValue | null>(null);

function readSeenTours(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SEEN_TOURS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === "string");
    }
    return [];
  } catch {
    return [];
  }
}

function writeSeenTours(keys: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SEEN_TOURS_STORAGE_KEY, JSON.stringify(keys));
  } catch {
    // Ignorar errores de almacenamiento local
  }
}

function markTourSeen(key: string): void {
  const existing = readSeenTours();
  if (!existing.includes(key)) {
    writeSeenTours([...existing, key]);
  }
}

function findVisibleTargetElement(target?: string): HTMLElement | null {
  if (!target || typeof document === "undefined") return null;
  const elements = document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`);
  for (const el of elements) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return el;
    }
  }
  return null;
}

function resolveAvailableSteps(tour: PageTourDefinition): GuidedTourStep[] {
  return tour.steps.filter((step) => {
    if (!step.target) return true;
    return findVisibleTargetElement(step.target) !== null;
  });
}

function computePopoverPosition(
  targetRect: RectBox | null,
  preferredSide: TourSide,
  viewportWidth: number,
  viewportHeight: number,
): { top: number; left: number } {
  const cardWidth = Math.min(POPOVER_WIDTH, viewportWidth - VIEWPORT_MARGIN * 2);
  const gap = 14;

  if (!targetRect || preferredSide === "center") {
    return {
      top: Math.max(VIEWPORT_MARGIN, (viewportHeight - POPOVER_ESTIMATED_HEIGHT) / 2),
      left: Math.max(VIEWPORT_MARGIN, (viewportWidth - cardWidth) / 2),
    };
  }

  const spaceBelow = viewportHeight - (targetRect.top + targetRect.height);
  const spaceAbove = targetRect.top;
  const spaceRight = viewportWidth - (targetRect.left + targetRect.width);
  const spaceLeft = targetRect.left;

  const tryPlace = (side: Exclude<TourSide, "center">): { top: number; left: number } | null => {
    if (side === "bottom" && spaceBelow >= POPOVER_ESTIMATED_HEIGHT + gap) {
      return {
        top: targetRect.top + targetRect.height + gap,
        left: targetRect.left + targetRect.width / 2 - cardWidth / 2,
      };
    }
    if (side === "top" && spaceAbove >= POPOVER_ESTIMATED_HEIGHT + gap) {
      return {
        top: targetRect.top - POPOVER_ESTIMATED_HEIGHT - gap,
        left: targetRect.left + targetRect.width / 2 - cardWidth / 2,
      };
    }
    if (side === "right" && spaceRight >= cardWidth + gap) {
      return {
        top: targetRect.top + targetRect.height / 2 - POPOVER_ESTIMATED_HEIGHT / 2,
        left: targetRect.left + targetRect.width + gap,
      };
    }
    if (side === "left" && spaceLeft >= cardWidth + gap) {
      return {
        top: targetRect.top + targetRect.height / 2 - POPOVER_ESTIMATED_HEIGHT / 2,
        left: targetRect.left - cardWidth - gap,
      };
    }
    return null;
  };

  const order: Array<Exclude<TourSide, "center">> = [
    preferredSide,
    "bottom",
    "top",
    "right",
    "left",
  ];

  let pos: { top: number; left: number } | null = null;
  for (const side of order) {
    pos = tryPlace(side);
    if (pos) break;
  }

  if (!pos) {
    pos = {
      top: Math.max(VIEWPORT_MARGIN, viewportHeight - POPOVER_ESTIMATED_HEIGHT - VIEWPORT_MARGIN),
      left: (viewportWidth - cardWidth) / 2,
    };
  }

  return {
    top: Math.min(
      Math.max(VIEWPORT_MARGIN, pos.top),
      Math.max(VIEWPORT_MARGIN, viewportHeight - POPOVER_ESTIMATED_HEIGHT - VIEWPORT_MARGIN),
    ),
    left: Math.min(
      Math.max(VIEWPORT_MARGIN, pos.left),
      Math.max(VIEWPORT_MARGIN, viewportWidth - cardWidth - VIEWPORT_MARGIN),
    ),
  };
}

export function GuidedTourProvider({
  children,
  autoStartEnabled = true,
}: {
  children: React.ReactNode;
  autoStartEnabled?: boolean;
}) {
  const pathname = usePathname();
  const currentTour = useMemo(() => getTourForPathname(pathname), [pathname]);

  const [session, setSession] = useState<TourSessionState | null>(null);
  const [measurement, setMeasurement] = useState<{
    rect: RectBox | null;
    viewportWidth: number;
    viewportHeight: number;
  }>({ rect: null, viewportWidth: 1280, viewportHeight: 800 });

  // Si cambia la ruta, la sesión de la ruta anterior se ignora automáticamente
  const activeSession =
    session && currentTour && session.tourKey === currentTour.key ? session : null;
  const isActive = activeSession !== null;
  const activeSteps = activeSession?.steps ?? [];
  const stepIndex = activeSession?.stepIndex ?? 0;
  const activeStep = activeSession ? (activeSteps[stepIndex] ?? null) : null;

  const launchTour = useCallback((tour: PageTourDefinition) => {
    const available = resolveAvailableSteps(tour);
    if (available.length === 0) return;
    setSession({
      tourKey: tour.key,
      steps: available,
      stepIndex: 0,
    });
  }, []);

  const dismissTour = useCallback(() => {
    if (currentTour) {
      markTourSeen(currentTour.key);
    }
    setSession(null);
  }, [currentTour]);

  const nextStep = useCallback(() => {
    if (!activeSession) return;
    if (activeSession.stepIndex + 1 >= activeSession.steps.length) {
      dismissTour();
    } else {
      setSession({
        ...activeSession,
        stepIndex: activeSession.stepIndex + 1,
      });
    }
  }, [activeSession, dismissTour]);

  const prevStep = useCallback(() => {
    if (!activeSession) return;
    setSession({
      ...activeSession,
      stepIndex: Math.max(0, activeSession.stepIndex - 1),
    });
  }, [activeSession]);

  const goToStep = useCallback(
    (index: number) => {
      if (!activeSession) return;
      if (index < 0 || index >= activeSession.steps.length) return;
      setSession({
        ...activeSession,
        stepIndex: index,
      });
    },
    [activeSession],
  );

  const startCurrentPageTour = useCallback(() => {
    if (!currentTour) return;
    launchTour(currentTour);
  }, [currentTour, launchTour]);

  const resetAllTours = useCallback(() => {
    writeSeenTours([]);
    if (currentTour) {
      launchTour(currentTour);
    }
  }, [currentTour, launchTour]);

  // Primera visita a cada página: lanzar recorrido automáticamente una sola vez
  useEffect(() => {
    if (!autoStartEnabled || !currentTour) return;
    const seen = readSeenTours();
    if (seen.includes(currentTour.key)) return;

    const timer = window.setTimeout(() => {
      launchTour(currentTour);
    }, 450);

    return () => window.clearTimeout(timer);
  }, [autoStartEnabled, currentTour, launchTour]);

  // Seguir posición del elemento resaltado al abrir, desplazarse o redimensionar
  useEffect(() => {
    if (!isActive || !activeStep) return;

    const measure = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const el = findVisibleTargetElement(activeStep.target);
      if (!el) {
        setMeasurement({ rect: null, viewportWidth: vw, viewportHeight: vh });
        return;
      }
      const rect = el.getBoundingClientRect();
      setMeasurement({
        rect: {
          top: Math.max(0, rect.top - SPOTLIGHT_PADDING),
          left: Math.max(0, rect.left - SPOTLIGHT_PADDING),
          width: rect.width + SPOTLIGHT_PADDING * 2,
          height: rect.height + SPOTLIGHT_PADDING * 2,
        },
        viewportWidth: vw,
        viewportHeight: vh,
      });
    };

    const el = findVisibleTargetElement(activeStep.target);
    if (el) {
      const rect = el.getBoundingClientRect();
      const outOfView = rect.top < 72 || rect.bottom > window.innerHeight - 40;
      if (outOfView) {
        el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
      }
    }

    let rafId = window.requestAnimationFrame(measure);
    const delayed = window.setTimeout(measure, 340);

    const handleUpdate = () => {
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(measure);
    };

    window.addEventListener("scroll", handleUpdate, true);
    window.addEventListener("resize", handleUpdate);

    return () => {
      window.clearTimeout(delayed);
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", handleUpdate, true);
      window.removeEventListener("resize", handleUpdate);
    };
  }, [isActive, activeStep]);

  // Navegación por teclado (Escape, flecha izquierda y derecha)
  useEffect(() => {
    if (!isActive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        dismissTour();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        nextStep();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        prevStep();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isActive, dismissTour, nextStep, prevStep]);

  const popoverPos = useMemo(() => {
    if (!activeStep) return { top: 0, left: 0 };
    return computePopoverPosition(
      measurement.rect,
      activeStep.side ?? "bottom",
      measurement.viewportWidth,
      measurement.viewportHeight,
    );
  }, [activeStep, measurement]);

  const contextValue = useMemo<GuidedTourContextValue>(
    () => ({
      isActive,
      currentTour,
      startCurrentPageTour,
      resetAllTours,
      dismissTour,
    }),
    [isActive, currentTour, startCurrentPageTour, resetAllTours, dismissTour],
  );

  const isLastStep = stepIndex + 1 >= activeSteps.length;
  const targetRect = measurement.rect;

  return (
    <GuidedTourContext.Provider value={contextValue}>
      {children}

      {isActive && activeStep && (
        <div
          className="no-print fixed inset-0 z-[100]"
          role="dialog"
          aria-modal="true"
          aria-label={`Guía interactiva: ${activeStep.title}`}
        >
          {/* Capa oscura con recorte spotlight SVG */}
          <svg
            className="fixed inset-0 h-full w-full"
            xmlns="http://www.w3.org/2000/svg"
            onClick={dismissTour}
          >
            <defs>
              <mask id="aria-spotlight-mask">
                <rect x="0" y="0" width="100%" height="100%" fill="white" />
                {targetRect && (
                  <rect
                    x={targetRect.left}
                    y={targetRect.top}
                    width={targetRect.width}
                    height={targetRect.height}
                    rx={10}
                    ry={10}
                    fill="black"
                    className="transition-all duration-300 ease-out"
                  />
                )}
              </mask>
            </defs>
            <rect
              x="0"
              y="0"
              width="100%"
              height="100%"
              fill="rgba(15, 23, 42, 0.62)"
              mask="url(#aria-spotlight-mask)"
            />
          </svg>

          {/* Borde iluminado alrededor del elemento activo */}
          {targetRect && (
            <div
              className="pointer-events-none fixed rounded-[10px] ring-2 ring-primary shadow-[0_0_0_4px_rgba(37,99,235,0.22)] transition-all duration-300 ease-out"
              style={{
                top: targetRect.top,
                left: targetRect.left,
                width: targetRect.width,
                height: targetRect.height,
              }}
            />
          )}

          {/* Tarjeta popover explicativa */}
          <div
            className="fixed z-[101] w-[360px] max-w-[calc(100vw-28px)] rounded-xl border bg-card p-4 text-card-foreground shadow-2xl transition-all duration-300 ease-out"
            style={{
              top: popoverPos.top,
              left: popoverPos.left,
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-primary">
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {currentTour?.pageTitle} · Paso {stepIndex + 1} de {activeSteps.length}
                </span>
              </div>
              <button
                type="button"
                onClick={dismissTour}
                aria-label="Cerrar guía"
                className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <h3 className="mt-2 text-base font-bold leading-snug">{activeStep.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              {activeStep.description}
            </p>

            {/* Indicador de pasos */}
            <div className="mt-4 flex items-center gap-1.5">
              {activeSteps.map((s, idx) => (
                <button
                  key={`${s.title}-${idx}`}
                  type="button"
                  onClick={() => goToStep(idx)}
                  aria-label={`Ir al paso ${idx + 1}`}
                  className={
                    idx === stepIndex
                      ? "h-1.5 w-6 rounded-full bg-primary transition-all"
                      : idx < stepIndex
                        ? "h-1.5 w-2 rounded-full bg-primary/45 transition-all"
                        : "h-1.5 w-2 rounded-full bg-muted-foreground/25 transition-all"
                  }
                />
              ))}
            </div>

            {/* Navegación */}
            <div className="mt-4 flex items-center justify-between gap-2">
              {stepIndex === 0 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 text-xs text-muted-foreground"
                  onClick={dismissTour}
                >
                  Omitir
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1 text-xs"
                  onClick={prevStep}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Anterior
                </Button>
              )}

              <Button
                type="button"
                size="sm"
                className="h-8 gap-1 text-xs"
                onClick={nextStep}
              >
                {isLastStep ? "Entendido" : "Siguiente"}
                {!isLastStep && <ChevronRight className="h-3.5 w-3.5" />}
              </Button>
            </div>
          </div>
        </div>
      )}
    </GuidedTourContext.Provider>
  );
}

export function useGuidedTour(): GuidedTourContextValue {
  const ctx = useContext(GuidedTourContext);
  if (!ctx) {
    throw new Error("useGuidedTour debe usarse dentro de GuidedTourProvider.");
  }
  return ctx;
}
