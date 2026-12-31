from datetime import date

from django.conf import settings
from django.db import transaction
from django.shortcuts import get_object_or_404
from ninja import Router, Schema
from ninja.errors import HttpError

from apps.core.models import PendingUpload
from apps.core.security import check_rate_limit, client_fingerprint, verify_turnstile
from apps.core.tasks import process_upload_task
from apps.core.triage import triage_review_text
from apps.places.models import Place
from apps.places.services import recompute_place_rating

from .models import HelpfulVote, Report, Review, ReviewPhoto

router = Router(tags=["reviews"])


class ReviewIn(Schema):
    display_name: str
    hometown: str
    rating: int
    body: str
    tips: str = ""
    visit_date: date | None = None
    upload_ids: list[str] = []
    turnstile_token: str | None = None


class ReportIn(Schema):
    reason: str
    turnstile_token: str | None = None


@router.get("/places/{slug}/reviews")
def list_reviews(request, slug: str, page: int = 1):
    place = get_object_or_404(Place, slug=slug, status=Place.Status.APPROVED)
    size = settings.DEFAULT_PAGE_SIZE
    offset = (max(1, page) - 1) * size
    qs = (
        Review.objects.filter(place=place, status=Review.Status.PUBLISHED)
        .prefetch_related("photos", "helpful_votes")
        .order_by("-created_at", "id")
    )
    items = list(qs[offset : offset + size])
    return [
        {
            "id": str(r.id),
            "display_name": r.display_name,
            "hometown": r.hometown,
            "label": r.author_label,
            "rating": r.rating,
            "body": r.body,
            "tips": r.tips,
            "visit_date": r.visit_date.isoformat() if r.visit_date else None,
            "helpful_count": r.helpful_votes.count(),
            "photos": [p.variants_json for p in r.photos.all() if p.is_published],
            "created_at": r.created_at.isoformat(),
        }
        for r in items
    ]


@router.post("/places/{slug}/reviews")
def create_review(request, slug: str, payload: ReviewIn):
    if payload.rating < 1 or payload.rating > 5:
        raise HttpError(400, "Rating must be between 1 and 5.")

    place = get_object_or_404(Place, slug=slug, status=Place.Status.APPROVED)
    fp = client_fingerprint(request)
    if not check_rate_limit("reviews", fp, limit=5, window_seconds=300):
        raise HttpError(429, "Too many reviews submitted. Please wait.")
    if not request.user.is_authenticated and not verify_turnstile(
        payload.turnstile_token, request.META.get("REMOTE_ADDR", "")
    ):
        raise HttpError(403, "Verification failed. Please retry.")

    idem_key = request.headers.get("Idempotency-Key", "")
    if idem_key:
        existing = Review.objects.filter(place=place, idempotency_key=idem_key).first()
        if existing:
            return {"id": str(existing.id), "status": existing.status}

    triage = triage_review_text(
        payload.body, payload.tips, has_photos=bool(payload.upload_ids)
    )
    initial_status = (
        Review.Status.PENDING if triage.hold_for_review else Review.Status.PUBLISHED
    )

    with transaction.atomic():
        review = Review.objects.create(
            place=place,
            user=request.user if request.user.is_authenticated else None,
            display_name=payload.display_name.strip(),
            hometown=payload.hometown.strip(),
            rating=payload.rating,
            body=payload.body.strip(),
            tips=payload.tips.strip(),
            visit_date=payload.visit_date,
            status=initial_status,
            risk_score=triage.risk_score,
            risk_flags=triage.flags,
            idempotency_key=idem_key,
        )
        for uid in payload.upload_ids:
            upload = PendingUpload.objects.filter(id=uid, purpose="review").first()
            if upload:
                ReviewPhoto.objects.create(review=review, is_published=False)
                transaction.on_commit(lambda u=str(upload.id): process_upload_task.delay(u))

    if initial_status == Review.Status.PUBLISHED:
        recompute_place_rating(place.id)

    return {"id": str(review.id), "status": review.status}


@router.post("/reviews/{review_id}/helpful")
def mark_helpful(request, review_id: str):
    review = get_object_or_404(Review, id=review_id, status=Review.Status.PUBLISHED)
    voter_cookie = request.get_signed_cookie(
        "naadodi_vid", default="", salt="helpful-vote"
    )
    fp = client_fingerprint(request, explicit_cookie=voter_cookie)
    if not check_rate_limit("helpful", fp, limit=30, window_seconds=60):
        raise HttpError(429, "Slow down.")
    _, created = HelpfulVote.objects.get_or_create(
        review=review, voter_fingerprint=fp
    )
    return {"created": created, "helpful_count": review.helpful_votes.count()}


@router.post("/reviews/{review_id}/report")
def report_review(request, review_id: str, payload: ReportIn):
    review = get_object_or_404(Review, id=review_id)
    fp = client_fingerprint(request)
    if not request.user.is_authenticated and not verify_turnstile(
        payload.turnstile_token, request.META.get("REMOTE_ADDR", "")
    ):
        raise HttpError(403, "Verification failed. Please retry.")

    with transaction.atomic():
        _, created = Report.objects.get_or_create(
            review=review,
            reporter_fingerprint=fp,
            defaults={
                "reporter_user": request.user if request.user.is_authenticated else None,
                "reason": payload.reason.strip(),
            },
        )
        distinct_reports = Report.objects.filter(
            review=review, status=Report.Status.OPEN
        ).count()
        auto_hidden = False
        if (
            distinct_reports >= settings.AUTO_HIDE_REPORT_THRESHOLD
            and review.status == Review.Status.PUBLISHED
        ):
            review.status = Review.Status.HIDDEN_AUTO
            review.save(update_fields=["status"])
            auto_hidden = True

    if auto_hidden:
        recompute_place_rating(review.place_id)
    return {"reported": created, "auto_hidden": auto_hidden}
