"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";

const ToastContext = createContext<(message: string) => void>(() => {});

/** Show a toast: a black pill that drops in from the top and leaves after 2.6s (DESIGN.md, Motion). */
export function useToast() {
  return useContext(ToastContext);
}

/** Holds the one toast on screen. Mount once, in the root layout. */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const show = useCallback((message: string) => setToast({ id: Date.now(), message }), []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast &&
        createPortal(
          <div key={toast.id} className="toast" role="status">
            <Icon name="tick" size={16} />
            {toast.message}
          </div>,
          document.body,
        )}
    </ToastContext.Provider>
  );
}
