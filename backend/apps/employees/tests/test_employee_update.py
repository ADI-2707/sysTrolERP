import pytest
from django.urls import reverse
from rest_framework.test import APIClient

from apps.accounts.models import User, UserRole
from apps.audit.models import AuditLog


@pytest.mark.django_db
def test_update_employee_profile_success():
    admin = User.objects.create_user(
        email="admin.up@example.com",
        employee_code="SYS-0220",
        full_name="Admin Updater",
        password="ValidPassword123!",
        role=UserRole.ADMIN,
    )
    user = User.objects.create_user(
        email="emp.up@example.com",
        employee_code="SYS-0221",
        full_name="Emp Before",
        phone="111111",
        designation="Junior Dev",
        department="IT",
        password="ValidPassword123!",
    )
    client = APIClient()
    client.force_authenticate(user=admin)

    payload = {
        "full_name": "Emp After",
        "designation": "Senior Dev",
        "phone": "+919999988888",
    }
    response = client.patch(
        reverse("employee_detail", kwargs={"pk": user.id}), payload, format="json"
    )
    assert response.status_code == 200
    assert response.data["full_name"] == "Emp After"
    assert response.data["designation"] == "Senior Dev"
    assert response.data["phone"] == "+919999988888"

    user.refresh_from_db()
    assert user.full_name == "Emp After"
    assert user.designation == "Senior Dev"

    audit_log = AuditLog.objects.filter(action="EMPLOYEE_UPDATE", entity_id=str(user.id)).first()
    assert audit_log is not None
    assert "designation" in audit_log.changes


@pytest.mark.django_db
def test_update_employee_duplicate_email():
    admin = User.objects.create_user(
        email="admin.up2@example.com",
        employee_code="SYS-0222",
        full_name="Admin 2",
        password="ValidPassword123!",
        role=UserRole.ADMIN,
    )
    user1 = User.objects.create_user(
        email="first@example.com",
        employee_code="SYS-0223",
        full_name="First User",
        password="ValidPassword123!",
    )
    user2 = User.objects.create_user(
        email="second@example.com",
        employee_code="SYS-0224",
        full_name="Second User",
        password="ValidPassword123!",
    )
    client = APIClient()
    client.force_authenticate(user=admin)

    response = client.patch(
        reverse("employee_detail", kwargs={"pk": user2.id}),
        {"email": "first@example.com"},
        format="json",
    )
    assert response.status_code == 400
    assert "email" in response.data["fields"]


@pytest.mark.django_db
def test_super_admin_profile_cannot_be_updated_by_subordinates():
    admin = User.objects.create_user(
        email="admin.up3@example.com",
        employee_code="SYS-0225",
        full_name="Admin 3",
        password="ValidPassword123!",
        role=UserRole.ADMIN,
    )
    super_admin = User.objects.create_superuser(
        employee_code="9999",
        email="superadmin@example.com",
        full_name="Super Administrator",
        password="ValidPassword123!",
    )
    admin_client = APIClient()
    admin_client.force_authenticate(user=admin)

    resp = admin_client.patch(
        reverse("employee_detail", kwargs={"pk": super_admin.id}),
        {"full_name": "Tampered Name"},
        format="json",
    )
    assert resp.status_code == 403
    assert "Super administrator profile cannot be modified" in resp.data["message"]

    super_client = APIClient()
    super_client.force_authenticate(user=super_admin)

    resp_own = super_client.patch(
        reverse("employee_detail", kwargs={"pk": super_admin.id}),
        {"phone": "+919876543210"},
        format="json",
    )
    assert resp_own.status_code == 200
    super_admin.refresh_from_db()
    assert super_admin.phone == "+919876543210"


@pytest.mark.django_db
def test_update_employee_from_null_email_to_valid_email():
    admin = User.objects.create_user(
        email="admin.up4@example.com",
        employee_code="SYS-0226",
        full_name="Admin 4",
        password="ValidPassword123!",
        role=UserRole.ADMIN,
    )
    user = User.objects.create_user(
        email=None,
        employee_code="SYS-0227",
        full_name="No Email Emp",
        password="ValidPassword123!",
    )
    client = APIClient()
    client.force_authenticate(user=admin)

    resp = client.patch(
        reverse("employee_detail", kwargs={"pk": user.id}),
        {"email": "added@example.com"},
        format="json",
    )
    assert resp.status_code == 200
    user.refresh_from_db()
    assert user.email == "added@example.com"
