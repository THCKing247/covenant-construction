import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { COVENANT_PLACE_ID, googleMapsPlaceUrl, googleWriteReviewUrl } from "./googlePlaceLinks";
import { mapPlaceToLive, parseLiveResponse } from "./googleReviewMapper";
import { readServerEnv } from "./serverEnv";

const placeId = COVENANT_PLACE_ID;
const links = {
  mapsUri: googleMapsPlaceUrl(placeId),
  writeReviewUri: googleWriteReviewUrl(placeId),
};

function review(index: number, text: string, rating = 5) {
  return {
    name: `places/${placeId}/reviews/${index}`,
    rating,
    text: { text, languageCode: "en" },
    relativePublishTimeDescription: "2 months ago",
    publishTime: "2026-10-02T15:00:00Z",
    googleMapsUri: `https://www.google.com/maps/reviews/data=!4m6!14m5!1m4!2m3!1sreview-${index}`,
    authorAttribution: {
      displayName: "Ada Example",
      uri: "https://www.google.com/maps/contrib/123",
      photoUri: "https://lh3.googleusercontent.com/a-/example",
    },
  };
}

describe("google review mapping", () => {
  it("reads a runtime secret without treating a build-time empty value as the key", () => {
    assert.equal(readServerEnv("GOOGLE_PLACES_API_KEY", { GOOGLE_PLACES_API_KEY: "server-secret" }), "server-secret");
    assert.equal(readServerEnv("GOOGLE_PLACES_API_KEY", {}), "");
    assert.equal(readServerEnv("GOOGLE_PLACES_API_KEY", { GOOGLE_PLACES_API_KEY: "  " }), "");
  });

  it("builds public Google Maps links without an API key", () => {
    assert.match(links.mapsUri, /Pismo\+Beach/);
    assert.match(links.mapsUri, new RegExp(`query_place_id=${placeId}`));
    assert.match(links.writeReviewUri, new RegExp(`placeid=${placeId}`));
    assert.equal(links.mapsUri.includes("key="), false);
    assert.equal(links.writeReviewUri.includes("key="), false);
  });

  it("keeps the Google payload exact and drops anything past five reviews", () => {
    const live = mapPlaceToLive(
      {
        id: placeId,
        rating: 4.8,
        userRatingCount: 12,
        googleMapsUri: "https://maps.google.com/?cid=123",
        apiKey: "secret-key",
        reviews: [
          review(1, "  Keep the spaces.  ", 1),
          {
            ...review(2, "Hello"),
            originalText: { text: "Hola", languageCode: "es" },
            authorAttribution: {
              displayName: "Bea Example",
              uri: "javascript:alert(1)",
              photoUri: "https://evil.example/photo.jpg",
            },
          },
          review(3, "Third"),
          review(4, "Fourth"),
          review(5, "Fifth"),
          review(6, "Sixth should not appear"),
        ],
      },
      placeId,
      links,
    );

    assert.ok(live);
    assert.equal(JSON.stringify(live).includes("secret-key"), false);
    assert.equal(JSON.stringify(live).includes("Sixth should not appear"), false);
    assert.equal(live.reviews.length, 5);
    assert.equal(live.rating, 4.8);
    assert.equal(live.ratingCount, 12);
    assert.equal(live.reviews[0]?.text, "  Keep the spaces.  ");
    assert.equal(live.reviews[0]?.rating, 1);
    assert.equal(live.reviews[0]?.authorName, "Ada Example");
    assert.equal(live.reviews[0]?.authorPhotoUri, "https://lh3.googleusercontent.com/a-/example");
    assert.equal(live.reviews[0]?.relativeTime, "2 months ago");
    assert.equal(live.reviews[1]?.translated, true);
    assert.equal(live.reviews[1]?.originalText, "Hola");
    assert.equal(live.reviews[1]?.authorUri, null);
    assert.equal(live.reviews[1]?.authorPhotoUri, null);
    assert.equal(live.mapsUri, "https://maps.google.com/?cid=123");
    assert.equal(parseLiveResponse(live)?.reviews.length, 5);
  });

  it("does not invent a rating or accept another business", () => {
    const empty = mapPlaceToLive({ id: placeId }, placeId, links);
    assert.deepEqual(empty, {
      status: "live",
      rating: null,
      ratingCount: null,
      mapsUri: links.mapsUri,
      writeReviewUri: links.writeReviewUri,
      reviews: [],
    });

    const other = mapPlaceToLive(
      {
        id: "ChIJAnotherPlace",
        rating: 5,
        userRatingCount: 40,
        reviews: [review(1, "Not this company")],
      },
      placeId,
      links,
    );
    assert.equal(other, null);
    const named = mapPlaceToLive({ name: `places/${placeId}`, rating: 4.9, userRatingCount: 12 }, placeId, links);
    assert.equal(named?.status, "live");
    assert.equal(named?.rating, 4.9);
    assert.equal(named?.ratingCount, 12);
    assert.equal(parseLiveResponse({ status: "fallback", mapsUri: links.mapsUri, writeReviewUri: links.writeReviewUri }), null);
    assert.equal(
      parseLiveResponse({
        status: "live",
        rating: 5,
        ratingCount: 1,
        mapsUri: "https://evil.example/maps",
        writeReviewUri: links.writeReviewUri,
        reviews: [],
      }),
      null,
    );
  });
});
