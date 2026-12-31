import io
import logging
from datetime import timedelta

import boto3
import imagehash
from celery import shared_task
from django.conf import settings
from django.utils import timezone
from PIL import Image, ImageOps

from .models import PendingUpload

logger = logging.getLogger("naadodi.media")
Image.MAX_IMAGE_PIXELS = 25_000_000  # Defend against decompression bombs
TARGET_WIDTHS = (400, 800, 1600)

try:
    from pillow_heif import register_heif_opener

    register_heif_opener()
except ImportError:
    pass


def _r2():
    return boto3.client(
        "s3",
        endpoint_url=settings.R2_ENDPOINT_URL,
        aws_access_key_id=settings.R2_ACCESS_KEY_ID,
        aws_secret_access_key=settings.R2_SECRET_ACCESS_KEY,
    )


def _laplacian_sharpness(gray_image: Image.Image) -> float:
    """Zero-GPU blur heuristic using a lightweight 3x3 edge variance check."""
    small = gray_image.resize((256, 256))
    pixels = list(small.getdata())
    w = 256
    diffs = []
    for y in range(1, w - 1):
        row = y * w
        for x in range(1, w - 1):
            center = pixels[row + x]
            lap = (
                4 * center
                - pixels[row + x - 1]
                - pixels[row + x + 1]
                - pixels[row - w + x]
                - pixels[row + w + x]
            )
            diffs.append(lap)
    if not diffs:
        return 0.0
    mean = sum(diffs) / len(diffs)
    return sum((d - mean) ** 2 for d in diffs) / len(diffs)


@shared_task(bind=True, max_retries=3, queue="media", acks_late=True)
def process_upload_task(self, upload_id: str) -> None:
    """
    Fetches raw upload from private quarantine/, strips all EXIF/GPS metadata,
    computes pHash + blur flag, writes 3 WebP widths to public/, deletes raw file.
    """
    upload = PendingUpload.objects.filter(id=upload_id).first()
    if not upload or upload.status == PendingUpload.Status.READY:
        return

    client = _r2()
    upload.status = PendingUpload.Status.PROCESSING
    upload.save(update_fields=["status"])

    try:
        obj = client.get_object(Bucket=settings.R2_QUARANTINE_BUCKET, Key=upload.object_key)
        raw_bytes = obj["Body"].read()
        with Image.open(io.BytesIO(raw_bytes)) as img:
            # Apply orientation BEFORE dropping EXIF/IPTC/XMP (including GPS)
            oriented = ImageOps.exif_transpose(img).convert("RGB")
            phash = str(imagehash.phash(oriented))
            sharpness = _laplacian_sharpness(oriented.convert("L"))
            flags = list(upload.risk_flags or [])
            if sharpness < 80:
                flags.append("low_sharpness")
            if PendingUpload.objects.filter(phash=phash, status=PendingUpload.Status.READY).exclude(id=upload.id).exists():
                flags.append("duplicate_image_hash")

            variants = {}
            base = f"public/{upload.purpose}/{upload.id}"
            for width in TARGET_WIDTHS:
                resized = oriented.copy()
                if resized.width > width:
                    ratio = width / float(resized.width)
                    resized = resized.resize(
                        (width, max(1, int(resized.height * ratio))),
                        Image.Resampling.LANCZOS,
                    )
                buf = io.BytesIO()
                # Saving with no exif kwarg strips ALL location & camera metadata
                resized.save(buf, format="WEBP", quality=82, method=6)
                buf.seek(0)
                key = f"{base}-{width}w.webp"
                client.put_object(
                    Bucket=settings.R2_PUBLIC_BUCKET,
                    Key=key,
                    Body=buf.getvalue(),
                    ContentType="image/webp",
                    CacheControl="public, max-age=31536000, immutable",
                )
                variants[f"{width}w"] = f"{settings.R2_PUBLIC_BASE_URL.rstrip('/')}/{key}"

        client.delete_object(Bucket=settings.R2_QUARANTINE_BUCKET, Key=upload.object_key)
        upload.status = PendingUpload.Status.READY
        upload.phash = phash
        upload.variants_json = variants
        upload.risk_flags = sorted(set(flags))
        upload.save(update_fields=["status", "phash", "variants_json", "risk_flags"])
    except Exception as exc:
        logger.exception("Failed processing upload %s", upload_id)
        if self.request.retries >= self.max_retries:
            upload.status = PendingUpload.Status.REJECTED
            upload.risk_flags = sorted(set(list(upload.risk_flags or []) + ["processing_failed"]))
            upload.save(update_fields=["status", "risk_flags"])
            return
        raise self.retry(exc=exc, countdown=2 ** self.request.retries * 5)


@shared_task(queue="default")
def sweep_orphaned_uploads_task() -> int:
    """Deletes expired unattached objects from R2 quarantine/."""
    expired = PendingUpload.objects.filter(
        status__in=[PendingUpload.Status.QUARANTINED, PendingUpload.Status.REJECTED],
        expires_at__lt=timezone.now() - timedelta(hours=1),
    )
    client = _r2()
    removed = 0
    for item in expired[:500]:
        try:
            client.delete_object(Bucket=settings.R2_QUARANTINE_BUCKET, Key=item.object_key)
        except Exception:
            logger.warning("Could not delete expired object %s", item.object_key)
        item.delete()
        removed += 1
    return removed
