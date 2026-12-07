from datetime import datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

import pytest
import time_machine
from django.core.management import call_command

from apps.accounts.models import User, UserRole
from apps.core.models import ScheduledJobRun
from apps.core.scheduler import compute_next_due_utc, run_due_jobs, should_start_scheduler
from apps.projects.models import Project
from apps.timesheets.models import (
    Timesheet,
    TimesheetEntry,
    TimesheetRow,
    TimesheetWeekStatus,
)

IST = ZoneInfo("Asia/Kolkata")


@pytest.mark.django_db
def test_scheduler_close_weeks_monday_0005_and_catchup():
    emp = User.objects.create_user(
        employee_code="SYS-0601",
        email="sched@example.com",
        full_name="Sched Employee",
        role=UserRole.EMPLOYEE,
        password="ValidPassword123!",
    )
    project = Project.objects.create(
        code="PRJ-SCH-01",
        name="Scheduler Plant",
        slug="prj-sch-01",
    )
    past_ts = Timesheet.objects.create(
        employee=emp,
        week_start_date="2026-11-23",
        status=TimesheetWeekStatus.OPEN,
    )
    past_row = TimesheetRow.objects.create(timesheet=past_ts, project=project)
    TimesheetEntry.objects.create(
        row=past_row,
        date="2026-11-23",
        hours=Decimal("8.00"),
    )

    sunday_night = datetime(2026, 11, 29, 23, 59, 0, tzinfo=IST)
    with time_machine.travel(sunday_night):
        ran_sun = run_due_jobs()
        assert "close_weeks" in ran_sun
        past_ts.refresh_from_db()
        assert past_ts.status == TimesheetWeekStatus.OPEN

    monday_0004 = datetime(2026, 11, 30, 0, 4, 0, tzinfo=IST)
    with time_machine.travel(monday_0004):
        ran_early = run_due_jobs()
        assert "close_weeks" not in ran_early
        past_ts.refresh_from_db()
        assert past_ts.status == TimesheetWeekStatus.OPEN

    monday_0900_wakeup = datetime(2026, 11, 30, 9, 0, 0, tzinfo=IST)
    with time_machine.travel(monday_0900_wakeup):
        ran_catchup = run_due_jobs()
        assert "close_weeks" in ran_catchup
        assert "prune_logs" in ran_catchup
        assert "prune_notifications" in ran_catchup
        assert "clearsessions" in ran_catchup
        past_ts.refresh_from_db()
        assert past_ts.status == TimesheetWeekStatus.SUBMITTED

        ran_repeat = run_due_jobs()
        assert ran_repeat == []


@pytest.mark.django_db
def test_scheduler_daily_jobs_run_once_per_day():
    day1_early = datetime(2026, 12, 1, 1, 30, 0, tzinfo=IST)
    with time_machine.travel(day1_early):
        first = run_due_jobs()
        assert set(first) == {"close_weeks", "prune_logs", "prune_notifications", "clearsessions"}

    day1_after_0230 = datetime(2026, 12, 1, 2, 35, 0, tzinfo=IST)
    with time_machine.travel(day1_after_0230):
        second = run_due_jobs()
        assert set(second) == {"prune_logs", "prune_notifications", "clearsessions"}
        third = run_due_jobs()
        assert third == []

    day2_0235 = datetime(2026, 12, 2, 2, 35, 0, tzinfo=IST)
    with time_machine.travel(day2_0235):
        fourth = run_due_jobs()
        assert set(fourth) == {"prune_logs", "prune_notifications", "clearsessions"}
        assert "close_weeks" not in fourth
        assert ScheduledJobRun.objects.get(job_name="prune_logs").last_status == "success"


@pytest.mark.django_db
def test_scheduler_respects_active_lease():
    now_ist = datetime(2026, 12, 1, 3, 0, 0, tzinfo=IST)
    ScheduledJobRun.objects.create(
        job_name="prune_logs",
        locked_until=now_ist + timedelta(minutes=3),
    )
    with time_machine.travel(now_ist):
        ran = run_due_jobs()
        assert "prune_logs" not in ran


def test_should_start_scheduler_and_next_due_utc(settings):
    settings.ENABLE_INTERNAL_SCHEDULER = True
    assert should_start_scheduler(["pytest", "backend"]) is False
    assert should_start_scheduler(["manage.py", "migrate"]) is False
    assert should_start_scheduler(["manage.py", "close_weeks"]) is False
    assert should_start_scheduler(["manage.py", "runserver", "--noreload"]) is True
    assert should_start_scheduler(["gunicorn", "config.wsgi:application"]) is True

    settings.ENABLE_INTERNAL_SCHEDULER = False
    assert should_start_scheduler(["gunicorn", "config.wsgi:application"]) is False

    sample_now = datetime(2026, 12, 1, 3, 0, 0, tzinfo=IST)
    next_due = compute_next_due_utc(sample_now)
    assert next_due > sample_now


@pytest.mark.django_db
def test_makemigrations_core_clean():
    call_command("makemigrations", "--check", "--dry-run")
