import uuid

from django.db import models


class PendingUpload(models.Model):
    """
    Tracks direct-to-R2 quarantine uploads until Celery verifies magic bytes,
    strips all EXIF/GPS metadata, transcodes 3 WebP widths, and moves to public/.
    """

    class Purpose(models.TextChoices):
        PLACE = "place", "Place photo"
        REVIEW = "review", "Review photo"

    class Status(models.TextChoices):
        QUARANTINED = "quarantined", "Quarantined"
        PROCESSING = "processing", "Processing"
        READY = "ready", "Ready"
        REJECTED = "rejected", "Rejected"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    object_key = models.CharField(max_length=255, unique=True)
    purpose = models.CharField(max_length=20, choices=Purpose.choices)
    uploader = models.ForeignKey(
        "accounts.User", null=True, blank=True, on_delete=models.SET_NULL
    )
    anon_hash = models.CharField(max_length=64, blank=True)
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.QUARANTINED
    )
    phash = models.CharField(max_length=16, blank=True)
    variants_json = models.JSONField(default=dict, blank=True)
    risk_flags = models.JSONField(default=list, blank=True)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=["status", "expires_at"])]
