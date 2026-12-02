from django.contrib.auth.signals import user_logged_in
from django.utils import timezone


def initialize_session_timestamps(sender, request, user, **kwargs):
    if request is not None and hasattr(request, "session"):
        now_ts = int(timezone.now().timestamp())
        request.session.setdefault("session_created_at", now_ts)
        request.session.setdefault("session_last_activity_at", now_ts)


def register_signals():
    user_logged_in.connect(
        initialize_session_timestamps,
        dispatch_uid="accounts.initialize_session_timestamps",
    )
