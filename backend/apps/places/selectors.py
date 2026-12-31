from django.conf import settings
from django.contrib.gis.geos import Point
from django.contrib.gis.measure import D
from django.contrib.postgres.search import TrigramSimilarity
from django.core.cache import cache
from django.db.models import Count, Q

from apps.core.triage import normalize_kerala_name

from .models import Category, District, Place

# Versioned cache keys (never use KEYS * / FLUSHDB)
HOME_CACHE_KEY = "home:v1"


def get_home_data() -> dict:
    cached = cache.get(HOME_CACHE_KEY)
    if cached is not None:
        return cached

    featured = list(
        Place.objects.filter(
            status=Place.Status.APPROVED, is_featured=True, deleted_at__isnull=True
        )
        .select_related("district", "category")
        .prefetch_related("photos")[:12]
    )
    top_contributors = list(
        Place.objects.filter(status=Place.Status.APPROVED, deleted_at__isnull=True)
        .values("contributor_id", "contributor__public_name", "contributor__home_district__name")
        .annotate(approved_count=Count("id"))
        .order_by("-approved_count", "contributor__public_name")[:10]
    )
    payload = {
        "featured": [
            {
                "name": p.name,
                "slug": p.slug,
                "district": p.district.name,
                "locality": p.locality,
                "category": p.category.name,
                "avg_rating": float(p.avg_rating),
                "review_count": p.review_count,
            }
            for p in featured
        ],
        "top_contributors": [
            {
                "id": str(row["contributor_id"]),
                "public_name": row["contributor__public_name"],
                "home_district": row["contributor__home_district__name"],
                "approved_count": row["approved_count"],
            }
            for row in top_contributors
        ],
    }
    cache.set(HOME_CACHE_KEY, payload, timeout=600)
    return payload


def get_district_categories(district_slug: str) -> list[dict]:
    """PRD D3: Only return categories that have published (approved) places."""
    key = f"district:{district_slug}:cats:v1"
    cached = cache.get(key)
    if cached is not None:
        return cached

    rows = list(
        Category.objects.filter(
            is_active=True,
            places__district__slug=district_slug,
            places__status=Place.Status.APPROVED,
            places__deleted_at__isnull=True,
        )
        .annotate(place_count=Count("places"))
        .filter(place_count__gt=0)
        .order_by("name")
        .values("name", "slug", "icon", "place_count")
    )
    cache.set(key, rows, timeout=600)
    return rows


def find_possible_duplicates(name: str, point: Point, exclude_place_id=None) -> list[dict]:
    """
    Combines 200 m PostGIS radius + pg_trgm similarity + Kerala transliteration
    normalization (e.g. Vazhachal / Vazhachaal, Munroe / Munro).
    """
    normalized = normalize_kerala_name(name)
    qs = Place.objects.filter(
        deleted_at__isnull=True,
        location__distance_lte=(point, D(m=settings.DUPLICATE_RADIUS_METERS)),
    ).exclude(status=Place.Status.REJECTED)
    if exclude_place_id:
        qs = qs.exclude(id=exclude_place_id)

    matches = (
        qs.annotate(sim=TrigramSimilarity("name", name))
        .filter(Q(sim__gte=0.35) | Q(name_normalized=normalized))
        .select_related("district")
        .order_by("-sim")[:5]
    )
    return [
        {
            "id": str(m.id),
            "name": m.name,
            "slug": m.slug,
            "district": m.district.name,
            "status": m.status,
            "similarity": round(float(m.sim or 0), 2),
        }
        for m in matches
    ]


def is_point_within_district(point: Point, district: District) -> tuple[bool, bool]:
    """
    Returns (is_allowed, is_coastal_borderline).
    Uses exact ST_Covers first, then allows a 300 m coastal buffer so valid
    beaches (Kappil, Marari, Bekal) are flagged for admin instead of blocked.
    """
    if district.boundary.covers(point):
        return True, False
    nearby = District.objects.filter(
        id=district.id,
        boundary__distance_lte=(point, D(m=settings.COASTAL_DISTRICT_BUFFER_METERS)),
    ).exists()
    return nearby, nearby
