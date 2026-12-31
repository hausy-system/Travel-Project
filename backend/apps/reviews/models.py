import uuid

from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


class Review(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending_moderation", "Pending moderation"
        PUBLISHED = "published", "Published"
        HIDDEN_AUTO = "hidden_auto", "Hidden (reports)"
        HIDDEN_ADMIN = "hidden_admin", "Hidden (admin)"
        REJECTED = "rejected", "Rejected"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    place = models.ForeignKey("places.Place", on_delete=models.CASCADE, related_name="reviews")
    user = models.ForeignKey(
        "accounts.User", null=True, blank=True, on_delete=models.SET_NULL
    )
    display_name = models.CharField(max_length=60)
    hometown = models.CharField(max_length=80)
    rating = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(5)]
    )
    body = models.TextField(max_length=1500)
    tips = models.CharField(max_length=400, blank=True)
    visit_date = models.DateField(null=True, blank=True)
    status = models.CharField(
        max_length=24, choices=Status.choices, default=Status.PUBLISHED
    )
    risk_score = models.FloatField(default=0.0)
    risk_flags = models.JSONField(default=list, blank=True)
    idempotency_key = models.CharField(max_length=80, blank=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    @property
    def author_label(self) -> str:
        return "Member" if self.user_id else "Guest"

    class Meta:
        indexes = [models.Index(fields=["place", "status", "-created_at"])]


class ReviewPhoto(models.Model):
    review = models.ForeignKey(Review, on_delete=models.CASCADE, related_name="photos")
    variants_json = models.JSONField(default=dict)
    is_published = models.BooleanField(default=False)


class HelpfulVote(models.Model):
    review = models.ForeignKey(Review, on_delete=models.CASCADE, related_name="helpful_votes")
    voter_fingerprint = models.CharField(max_length=64)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["review", "voter_fingerprint"], name="uq_helpful_review_voter"
            )
        ]


class Report(models.Model):
    class Status(models.TextChoices):
        OPEN = "open", "Open"
        RESOLVED = "resolved", "Resolved"
        DISMISSED = "dismissed", "Dismissed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    review = models.ForeignKey(Review, on_delete=models.CASCADE, related_name="reports")
    reporter_user = models.ForeignKey(
        "accounts.User", null=True, blank=True, on_delete=models.SET_NULL
    )
    reporter_fingerprint = models.CharField(max_length=64)
    reason = models.TextField(max_length=500)
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.OPEN)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["review", "reporter_fingerprint"],
                name="uq_report_review_distinct_reporter",
            )
        ]
