import type { ErrorComponentProps } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";

export function AppErrorComponent({ error }: ErrorComponentProps) {
  const { t } = useI18n();
  console.error(error);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-3 px-6">
      <p className="font-mono text-xs uppercase tracking-widest text-accent">Error</p>
      <h1 className="text-2xl font-semibold">{t.errorTitle}</h1>
      <p className="text-muted">{t.errorFallback}</p>
      <button
        type="button"
        className="mt-2 self-start text-sm underline underline-offset-4"
        onClick={() => window.location.reload()}
      >
        Reload
      </button>
    </main>
  );
}
