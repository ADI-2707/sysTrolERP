from django.core.cache import caches
from rest_framework.throttling import ScopedRateThrottle


class DatabaseScopedRateThrottle(ScopedRateThrottle):
    @property
    def cache(self):
        return caches["throttle"]

    @cache.setter
    def cache(self, value):
        pass
