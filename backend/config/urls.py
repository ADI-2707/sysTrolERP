from django.conf import settings
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularRedocView,
    SpectacularSwaggerView,
)
from rest_framework.permissions import BasePermission


class IsSuperOrDebug(BasePermission):
    def has_permission(self, request, view):
        if settings.DEBUG:
            return True
        return bool(
            request.user
            and request.user.is_authenticated
            and getattr(request.user, "role", "") == "SUPER"
        )


urlpatterns = [
    path("admin/", admin.site.urls),
    path(
        "api/schema/",
        SpectacularAPIView.as_view(permission_classes=[IsSuperOrDebug]),
        name="schema",
    ),
    path(
        "api/schema/swagger/",
        SpectacularSwaggerView.as_view(url_name="schema", permission_classes=[IsSuperOrDebug]),
        name="swagger-ui",
    ),
    path(
        "api/schema/redoc/",
        SpectacularRedocView.as_view(url_name="schema", permission_classes=[IsSuperOrDebug]),
        name="redoc",
    ),
    path("api/auth/", include("apps.accounts.urls")),
    path("api/employees/", include("apps.employees.urls")),
    path("api/projects/", include("apps.projects.urls")),
    path("api/timesheets/", include("apps.timesheets.urls")),
    path("api/notifications/", include("apps.notifications.urls")),
    path("api/audit/", include("apps.audit.urls")),
    path("api/telemetry/", include("apps.telemetry.urls")),
    path("api/", include("apps.core.urls")),
]
