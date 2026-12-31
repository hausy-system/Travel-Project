from django.contrib import admin
from django.urls import include, path
from ninja import NinjaAPI

from apps.accounts.api import router as accounts_router
from apps.core.api import router as core_router
from apps.moderation.api import router as moderation_router
from apps.places.api import router as places_router
from apps.reviews.api import router as reviews_router

api = NinjaAPI(
    title="Naadodi Kerala Travel Discovery API",
    version="1.0.0",
    description="Public discovery, hardened uploads, guest/member reviews, and moderation API.",
)

api.add_router("", core_router)
api.add_router("", accounts_router)
api.add_router("", places_router)
api.add_router("", reviews_router)
api.add_router("/admin", moderation_router)

urlpatterns = [
    path("admin/", admin.site.urls),
    path("accounts/", include("allauth.urls")),
    path("api/v1/", api.urls),
]
