import pytest
from django.core.cache import caches


@pytest.fixture(autouse=True)
def clear_rate_limit_caches():
    for alias in ("default", "throttle"):
        if alias in caches:
            caches[alias].clear()
    yield
    for alias in ("default", "throttle"):
        if alias in caches:
            caches[alias].clear()
