from django.db import models


class TimestampedModel(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class ScheduledJobRun(models.Model):
    job_name = models.CharField(max_length=64, unique=True, db_index=True)
    last_run_at = models.DateTimeField(null=True, blank=True)
    last_status = models.CharField(max_length=20, blank=True, default="")
    last_duration_ms = models.FloatField(default=0.0)
    last_summary = models.TextField(blank=True, default="")
    locked_until = models.DateTimeField(null=True, blank=True)

    class Meta:
        verbose_name = "Scheduled Job Run"
        verbose_name_plural = "Scheduled Job Runs"
        ordering = ["job_name"]

    def __str__(self):
        return f"{self.job_name} ({self.last_status or 'never'})"
