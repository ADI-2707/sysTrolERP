from django.contrib.auth import update_session_auth_hash
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import permissions, serializers, status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.services import terminate_user_sessions
from apps.core.throttling import DatabaseScopedRateThrottle


class PasswordChangeSerializer(serializers.Serializer):
    current_password = serializers.CharField(required=True, write_only=True)
    new_password = serializers.CharField(required=True, write_only=True)
    confirm_password = serializers.CharField(required=True, write_only=True)

    def validate(self, attrs):
        if attrs["new_password"] != attrs["confirm_password"]:
            raise ValidationError({"confirm_password": ["New passwords do not match."]})
        return attrs


class PasswordChangeView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_classes = [DatabaseScopedRateThrottle]
    throttle_scope = "password_change"

    def post(self, request):
        serializer = PasswordChangeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        current_password = serializer.validated_data["current_password"]
        new_password = serializer.validated_data["new_password"]

        user = request.user
        if not user.check_password(current_password):
            raise ValidationError({"current_password": ["Current password is incorrect."]})

        try:
            validate_password(new_password, user=user)
        except DjangoValidationError as exc:
            raise ValidationError({"new_password": list(exc.messages)})

        user.set_password(new_password)
        user.must_change_password = False
        user.save(update_fields=["password", "must_change_password"])

        current_key = getattr(request.session, "session_key", None)
        terminate_user_sessions(user, exclude_session_key=current_key)

        update_session_auth_hash(request, user)

        from apps.audit import services as audit_services

        audit_services.record(
            action="PASSWORD_CHANGE",
            actor=user,
            entity_type="User",
            entity_id=str(user.id),
            summary=f"User {user.employee_code} changed their password.",
            request=request,
        )

        return Response({"message": "Password changed successfully."}, status=status.HTTP_200_OK)
