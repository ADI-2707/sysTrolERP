#!/bin/sh
set -e

if [ "$1" = "gunicorn" ] || [ "$1" = "runserver" ]; then
    echo "Running database migrations..."
    python manage.py migrate --noinput

    if [ -n "$BOOTSTRAP_SUPERADMIN_PASSWORD" ]; then
        echo "Running super administrator bootstrap..."
        python manage.py bootstrap_superadmin
    fi

    echo "Collecting static files..."
    python manage.py collectstatic --noinput
fi

exec "$@"
