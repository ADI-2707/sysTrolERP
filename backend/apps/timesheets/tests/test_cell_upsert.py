import datetime
from decimal import Decimal

import pytest
import time_machine
from rest_framework.test import APIClient

from apps.accounts.models import User, UserRole
from apps.projects.services import create_project
from apps.timesheets.models import (
    Timesheet,
    TimesheetEntry,
    TimesheetWeekStatus,
)


@pytest.mark.django_db
def test_cell_upsert_lifecycle():
    with time_machine.travel("2026-11-25 14:00:00+05:30"):
        admin = User.objects.create_user(
            employee_code="SYS-0001",
            email="admin@example.com",
            full_name="Admin User",
            role=UserRole.ADMIN,
            password="ValidPassword123!",
        )
        emp1 = User.objects.create_user(
            employee_code="SYS-0002",
            email="emp1@example.com",
            full_name="Employee One",
            role=UserRole.EMPLOYEE,
            password="ValidPassword123!",
        )
        emp2 = User.objects.create_user(
            employee_code="SYS-0003",
            email="emp2@example.com",
            full_name="Employee Two",
            role=UserRole.EMPLOYEE,
            password="ValidPassword123!",
        )

        project = create_project(
            name="Power Substation",
            creator=admin,
            member_ids=[emp1.id],
        )
        project.created_at = datetime.datetime(2026, 11, 23, 9, 0, 0, tzinfo=datetime.timezone.utc)
        project.save(update_fields=["created_at"])

        inactive_project = create_project(
            name="Inactive Project",
            creator=admin,
        )
        inactive_project.is_active = False
        inactive_project.save()

        client = APIClient()
        client.force_login(emp1)

        res_inactive = client.put(
            "/api/timesheets/me/cells/",
            {
                "project_id": inactive_project.id,
                "date": "2026-11-23",
                "hours": "8.00",
            },
            format="json",
        )
        assert res_inactive.status_code == 400

        res_future = client.put(
            "/api/timesheets/me/cells/",
            {
                "project_id": project.id,
                "date": "2026-11-27",
                "hours": "8.00",
            },
            format="json",
        )
        assert res_future.status_code == 400

        res_invalid_step = client.put(
            "/api/timesheets/me/cells/",
            {
                "project_id": project.id,
                "date": "2026-11-23",
                "hours": "8.10",
            },
            format="json",
        )
        assert res_invalid_step.status_code == 400

        res_missing_timing = client.put(
            "/api/timesheets/me/cells/",
            {
                "project_id": project.id,
                "date": "2026-11-23",
                "hours": "8.00",
                "note": "Hours only should fail",
            },
            format="json",
        )
        assert res_missing_timing.status_code == 400
        assert "from and to" in str(res_missing_timing.json()).lower()

        res_create = client.put(
            "/api/timesheets/me/cells/",
            {
                "project_id": project.id,
                "date": "2026-11-23",
                "hours": "8.00",
                "start_time": "09:00",
                "end_time": "18:00",
                "note": "Initial development",
            },
            format="json",
        )
        assert res_create.status_code == 200
        data = res_create.json()
        assert data["hours"] == "8.00"
        assert data["row_total"] == "8.00"
        assert data["day_total"] == "8.00"
        assert data["total_week_hours"] == "8.00"

        entry = TimesheetEntry.objects.get(row__project=project, date="2026-11-23")
        assert entry.hours == Decimal("8.00")
        assert entry.note == "Initial development"

        res_update = client.put(
            "/api/timesheets/me/cells/",
            {
                "project_id": project.id,
                "date": "2026-11-23",
                "hours": "9.50",
                "start_time": "09:00",
                "end_time": "19:30",
                "note": "Overtime update",
            },
            format="json",
        )
        assert res_update.status_code == 200
        assert res_update.json()["hours"] == "9.50"
        assert res_update.json()["row_total"] == "9.50"

        entry.refresh_from_db()
        assert entry.hours == Decimal("9.50")
        assert entry.note == "Overtime update"

        res_zero = client.put(
            "/api/timesheets/me/cells/",
            {
                "project_id": project.id,
                "date": "2026-11-23",
                "hours": "0.00",
            },
            format="json",
        )
        assert res_zero.status_code == 200
        assert res_zero.json()["hours"] == "0.00"
        assert res_zero.json()["row_total"] == "0.00"
        assert not TimesheetEntry.objects.filter(row__project=project, date="2026-11-23").exists()

        ts = Timesheet.objects.get(employee=emp1, week_start_date="2026-11-23")
        ts.status = TimesheetWeekStatus.SUBMITTED
        ts.save()

        res_submitted = client.put(
            "/api/timesheets/me/cells/",
            {
                "project_id": project.id,
                "date": "2026-11-24",
                "hours": "8.00",
            },
            format="json",
        )
        assert res_submitted.status_code == 400

        project_midweek = create_project(
            name="Midweek Plant",
            creator=admin,
            member_ids=[emp1.id],
        )
        ts.status = TimesheetWeekStatus.OPEN
        ts.save()

        res_pre_creation = client.put(
            "/api/timesheets/me/cells/",
            {
                "project_id": project_midweek.id,
                "date": "2026-11-23",
                "hours": "4.00",
                "start_time": "09:00",
                "end_time": "13:00",
            },
            format="json",
        )
        assert res_pre_creation.status_code == 400
        assert "prior to project creation date" in str(res_pre_creation.json())


