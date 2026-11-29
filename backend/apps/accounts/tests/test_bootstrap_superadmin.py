import io

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from apps.accounts.models import User, UserRole


@pytest.mark.django_db
def test_bootstrap_creates_superadmin_when_empty(monkeypatch):
    monkeypatch.setenv("BOOTSTRAP_SUPERADMIN_PASSWORD", "InitialStrongPassword123!")
    out = io.StringIO()
    call_command("bootstrap_superadmin", stdout=out)

    output = out.getvalue()
    assert "successfully bootstrapped" in output

    admin = User.objects.filter(employee_code="9999").first()
    assert admin is not None
    assert admin.role == UserRole.SUPER
    assert admin.is_superuser is True
    assert admin.is_staff is True
    assert admin.must_change_password is True
    assert admin.check_password("InitialStrongPassword123!")


@pytest.mark.django_db
def test_bootstrap_is_idempotent_when_admin_exists(monkeypatch):
    User.objects.create_superuser(
        employee_code="9999",
        email="superadmin@systrol.local",
        full_name="Super Administrator",
        password="ExistingPassword123!",
    )

    monkeypatch.setenv("BOOTSTRAP_SUPERADMIN_PASSWORD", "NewPassword123!")
    out = io.StringIO()
    call_command("bootstrap_superadmin", stdout=out)

    output = out.getvalue()
    assert "Super administrator already exists. Skipping bootstrap." in output

    admin = User.objects.get(employee_code="9999")
    assert admin.check_password("ExistingPassword123!")
    assert not admin.check_password("NewPassword123!")


@pytest.mark.django_db
def test_bootstrap_fails_without_password(monkeypatch):
    monkeypatch.delenv("BOOTSTRAP_SUPERADMIN_PASSWORD", raising=False)
    with pytest.raises(CommandError) as exc_info:
        call_command("bootstrap_superadmin")
    assert "No bootstrap password provided" in str(exc_info.value)


@pytest.mark.django_db
def test_bootstrap_custom_flags_and_no_force_change():
    out = io.StringIO()
    call_command(
        "bootstrap_superadmin",
        code="ROOT01",
        email="root@company.com",
        name="Root Owner",
        password="OwnerPassword123!",
        no_force_change=True,
        stdout=out,
    )

    admin = User.objects.get(employee_code="ROOT01")
    assert admin.email == "root@company.com"
    assert admin.full_name == "Root Owner"
    assert admin.must_change_password is False
