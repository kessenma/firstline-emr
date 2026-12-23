// apps/web/components/hooks/useToast.ts
import React, { createContext, useContext, useState, useCallback } from "react";
import * as ToastPrimitives from "@radix-ui/react-toast";
import { useDirection } from "@radix-ui/react-direction";
import { t } from "@firstline/shared/i18n";
import { X } from "lucide-react";
import { cn } from "@/utils/classNames";
import { createApiWrapper } from "@/utils/apiWrapper";

export type ToastProps = {
  title: string;
  description?: string;
  variant?: "default" | "destructive" | "success" | "error";
};

type ToastContextType = {
  toast: ToastProps | null;
  setToast: (toast: ToastProps | null) => void;
  api: ReturnType<typeof createApiWrapper>; // Add the `api` property
};

export const ToastContext = createContext<ToastContextType>({
  toast: null,
  setToast: () => {}, // Default no-op function
  api: createApiWrapper(() => {}), // Provide a default API wrapper
});

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
};

export const useToastState = () => {
  const [toast, setToastState] = useState<ToastProps | null>(null);

  const setToast = useCallback((newToast: ToastProps | null) => {
    setToastState(newToast);
    if (newToast) {
      setTimeout(() => setToastState(null), 5000);
    }
  }, []);

  const api = createApiWrapper(setToast);

  return { toast, setToast, api };
};

export const ToastComponent: React.FC = () => {
  const { toast, setToast } = useToast();
  // The toast sits at the end of the line, so it is swiped away towards that side.
  const swipeDirection = useDirection() === "rtl" ? "left" : "right";

  return (
    <ToastPrimitives.Provider swipeDirection={swipeDirection}>
      {toast && (
        <ToastPrimitives.Root
          className={cn(
            "fixed bottom-4 right-4 z-9999 flex items-center justify-between space-x-4 rounded-lg p-6 shadow-2xl transition-transform",

            // Shared styles for all non-destructive toasts
            "border-t-2 border-l-2 drop-shadow-lg bg-card text-card-foreground",

            toast.variant === "destructive" &&
              "border-destructive text-destructive-foreground bg-destructive",

            toast.variant === "error" && "border-destructive text-destructive-foreground bg-destructive",

            toast.variant === "success" && "border-teal-500 text-teal-600 dark:text-teal-400",

            toast.variant === "default" && "border-primary",
          )}
        >
          <div className="grid gap-1">
            {toast.title && (
              <ToastPrimitives.Title className="text-sm font-semibold">
                {toast.title}
              </ToastPrimitives.Title>
            )}
            {toast.description && (
              <ToastPrimitives.Description className="text-sm opacity-90">
                {toast.description}
              </ToastPrimitives.Description>
            )}
          </div>
          <ToastPrimitives.Close
            className="rounded-md p-1 text-foreground/50 opacity-0 transition-opacity hover:text-foreground focus:opacity-100 focus:outline-hidden focus:ring-2 group-hover:opacity-100"
            onClick={() => setToast(null)}
          >
            <X className="h-4 w-4" />
          </ToastPrimitives.Close>
        </ToastPrimitives.Root>
      )}
      {/* The region's name for screen readers; Radix fills in {hotkey} (F8) itself. */}
      <ToastPrimitives.Viewport label={t("Notifications ({hotkey})", { hotkey: "{hotkey}" })} />
    </ToastPrimitives.Provider>
  );
};
