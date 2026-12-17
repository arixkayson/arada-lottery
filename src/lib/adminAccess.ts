import "server-only";

import { jsonNoStore } from "@/lib/api-response";
import {
  getAdminSessionCookie,
  verifyAdminSessionToken,
} from "@/lib/adminSession";

export function requireAdminSession(request: Request) {
  const token = getAdminSessionCookie(request);
  try {
    if (verifyAdminSessionToken(token)) return null;
    return jsonNoStore({ error: "Unauthorized." }, 401);
  } catch (error) {
    console.error("Could not verify the admin session.", error);
    return jsonNoStore(
      { error: "Admin authentication is not configured on the server." },
      503,
    );
  }
}
