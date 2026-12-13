import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequestHeader } from "@tanstack/react-start/server";
import { LANG_COOKIE, pickLocale, type Locale } from "@/lib/i18n";
import { env } from "@/lib/env.server";

export type Bootstrap = {
  locale: Locale;
  /** Absolute origin of this deployment, for og:image and friends. */
  origin: string;
  spotifyClientId: string | null;
  apple: boolean;
  ocr: boolean;
};

/** What the page needs to know before it renders: language and which exports are set up. */
export const getBootstrap = createServerFn({ method: "GET" }).handler(
  async (): Promise<Bootstrap> => {
    const { appleConfigured } = await import("./apple.server");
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
      apple: appleConfigured(),
      ocr: Boolean(env("XAI_API_KEY")),
    };
  },
);

export const getAppleToken = createServerFn({ method: "POST" }).handler(async () => {
  try {
    const { appleDeveloperToken } = await import("./apple.server");
    const token = await appleDeveloperToken();
    return token
      ? { ok: true as const, token }
      : { ok: false as const, error: "apple_unavailable" as const };
  } catch (error) {
    console.error("[apple] could not sign developer token", error);
    return { ok: false as const, error: "apple_unavailable" as const };
  }
});
