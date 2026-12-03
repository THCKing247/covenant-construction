import { readServerEnv } from "./serverEnv";

export const COVENANT_PLACE_ID = "ChIJHTUEcS9yo08R8oWqi9-65AM";

const PLACE_ID_PATTERN = /^[A-Za-z0-9_-]{10,255}$/;
const MAPS_QUERY = "Covenant Construction of CA, Pismo Beach, CA";

const GOOGLE_HOST_SUFFIXES = [".google.com", ".googleusercontent.com", ".ggpht.com", ".gstatic.com"];
const GOOGLE_HOSTS = new Set(["google.com", "googleusercontent.com", "ggpht.com", "gstatic.com"]);

export function publicPlaceId(value: string | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (PLACE_ID_PATTERN.test(trimmed)) return trimmed;
  return COVENANT_PLACE_ID;
}

export function configuredPlaceId(): string {
  const fromEnv = readServerEnv("GOOGLE_PLACE_ID");
  if (fromEnv && !PLACE_ID_PATTERN.test(fromEnv)) {
    console.error("GOOGLE_PLACE_ID is not a valid place id");
  }
  return publicPlaceId(fromEnv);
}

export function googleHttpsUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    const allowed = GOOGLE_HOSTS.has(host) || GOOGLE_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
    if (!allowed) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function googleMapsPlaceUrl(placeId: string): string {
  const url = new URL("https://www.google.com/maps/search/");
  url.searchParams.set("api", "1");
  url.searchParams.set("query", MAPS_QUERY);
  url.searchParams.set("query_place_id", publicPlaceId(placeId));
  return url.toString();
}

export function googleWriteReviewUrl(placeId: string): string {
  const url = new URL("https://search.google.com/local/writereview");
  url.searchParams.set("placeid", publicPlaceId(placeId));
  return url.toString();
}
