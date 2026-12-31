import logging

import httpx
from django.conf import settings
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from ninja import Router, Schema
from ninja.errors import HttpError

from apps.places.models import Place
from apps.places.selectors import find_possible_duplicates
from apps.places.services import invalidate_place_caches, recompute_place_rating
from apps.reviews.models import Review

from .models import ModerationLog

logger = logging.getLogger("naadodi.moderation")
router = Router(tags=["moderation"])


def _trigger_nextjs_revalidate(*, place_slug: str, district_slug: str, category_slug: str) -> None:
    if not settings.NEXT_REVALIDATE_URL or not settings.NEXT_REVALIDATE_SECRET:
        return
    try:
        httpx.post(
            settings.NEXT_REVALIDATE_URL,
            json={
                "placeSlug": place_slug,
                "districtSlug": district_slug,
                "categorySlug": category_slug,
            },
            headers={"x-revalidate-secret": settings.NEXT_REVALIDATE_SECRET},
            timeout=2.5,
        )
    except httpx.HTTPError:
        logger.warning("Next.js revalidate webhook failed for %s", place_slug)


class DecisionIn(Schema):
    action: str  # approve | request_changes | reject
    reason: str = ""


class ReviewModerationIn(Schema):
    status: str  # published | hidden_admin | rejected
    reason: str = ""


def _require_admin(request):
    if not request.user.is_authenticated or not getattr(request.user, "is_admin_role", False):
        raise HttpError(403, "Admin role required.")


@router.get("/submissions")
def moderation_queue(request):
    """PRD A1: Oldest pending submissions first, enriched with duplicate hints."""
    _require_admin(request)
    rows = (
        Place.objects.filter(status=Place.Status.PENDING, deleted_at__isnull=True)
        .select_related("district", "category", "contributor")
        .order_by("created_at", "id")[:50]
    )
    return [
        {
            "id": str(p.id),
            "name": p.name,
            "district": p.district.name,
            "category": p.category.name,
            "locality": p.locality,
            "contributor": p.contributor.public_name,
            "created_at": p.created_at.isoformat(),
            "possible_duplicates": find_possible_duplicates(
                p.name, p.location, exclude_place_id=p.id
            ),
        }
        for p in rows
    ]


@router.post("/submissions/{place_id}/decision")
def decide_submission(request, place_id: str, payload: DecisionIn):
    _require_admin(request)
    if payload.action not in ("approve", "request_changes", "reject"):
        raise HttpError(400, "Invalid moderation action.")
    if payload.action in ("request_changes", "reject") and not payload.reason.strip():
        raise HttpError(400, "A reason is required for change requests or rejections.")

    with transaction.atomic():
        place = get_object_or_404(
            Place.objects.select_for_update().select_related("district", "category"),
            id=place_id,
        )
        if payload.action == "approve":
            place.status = Place.Status.APPROVED
            place.approved_at = place.approved_at or timezone.now()
            place.photos.update(is_published=True)
        elif payload.action == "request_changes":
            place.status = Place.Status.CHANGES_REQUESTED
        else:
            place.status = Place.Status.REJECTED

        place.save()
        ModerationLog.objects.create(
            target_type=ModerationLog.TargetType.PLACE,
            target_id=place.id,
            admin=request.user,
            action=payload.action,
            reason=payload.reason.strip(),
            snapshot_json={
                "name": place.name,
                "locality": place.locality,
                "description": place.description,
                "hours": place.hours,
                "fees": place.fees,
            },
        )
    invalidate_place_caches(place.district.slug, place.slug)
    _trigger_nextjs_revalidate(
        place_slug=place.slug,
        district_slug=place.district.slug,
        category_slug=place.category.slug,
    )
    return {"id": str(place.id), "status": place.status}


@router.patch("/reviews/{review_id}")
def moderate_review(request, review_id: str, payload: ReviewModerationIn):
    _require_admin(request)
    if payload.status not in (
        Review.Status.PUBLISHED,
        Review.Status.HIDDEN_ADMIN,
        Review.Status.REJECTED,
    ):
        raise HttpError(400, "Invalid review status.")

    with transaction.atomic():
        review = get_object_or_404(Review.objects.select_for_update(), id=review_id)
        review.status = payload.status
        review.save(update_fields=["status"])
        if payload.status == Review.Status.PUBLISHED:
            review.photos.update(is_published=True)
        ModerationLog.objects.create(
            target_type=ModerationLog.TargetType.REVIEW,
            target_id=review.id,
            admin=request.user,
            action=payload.status,
            reason=payload.reason.strip(),
        )
    recompute_place_rating(review.place_id)
    return {"id": str(review.id), "status": review.status}
