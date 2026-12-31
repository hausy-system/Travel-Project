import uuid
from datetime import timedelta

import boto3
from django.conf import settings
from django.utils import timezone
from ninja import Router, Schema
from ninja.errors import HttpError

from .models import PendingUpload
from .security import check_rate_limit, client_fingerprint, verify_turnstile

ALLOWED_CONTENT_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/heic": "heic",
    "image/heif": "heif",
}
MAX_UPLOAD_BYTES = 8 * 1024 * 1024  # 8 MB raw phone photo limit

router = Router(tags=["core"])


class UploadRequestIn(Schema):
    purpose: str
    content_type: str
    byte_size: int
    turnstile_token: str | None = None


def _r2_client():
    return boto3.client(
        "s3",
        endpoint_url=settings.R2_ENDPOINT_URL,
        aws_access_key_id=settings.R2_ACCESS_KEY_ID,
        aws_secret_access_key=settings.R2_SECRET_ACCESS_KEY,
    )


@router.get("/health")
def health(request):
    return {"status": "ok"}


@router.post("/uploads")
def create_presigned_upload(request, payload: UploadRequestIn):
    """Issue short-lived presigned POST to the private quarantine/ prefix."""
    if payload.purpose not in ("place", "review"):
        raise HttpError(400, "Invalid upload purpose.")
    if payload.content_type not in ALLOWED_CONTENT_TYPES:
        raise HttpError(400, "Unsupported image format. Use JPEG, PNG, WebP, or HEIC.")
    if payload.byte_size <= 0 or payload.byte_size > MAX_UPLOAD_BYTES:
        raise HttpError(400, "Photo must be under 8 MB.")

    fp = client_fingerprint(request)
    if not check_rate_limit("uploads", fp, limit=10, window_seconds=300):
        raise HttpError(429, "Too many upload requests. Try again shortly.")
    if not verify_turnstile(payload.turnstile_token, request.META.get("REMOTE_ADDR", "")):
        raise HttpError(403, "Verification failed. Please retry.")

    ext = ALLOWED_CONTENT_TYPES[payload.content_type]
    object_key = f"quarantine/{payload.purpose}/{uuid.uuid4().hex}.{ext}"
    upload = PendingUpload.objects.create(
        object_key=object_key,
        purpose=payload.purpose,
        uploader=request.user if request.user.is_authenticated else None,
        anon_hash="" if request.user.is_authenticated else fp,
        expires_at=timezone.now() + timedelta(hours=24),
    )

    presigned = _r2_client().generate_presigned_post(
        Bucket=settings.R2_QUARANTINE_BUCKET,
        Key=object_key,
        Fields={"Content-Type": payload.content_type},
        Conditions=[
            {"Content-Type": payload.content_type},
            ["content-length-range", 1, MAX_UPLOAD_BYTES],
        ],
        ExpiresIn=300,
    )
    return {"upload_id": str(upload.id), "upload": presigned}
