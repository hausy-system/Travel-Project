import uuid

from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    class Role(models.TextChoices):
        MEMBER = "member", "Member"
        ADMIN = "admin", "Admin"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    public_name = models.CharField(max_length=60)
    photo = models.URLField(blank=True)
    home_district = models.ForeignKey(
        "places.District",
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="residents",
    )
    role = models.CharField(max_length=16, choices=Role.choices, default=Role.MEMBER)

    @property
    def is_admin_role(self) -> bool:
        return self.role == self.Role.ADMIN or self.is_superuser
