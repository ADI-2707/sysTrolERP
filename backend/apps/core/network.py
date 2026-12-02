from django.conf import settings


def resolve_client_ip(meta: dict | None) -> str:
    if not meta:
        return "127.0.0.1"

    x_forwarded_for = meta.get("HTTP_X_FORWARDED_FOR", "")
    proxy_count = max(0, int(getattr(settings, "TRUSTED_PROXY_COUNT", 1)))
    if x_forwarded_for and proxy_count > 0:
        ips = [ip.strip() for ip in x_forwarded_for.split(",") if ip.strip()]
        if ips:
            idx = max(0, len(ips) - proxy_count)
            return ips[idx]

    return meta.get("REMOTE_ADDR", "127.0.0.1") or "127.0.0.1"
