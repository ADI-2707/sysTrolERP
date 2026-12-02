import time
from datetime import timedelta

from django.conf import settings
from django.contrib.sessions.models import Session
from django.db import OperationalError, models, transaction
from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed

from apps.accounts.models import EmployeeCodeSequence, LoginAttempt, User, UserSession


def register_user_session(
    user: User,
    session_key: str | None,
    ip_address: str | None = None,
    user_agent: str = "",
) -> UserSession | None:
    if not session_key:
        return None
    now = timezone.now()
    session_obj, _ = UserSession.objects.update_or_create(
        session_key=session_key,
        defaults={
            "user": user,
            "ip_address": ip_address,
            "user_agent": (user_agent or "")[:512],
            "last_activity_at": now,
        },
    )
    return session_obj


def remove_user_session(session_key: str | None):
    if session_key:
        UserSession.objects.filter(session_key=session_key).delete()


def terminate_user_sessions(user: User, exclude_session_key: str | None = None):
    qs = UserSession.objects.filter(user=user)
    if exclude_session_key:
        qs = qs.exclude(session_key=exclude_session_key)
    session_keys = list(qs.values_list("session_key", flat=True))
    if session_keys:
        Session.objects.filter(session_key__in=session_keys).delete()
        qs.delete()


def revoke_user(user: User, revoked_by: User | None = None, reason: str = ""):
    user.is_active = False
    user.revoked_at = timezone.now()
    user.revoked_by = revoked_by
    user.save(update_fields=["is_active", "revoked_at", "revoked_by"])
    terminate_user_sessions(user)


def get_device_id_from_request(request) -> str:
    if not request:
        return ""
    dev_id = request.COOKIES.get("sys_dev_id", "").strip()
    if dev_id and len(dev_id) <= 64:
        return dev_id
    return ""


def canonicalize_login_identifier(identifier: str) -> str:
    clean = (identifier or "").strip().lower()
    if not clean:
        return ""
    matched_code = (
        User.objects.filter(models.Q(email__iexact=clean) | models.Q(employee_code__iexact=clean))
        .values_list("employee_code", flat=True)
        .first()
    )
    if matched_code:
        return matched_code.strip().lower()
    return clean


