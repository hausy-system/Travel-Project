import uuid

from django.db import models


class ModerationLog(models.Model):
    """
    Append-only audit log for place/review decisions.
    In production DB permissions, grant INSERT and SELECT only to the app role.
    """

    class TargetType(models.TextChoices):
        PLACE = "place", "Place"
        REVIEW = "review", "Review"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    target_type = models.CharField(max_length=16, choices=TargetType.choices)
    target_id = models.UUIDField()
    admin = models.ForeignKey(
        "accounts.User", null=True, blank=True, on_delete=models.SET_NULL
    )
    action = models.CharField(max_length=32)
    reason = models.TextField(blank=True)
    # Captures submission state so admins can diff changes after resubmission (C5)
    snapshot_json = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=["target_type", "target_id", "-created_at"])]
