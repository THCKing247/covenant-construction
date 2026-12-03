import { configuredPlaceId, googleMapsPlaceUrl, googleWriteReviewUrl } from "./googlePlaceLinks";
import { mapPlaceToLive } from "./googleReviewMapper";
import type { GoogleReviewsResponse } from "./googleReviewTypes";
import { reservePlacesRequest } from "./placesQuotaStore";
import { readServerEnv } from "./serverEnv";

const FIELD_MASK = [
  "id",
  "rating",
  "userRatingCount",
  "googleMapsUri",
  "reviews.name",
  "reviews.rating",
  "reviews.text",
  "reviews.originalText",
  "reviews.relativePublishTimeDescription",
  "reviews.publishTime",
  "reviews.authorAttribution.displayName",
  "reviews.authorAttribution.uri",
  "reviews.authorAttribution.photoUri",
  "reviews.googleMapsUri",
  "reviews.flagContentUri",
].join(",");

const inflight = new Map<string, Promise<GoogleReviewsResponse>>();

let missingKeyLogged = false;

function placesApiKey(): string | null {
  const key = readServerEnv("GOOGLE_PLACES_API_KEY");
  if (!key || /\s/.test(key)) {
    if (!missingKeyLogged) {
      missingKeyLogged = true;
      console.error("GOOGLE_PLACES_API_KEY is not available to the server runtime");
    }
    return null;
  }
  return key;
}

function fallbackFor(placeId: string): GoogleReviewsResponse {
  return {
    status: "fallback",
    mapsUri: googleMapsPlaceUrl(placeId),
    writeReviewUri: googleWriteReviewUrl(placeId),
  };
}

async function fetchPlace(placeId: string, key: string): Promise<unknown | null> {
  const url = new URL(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`);
  url.searchParams.set("languageCode", "en");
  const response = await fetch(url, {
    method: "GET",
    headers: {
      Accept: "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": FIELD_MASK,
    },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    console.error(`Google Places reviews request failed with status ${response.status}`);
    return null;
  }

  return (await response.json()) as unknown;
}

async function loadUncached(placeId: string): Promise<GoogleReviewsResponse> {
  const fallback = fallbackFor(placeId);
  const key = placesApiKey();
  if (!key) return fallback;

  const reserved = await reservePlacesRequest();
  if (reserved !== "ok") {
    if (reserved === "monthly") console.warn("Google Places monthly request cap reached");
    else if (reserved === "hourly" || reserved === "minute") console.warn("Google Places rate limit reached");
    else console.error("Google Places quota store is unavailable");
    return fallback;
  }

  try {
    const payload = await fetchPlace(placeId, key);
    if (!payload) return fallback;
    return (
      mapPlaceToLive(payload, placeId, {
        mapsUri: fallback.mapsUri,
        writeReviewUri: fallback.writeReviewUri,
      }) ?? fallback
    );
  } catch {
    console.error("Google Places reviews request failed");
    return fallback;
  }
}

export function loadGoogleReviewsResponse(): Promise<GoogleReviewsResponse> {
  const placeId = configuredPlaceId();
  const existing = inflight.get(placeId);
  if (existing) return existing;

  const promise = loadUncached(placeId).finally(() => {
    inflight.delete(placeId);
  });
  inflight.set(placeId, promise);
  return promise;
}