def evaluate_login_security(
    identifier: str,
    ip_address: str,
    device_id: str = "",
    honeypot_value: str = "",
) -> dict:
    if honeypot_value and honeypot_value.strip():
        return {
            "action": "reject_bot",
            "lock_seconds": 0,
            "retry_after": 0,
            "reason": "HONEYPOT_TRIGGERED",
            "message": "Invalid request submission.",
        }

    now = timezone.now()
    clean_ip = ip_address.strip()
    clean_dev = device_id.strip()
    trusted = getattr(settings, "TRUSTED_NETWORKS", ["127.0.0.1", "::1"])

    bot_window = now - timedelta(minutes=30)
    bot_query = models.Q()
    if clean_dev:
        bot_query |= models.Q(device_id=clean_dev)
    if clean_ip and clean_ip not in trusted:
        bot_query |= models.Q(ip_address=clean_ip)

    if bot_query:
        recent_bot = (
            LoginAttempt.objects.filter(
                bot_query,
                successful=False,
                failure_reason="HONEYPOT_TRIGGERED",
                attempted_at__gte=bot_window,
            )
            .order_by("-attempted_at")
            .first()
        )
        if recent_bot:
            elapsed_bot = (now - recent_bot.attempted_at).total_seconds()
            bot_duration = 1800
            if elapsed_bot < bot_duration:
                remaining = max(1, int(bot_duration - elapsed_bot))
                remaining_mins = max(1, int((remaining + 59) // 60))
                return {
                    "action": "lockout",
                    "lock_seconds": remaining,
                    "retry_after": remaining,
                    "reason": "BOT_LOCKOUT",
                    "message": f"Automated abuse detected. Access temporarily blocked for {remaining_mins} minutes.",
                }

    if clean_ip not in trusted:
        cutoff_ip = now - timedelta(minutes=15)
        ip_failures = LoginAttempt.objects.filter(
            ip_address=clean_ip,
            successful=False,
            attempted_at__gte=cutoff_ip,
        ).count()
        threshold = getattr(settings, "AGGREGATE_IP_LOCKOUT_THRESHOLD", 25)
        if ip_failures >= threshold:
            return {
                "action": "lockout",
                "lock_seconds": 3600,
                "retry_after": 3600,
                "reason": "IP_SPRAY_DETECTED",
                "message": "Too many failed attempts from this network. Temporarily blocked for 1 hour.",
            }

    clean_id = canonicalize_login_identifier(identifier)
    window = now - timedelta(hours=1)

    global_last_success = (
        LoginAttempt.objects.filter(identifier=clean_id, successful=True)
        .order_by("-attempted_at")
        .values_list("attempted_at", flat=True)
        .first()
    )
    global_start = (
        global_last_success if (global_last_success and global_last_success > window) else window
    )
    global_failures = list(
        LoginAttempt.objects.filter(
            identifier=clean_id,
            successful=False,
            attempted_at__gte=global_start,
        ).order_by("-attempted_at")
    )
    global_threshold = getattr(settings, "ACCOUNT_GLOBAL_LOCKOUT_THRESHOLD", 15)
    if len(global_failures) >= global_threshold:
        elapsed_global = (now - global_failures[0].attempted_at).total_seconds()
        global_duration = 1800
        if elapsed_global < global_duration:
            remaining = max(1, int(global_duration - elapsed_global))
            remaining_mins = max(1, int((remaining + 59) // 60))
            return {
                "action": "lockout",
                "lock_seconds": remaining,
                "retry_after": remaining,
                "reason": "ACCOUNT_DISTRIBUTED_LOCKOUT",
                "message": f"Too many failed login attempts across multiple sources. Account is temporarily locked for {remaining_mins} minutes.",
            }

    scope_filter = {"identifier": clean_id}
    if clean_dev:
        scope_filter["device_id"] = clean_dev
    else:
        scope_filter["ip_address"] = clean_ip

    last_success = (
        LoginAttempt.objects.filter(**scope_filter, successful=True)
        .order_by("-attempted_at")
        .values_list("attempted_at", flat=True)
        .first()
    )

    if last_success and last_success > window:
        start_time = last_success
    else:
        start_time = window

    failures = list(
        LoginAttempt.objects.filter(
            **scope_filter,
            successful=False,
            attempted_at__gte=start_time,
        ).order_by("-attempted_at")
    )
    fail_count = len(failures)

    if fail_count < 5:
        return {"action": "allow", "tarpit": 0.0, "failures": fail_count}

    most_recent = failures[0].attempted_at
    elapsed = (now - most_recent).total_seconds()

    if fail_count == 5:
        duration = 120
        if elapsed < duration:
            remaining = int(duration - elapsed)
            return {
                "action": "lockout",
                "lock_seconds": remaining,
                "retry_after": remaining,
                "reason": "DEVICE_TIER1_LOCKOUT",
                "message": "Too many failed login attempts. Account is temporarily locked for 2 minutes.",
            }
        return {"action": "allow", "tarpit": 0.0, "failures": fail_count}

    if 6 <= fail_count <= 7:
        duration = 900
        if elapsed < duration:
            remaining = int(duration - elapsed)
            remaining_mins = max(1, int((remaining + 59) // 60))
            return {
                "action": "lockout",
                "lock_seconds": remaining,
                "retry_after": remaining,
                "reason": "DEVICE_TIER2_LOCKOUT",
                "message": f"Too many failed login attempts. Account is temporarily locked for {remaining_mins} minutes.",
            }
        return {"action": "allow", "tarpit": 0.0, "failures": fail_count}

    duration = 3600
    if elapsed < duration:
        remaining = int(duration - elapsed)
        remaining_mins = max(1, int((remaining + 59) // 60))
        return {
            "action": "lockout",
            "lock_seconds": remaining,
            "retry_after": remaining,
            "reason": "DEVICE_TIER3_LOCKOUT",
            "message": f"Too many failed login attempts. Account is locked on this device for {remaining_mins} minutes. Contact administrator.",
        }
    return {"action": "allow", "tarpit": 0.0, "failures": fail_count}


def is_login_locked(
    identifier: str,
    ip_address: str,
    device_id: str = "",
    max_attempts: int = 5,
    lock_minutes: int = 15,
) -> bool:
    res = evaluate_login_security(
        identifier=identifier,
        ip_address=ip_address,
        device_id=device_id,
    )
    return res.get("action") == "lockout"


def record_login_attempt(
    identifier: str,
    ip_address: str,
    successful: bool,
    device_id: str = "",
    failure_reason: str = "",
):
    canonical_id = canonicalize_login_identifier(identifier)
    LoginAttempt.objects.create(
        identifier=canonical_id,
        ip_address=ip_address,
        device_id=device_id.strip(),
        successful=successful,
        failure_reason=failure_reason.strip(),
        attempted_at=timezone.now(),
    )


def clear_login_lockout(
    identifier: str,
    ip_address: str | None = None,
    device_id: str | None = None,
):
    raw_clean = (identifier or "").lower().strip()
    canonical_id = canonicalize_login_identifier(identifier)
    id_filter = models.Q(identifier=canonical_id) | models.Q(identifier=raw_clean)
    qs = LoginAttempt.objects.filter(id_filter, successful=False)
    if device_id:
        qs = qs.filter(device_id=device_id.strip())
    elif ip_address:
        qs = qs.filter(ip_address=ip_address)
    qs.delete()


def generate_next_employee_code(prefix: str = "", padding: int = 4) -> str:
    max_retries = 20
    for attempt in range(max_retries):
        try:
            with transaction.atomic():
                seq, _ = EmployeeCodeSequence.objects.select_for_update().get_or_create(
                    name="employee_code",
                    defaults={"last_number": 0},
                )
                seq.last_number += 1
                if seq.last_number == 9999:
                    seq.last_number += 1
                seq.save(update_fields=["last_number"])
                return f"{prefix}{seq.last_number:0{padding}d}"
        except OperationalError:
            if attempt == max_retries - 1:
                raise
            time.sleep(0.05 * (attempt + 1))


def authenticate_principal(identifier: str, password: str) -> User:
    identifier = identifier.strip()
    user = User.objects.filter(
        models.Q(email__iexact=identifier) | models.Q(employee_code__iexact=identifier)
    ).first()

    if user is None:
        User().set_password("dummy_password_timing_pad")
        raise AuthenticationFailed("Invalid credentials.")

    if not user.check_password(password):
        raise AuthenticationFailed("Invalid credentials.")

    if not user.is_active or user.revoked_at is not None:
        raise AuthenticationFailed("Account is deactivated or revoked.")

    return user
