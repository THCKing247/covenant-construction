"use client";

import { useEffect, useId, useRef, useState } from "react";
import { googleMapsPlaceUrl, googleWriteReviewUrl, publicPlaceId } from "@/lib/googlePlaceLinks";
import { parseLiveResponse } from "@/lib/googleReviewMapper";
import type { GoogleReviewCard, GoogleReviewsLive } from "@/lib/googleReviewTypes";

const REVIEW_POLICY_URL = "https://support.google.com/contributionpolicy/answer/7400114";

function ratingLabel(rating: number): string {
  const shown = Number.isInteger(rating) ? String(rating) : rating.toFixed(1);
  return `${shown} out of 5 stars`;
}

function reviewCountLabel(count: number): string {
  return count === 1 ? "1 review" : `${count.toLocaleString("en-US")} reviews`;
}

function publishedLabel(publishTime: string | null): string | null {
  if (!publishTime) return null;
  const date = new Date(publishTime);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function StarRow({ rating, label }: { rating: number; label?: string }) {
  const rawId = useId().replace(/:/g, "");
  return (
    <span className="star-row" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {[0, 1, 2, 3, 4].map((index) => {
        const fill = Math.max(0, Math.min(1, rating - index));
        const gradientId = `${rawId}-${index}`;
        return (
          <svg key={index} className="star" viewBox="0 0 20 20" aria-hidden="true">
            <defs>
              <linearGradient id={gradientId}>
                <stop offset={`${fill * 100}%`} stopColor="currentColor" />
                <stop offset={`${fill * 100}%`} stopColor="transparent" />
              </linearGradient>
            </defs>
            <path
              d="M10 1.5 12.47 6.5l5.53.8-4 3.9.94 5.5L10 14.1 5.06 16.7l.94-5.5-4-3.9 5.53-.8L10 1.5Z"
              fill={`url(#${gradientId})`}
              stroke="currentColor"
              strokeWidth="1"
            />
          </svg>
        );
      })}
    </span>
  );
}

function Chevron({ direction }: { direction: "left" | "right" }) {
  return (
    <svg className="reviews-chevron" viewBox="0 0 20 20" aria-hidden="true">
      <path
        d={direction === "left" ? "M12.5 4.5 7 10l5.5 5.5" : "M7.5 4.5 13 10l-5.5 5.5"}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      />
    </svg>
  );
}

function ReviewCard({ review }: { review: GoogleReviewCard }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const published = publishedLabel(review.publishTime);

  useEffect(() => {
    setPhotoFailed(false);
  }, [review.authorPhotoUri]);

  return (
    <article className="review-card">
      {review.rating != null ? <StarRow rating={review.rating} label={ratingLabel(review.rating)} /> : null}
      {review.text ? (
        <blockquote className="review-quote" cite={review.mapsUri}>
          <p>{review.text}</p>
        </blockquote>
      ) : null}
      {review.translated && review.originalText ? (
        <details className="review-original">
          <summary>Translated by Google. Original text</summary>
          <p>{review.originalText}</p>
        </details>
      ) : null}
      <div className="review-author">
        {review.authorPhotoUri && !photoFailed ? (
          // Google serves these photos. The image optimizer would store a copy, which the Places terms do not allow.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={review.authorPhotoUri}
            alt=""
            width={44}
            height={44}
            referrerPolicy="no-referrer"
            onError={() => setPhotoFailed(true)}
          />
        ) : null}
        <div>
          {review.authorUri ? (
            <a href={review.authorUri} target="_blank" rel="noopener noreferrer">
              {review.authorName}
            </a>
          ) : (
            <span>{review.authorName}</span>
          )}
          {published || review.relativeTime ? (
            <small>
              {published ? <time dateTime={review.publishTime ?? undefined}>{published}</time> : null}
              {published && review.relativeTime ? " · " : null}
              {review.relativeTime}
            </small>
          ) : null}
        </div>
      </div>
      <div className="review-links">
        <a className="review-source" href={review.mapsUri} target="_blank" rel="noopener noreferrer">
          View on Google Maps
        </a>
        {review.flagContentUri ? (
          <a className="review-source" href={review.flagContentUri} target="_blank" rel="noopener noreferrer">
            Report review
          </a>
        ) : null}
      </div>
    </article>
  );
}

function ReviewActions({ mapsUri, writeReviewUri }: { mapsUri: string; writeReviewUri: string }) {
  return (
    <div className="review-actions">
      <a className="btn" href={writeReviewUri} target="_blank" rel="noopener noreferrer">
        Leave a Review
      </a>
      <a className="btn btn-outline" href={mapsUri} target="_blank" rel="noopener noreferrer">
        View All Reviews
      </a>
    </div>
  );
}

export function ReviewsCarousel({ placeId }: { placeId: string }) {
  const carouselId = useId();
  const startX = useRef<number | null>(null);
  const startY = useRef<number | null>(null);
  const [live, setLive] = useState<GoogleReviewsLive | null>(null);
  const [settled, setSettled] = useState(false);
  const [index, setIndex] = useState(0);

  const resolvedPlaceId = publicPlaceId(placeId);
  const fallbackMapsUri = googleMapsPlaceUrl(resolvedPlaceId);
  const fallbackWriteUri = googleWriteReviewUrl(resolvedPlaceId);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    fetch("/api/google-reviews", {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error("Google reviews are unavailable");
        return response.json() as Promise<unknown>;
      })
      .then((payload) => {
        if (!active) return;
        setLive(parseLiveResponse(payload));
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (active) setLive(null);
      })
      .finally(() => {
        if (active) setSettled(true);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  useEffect(() => {
    setIndex(0);
  }, [live]);

  const reviews = live?.reviews ?? [];
  const count = reviews.length;
  const safeIndex = count === 0 ? 0 : index % count;
  const mapsUri = live?.mapsUri ?? fallbackMapsUri;
  const writeReviewUri = live?.writeReviewUri ?? fallbackWriteUri;
  const showingGoogleContent = live != null && (live.rating != null || live.ratingCount != null || count > 0);

  function move(nextIndex: number) {
    if (count < 2) return;
    setIndex((nextIndex + count) % count);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (count < 2) return;
    const target = event.target;
    if (target instanceof Element && target.closest("a, .review-quote")) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      move(safeIndex - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      move(safeIndex + 1);
    }
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (count < 2) return;
    const target = event.target;
    if (target instanceof Element && target.closest("button, a")) return;
    startX.current = event.clientX;
    startY.current = event.clientY;
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    if (startX.current == null || startY.current == null) return;
    const deltaX = event.clientX - startX.current;
    const deltaY = event.clientY - startY.current;
    startX.current = null;
    startY.current = null;
    if (Math.abs(deltaX) < 48 || Math.abs(deltaX) < Math.abs(deltaY)) return;
    move(deltaX > 0 ? safeIndex - 1 : safeIndex + 1);
  }

  return (
    <div className="reviews-panel" aria-busy={settled ? undefined : true}>
      {showingGoogleContent && live ? (
        <>
          {live.rating != null || live.ratingCount != null ? (
            <div className="reviews-score">
              {live.rating != null ? (
                <>
                  <strong aria-hidden="true">{live.rating.toFixed(1)}</strong>
                  <StarRow rating={live.rating} label={ratingLabel(live.rating)} />
                </>
              ) : null}
              {live.ratingCount != null ? (
                <a href={mapsUri} target="_blank" rel="noopener noreferrer">
                  {reviewCountLabel(live.ratingCount)}
                </a>
              ) : null}
            </div>
          ) : null}
          {count > 0 ? (
            <div
              className="reviews-carousel"
              id={carouselId}
              role="region"
              aria-roledescription="carousel"
              aria-label="Google reviews"
              onKeyDown={onKeyDown}
              onPointerDown={onPointerDown}
              onPointerUp={onPointerUp}
            >
              <p className="reviews-live" aria-live="polite">
                {`Review ${safeIndex + 1} of ${count}`}
              </p>
              <div className="reviews-viewport">
                <div className="reviews-track" style={{ transform: `translateX(-${safeIndex * 100}%)` }}>
                  {reviews.map((review, reviewIndex) => {
                    const hidden = reviewIndex !== safeIndex;
                    return (
                      <div key={review.id} className="review-slide" aria-hidden={hidden} inert={hidden}>
                        <ReviewCard review={review} />
                      </div>
                    );
                  })}
                </div>
              </div>
              {count > 1 ? (
                <div className="reviews-carousel-bar">
                  <button type="button" className="reviews-nav" aria-label="Previous review" onClick={() => move(safeIndex - 1)}>
                    <Chevron direction="left" />
                  </button>
                  <div className="reviews-dots" role="tablist" aria-label="Choose a review">
                    {reviews.map((review, reviewIndex) => (
                      <button
                        key={review.id}
                        type="button"
                        className="reviews-dot"
                        role="tab"
                        aria-selected={reviewIndex === safeIndex}
                        aria-label={`Show review ${reviewIndex + 1} of ${count} from ${review.authorName}`}
                        onClick={() => setIndex(reviewIndex)}
                      >
                        <span />
                      </button>
                    ))}
                  </div>
                  <button type="button" className="reviews-nav" aria-label="Next review" onClick={() => move(safeIndex + 1)}>
                    <Chevron direction="right" />
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <p>Google does not have written reviews to display yet.</p>
          )}
        </>
      ) : (
        <p>Read client reviews for Covenant Construction of CA on Google Maps.</p>
      )}
      <ReviewActions mapsUri={mapsUri} writeReviewUri={writeReviewUri} />
      {showingGoogleContent ? (
        <div className="reviews-attribution">
          <p className="gmp-attribution" translate="no">
            Google Maps
          </p>
          {count > 0 ? <p className="reviews-notice">Reviews are ordered by relevance.</p> : null}
          <p className="reviews-notice">
            <a href={REVIEW_POLICY_URL} target="_blank" rel="noopener noreferrer">
              Google removes fake reviews when it identifies them.
            </a>
          </p>
        </div>
      ) : null}
    </div>
  );
}
