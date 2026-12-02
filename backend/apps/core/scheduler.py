import os
import sys
import threading
import time
from datetime import datetime, timedelta
from datetime import time as dt_time
from datetime import timezone as dt_timezone

from django.conf import settings
from django.core.management import call_command
from django.db import close_old_connections, connection, transaction
from django.utils import timezone

from apps.core.models import ScheduledJobRun
from apps.core.timezone import get_company_timezone, week_bounds
from apps.notifications.services import prune_old_notifications
from apps.timesheets.services import close_expired_weeks

ADVISORY_LOCK_ID = 84729103
LOCK_LEASE_SECONDS = 300
STARTUP_DELAY_SECONDS = 5
LOOP_SLEEP_SECONDS = 30

_scheduler_lock = threading.Lock()
_scheduler_started = False


def _most_recent_weekly_slot(now_local: datetime, weekday: int, hour: int, minute: int) -> datetime:
    monday_date, _ = week_bounds(now_local.date())
    target_date = monday_date + timedelta(days=weekday)
    slot = datetime.combine(target_date, dt_time(hour, minute), tzinfo=now_local.tzinfo)
    if now_local < slot:
        slot = slot - timedelta(days=7)
    return slot


def _most_recent_daily_slot(now_local: datetime, hour: int, minute: int) -> datetime:
    slot = datetime.combine(now_local.date(), dt_time(hour, minute), tzinfo=now_local.tzinfo)
    if now_local < slot:
        slot = slot - timedelta(days=1)
    return slot


def _next_weekly_slot(now_local: datetime, weekday: int, hour: int, minute: int) -> datetime:
    slot = _most_recent_weekly_slot(now_local, weekday, hour, minute)
    return slot + timedelta(days=7)


def _next_daily_slot(now_local: datetime, hour: int, minute: int) -> datetime:
    slot = _most_recent_daily_slot(now_local, hour, minute)
    return slot + timedelta(days=1)


def _run_close_weeks() -> str:
    closed = close_expired_weeks(dry_run=False)
    return f"Closed {closed} expired open timesheets."


def _run_prune_logs() -> str:
    call_command("prune_logs")
    return "Pruned expired logs."


def _run_prune_notifications() -> str:
    summary = prune_old_notifications(dry_run=False)
    return f"Pruned {summary['total']} notifications."


def _run_clearsessions() -> str:
    call_command("clearsessions")
    return "Cleared expired sessions."


JOB_DEFINITIONS = [
    {
        "name": "close_weeks",
        "cadence": "weekly",
        "weekday": 0,
        "hour": 0,
        "minute": 5,
        "runner": _run_close_weeks,
    },
    {
        "name": "prune_logs",
        "cadence": "daily",
        "hour": 2,
        "minute": 0,
        "runner": _run_prune_logs,
    },
    {
        "name": "prune_notifications",
        "cadence": "daily",
        "hour": 2,
        "minute": 15,
        "runner": _run_prune_notifications,
    },
    {
        "name": "clearsessions",
        "cadence": "daily",
        "hour": 2,
        "minute": 30,
        "runner": _run_clearsessions,
    },
]


def compute_most_recent_slot(job: dict, now_local: datetime) -> datetime:
    if job["cadence"] == "weekly":
        return _most_recent_weekly_slot(now_local, job["weekday"], job["hour"], job["minute"])
    return _most_recent_daily_slot(now_local, job["hour"], job["minute"])


def compute_next_due_utc(now_utc: datetime | None = None) -> datetime:
    now_utc = now_utc or timezone.now()
    tz = get_company_timezone()
    now_local = now_utc.astimezone(tz)
    candidates = []
    for job in JOB_DEFINITIONS:
        if job["cadence"] == "weekly":
            candidates.append(
                _next_weekly_slot(now_local, job["weekday"], job["hour"], job["minute"])
            )
        else:
            candidates.append(_next_daily_slot(now_local, job["hour"], job["minute"]))
    return min(candidates).astimezone(dt_timezone.utc)


def _try_advisory_lock() -> bool:
    if connection.vendor != "postgresql":
        return True
    with connection.cursor() as cursor:
        cursor.execute("SELECT pg_try_advisory_lock(%s)", [ADVISORY_LOCK_ID])
        row = cursor.fetchone()
        return bool(row and row[0])


def _release_advisory_lock():
    if connection.vendor != "postgresql":
        return
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_advisory_unlock(%s)", [ADVISORY_LOCK_ID])
    except Exception:
        pass


def _acquire_job_lease(job_name: str, slot_utc: datetime, now_utc: datetime) -> bool:
    with transaction.atomic():
        record, _ = ScheduledJobRun.objects.select_for_update().get_or_create(job_name=job_name)
        if record.last_run_at and record.last_run_at >= slot_utc:
            return False
        if record.locked_until and record.locked_until > now_utc:
            return False
        record.locked_until = now_utc + timedelta(seconds=LOCK_LEASE_SECONDS)
        record.save(update_fields=["locked_until"])
        return True


def run_due_jobs(now_utc: datetime | None = None) -> list[str]:
    now_utc = now_utc or timezone.now()
    tz = get_company_timezone()
    now_local = now_utc.astimezone(tz)
    executed = []

    if not _try_advisory_lock():
        return executed

    try:
        for job in JOB_DEFINITIONS:
            slot_local = compute_most_recent_slot(job, now_local)
            slot_utc = slot_local.astimezone(dt_timezone.utc)
            if not _acquire_job_lease(job["name"], slot_utc, now_utc):
                continue

            started = time.perf_counter()
            status_label = "success"
            summary = ""
            try:
                summary = job["runner"]()
                executed.append(job["name"])
            except Exception as exc:
                status_label = "failed"
                summary = str(exc)[:1000]
            duration_ms = round((time.perf_counter() - started) * 1000.0, 2)

            ScheduledJobRun.objects.filter(job_name=job["name"]).update(
                last_run_at=now_utc if status_label == "success" else None,
                last_status=status_label,
                last_duration_ms=duration_ms,
                last_summary=summary,
                locked_until=None,
            )
    finally:
        _release_advisory_lock()

    return executed


def should_start_scheduler(argv: list[str] | None = None) -> bool:
    if not getattr(settings, "ENABLE_INTERNAL_SCHEDULER", True):
        return False

    args = argv if argv is not None else sys.argv
    if not args:
        return False

    exe = os.path.basename(args[0]).lower()
    if "pytest" in exe:
        return False

    if exe.endswith("manage.py"):
        if len(args) < 2:
            return False
        subcommand = args[1]
        if subcommand != "runserver":
            return False
        if os.environ.get("RUN_MAIN") != "true" and "--noreload" not in args:
            return False
        return True

    return "gunicorn" in exe or "uvicorn" in exe or "daphne" in exe


def _scheduler_loop():
    time.sleep(STARTUP_DELAY_SECONDS)
    next_due_utc = None
    while True:
        now_utc = timezone.now()
        if next_due_utc is None or now_utc >= next_due_utc:
            try:
                close_old_connections()
                run_due_jobs(now_utc=now_utc)
            except Exception:
                pass
            finally:
                close_old_connections()
            next_due_utc = compute_next_due_utc(now_utc)
        time.sleep(LOOP_SLEEP_SECONDS)


def start_scheduler():
    global _scheduler_started
    if not should_start_scheduler():
        return
    with _scheduler_lock:
        if _scheduler_started:
            return
        _scheduler_started = True
        thread = threading.Thread(target=_scheduler_loop, name="systrol-scheduler", daemon=True)
        thread.start()
