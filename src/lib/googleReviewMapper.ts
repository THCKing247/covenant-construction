import { googleHttpsUrl } from "./googlePlaceLinks";
import type { GoogleReviewCard, GoogleReviewsLive } from "./googleReviewTypes";

const REVIEW_LIMIT = 5;

type PlaceLinks = {
  mapsUri: string;
  writeReviewUri: string;
};

function score(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 1 || value > 5) return null;
  return value;
}

function ratingCount(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 100_000_000) return null;
  return value;
}

function localizedText(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const text = (value as { text?: unknown }).text;
  if (typeof text !== "string" || text.length === 0) return null;
  return text;
}

function plainString(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0) return null;
  return value;
}

function publishTime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function samePlace(id: unknown, expected: string): boolean {
  return id === expected || id === `places/${expected}`;
}

function reviewFromGoogle(value: unknown, index: number, placeMapsUri: string): GoogleReviewCard | null {
  if (!value || typeof value !== "object") return null;
  const review = value as Record<string, unknown>;
  const localized = localizedText(review.text);
  const original = localizedText(review.originalText);
  const text = localized ?? original ?? "";
  const rating = score(review.rating);
  if (!text && rating == null) return null;

  const attribution =
    review.authorAttribution && typeof review.authorAttribution === "object"
      ? (review.authorAttribution as Record<string, unknown>)
      : {};
  const authorName = plainString(attribution.displayName)?.trim() || "Google user";
  const translated = Boolean(localized && original && localized !== original);
  const name = plainString(review.name);

  return {
    id: name ? `${name}#${index}` : `review-${index}`,
    authorName,
    authorUri: googleHttpsUrl(attribution.uri),
    authorPhotoUri: googleHttpsUrl(attribution.photoUri),
    rating,
    text,
    originalText: translated ? original : null,
    translated,
    relativeTime: plainString(review.relativePublishTimeDescription),
    publishTime: publishTime(review.publishTime),
    mapsUri: googleHttpsUrl(review.googleMapsUri) ?? placeMapsUri,
    flagContentUri: googleHttpsUrl(review.flagContentUri),
  };
}

export function mapPlaceToLive(place: unknown, expectedPlaceId: string, links: PlaceLinks): GoogleReviewsLive | null {
  if (!place || typeof place !== "object") return null;
  const record = place as Record<string, unknown>;
  if (!samePlace(record.id, expectedPlaceId) && !samePlace(record.name, expectedPlaceId)) return null;

  const mapsUri = googleHttpsUrl(record.googleMapsUri) ?? links.mapsUri;
  const rawReviews = Array.isArray(record.reviews) ? record.reviews.slice(0, REVIEW_LIMIT) : [];
  const reviews = rawReviews.flatMap((review, index) => {
    const card = reviewFromGoogle(review, index, mapsUri);
    return card ? [card] : [];
  });

  return {
    status: "live",
    rating: score(record.rating),
    ratingCount: ratingCount(record.userRatingCount),
    mapsUri,
    writeReviewUri: links.writeReviewUri,
    reviews,
  };
}

function parseReview(value: unknown, placeMapsUri: string): GoogleReviewCard | null {
  if (!value || typeof value !== "object") return null;
  const review = value as Record<string, unknown>;
  if (typeof review.id !== "string" || review.id.length === 0) return null;
  if (typeof review.authorName !== "string" || review.authorName.trim().length === 0) return null;
  if (typeof review.text !== "string") return null;
  if (typeof review.translated !== "boolean") return null;
  const rating = review.rating === null ? null : score(review.rating);
  if (review.rating !== null && rating == null) return null;
  if (!review.text && rating == null) return null;
  const mapsUri = googleHttpsUrl(review.mapsUri) ?? placeMapsUri;
  const originalText = review.originalText === null ? null : plainString(review.originalText);
  if (review.originalText !== null && originalText == null) return null;
  const relativeTime = review.relativeTime === null ? null : plainString(review.relativeTime);
  if (review.relativeTime !== null && relativeTime == null) return null;
  const published = review.publishTime === null ? null : publishTime(review.publishTime);
  if (review.publishTime !== null && published == null) return null;
  const authorUri = review.authorUri === null ? null : googleHttpsUrl(review.authorUri);
  if (review.authorUri !== null && authorUri == null) return null;
  const authorPhotoUri = review.authorPhotoUri === null ? null : googleHttpsUrl(review.authorPhotoUri);
  if (review.authorPhotoUri !== null && authorPhotoUri == null) return null;
  const flagContentUri = review.flagContentUri === null ? null : googleHttpsUrl(review.flagContentUri);
  if (review.flagContentUri !== null && flagContentUri == null) return null;

  return {
    id: review.id,
    authorName: review.authorName,
    authorUri,
    authorPhotoUri,
    rating,
    text: review.text,
    originalText: review.translated ? originalText : null,
    translated: review.translated,
    relativeTime,
    publishTime: published,
    mapsUri,
    flagContentUri,
  };
}

export function parseLiveResponse(value: unknown): GoogleReviewsLive | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (record.status !== "live") return null;
  const mapsUri = googleHttpsUrl(record.mapsUri);
  const writeReviewUri = googleHttpsUrl(record.writeReviewUri);
  if (!mapsUri || !writeReviewUri) return null;
  if (!Array.isArray(record.reviews) || record.reviews.length > REVIEW_LIMIT) return null;
  const rating = record.rating === null ? null : score(record.rating);
  if (record.rating !== null && rating == null) return null;
  const count = record.ratingCount === null ? null : ratingCount(record.ratingCount);
  if (record.ratingCount !== null && count == null) return null;

  const reviews: GoogleReviewCard[] = [];
  for (const entry of record.reviews) {
    const review = parseReview(entry, mapsUri);
    if (!review) return null;
    reviews.push(review);
  }

  return {
    status: "live",
    rating,
    ratingCount: count,
    mapsUri,
    writeReviewUri,
    reviews,
  };
}
