from datetime import datetime, timedelta, timezone

import pytest
import time_machine
from django.urls import reverse
from rest_framework.test import APIClient

from apps.accounts.models import User, UserRole, UserSession
from apps.audit.models import AuditLog


@pytest.mark.django_db
def test_session_sliding_idle_timeout_enforced_at_60_minutes():
    user = User.objects.create_user(
        email="idle@example.com",
        employee_code="SYS-0301",
        full_name="Idle Test",
        password="ValidPassword123!",
        role=UserRole.EMPLOYEE,
    )
    start = datetime(2026, 12, 1, 9, 0, 0, tzinfo=timezone.utc)

    with time_machine.travel(start) as traveller:
        client = APIClient()
        resp = client.post(
            reverse("auth_login"),
            {"identifier": "idle@example.com", "password": "ValidPassword123!"},
            format="json",
        )
        assert resp.status_code == 200
        assert UserSession.objects.filter(user=user).count() == 1

        traveller.move_to(start + timedelta(minutes=59))
        active_resp = client.get(reverse("auth_me"))
        assert active_resp.status_code == 200

        traveller.move_to(start + timedelta(minutes=90))
        sliding_resp = client.get(reverse("auth_me"))
        assert sliding_resp.status_code == 200

        traveller.move_to(start + timedelta(minutes=151))
        expired_resp = client.get(reverse("auth_me"))
        assert expired_resp.status_code == 401
        assert expired_resp.json()["code"] == "session_expired"
        assert UserSession.objects.filter(user=user).count() == 0
        assert AuditLog.objects.filter(action="SESSION_EXPIRED", entity_id=str(user.id)).exists()


@pytest.mark.django_db
def test_background_polling_does_not_extend_idle_timeout():
    User.objects.create_user(
        email="poll@example.com",
        employee_code="SYS-0302",
        full_name="Poll Test",
        password="ValidPassword123!",
        role=UserRole.EMPLOYEE,
    )
    start = datetime(2026, 12, 1, 9, 0, 0, tzinfo=timezone.utc)

    with time_machine.travel(start) as traveller:
        client = APIClient()
        login_resp = client.post(
            reverse("auth_login"),
            {"identifier": "poll@example.com", "password": "ValidPassword123!"},
            format="json",
        )
        assert login_resp.status_code == 200

        traveller.move_to(start + timedelta(minutes=55))
        poll_resp = client.get("/api/notifications/unread-count/")
        assert poll_resp.status_code == 200

        traveller.move_to(start + timedelta(minutes=61))
        expired_resp = client.get(reverse("auth_me"))
        assert expired_resp.status_code == 401
        assert expired_resp.json()["code"] == "session_expired"


@pytest.mark.django_db
def test_session_absolute_timeout_enforced_at_24_hours():
    user = User.objects.create_user(
        email="abs@example.com",
        employee_code="SYS-0303",
        full_name="Absolute Test",
        password="ValidPassword123!",
        role=UserRole.EMPLOYEE,
    )
    start = datetime(2026, 12, 1, 9, 0, 0, tzinfo=timezone.utc)

    with time_machine.travel(start) as traveller:
        client = APIClient()
        login_resp = client.post(
            reverse("auth_login"),
            {"identifier": "abs@example.com", "password": "ValidPassword123!"},
            format="json",
        )
        assert login_resp.status_code == 200

        for hour in range(1, 24):
            traveller.move_to(start + timedelta(hours=hour))
            resp = client.get(reverse("auth_me"))
            assert resp.status_code == 200

        traveller.move_to(start + timedelta(hours=24, minutes=1))
        expired_resp = client.get(reverse("auth_me"))
        assert expired_resp.status_code == 401
        assert expired_resp.json()["code"] == "session_expired"
        assert UserSession.objects.filter(user=user).count() == 0
