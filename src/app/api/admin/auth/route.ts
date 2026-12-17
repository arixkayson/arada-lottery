import { NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_MAX_AGE_SECONDS,
  createAdminSessionToken,
  getAdminSessionCookie,
  isSameOriginRequest,
  verifyAdminPassword,
  verifyAdminSessionToken,
} from "@/lib/adminSession";
import { jsonNoStore } from "@/lib/api-response";

const cookieOptions = {
  httpOnly: true,
  maxAge: ADMIN_SESSION_MAX_AGE_SECONDS,
  path: "/",
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
};

export function GET(request: Request) {
  const token = getAdminSessionCookie(request);
  try {
    return jsonNoStore({ authenticated: verifyAdminSessionToken(token) });
  } catch (error) {
    console.error("Could not read the admin session.", error);
    return jsonNoStore(
      { error: "Admin authentication is not configured on the server." },
      503,
    );
  }
}

export async function POST(request: Request) {
  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return jsonNoStore({ error: "Invalid request body." }, 400);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return jsonNoStore({ error: "Invalid request body." }, 400);
  }
  const body = parsed as { action?: unknown; password?: unknown };

  if (body.action === "logout") {
    const response = NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } },
    );
    response.cookies.set(ADMIN_SESSION_COOKIE, "", {
      ...cookieOptions,
      maxAge: 0,
    });
    return response;
  }

  if (typeof body.password !== "string" || !body.password) {
    return jsonNoStore({ error: "Enter the admin password." }, 400);
  }

  try {
    if (!verifyAdminPassword(body.password)) {
      return jsonNoStore({ error: "Incorrect password." }, 401);
    }

    const response = NextResponse.json(
      { authenticated: true },
      { headers: { "Cache-Control": "no-store" } },
    );
    response.cookies.set(
      ADMIN_SESSION_COOKIE,
      createAdminSessionToken(),
      cookieOptions,
    );
    return response;
  } catch (error) {
    console.error("Could not establish the admin session.", error);
    return jsonNoStore(
      { error: "Admin authentication is not configured on the server." },
      503,
    );
  }
}

export function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) {
    return jsonNoStore({ error: "Forbidden." }, 403);
  }

  const response = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
  response.cookies.set(ADMIN_SESSION_COOKIE, "", {
    ...cookieOptions,
    maxAge: 0,
  });
  return response;
}
