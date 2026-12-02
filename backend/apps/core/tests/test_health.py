import pytest
from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APIClient

from apps.accounts.models import User, UserRole


@pytest.mark.django_db
def test_health_check_healthy():
    client = APIClient()
    response = client.get(reverse("health_check"))
    assert response.status_code == 200
    assert response.data["status"] == "healthy"
    assert response.data["database"] == "connected"
    assert "timestamp" in response.data


@pytest.mark.django_db
def test_openapi_schema_endpoint_restricted_in_prod():
    client = APIClient()
    unauth_resp = client.get(reverse("schema"))
    assert unauth_resp.status_code in (401, 403)

    emp = User.objects.create_user(
        email="schema.emp@example.com",
        employee_code="SYS-0501",
        full_name="Schema Emp",
        password="ValidPassword123!",
        role=UserRole.EMPLOYEE,
    )
    client.force_authenticate(user=emp)
    emp_resp = client.get(reverse("schema"))
    assert emp_resp.status_code == 403

    super_user = User.objects.create_superuser(
        employee_code="9999",
        email="superadmin.schema@example.com",
        full_name="Super Schema",
        password="SuperSecret123!",
    )
    client.force_authenticate(user=super_user)
    super_resp = client.get(reverse("schema"))
    assert super_resp.status_code == 200
    assert "openapi" in super_resp.data or "info" in super_resp.data


@pytest.mark.django_db
@override_settings(DEBUG=True)
def test_openapi_schema_endpoint_open_in_debug():
    client = APIClient()
    response = client.get(reverse("schema"))
    assert response.status_code == 200
    assert "openapi" in response.data or "info" in response.data


@pytest.mark.django_db
def test_health_check_exempt_from_rate_limiting():
    client = APIClient(REMOTE_ADDR="198.51.100.77")
    for _ in range(105):
        response = client.get(reverse("health_check"))
        assert response.status_code == 200
