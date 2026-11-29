import io

import pytest
from django.contrib.auth.hashers import Argon2PasswordHasher
from django.core.management import call_command

from apps.accounts.models import User, UserRole


@pytest.mark.django_db
def test_super_admin_user_attributes():
    user = User.objects.create_superuser(
        employee_code="9999",
        email="superadmin@systrol.local",
        full_name="Super Administrator",
        password="ValidPassword123!",
    )
    assert user.is_authenticated is True
    assert user.is_anonymous is False
    assert user.is_active is True
    assert user.is_staff is True
    assert user.is_superuser is True
    assert user.role == UserRole.SUPER
    assert user.employee_code == "9999"
    assert user.has_perm("any_perm") is True


def test_generate_super_admin_hash_command():
    out = io.StringIO()
    call_command("generate_super_admin_hash", password="TestSuperPassword123!", stdout=out)
    output = out.getvalue().strip()
    assert output.startswith("SUPER_ADMIN_PASSWORD_HASH=argon2")

    hasher = Argon2PasswordHasher()
    hashed = output.split("=", 1)[1]
    assert hasher.verify("TestSuperPassword123!", hashed) is True
