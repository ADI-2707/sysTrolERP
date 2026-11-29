from django.contrib.auth import get_user
from rest_framework.authentication import SessionAuthentication
from rest_framework.exceptions import AuthenticationFailed


class UnifiedSessionAuthentication(SessionAuthentication):
    def authenticate(self, request):
        http_request = getattr(request, "_request", request)
        if hasattr(http_request, "session"):
            user = getattr(http_request, "user", None)
            if user is None or not user.is_authenticated:
                user = get_user(http_request)

            if user and user.is_authenticated:
                if not user.is_active or user.revoked_at is not None:
                    raise AuthenticationFailed("User account is inactive or revoked.")
                if hasattr(request, "_request"):
                    self.enforce_csrf(request)
                return (user, None)

        return None
