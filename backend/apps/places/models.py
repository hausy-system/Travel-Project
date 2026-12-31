import uuid

from django.contrib.gis.db import models
from django.contrib.postgres.indexes import GinIndex
from django.core.validators import MaxValueValidator, MinValueValidator


class District(models.Model):
    name = models.CharField(max_length=60, unique=True)
    slug = models.SlugField(max_length=60, unique=True)
    # Authoritative high-res Kerala administrative boundary polygon (EPSG:4326)
    boundary = models.MultiPolygonField(srid=4326, geography=False, spatial_index=True)

    def __str__(self) -> str:
        return self.name


class Category(models.Model):
    name = models.CharField(max_length=60, unique=True)
    slug = models.SlugField(max_length=60, unique=True)
    icon = models.CharField(max_length=40, blank=True)
    is_active = models.BooleanField(default=True)

    def __str__(self) -> str:
        return self.name


class Place(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        CHANGES_REQUESTED = "changes_requested", "Changes requested"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"
        ARCHIVED = "archived", "Archived"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=120)
    name_normalized = models.CharField(max_length=120, db_index=True)
    slug = models.SlugField(max_length=140, unique=True)
    district = models.ForeignKey(District, on_delete=models.PROTECT, related_name="places")
    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="places")
    contributor = models.ForeignKey(
        "accounts.User", on_delete=models.PROTECT, related_name="submitted_places"
    )
    locality = models.CharField(max_length=120)
    location = models.PointField(srid=4326, geography=True, spatial_index=True)
    description = models.TextField(max_length=2000)
    directions = models.TextField(blank=True)
    hours = models.CharField(max_length=160, blank=True)
    fees = models.CharField(max_length=160, blank=True)
    best_time = models.CharField(max_length=160, blank=True)
    access_notes = models.TextField(blank=True)
    status = models.CharField(
        max_length=24, choices=Status.choices, default=Status.PENDING
    )
    is_featured = models.BooleanField(default=False)
    avg_rating = models.DecimalField(
        max_digits=3,
        decimal_places=2,
        default=0,
        validators=[MinValueValidator(0), MaxValueValidator(5)],
    )
    review_count = models.PositiveIntegerField(default=0)
    idempotency_key = models.CharField(max_length=80, blank=True, db_index=True)
    approved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    deleted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [
            models.Index(
                fields=["district", "category", "status"],
                name="idx_places_discovery",
            ),
            GinIndex(
                fields=["name"],
                name="idx_places_name_trgm",
                opclasses=["gin_trgm_ops"],
            ),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.district.name})"


class PlacePhoto(models.Model):
    place = models.ForeignKey(Place, on_delete=models.CASCADE, related_name="photos")
    variants_json = models.JSONField(default=dict)
    sort_order = models.PositiveSmallIntegerField(default=0)
    is_published = models.BooleanField(default=False)

    class Meta:
        ordering = ["sort_order", "id"]


class SavedPlace(models.Model):
    user = models.ForeignKey(
        "accounts.User", on_delete=models.CASCADE, related_name="saved_places"
    )
    place = models.ForeignKey(Place, on_delete=models.CASCADE, related_name="saved_by")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user", "place"], name="uq_saved_user_place")
        ]
