import { ReviewsCarousel } from "@/components/ReviewsCarousel";
import { configuredPlaceId } from "@/lib/googlePlaceLinks";

export function GoogleReviews() {
  return (
    <section className="details dark" id="testimonials">
      <div className="kicker">Client Experience</div>
      <h2>BUILT ON TRUST</h2>
      <p>Clients share their experience on Google Maps.</p>
      <ReviewsCarousel placeId={configuredPlaceId()} />
    </section>
  );
}
