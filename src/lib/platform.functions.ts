import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequestHeader } from "@tanstack/react-start/server";
import { LANG_COOKIE, pickLocale, type Locale } from "@/lib/i18n";
import { env } from "@/lib/env.server";

export type Bootstrap = {
  locale: Locale;
  /** Absolute origin of this deployment, for og:image and friends. */
  origin: string;
  spotifyClientId: string | null;
  /** Server-side AI reading is optional; without it screenshots are read in the browser. */
  aiOcr: boolean;
};

/** What the page needs to know before it renders: language and which exports are set up. */
export const getBootstrap = createServerFn({ method: "GET" }).handler(
  async (): Promise<Bootstrap> => {
    const chosen = getCookie(LANG_COOKIE);
    const header = getRequestHeader("accept-language") ?? "";
    const languages = header
      .split(",")
      .map((part) => part.split(";")[0]?.trim() ?? "")
      .filter(Boolean);
    const host = getRequestHeader("x-forwarded-host") ?? getRequestHeader("host") ?? "localhost";
    const proto =
      getRequestHeader("x-forwarded-proto") ??
      (host.startsWith("127.") || host.startsWith("localhost") ? "http" : "https");
    return {
      locale: pickLocale(chosen ? [chosen] : languages),
      origin: env("PUBLIC_URL")?.replace(/\/$/, "") ?? `${proto.split(",")[0]}://${host}`,
      spotifyClientId: env("SPOTIFY_CLIENT_ID") ?? null,
      aiOcr: Boolean(env("XAI_API_KEY")),
    };
  },
);
