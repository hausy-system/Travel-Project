from django.shortcuts import get_object_or_404
from ninja import Router
from ninja.errors import HttpError

from apps.core.triage import is_safe_next_path
from apps.places.models import Place

from .models import User

router = Router(tags=["accounts"])


@router.get("/users/{user_id}")
def public_profile(request, user_id: str):
    user = get_object_or_404(User.objects.select_related("home_district"), id=user_id)
    approved_qs = Place.objects.filter(
        contributor=user, status=Place.Status.APPROVED, deleted_at__isnull=True
    ).select_related("district", "category")
    return {
        "id": str(user.id),
        "public_name": user.public_name,
        "photo": user.photo,
        "home_district": user.home_district.name if user.home_district else None,
        "approved_count": approved_qs.count(),
        "approved_places": [
            {
                "name": p.name,
                "slug": p.slug,
                "district": p.district.name,
                "category": p.category.name,
            }
            for p in approved_qs[:20]
        ],
    }


@router.get("/auth/return-check")
def validate_return_path(request, next: str = "/"):
    if not is_safe_next_path(next):
        raise HttpError(400, "Invalid return path.")
    return {"next": next}
