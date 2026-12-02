"use client";

import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";

/**
 * `false` on the server and during hydration, then `true` — so portal content
 * (which only exists in the browser) never causes a hydration mismatch.
 */
function useIsMounted(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

export type ToastIntent = "success" | "warn" | "error" | "info";

interface Toast {
  id: number;
  message: string;
  intent: ToastIntent;
}

interface ToastContextValue {
  /** Show a transient toast. Defaults to `success`. */
  toast: (message: string, intent?: ToastIntent) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const intentStyles: Record<ToastIntent, string> = {
  success: "border-l-[var(--acid)]",
  warn: "border-l-[var(--orange)]",
  error: "border-l-[#d8453d]",
  info: "border-l-[#2f6fdb]",
};

/**
 * Wrap a surface to enable `useToast()`. One provider per route group is fine.
 * `themeClass` is applied to the portal container so the toast's CSS vars
 * (`--surface`/`--text`/`--hairline`) resolve — the portal renders at
 * `document.body`, outside the route group's theme scope.
 */
export function ToastProvider({
  children,
  themeClass = "theme-customer",
}: {
  children: ReactNode;
  themeClass?: "theme-customer" | "theme-staff";
}) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const mounted = useIsMounted();

  const toast = useCallback((message: string, intent: ToastIntent = "success") => {
    const id = nextId.current++;
    setToasts((t) => [...t, { id, message, intent }]);
    setTimeout(() => {
      setToasts((t) => t.filter((x) => x.id !== id));
    }, 3200);
  }, []);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      {mounted &&
        createPortal(
          <div className={cn(themeClass, "pointer-events-none fixed bottom-4 left-4 right-4 z-[300] flex flex-col items-end gap-2 sm:left-auto")}>
            {toasts.map((t) => (
              <div
                key={t.id}
                role="status"
                className={cn(
                  "pointer-events-auto min-w-56 max-w-sm rounded-[var(--radius-control)] border border-[var(--hairline)]",
                  "border-l-4 bg-[var(--surface)] px-4 py-3 text-sm text-[var(--text)] shadow-[0_20px_60px_rgba(0,0,0,0.35)]",
                  "animate-[sm-rise_0.18s_ease-out]",
                  intentStyles[t.intent],
                )}
              >
                {t.message}
              </div>
            ))}
          </div>,
          document.body,
        )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within a <ToastProvider>");
  return ctx;
}
