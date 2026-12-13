import { useEffect } from "react";
import { createFileRoute, getRouteApi, useNavigate } from "@tanstack/react-router";
import { spotifyFinishSignIn } from "@/lib/export/spotify";
import { useI18n } from "@/lib/i18n";
import { KEYS } from "@/lib/storage";

const root = getRouteApi("__root__");

export const Route = createFileRoute("/callback/spotify")({ component: SpotifyCallback });

// The code is single-use; make sure a re-mounted effect can't spend it twice.
let handled = false;

function SpotifyCallback() {
  const { spotifyClientId } = root.useLoaderData();
  const { t } = useI18n();
  const navigate = useNavigate();

  useEffect(() => {
    if (handled) return;
    handled = true;
    const params = new URLSearchParams(window.location.search);
    (async () => {
      try {
        if (!spotifyClientId) throw new Error("not configured");
        await spotifyFinishSignIn(spotifyClientId, params);
      } catch (error) {
        console.error("[spotify] sign-in failed", error);
        sessionStorage.removeItem(KEYS.pendingExport);
        sessionStorage.setItem(KEYS.flash, "spotifyAuthFailed");
      }
      handled = false;
      void navigate({ to: "/", replace: true });
    })();
  }, [navigate, spotifyClientId]);

  return (
    <main className="grid min-h-dvh place-items-center px-6 font-mono text-sm text-muted">
      {t.connecting}
    </main>
  );
}
