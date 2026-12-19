import { jsonNoStore } from "@/lib/api-response";
import { loadSiteSettings } from "@/lib/site-settings";

// Public, read-only view of the site settings (announcement, hero copy,
// payment instructions, support contacts). Falls back to defaults so it never
// errors when the settings table is empty.
export async function GET() {
  const settings = await loadSiteSettings();
  return jsonNoStore({ settings });
}
