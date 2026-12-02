import pytest
from django.core.cache import caches
from django.urls import reverse
from rest_framework.test import APIClient

from apps.accounts.models import User, UserRole
from apps.core.throttling import DatabaseAnonRateThrottle, DatabaseUserRateThrottle
from config.settings import base as base_settings


def test_base_settings_configure_database_throttle_cache():
    throttle_cfg = base_settings.CACHES["throttle"]
    assert throttle_cfg["BACKEND"] == "django.core.cache.backends.db.DatabaseCache"
    assert throttle_cfg["LOCATION"] == "systrol_throttle_cache"
    assert throttle_cfg["OPTIONS"]["MAX_ENTRIES"] == 10000
    assert base_settings.REST_FRAMEWORK["DEFAULT_THROTTLE_CLASSES"] == [
        "apps.core.throttling.DatabaseAnonRateThrottle",
        "apps.core.throttling.DatabaseUserRateThrottle",
    ]
    assert base_settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]["login"] == "10/minute"
    assert base_settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]["password_change"] == "5/minute"
    assert base_settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]["export"] == "20/minute"
    assert base_settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]["csrf"] == "30/minute"
    assert base_settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]["admin_action"] == "30/minute"
    assert base_settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]["bulk_write"] == "60/minute"
    assert base_settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]["telemetry_read"] == "60/minute"


def test_global_database_throttles_use_throttle_cache_alias():
    anon_throttle = DatabaseAnonRateThrottle()
    user_throttle = DatabaseUserRateThrottle()
    assert anon_throttle.cache is caches["throttle"]
    assert user_throttle.cache is caches["throttle"]


@pytest.mark.django_db
def test_login_rate_throttle_enforced_at_10_per_minute():
    client = APIClient(REMOTE_ADDR="198.51.100.88")
    for i in range(10):
        resp = client.post(
            reverse("auth_login"),
            {"identifier": f"throttle_{i}@example.com", "password": "WrongPassword123!"},
            format="json",
        )
        assert resp.status_code == 401

    throttled = client.post(
        reverse("auth_login"),
        {"identifier": "throttle_11@example.com", "password": "WrongPassword123!"},
        format="json",
    )
    assert throttled.status_code == 429
    assert throttled.headers.get("Retry-After") is not None


@pytest.mark.django_db
def test_login_enforces_csrf_protection():
    User.objects.create_user(
        email="csrf@example.com",
        employee_code="SYS-0401",
        full_name="CSRF User",
        password="ValidPassword123!",
        role=UserRole.EMPLOYEE,
    )
    client = APIClient(enforce_csrf_checks=True)
    blocked = client.post(
        reverse("auth_login"),
        {"identifier": "csrf@example.com", "password": "ValidPassword123!"},
        format="json",
    )
    assert blocked.status_code == 403
    assert blocked.json()["code"] == "csrf_failed"

    csrf_resp = client.get(reverse("auth_csrf"))
    assert csrf_resp.status_code == 200
    token = csrf_resp.data["csrfToken"]

    allowed = client.post(
        reverse("auth_login"),
        {"identifier": "csrf@example.com", "password": "ValidPassword123!"},
        HTTP_X_CSRFTOKEN=token,
        format="json",
    )
    assert allowed.status_code == 200


@pytest.mark.django_db
def test_password_change_rate_throttle_enforced_at_5_per_minute():
    user = User.objects.create_user(
        email="pwdthrottle@example.com",
        employee_code="SYS-0402",
        full_name="Pwd Throttle User",
        password="ValidPassword123!",
        role=UserRole.EMPLOYEE,
    )
    client = APIClient()
    client.force_authenticate(user=user)

    for _ in range(5):
        resp = client.post(
            reverse("auth_password_change"),
            {
                "current_password": "WrongPassword!",
                "new_password": "BrandNewPassword123!",
                "confirm_password": "BrandNewPassword123!",
            },
            format="json",
        )
        assert resp.status_code == 400

    throttled = client.post(
        reverse("auth_password_change"),
        {
            "current_password": "WrongPassword!",
            "new_password": "BrandNewPassword123!",
            "confirm_password": "BrandNewPassword123!",
        },
        format="json",
    )
    assert throttled.status_code == 429


@pytest.mark.django_db
def test_export_rate_throttle_enforced_at_20_per_minute():
    admin = User.objects.create_user(
        email="exportadmin@example.com",
        employee_code="SYS-0403",
        full_name="Export Admin",
        password="ValidPassword123!",
        role=UserRole.ADMIN,
    )
    client = APIClient()
    client.force_authenticate(user=admin)

    for _ in range(20):
        resp = client.get(reverse("audit_log_export"))
        assert resp.status_code == 200

    throttled = client.get(reverse("audit_log_export"))
    assert throttled.status_code == 429


@pytest.mark.django_db
def test_csrf_endpoint_rate_throttle_enforced_at_30_per_minute():
    client = APIClient(REMOTE_ADDR="198.51.100.99")
    for _ in range(30):
        resp = client.get(reverse("auth_csrf"))
        assert resp.status_code == 200

    throttled = client.get(reverse("auth_csrf"))
    assert throttled.status_code == 429
    assert throttled.headers.get("Retry-After") is not None


@pytest.mark.django_db
def test_admin_action_throttle_enforced_at_30_per_minute():
    admin = User.objects.create_user(
        email="admthrottle@example.com",
        employee_code="SYS-0404",
        full_name="Admin Throttle",
        password="ValidPassword123!",
        role=UserRole.ADMIN,
    )
    client = APIClient()
    client.force_authenticate(user=admin)

    for _ in range(30):
        resp = client.post(reverse("employee_reset_password", kwargs={"pk": 999999}), format="json")
        assert resp.status_code == 404

    throttled = client.post(
        reverse("employee_reset_password", kwargs={"pk": 999999}), format="json"
    )
    assert throttled.status_code == 429


@pytest.mark.django_db
def test_bulk_write_and_telemetry_read_throttles_enforced_at_60_per_minute():
    admin = User.objects.create_user(
        email="bulktelemetry@example.com",
        employee_code="SYS-0405",
        full_name="Bulk Telemetry",
        password="ValidPassword123!",
        role=UserRole.ADMIN,
    )
    client = APIClient()
    client.force_authenticate(user=admin)

    for _ in range(60):
        resp = client.post(reverse("own_timesheet_cells_bulk"), {"cells": []}, format="json")
        assert resp.status_code == 400

    throttled_bulk = client.post(reverse("own_timesheet_cells_bulk"), {"cells": []}, format="json")
    assert throttled_bulk.status_code == 429

    for _ in range(60):
        resp = client.get(reverse("telemetry_summary"))
        assert resp.status_code == 200

    throttled_telemetry = client.get(reverse("telemetry_summary"))
    assert throttled_telemetry.status_code == 429
