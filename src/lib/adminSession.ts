import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const ADMIN_SESSION_COOKIE = "arada_admin_session";
export const ADMIN_SESSION_MAX_AGE_SECONDS = 8 * 60 * 60;

function getSessionSecret() {
  const adminPassword = process.env.ADMIN_PORTAL_PASSWORD;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!adminPassword || !serviceRoleKey) {
    throw new Error(
      "Admin authentication requires ADMIN_PORTAL_PASSWORD and SUPABASE_SERVICE_ROLE_KEY.",
    );
  }

  return createHmac("sha256", serviceRoleKey)
    .update(`arada-admin-session:${adminPassword}`)
    .digest();
}

export function verifyAdminPassword(candidate: string) {
  const expected = process.env.ADMIN_PORTAL_PASSWORD;
  if (!expected) {
    throw new Error("ADMIN_PORTAL_PASSWORD is not configured.");
  }

  const expectedDigest = createHash("sha256").update(expected).digest();
  const candidateDigest = createHash("sha256").update(candidate).digest();
  return timingSafeEqual(expectedDigest, candidateDigest);
}

export function createAdminSessionToken(now = Date.now()) {
  const issuedAt = Math.floor(now / 1000);
  const payload = Buffer.from(
    JSON.stringify({
      issuedAt,
      expiresAt: issuedAt + ADMIN_SESSION_MAX_AGE_SECONDS,
    }),
  ).toString("base64url");
  const signature = createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");

  return `${payload}.${signature}`;
}

export function verifyAdminSessionToken(
  token: string | undefined,
  now = Date.now(),
) {
  if (!token) return false;

  const [payload, signature, extra] = token.split(".");
  if (
    !payload ||
    !signature ||
    extra !== undefined ||
    !/^[A-Za-z0-9_-]+$/.test(payload) ||
    !/^[A-Za-z0-9_-]+$/.test(signature)
  ) {
    return false;
  }

  const expectedSignature = createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest();
  const actualSignature = Buffer.from(signature, "base64url");
  if (
    actualSignature.length !== expectedSignature.length ||
    !timingSafeEqual(expectedSignature, actualSignature)
  ) {
    return false;
  }

  try {
    const session = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { issuedAt?: unknown; expiresAt?: unknown };
    const nowSeconds = Math.floor(now / 1000);

    return (
      typeof session.issuedAt === "number" &&
      typeof session.expiresAt === "number" &&
      session.issuedAt <= nowSeconds + 60 &&
      session.expiresAt > nowSeconds &&
      session.expiresAt - session.issuedAt === ADMIN_SESSION_MAX_AGE_SECONDS
    );
  } catch {
    return false;
  }
}

export function getAdminSessionCookie(request: Request) {
  const cookie = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${ADMIN_SESSION_COOKIE}=`));

  return cookie?.slice(ADMIN_SESSION_COOKIE.length + 1);
}

export function hasAdminSession(request: Request) {
  return verifyAdminSessionToken(getAdminSessionCookie(request));
}

export function isSameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  const forwardedProtocol = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    .trim();
  const protocol =
    forwardedProtocol || new URL(request.url).protocol.replace(":", "");

  if (!origin || !host) return false;
  try {
    return new URL(origin).origin === `${protocol}://${host}`;
  } catch {
    return false;
  }
}
