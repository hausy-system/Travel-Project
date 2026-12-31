import os
from pathlib import Path
from urllib.parse import urlparse

from celery.schedules import crontab

BASE_DIR = Path(__file__).resolve().parent.parent

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "dev-only-insecure-secret")
DEBUG = os.environ.get("DJANGO_DEBUG", "0") == "1"
ALLOWED_HOSTS = [
    h.strip()
    for h in os.environ.get("ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")
    if h.strip()
]
CSRF_TRUSTED_ORIGINS = [
    o.strip()
    for o in os.environ.get("CSRF_TRUSTED_ORIGINS", "http://localhost:3000").split(",")
    if o.strip()
]

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.gis",
    "django.contrib.postgres",
    "allauth",
    "allauth.account",
    "allauth.socialaccount",
    "allauth.socialaccount.providers.google",
    "apps.core",
    "apps.accounts",
    "apps.places",
    "apps.reviews",
    "apps.moderation",
]

MIDDLEWARE = [
    "apps.core.middleware.CorrelationIdMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "allauth.account.middleware.AccountMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
AUTH_USER_MODEL = "accounts.User"

db_url = urlparse(
    os.environ.get("DATABASE_URL", "postgis://naadodi:changeme@localhost:5432/naadodi")
)
DATABASES = {
    "default": {
        "ENGINE": "django.contrib.gis.db.backends.postgis",
        "NAME": db_url.path.lstrip("/") or "naadodi",
        "USER": db_url.username or "naadodi",
        "PASSWORD": db_url.password or "",
        "HOST": db_url.hostname or "localhost",
        "PORT": str(db_url.port or 5432),
        "CONN_MAX_AGE": 60,
    }
}

REDIS_URL = os.environ.get("REDIS_URL", "redis://localhost:6379/0")
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.redis.RedisCache",
        "LOCATION": REDIS_URL,
        "TIMEOUT": 300,
    }
}

# Security: same-origin HttpOnly Lax cookies behind Cloudflare/Nginx HTTPS
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Lax"
SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SECURE = not DEBUG

AUTHENTICATION_BACKENDS = [
    "django.contrib.auth.backends.ModelBackend",
    "allauth.account.auth_backends.AuthenticationBackend",
]

# Celery reliability: late acks, DLQ routing, scheduled quarantine sweep
CELERY_BROKER_URL = os.environ.get("CELERY_BROKER_URL", "redis://localhost:6379/1")
CELERY_RESULT_BACKEND = None
CELERY_TASK_ACKS_LATE = True
CELERY_TASK_REJECT_ON_WORKER_LOST = True
CELERY_TASK_DEFAULT_QUEUE = "default"
CELERY_BEAT_SCHEDULE = {
    "sweep-orphaned-quarantine-uploads": {
        "task": "apps.core.tasks.sweep_orphaned_uploads_task",
        "schedule": crontab(hour=3, minute=15),
    }
}

# Media / R2 / Turnstile / Privacy settings
R2_ENDPOINT_URL = os.environ.get("R2_ENDPOINT_URL", "")
R2_ACCESS_KEY_ID = os.environ.get("R2_ACCESS_KEY_ID", "")
R2_SECRET_ACCESS_KEY = os.environ.get("R2_SECRET_ACCESS_KEY", "")
R2_QUARANTINE_BUCKET = os.environ.get("R2_QUARANTINE_BUCKET", "naadodi-quarantine")
R2_PUBLIC_BUCKET = os.environ.get("R2_PUBLIC_BUCKET", "naadodi-public")
R2_PUBLIC_BASE_URL = os.environ.get("R2_PUBLIC_BASE_URL", "https://media.naadodi.in")
TURNSTILE_SECRET_KEY = os.environ.get("TURNSTILE_SECRET_KEY", "")
TURNSTILE_BYPASS_DEV = os.environ.get("TURNSTILE_BYPASS_DEV", "0") == "1"
VISITOR_COOKIE_SECRET = os.environ.get("VISITOR_COOKIE_SECRET", SECRET_KEY)
IP_HASH_SALT = os.environ.get("IP_HASH_SALT", "replace-in-prod")
NEXT_REVALIDATE_URL = os.environ.get("NEXT_REVALIDATE_URL", "")
NEXT_REVALIDATE_SECRET = os.environ.get("NEXT_REVALIDATE_SECRET", "")

# Business rules from PRD & review
COASTAL_DISTRICT_BUFFER_METERS = 300
DUPLICATE_RADIUS_METERS = 200
AUTO_HIDE_REPORT_THRESHOLD = 3
DEFAULT_PAGE_SIZE = 20

LANGUAGE_CODE = "en-in"
TIME_ZONE = "Asia/Kolkata"
USE_I18N = True
USE_TZ = True
STATIC_URL = "static/"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
