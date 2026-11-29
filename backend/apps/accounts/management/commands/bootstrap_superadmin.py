import os

from django.core.management.base import BaseCommand, CommandError
from django.db import models

from apps.accounts.models import User, UserRole
from apps.audit import services as audit_services


class Command(BaseCommand):
    help = "Idempotently bootstrap the root super administrator on initial deployment"

    def add_arguments(self, parser):
        parser.add_argument(
            "--code",
            type=str,
            default=None,
            help="Employee code for the super administrator",
        )
        parser.add_argument(
            "--email",
            type=str,
            default=None,
            help="Email address for the super administrator",
        )
        parser.add_argument(
            "--name",
            type=str,
            default=None,
            help="Full name for the super administrator",
        )
        parser.add_argument(
            "--password",
            type=str,
            default=None,
            help="Password for the super administrator",
        )
        parser.add_argument(
            "--no-force-change",
            action="store_true",
            default=False,
            help="Do not require password change on first login",
        )

    def handle(self, *args, **options):
        if User.objects.filter(
            models.Q(role=UserRole.SUPER) | models.Q(is_superuser=True)
        ).exists():
            self.stdout.write(
                self.style.SUCCESS("Super administrator already exists. Skipping bootstrap.")
            )
            return

        code = (
            options.get("code") or os.environ.get("BOOTSTRAP_SUPERADMIN_CODE") or "9999"
        ).strip()
        email = (
            options.get("email")
            or os.environ.get("BOOTSTRAP_SUPERADMIN_EMAIL")
            or "superadmin@systrol.local"
        ).strip()
        name = (
            options.get("name")
            or os.environ.get("BOOTSTRAP_SUPERADMIN_NAME")
            or "Super Administrator"
        ).strip()
        password = options.get("password") or os.environ.get("BOOTSTRAP_SUPERADMIN_PASSWORD")

        if not password:
            raise CommandError(
                "No bootstrap password provided. Set BOOTSTRAP_SUPERADMIN_PASSWORD environment variable or pass --password."
            )

        if len(password) < 8:
            raise CommandError("Bootstrap password must be at least 8 characters long.")

        force_change = not options.get("no_force_change")
        env_force = os.environ.get("BOOTSTRAP_FORCE_PASSWORD_CHANGE", "true").lower()
        if env_force in ("false", "0", "no"):
            force_change = False

        user = User.objects.create_superuser(
            email=email,
            employee_code=code,
            full_name=name,
            password=password,
            must_change_password=force_change,
        )

        audit_services.record(
            action="BOOTSTRAP_SUPERADMIN",
            actor=user,
            entity_type="User",
            entity_id=str(user.id),
            summary=f"Bootstrapped super administrator {user.employee_code} ({user.email})",
            super_only=True,
        )

        self.stdout.write(
            self.style.SUCCESS(
                f"Super administrator successfully bootstrapped (code: {code}, email: {email})."
            )
        )
