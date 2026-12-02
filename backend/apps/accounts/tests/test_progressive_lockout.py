from datetime import datetime, timedelta, timezone

import pytest
import time_machine
from django.urls import reverse
from rest_framework.test import APIClient

from apps.accounts.models import LoginAttempt, User
from apps.accounts.services import (
    clear_login_lockout,
    evaluate_login_security,
    record_login_attempt,
)


@pytest.mark.django_db
def test_shared_wifi_different_devices_isolation():
    User.objects.create_user(
        email="user_a@example.com",
        employee_code="SYS-0101",
        full_name="User A",
        password="PasswordA123!",
    )
    User.objects.create_user(
        email="user_b@example.com",
        employee_code="SYS-0102",
        full_name="User B",
        password="PasswordB123!",
    )

    shared_ip = "192.168.1.50"
    client_a = APIClient(REMOTE_ADDR=shared_ip)
    client_a.cookies["sys_dev_id"] = "device_laptop_a"
    client_b = APIClient(REMOTE_ADDR=shared_ip)
    client_b.cookies["sys_dev_id"] = "device_laptop_b"

    for _ in range(5):
        resp = client_a.post(
            reverse("auth_login"),
            {
                "identifier": "user_a@example.com",
                "password": "WrongPassword!",
                "device_id": "spoofed_device_ignored",
            },
            HTTP_X_DEVICE_ID="spoofed_header_ignored",
            format="json",
        )
        assert resp.status_code == 401

    resp_a_locked = client_a.post(
        reverse("auth_login"),
        {
            "identifier": "user_a@example.com",
            "password": "PasswordA123!",
            "device_id": "fresh_spoofed_device",
        },
        HTTP_X_DEVICE_ID="fresh_spoofed_header",
        format="json",
    )
    assert resp_a_locked.status_code == 429
    assert resp_a_locked.data["code"] == "account_locked"
    assert "2 minutes" in resp_a_locked.data["message"]

    resp_b_success = client_b.post(
        reverse("auth_login"),
        {
            "identifier": "user_b@example.com",
            "password": "PasswordB123!",
        },
        format="json",
    )
    assert resp_b_success.status_code == 200
    assert resp_b_success.data["email"] == "user_b@example.com"


@pytest.mark.django_db
def test_honeypot_trap_blocks_bot_instantly_and_escalates():
    client = APIClient(REMOTE_ADDR="198.51.100.22")
    client.cookies["sys_dev_id"] = "bot_dev_01"

    resp = client.post(
        reverse("auth_login"),
        {
            "identifier": "random_user@example.com",
            "password": "AnyPassword123!",
            "company_tax_id": "malicious_bot_autofill",
        },
        format="json",
    )
    assert resp.status_code == 401
    assert resp.data["code"] == "authentication_failed"

    last_attempt = LoginAttempt.objects.filter(identifier="random_user@example.com").first()
    assert last_attempt is not None
    assert last_attempt.failure_reason == "HONEYPOT_TRIGGERED"
    assert last_attempt.successful is False

    followup = client.post(
        reverse("auth_login"),
        {
            "identifier": "another_user@example.com",
            "password": "AnyPassword123!",
        },
        format="json",
    )
    assert followup.status_code == 429
    assert followup.data["code"] == "account_locked"
    assert followup.headers.get("Retry-After") is not None


