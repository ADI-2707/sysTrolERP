from django.core.management import call_command
from django.db import migrations


def create_throttle_cache_table(apps, schema_editor):
    call_command(
        "createcachetable",
        "systrol_throttle_cache",
        database=schema_editor.connection.alias,
    )


def drop_throttle_cache_table(apps, schema_editor):
    with schema_editor.connection.cursor() as cursor:
        cursor.execute("DROP TABLE IF EXISTS systrol_throttle_cache")


class Migration(migrations.Migration):
    initial = True

    dependencies = []

    operations = [
        migrations.RunPython(create_throttle_cache_table, drop_throttle_cache_table),
    ]
