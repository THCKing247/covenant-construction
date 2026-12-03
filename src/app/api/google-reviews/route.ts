import { NextResponse } from "next/server";
import { loadGoogleReviewsResponse } from "@/lib/googleReviews";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";
export const runtime = "nodejs";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store, max-age=0, must-revalidate",
  "CDN-Cache-Control": "no-store",
  "Netlify-CDN-Cache-Control": "no-store",
};

export async function GET() {
  const body = await loadGoogleReviewsResponse();
  return NextResponse.json(body, { headers: NO_STORE_HEADERS });
}