@pytest.mark.django_db
def test_progressive_lockout_tiers_and_super_clear():
    User.objects.create_user(
        email="tiered@example.com",
        employee_code="SYS-0103",
        full_name="Tiered User",
        password="TieredPassword123!",
    )

    client = APIClient(REMOTE_ADDR="10.20.30.40")
    device = "test_device_tiered"
    client.cookies["sys_dev_id"] = device

    for _ in range(3):
        resp = client.post(
            reverse("auth_login"),
            {"identifier": "tiered@example.com", "password": "Bad"},
            format="json",
        )
        assert resp.status_code == 401

    eval_4 = evaluate_login_security("tiered@example.com", "10.20.30.40", device_id=device)
    assert eval_4["action"] == "allow"
    assert eval_4["tarpit"] == 0.0
    assert eval_4["failures"] == 3

    resp4 = client.post(
        reverse("auth_login"),
        {"identifier": "tiered@example.com", "password": "Bad"},
        format="json",
    )
    assert resp4.status_code == 401

    resp5 = client.post(
        reverse("auth_login"),
        {"identifier": "SYS-0103", "password": "Bad"},
        format="json",
    )
    assert resp5.status_code == 401

    resp_tier1 = client.post(
        reverse("auth_login"),
        {"identifier": "tiered@example.com", "password": "TieredPassword123!"},
        format="json",
    )
    assert resp_tier1.status_code == 429
    assert "2 minutes" in resp_tier1.data["message"]
    assert resp_tier1.headers.get("Retry-After") is not None

    record_login_attempt("tiered@example.com", "10.20.30.40", successful=False, device_id=device)
    record_login_attempt("tiered@example.com", "10.20.30.40", successful=False, device_id=device)

    resp_tier2 = client.post(
        reverse("auth_login"),
        {"identifier": "tiered@example.com", "password": "TieredPassword123!"},
        format="json",
    )
    assert resp_tier2.status_code == 429
    assert "15 minutes" in resp_tier2.data["message"]

    record_login_attempt("tiered@example.com", "10.20.30.40", successful=False, device_id=device)

    resp_tier3 = client.post(
        reverse("auth_login"),
        {"identifier": "tiered@example.com", "password": "TieredPassword123!"},
        format="json",
    )
    assert resp_tier3.status_code == 429
    assert "minutes" in resp_tier3.data["message"]

    clear_login_lockout("tiered@example.com", device_id=device)

    resp_unlocked = client.post(
        reverse("auth_login"),
        {"identifier": "tiered@example.com", "password": "TieredPassword123!"},
        format="json",
    )
    assert resp_unlocked.status_code == 200
    assert resp_unlocked.data["email"] == "tiered@example.com"


@pytest.mark.django_db
def test_distributed_account_lockout_and_xff_rightmost_proxy_parsing():
    User.objects.create_user(
        email="dist@example.com",
        employee_code="SYS-0104",
        full_name="Distributed Target",
        password="DistPassword123!",
    )

    for i in range(15):
        ident = "dist@example.com" if i % 2 == 0 else "SYS-0104"
        record_login_attempt(
            identifier=ident,
            ip_address=f"198.51.100.{i + 1}",
            successful=False,
            device_id=f"dist_dev_{i}",
        )

    eval_dist = evaluate_login_security("dist@example.com", "203.0.113.55", device_id="fresh_dev")
    assert eval_dist["action"] == "lockout"
    assert eval_dist["reason"] == "ACCOUNT_DISTRIBUTED_LOCKOUT"

    clear_login_lockout("SYS-0104")
    eval_after_clear = evaluate_login_security(
        "dist@example.com", "203.0.113.55", device_id="fresh_dev"
    )
    assert eval_after_clear["action"] == "allow"

    client = APIClient()
    start = datetime(2026, 12, 1, 10, 0, 0, tzinfo=timezone.utc)
    with time_machine.travel(start) as traveller:
        for i in range(25):
            if i > 0 and i % 8 == 0:
                traveller.move_to(start + timedelta(minutes=(i // 8) * 2))
            client.post(
                reverse("auth_login"),
                {"identifier": f"nobody_{i}@example.com", "password": "BadPassword!"},
                HTTP_X_FORWARDED_FOR=f"10.0.0.{i}, 203.0.113.77",
                format="json",
            )

        eval_xff = evaluate_login_security("other@example.com", "203.0.113.77", device_id="new_dev")
        assert eval_xff["action"] == "lockout"
        assert eval_xff["reason"] == "IP_SPRAY_DETECTED"


@pytest.mark.django_db
def test_untrusted_network_aggregate_spray_protection():
    attacker_ip = "203.0.113.199"

    for i in range(25):
        record_login_attempt(
            identifier=f"victim_{i}@example.com",
            ip_address=attacker_ip,
            successful=False,
            device_id=f"device_{i}",
        )

    eval_spray = evaluate_login_security(
        "another_victim@example.com", attacker_ip, device_id="device_new"
    )
    assert eval_spray["action"] == "lockout"
    assert eval_spray["reason"] == "IP_SPRAY_DETECTED"
    assert "1 hour" in eval_spray["message"]

    trusted_ip = "127.0.0.1"
    for i in range(25):
        record_login_attempt(
            identifier=f"trusted_{i}@example.com",
            ip_address=trusted_ip,
            successful=False,
            device_id=f"trusted_dev_{i}",
        )

    eval_trusted = evaluate_login_security(
        "legit_user@example.com", trusted_ip, device_id="trusted_new"
    )
    assert eval_trusted["action"] == "allow"
