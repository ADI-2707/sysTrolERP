from django.core.cache import caches
from rest_framework.throttling import AnonRateThrottle, ScopedRateThrottle, UserRateThrottle


class DatabaseThrottleCacheMixin:
    @property
    def cache(self):
        return caches["throttle"]

    @cache.setter
    def cache(self, value):
        pass


class DatabaseScopedRateThrottle(DatabaseThrottleCacheMixin, ScopedRateThrottle):
    pass


class DatabaseAnonRateThrottle(DatabaseThrottleCacheMixin, AnonRateThrottle):
    pass


class DatabaseUserRateThrottle(DatabaseThrottleCacheMixin, UserRateThrottle):
    pass
