import { importPKCS8, SignJWT } from "jose";
import { env } from "@/lib/env.server";

// Apple allows developer tokens to live up to six months. We mint short ones
// and keep them in memory for as long as the function instance is warm.
const LIFETIME_S = 60 * 60 * 12;
let cached: { token: string; expires: number } | null = null;

function privateKey(): string | undefined {
  const raw = env("APPLE_MUSIC_PRIVATE_KEY");
  if (!raw) return undefined;
  // Vercel's env UI keeps real newlines; .env files usually carry "\n".
  return raw.replace(/\\n/g, "\n");
}

export function appleConfigured(): boolean {
  return Boolean(env("APPLE_MUSIC_TEAM_ID") && env("APPLE_MUSIC_KEY_ID") && privateKey());
}

export async function appleDeveloperToken(): Promise<string | null> {
  if (!appleConfigured()) return null;
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.expires - 60 > now) return cached.token;

  const key = await importPKCS8(privateKey()!, "ES256");
  const origins = env("APPLE_MUSIC_ORIGINS")
    ?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  const token = await new SignJWT(origins?.length ? { origin: origins } : {})
    .setProtectedHeader({ alg: "ES256", kid: env("APPLE_MUSIC_KEY_ID")! })
    .setIssuer(env("APPLE_MUSIC_TEAM_ID")!)
    .setIssuedAt(now)
    .setExpirationTime(now + LIFETIME_S)
    .sign(key);
  cached = { token, expires: now + LIFETIME_S };
  return token;
}
