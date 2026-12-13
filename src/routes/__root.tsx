import { useMemo, useState } from "react";
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { Toaster } from "sonner";
import { I18nProvider, LANG_COOKIE, messages, type Locale } from "@/lib/i18n";
import { getBootstrap } from "@/lib/platform.functions";
import appCss from "../styles.css?url";

export const Route = createRootRoute({
  loader: () => getBootstrap(),
  staleTime: Infinity,
  head: ({ loaderData }) => {
    const t = messages[loaderData?.locale ?? "en"];
    return {
      meta: [
        { charSet: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { title: "QueueDrop" },
        { name: "description", content: t.metaDescription },
        { property: "og:title", content: "QueueDrop" },
        { property: "og:description", content: t.metaDescription },
        { property: "og:image", content: `${loaderData?.origin ?? ""}/og.png` },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "theme-color", content: "#f2efe6", media: "(prefers-color-scheme: light)" },
        { name: "theme-color", content: "#151513", media: "(prefers-color-scheme: dark)" },
      ],
      links: [
        { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
        { rel: "preconnect", href: "https://fonts.googleapis.com" },
        { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
        {
          rel: "stylesheet",
          href: "https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600&display=swap",
        },
        { rel: "stylesheet", href: appCss },
      ],
    };
  },
  component: Root,
});

function Root() {
  const bootstrap = Route.useLoaderData();
  const [locale, setLocaleState] = useState<Locale>(bootstrap.locale);
  const i18n = useMemo(
    () => ({
      locale,
      t: messages[locale],
      setLocale(next: Locale) {
        document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
        document.documentElement.lang = next;
        setLocaleState(next);
      },
    }),
    [locale],
  );

  return (
    <html lang={locale}>
      <head>
        <HeadContent />
      </head>
      <body>
        <I18nProvider value={i18n}>
          <Outlet />
        </I18nProvider>
        <Toaster
          position="bottom-center"
          toastOptions={{
            style: {
              background: "var(--color-fg)",
              color: "var(--color-bg)",
              border: "none",
              borderRadius: "4px",
              fontFamily: "var(--font-sans)",
            },
          }}
        />
        <Scripts />
      </body>
    </html>
  );
}
