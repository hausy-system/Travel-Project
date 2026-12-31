from django.conf import settings
from django.core.cache import cache
from django.db.models import Q
from django.shortcuts import get_object_or_404
from ninja import Router, Schema
from ninja.errors import HttpError

from .models import Category, District, Place, SavedPlace
from .selectors import get_district_categories, get_home_data
from .services import create_place_submission

router = Router(tags=["places"])


class SubmissionIn(Schema):
    name: str
    district_slug: str
    category_slug: str
    locality: str
    lat: float
    lng: float
    description: str
    directions: str = ""
    hours: str = ""
    fees: str = ""
    best_time: str = ""
    access_notes: str = ""
    upload_ids: list[str] = []


@router.get("/home")
def home(request):
    return get_home_data()


@router.get("/districts")
def list_districts(request):
    return list(District.objects.order_by("name").values("name", "slug"))


@router.get("/districts/{slug}/categories")
def district_categories(request, slug: str):
    get_object_or_404(District, slug=slug)
    return get_district_categories(slug)


@router.get("/places")
def list_places(
    request,
    district: str | None = None,
    category: str | None = None,
    q: str | None = None,
    page: int = 1,
):
    page = max(1, page)
    size = settings.DEFAULT_PAGE_SIZE
    qs = Place.objects.filter(
        status=Place.Status.APPROVED, deleted_at__isnull=True
    ).select_related("district", "category")
    if district:
        qs = qs.filter(district__slug=district)
    if category:
        qs = qs.filter(category__slug=category)
    if q:
        term = q.strip()
        qs = qs.filter(Q(name__icontains=term) | Q(locality__icontains=term))

    # Deterministic tie-breaking on id for stable pagination
    qs = qs.order_by("-avg_rating", "-review_count", "id")
    offset = (page - 1) * size
    items = list(qs[offset : offset + size])
    return {
        "page": page,
        "page_size": size,
        "results": [
            {
                "name": p.name,
                "slug": p.slug,
                "district": p.district.name,
                "locality": p.locality,
                "category": p.category.name,
                "avg_rating": float(p.avg_rating),
                "review_count": p.review_count,
            }
            for p in items
        ],
    }


@router.get("/places/{slug}")
def place_detail(request, slug: str):
    cache_key = f"place:{slug}:v1"
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    place = get_object_or_404(
        Place.objects.select_related("district", "category", "contributor").prefetch_related("photos"),
        slug=slug,
        status=Place.Status.APPROVED,
        deleted_at__isnull=True,
    )
    payload = {
        "id": str(place.id),
        "name": place.name,
        "slug": place.slug,
        "district": place.district.name,
        "district_slug": place.district.slug,
        "locality": place.locality,
        "category": place.category.name,
        "category_slug": place.category.slug,
        "lat": place.location.y,
        "lng": place.location.x,
        "description": place.description,
        "directions": place.directions,
        "hours": place.hours,
        "fees": place.fees,
        "best_time": place.best_time,
        "access_notes": place.access_notes,
        "avg_rating": float(place.avg_rating),
        "review_count": place.review_count,
        "contributor": {
            "id": str(place.contributor.id),
            "public_name": place.contributor.public_name,
        },
        "photos": [p.variants_json for p in place.photos.all() if p.is_published],
        "updated_at": place.updated_at.isoformat(),
    }
    cache.set(cache_key, payload, timeout=600)
    return payload


@router.get("/me/saved")
def list_saved(request):
    if not request.user.is_authenticated:
        raise HttpError(401, "Sign in required.")
    rows = (
        SavedPlace.objects.filter(user=request.user)
        .select_related("place", "place__district", "place__category")
        .order_by("-created_at")
    )
    return [
        {
            "id": str(r.place.id),
            "name": r.place.name,
            "slug": r.place.slug,
            "district": r.place.district.name,
            "category": r.place.category.name,
        }
        for r in rows
    ]


@router.put("/me/saved/{place_id}")
def save_place(request, place_id: str):
    if not request.user.is_authenticated:
        raise HttpError(401, "Sign in required.")
    place = get_object_or_404(Place, id=place_id, status=Place.Status.APPROVED)
    SavedPlace.objects.get_or_create(user=request.user, place=place)
    return {"saved": True}


@router.delete("/me/saved/{place_id}")
def unsave_place(request, place_id: str):
    if not request.user.is_authenticated:
        raise HttpError(401, "Sign in required.")
    SavedPlace.objects.filter(user=request.user, place_id=place_id).delete()
    return {"saved": False}


@router.get("/me/submissions")
def list_my_submissions(request):
    if not request.user.is_authenticated:
        raise HttpError(401, "Sign in required.")
    rows = (
        Place.objects.filter(contributor=request.user, deleted_at__isnull=True)
        .select_related("district", "category")
        .order_by("-updated_at")
    )
    return [
        {
            "id": str(p.id),
            "name": p.name,
            "district": p.district.name,
            "category": p.category.name,
            "status": p.status,
            "updated_at": p.updated_at.isoformat(),
        }
        for p in rows
    ]


@router.post("/me/submissions")
def submit_place(request, payload: SubmissionIn):
    if not request.user.is_authenticated:
        raise HttpError(401, "Sign in required.")
    district = get_object_or_404(District, slug=payload.district_slug)
    category = get_object_or_404(Category, slug=payload.category_slug, is_active=True)
    try:
        place = create_place_submission(
            contributor=request.user,
            name=payload.name,
            district=district,
            category=category,
            locality=payload.locality,
            lat=payload.lat,
            lng=payload.lng,
            description=payload.description,
            directions=payload.directions,
            hours=payload.hours,
            fees=payload.fees,
            best_time=payload.best_time,
            access_notes=payload.access_notes,
            upload_ids=payload.upload_ids,
            idempotency_key=request.headers.get("Idempotency-Key", ""),
        )
    except ValueError as exc:
        raise HttpError(400, str(exc))
    return {"id": str(place.id), "slug": place.slug, "status": place.status}
