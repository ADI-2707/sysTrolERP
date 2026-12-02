from django.conf import settings
from django.http import JsonResponse
from django.utils import timezone

from apps.accounts.models import UserSession
from apps.accounts.services import remove_user_session
from apps.audit import services as audit_services


class RevocationCheckMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = getattr(request, "user", None)
        if user and user.is_authenticated:
            if not user.is_active or user.revoked_at is not None:
                if hasattr(request, "session"):
                    session_key = getattr(request.session, "session_key", None)
                    request.session.flush()
                    remove_user_session(session_key)
                return JsonResponse(
                    {
                        "code": "account_revoked",
                        "message": "User account has been revoked.",
                        "fields": {},
                    },
                    status=401,
                )
        return self.get_response(request)


class SessionTimeoutMiddleware:
    EXCLUDED_ACTIVITY_PATHS = {
        "/api/notifications/unread-count",
        "/api/notifications/unread-count/",
        "/api/health",
        "/api/health/",
    }
    ACTIVITY_UPDATE_THROTTLE_SECONDS = 15

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = getattr(request, "user", None)
        if user and user.is_authenticated and hasattr(request, "session"):
            now = timezone.now()
            now_ts = int(now.timestamp())
            idle_limit = getattr(settings, "SESSION_IDLE_TIMEOUT_SECONDS", 3600)
            abs_limit = getattr(settings, "SESSION_ABSOLUTE_TIMEOUT_SECONDS", 86400)

            created_at = request.session.get("session_created_at")
            last_activity_at = request.session.get("session_last_activity_at")

            if created_at is None:
                created_at = now_ts
                request.session["session_created_at"] = created_at
            if last_activity_at is None:
                last_activity_at = now_ts
                request.session["session_last_activity_at"] = last_activity_at

            is_abs_expired = (now_ts - int(created_at)) > abs_limit
            is_idle_expired = (now_ts - int(last_activity_at)) > idle_limit

            if is_abs_expired or is_idle_expired:
                session_key = getattr(request.session, "session_key", None)
                reason = "absolute_timeout" if is_abs_expired else "idle_timeout"
                audit_services.record(
                    action="SESSION_EXPIRED",
                    actor=user,
                    entity_type="User",
                    entity_id=str(user.id),
                    summary=f"Session expired for {user.employee_code} ({reason}).",
                    request=request,
                )
                request.session.flush()
                remove_user_session(session_key)
                return JsonResponse(
                    {
                        "code": "session_expired",
                        "message": "Session expired due to inactivity or maximum lifetime.",
                        "fields": {},
                    },
                    status=401,
                )

            if request.path not in self.EXCLUDED_ACTIVITY_PATHS:
                if (now_ts - int(last_activity_at)) >= self.ACTIVITY_UPDATE_THROTTLE_SECONDS:
                    request.session["session_last_activity_at"] = now_ts
                    session_key = getattr(request.session, "session_key", None)
                    if session_key:
                        UserSession.objects.filter(session_key=session_key).update(
                            last_activity_at=now
                        )

        return self.get_response(request)


class MustChangePasswordGateMiddleware:
    ALLOWED_PATHS = {
        "/api/auth/password/change",
        "/api/auth/password/change/",
        "/api/auth/logout",
        "/api/auth/logout/",
        "/api/auth/me",
        "/api/auth/me/",
        "/api/auth/csrf",
        "/api/auth/csrf/",
        "/api/health",
        "/api/health/",
    }

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = getattr(request, "user", None)
        if user and user.is_authenticated:
            if getattr(user, "must_change_password", False):
                path = request.path
                if path not in self.ALLOWED_PATHS:
                    return JsonResponse(
                        {
                            "code": "password_change_required",
                            "message": "Password change required before accessing other resources.",
                            "fields": {},
                        },
                        status=403,
                    )
        return self.get_response(request)
