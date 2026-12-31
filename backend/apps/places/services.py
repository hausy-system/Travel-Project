from django.contrib.gis.geos import Point
from django.core.cache import cache
from django.db import transaction
from django.db.models import Avg, Count
from django.utils.text import slugify

from apps.core.models import PendingUpload
from apps.core.tasks import process_upload_task
from apps.core.triage import normalize_kerala_name

from .models import Category, District, Place, PlacePhoto
from .selectors import HOME_CACHE_KEY, is_point_within_district


def invalidate_place_caches(district_slug: str, place_slug: str) -> None:
    cache.delete_many(
        [
            HOME_CACHE_KEY,
            f"district:{district_slug}:cats:v1",
            f"place:{place_slug}:v1",
        ]
    )


def build_unique_slug(name: str, district_slug: str) -> str:
    base = slugify(name) or "place"
    if not Place.objects.filter(slug=base, deleted_at__isnull=True).exists():
        return base
    suffixed = f"{base}-{district_slug}"
    if not Place.objects.filter(slug=suffixed, deleted_at__isnull=True).exists():
        return suffixed
    counter = 2
    while Place.objects.filter(slug=f"{suffixed}-{counter}", deleted_at__isnull=True).exists():
        counter += 1
    return f"{suffixed}-{counter}"


def create_place_submission(
    *,
    contributor,
    name: str,
    district: District,
    category: Category,
    locality: str,
    lat: float,
    lng: float,
    description: str,
    directions: str = "",
    hours: str = "",
    fees: str = "",
    best_time: str = "",
    access_notes: str = "",
    upload_ids: list[str] | None = None,
    idempotency_key: str = "",
) -> Place:
    if idempotency_key:
        existing = Place.objects.filter(
            contributor=contributor, idempotency_key=idempotency_key
        ).first()
        if existing:
            return existing

    point = Point(lng, lat, srid=4326)
    allowed, _borderline = is_point_within_district(point, district)
    if not allowed:
        raise ValueError(f"Map pin is outside {district.name} district boundary.")

    with transaction.atomic():
        place = Place.objects.create(
            name=name.strip(),
            name_normalized=normalize_kerala_name(name),
            slug=build_unique_slug(name, district.slug),
            district=district,
            category=category,
            contributor=contributor,
            locality=locality.strip(),
            location=point,
            description=description.strip(),
            directions=directions.strip(),
            hours=hours.strip(),
            fees=fees.strip(),
            best_time=best_time.strip(),
            access_notes=access_notes.strip(),
            status=Place.Status.PENDING,
            idempotency_key=idempotency_key,
        )
        for idx, upload_id in enumerate(upload_ids or []):
            upload = PendingUpload.objects.filter(id=upload_id, purpose="place").first()
            if upload:
                PlacePhoto.objects.create(place=place, sort_order=idx, is_published=False)
                transaction.on_commit(lambda uid=str(upload.id): process_upload_task.delay(uid))
    return place


def recompute_place_rating(place_id) -> None:
    """
    Atomically updates denormalized avg_rating / review_count strictly over
    published reviews so hiding or restoring a review stays consistent.
    """
    from apps.reviews.models import Review

    with transaction.atomic():
        place = Place.objects.select_for_update().get(id=place_id)
        stats = Review.objects.filter(
            place=place, status=Review.Status.PUBLISHED
        ).aggregate(avg=Avg("rating"), cnt=Count("id"))
        place.avg_rating = round(float(stats["avg"] or 0), 2)
        place.review_count = int(stats["cnt"] or 0)
        place.save(update_fields=["avg_rating", "review_count", "updated_at"])
        invalidate_place_caches(place.district.slug, place.slug)
