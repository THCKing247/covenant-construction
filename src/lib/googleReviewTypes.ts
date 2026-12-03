export type GoogleReviewCard = {
  id: string;
  authorName: string;
  authorUri: string | null;
  authorPhotoUri: string | null;
  rating: number | null;
  text: string;
  originalText: string | null;
  translated: boolean;
  relativeTime: string | null;
  publishTime: string | null;
  mapsUri: string;
  flagContentUri: string | null;
};

export type GoogleReviewsLive = {
  status: "live";
  rating: number | null;
  ratingCount: number | null;
  mapsUri: string;
  writeReviewUri: string;
  reviews: GoogleReviewCard[];
};

export type GoogleReviewsFallback = {
  status: "fallback";
  reason: string;
  mapsUri: string;
  writeReviewUri: string;
};

export type GoogleReviewsResponse = GoogleReviewsLive | GoogleReviewsFallback;
