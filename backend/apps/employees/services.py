import secrets
import string

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.accounts.models import EmployeeCodeSequence, User, UserRole
from apps.accounts.services import terminate_user_sessions
from apps.audit import services as audit_services


def generate_temporary_password(length: int = 14) -> str:
    alphabet = string.ascii_letters + string.digits + "!@#$%^&*()"
    password = [
        secrets.choice(string.ascii_uppercase),
        secrets.choice(string.ascii_lowercase),
        secrets.choice(string.digits),
        secrets.choice("!@#$%^&*()"),
    ]
    password += [secrets.choice(alphabet) for _ in range(length - 4)]
    secrets.SystemRandom().shuffle(password)
    return "".join(password)


def create_employee(
    *,
    full_name: str,
    creator: User,
    employee_code: str = "",
    email: str = "",
    phone: str = "",
    designation: str = "",
    department: str = "",
    role: str = UserRole.EMPLOYEE,
    request=None,
) -> tuple[User, str]:
    if role == UserRole.ADMIN and getattr(creator, "role", "") != "SUPER":
        raise PermissionDenied("Only super admin can create administrators.")

    clean_email = email.strip() if email else ""
    if clean_email and User.objects.filter(email__iexact=clean_email).exists():
        raise ValidationError({"email": ["An account with this email already exists."]})

    clean_code = employee_code.strip() if employee_code else ""
    if not clean_code:
        raise ValidationError({"employee_code": ["Employee ID is required."]})
    if not (clean_code.isdigit() and len(clean_code) == 4):
        raise ValidationError({"employee_code": ["Employee ID must be a 4-digit numeric code."]})
    if clean_code == "9999":
        raise ValidationError(
            {"employee_code": ["Employee ID 9999 is reserved for Super Administrator."]}
        )
    if User.objects.filter(employee_code=clean_code).exists():
        raise ValidationError(
            {"employee_code": ["An employee with this Employee ID already exists."]}
        )

    temp_password = generate_temporary_password()

    with transaction.atomic():
        code = clean_code
        seq, _ = EmployeeCodeSequence.objects.select_for_update().get_or_create(
            name="employee_code",
            defaults={"last_number": 0},
        )
        code_num = int(clean_code)
        if code_num > seq.last_number and code_num < 9999:
            seq.last_number = code_num
            seq.save(update_fields=["last_number"])

        user = User.objects.create_user(
            email=clean_email or None,
            employee_code=code,
            full_name=full_name,
            password=temp_password,
            phone=phone,
            designation=designation,
            department=department,
            role=role,
            must_change_password=True,
            is_active=True,
        )

        audit_services.record(
            action="EMPLOYEE_CREATE",
            actor=creator,
            entity_type="User",
            entity_id=str(user.id),
            summary=f"Created user {user.employee_code} ({user.email}) with role {user.role}",
            changes={
                "employee_code": [None, user.employee_code],
                "email": [None, user.email],
                "role": [None, user.role],
            },
            request=request,
        )

    return user, temp_password


def update_employee(
    *,
    user: User,
    actor: User,
    data: dict,
    request=None,
) -> User:
    if getattr(user, "role", "") == "SUPER" and str(getattr(actor, "id", "")) != str(user.id):
        raise PermissionDenied("Super administrator profile cannot be modified by another user.")

    new_email = data.get("email")
    if new_email and new_email.lower() != (user.email or "").lower():
        if User.objects.filter(email__iexact=new_email).exclude(pk=user.pk).exists():
            raise ValidationError({"email": ["An account with this email already exists."]})

    allowed_fields = ("email", "full_name", "phone", "designation", "department")
    changes = {}
    for field in allowed_fields:
        if field in data:
            old_val = getattr(user, field)
            new_val = data[field]
            if old_val != new_val:
                changes[field] = [old_val, new_val]
                setattr(user, field, new_val)

    if changes:
        user.save(update_fields=list(changes.keys()))
        audit_services.record(
            action="EMPLOYEE_UPDATE",
            actor=actor,
            entity_type="User",
            entity_id=str(user.id),
            summary=f"Updated profile for employee {user.employee_code}",
            changes=changes,
            request=request,
        )

    return user


def revoke_employee(
    *,
    user: User,
    actor: User,
    reason: str,
    request=None,
):
    if getattr(user, "role", "") == "SUPER":
        raise PermissionDenied("Super administrator accounts cannot be revoked.")

    if hasattr(actor, "id") and actor.id == user.id:
        raise PermissionDenied("Self-revocation is not allowed.")

    if user.role == UserRole.ADMIN and getattr(actor, "role", "") != "SUPER":
        raise PermissionDenied("Only the super administrator can revoke an admin.")

    user.is_active = False
    user.revoked_at = timezone.now()
    user.revoked_by = actor
    user.save(update_fields=["is_active", "revoked_at", "revoked_by"])

    terminate_user_sessions(user)

    audit_services.record(
        action="EMPLOYEE_REVOKE",
        actor=actor,
        entity_type="User",
        entity_id=str(user.id),
        summary=f"Revoked user {user.employee_code} ({user.email}). Reason: {reason}",
        changes={"is_active": [True, False], "reason": [None, reason]},
        request=request,
        super_only=(user.role == UserRole.ADMIN),
    )


def restore_employee(
    *,
    user: User,
    actor: User,
    reason: str,
    request=None,
):
    if getattr(user, "role", "") == "SUPER":
        raise PermissionDenied("Super administrator accounts cannot be modified.")

    if user.role == UserRole.ADMIN and getattr(actor, "role", "") != "SUPER":
        raise PermissionDenied("Only the super administrator can restore an admin.")

    user.is_active = True
    user.revoked_at = None
    user.revoked_by = None
    user.save(update_fields=["is_active", "revoked_at", "revoked_by"])

    audit_services.record(
        action="EMPLOYEE_RESTORE",
        actor=actor,
        entity_type="User",
        entity_id=str(user.id),
        summary=f"Restored user {user.employee_code} ({user.email}). Reason: {reason}",
        changes={"is_active": [False, True], "reason": [None, reason]},
        request=request,
        super_only=(user.role == UserRole.ADMIN),
    )


def reset_employee_password(
    *,
    user: User,
    actor: User,
    request=None,
) -> str:
    if getattr(user, "role", "") == "SUPER":
        raise PermissionDenied(
            "Super administrator password cannot be reset through employee management."
        )

    if user.role == UserRole.ADMIN and getattr(actor, "role", "") != "SUPER":
        raise PermissionDenied("Only the super administrator can reset an admin's password.")

    temp_password = generate_temporary_password()
    user.set_password(temp_password)
    user.must_change_password = True
    user.save(update_fields=["password", "must_change_password"])

    terminate_user_sessions(user)

    audit_services.record(
        action="PASSWORD_RESET_BY_ADMIN",
        actor=actor,
        entity_type="User",
        entity_id=str(user.id),
        summary=f"Password reset issued for user {user.employee_code} by {actor}",
        request=request,
        super_only=(user.role == UserRole.ADMIN),
    )

    return temp_password
