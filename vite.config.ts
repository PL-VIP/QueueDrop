import { defineConfig, loadEnv } from "vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { nitro } from "nitro/vite";

export default defineConfig(({ command, mode, isPreview }) => {
  // Server code reads process.env (that's what Vercel provides). Locally, fill
  // it from .env / .env.local without overriding anything already set.
  for (const [key, value] of Object.entries(loadEnv(mode, process.cwd(), ""))) {
    process.env[key] ??= value;
  }
  return {
    // Spotify refuses "localhost" as a redirect URI, so dev runs on 127.0.0.1.
    server: { host: "127.0.0.1", port: 3000 },
    resolve: { tsconfigPaths: true },
    plugins: [
      tailwindcss(),
      tanstackStart(),
      // Vercel Build Output API. Set NITRO_PRESET to target something else.
      ...(command === "build" || isPreview
        ? [nitro({ preset: process.env.NITRO_PRESET || "vercel" })]
        : []),
      viteReact(),
    ],
  };
});