@pytest.mark.django_db
def test_cell_upsert_with_optional_timing():
    with time_machine.travel("2026-11-25 14:00:00+05:30"):
        admin = User.objects.create_user(
            employee_code="SYS-0010",
            email="admin_timing@example.com",
            full_name="Admin Timing",
            role=UserRole.ADMIN,
            password="ValidPassword123!",
        )
        emp = User.objects.create_user(
            employee_code="SYS-0011",
            email="emp_timing@example.com",
            full_name="Emp Timing",
            role=UserRole.EMPLOYEE,
            password="ValidPassword123!",
        )
        project = create_project(
            name="Timing Project",
            creator=admin,
            member_ids=[emp.id],
        )
        project.created_at = datetime.datetime(2026, 11, 23, 9, 0, 0, tzinfo=datetime.timezone.utc)
        project.save(update_fields=["created_at"])

        client = APIClient()
        client.force_login(emp)

        res = client.put(
            "/api/timesheets/me/cells/",
            {
                "project_id": project.id,
                "date": "2026-11-23",
                "hours": "10.00",
                "note": "Onsite loop check",
                "start_time": "08:30",
                "end_time": "19:30",
            },
            format="json",
        )
        assert res.status_code == 200
        assert res.json()["start_time"] == "08:30"
        assert res.json()["end_time"] == "19:30"

        entry = TimesheetEntry.objects.get(row__project=project, date="2026-11-23")
        assert entry.start_time == datetime.time(8, 30)
        assert entry.end_time == datetime.time(19, 30)
        assert entry.hours == Decimal("10.00")

        res_grid = client.get("/api/timesheets/me/?week=2026-11-23")
        assert res_grid.status_code == 200
        rows = res_grid.json()["rows"]
        assert len(rows) == 1
        mon_entry = next(e for e in rows[0]["entries"] if e["date"] == "2026-11-23")
        assert mon_entry["start_time"] == "08:30"
        assert mon_entry["end_time"] == "19:30"
        assert mon_entry["note"] == "Onsite loop check"

        res_keep = client.put(
            "/api/timesheets/me/cells/",
            {
                "project_id": project.id,
                "date": "2026-11-23",
                "hours": "0.00",
                "note": "",
                "start_time": "08:30",
                "end_time": "19:30",
            },
            format="json",
        )
        assert res_keep.status_code == 200
        assert TimesheetEntry.objects.filter(row__project=project, date="2026-11-23").exists()

        res_del = client.put(
            "/api/timesheets/me/cells/",
            {
                "project_id": project.id,
                "date": "2026-11-23",
                "hours": "0.00",
                "note": "",
                "start_time": None,
                "end_time": None,
            },
            format="json",
        )
        assert res_del.status_code == 200
        assert not TimesheetEntry.objects.filter(row__project=project, date="2026-11-23").exists()

        res_partial = client.put(
            "/api/timesheets/me/cells/",
            {
                "project_id": project.id,
                "date": "2026-11-23",
                "hours": "4.00",
                "start_time": "09:00",
            },
            format="json",
        )
        assert res_partial.status_code == 400
        assert "from and to" in str(res_partial.json()).lower()
