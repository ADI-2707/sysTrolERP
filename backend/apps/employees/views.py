from django.db.models import Q
from rest_framework import status
from rest_framework.exceptions import NotFound
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.accounts.permissions import IsAdminOrSuper, IsAuthenticatedPrincipal
from apps.core.pagination import StandardPageNumberPagination
from apps.core.throttling import DatabaseScopedRateThrottle
from apps.employees.selectors import get_employee_by_id, list_employees
from apps.employees.serializers import (
    EmployeeCreatedResponseSerializer,
    EmployeeCreateSerializer,
    EmployeeDetailSerializer,
    EmployeeListSerializer,
    EmployeeLookupSerializer,
    EmployeeUpdateSerializer,
    ReasonSerializer,
)
from apps.employees.services import (
    create_employee,
    reset_employee_password,
    restore_employee,
    revoke_employee,
    update_employee,
)


class EmployeeListCreateView(APIView):
    permission_classes = [IsAdminOrSuper]
    pagination_class = StandardPageNumberPagination

    def get(self, request):
        search = request.query_params.get("search", "")
        role = request.query_params.get("role", "")
        status = request.query_params.get("status", "")
        department = request.query_params.get("department", "")
        allocation_status = request.query_params.get("allocation_status", "")
        joined_after = request.query_params.get("joined_after", "")
        joined_before = request.query_params.get("joined_before", "")
        ordering = request.query_params.get("ordering", "employee_code")

        qs = list_employees(
            search=search,
            role=role,
            status=status,
            department=department,
            allocation_status=allocation_status,
            joined_after=joined_after,
            joined_before=joined_before,
            ordering=ordering,
        )

        paginator = self.pagination_class()
        page = paginator.paginate_queryset(qs, request)
        serializer = EmployeeListSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)

    def post(self, request):
        serializer = EmployeeCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        user, temp_password = create_employee(
            creator=request.user,
            request=request,
            **serializer.validated_data,
        )

        resp_serializer = EmployeeCreatedResponseSerializer(user)
        data = dict(resp_serializer.data)
        data["temporary_password"] = temp_password

        return Response(data, status=status.HTTP_201_CREATED)


class EmployeeDetailView(APIView):
    permission_classes = [IsAdminOrSuper]

    def get(self, request, pk):
        user = get_employee_by_id(pk)
        if user is None:
            raise NotFound("Employee not found.")
        serializer = EmployeeDetailSerializer(user)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def patch(self, request, pk):
        user = get_employee_by_id(pk)
        if user is None:
            raise NotFound("Employee not found.")

        serializer = EmployeeUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)

        updated_user = update_employee(
            user=user,
            actor=request.user,
            data=serializer.validated_data,
            request=request,
        )

        resp_serializer = EmployeeDetailSerializer(updated_user)
        return Response(resp_serializer.data, status=status.HTTP_200_OK)


class EmployeeRevokeView(APIView):
    permission_classes = [IsAdminOrSuper]
    throttle_classes = [DatabaseScopedRateThrottle]
    throttle_scope = "admin_action"

    def post(self, request, pk):
        user = get_employee_by_id(pk)
        if user is None:
            raise NotFound("Employee not found.")

        serializer = ReasonSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        revoke_employee(
            user=user,
            actor=request.user,
            reason=serializer.validated_data["reason"],
            request=request,
        )

        return Response(
            {"message": "Employee access revoked successfully."}, status=status.HTTP_200_OK
        )


class EmployeeRestoreView(APIView):
    permission_classes = [IsAdminOrSuper]
    throttle_classes = [DatabaseScopedRateThrottle]
    throttle_scope = "admin_action"

    def post(self, request, pk):
        user = get_employee_by_id(pk)
        if user is None:
            raise NotFound("Employee not found.")

        serializer = ReasonSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        restore_employee(
            user=user,
            actor=request.user,
            reason=serializer.validated_data["reason"],
            request=request,
        )

        return Response(
            {"message": "Employee access restored successfully."}, status=status.HTTP_200_OK
        )


class EmployeeResetPasswordView(APIView):
    permission_classes = [IsAdminOrSuper]
    throttle_classes = [DatabaseScopedRateThrottle]
    throttle_scope = "admin_action"

    def post(self, request, pk):
        user = get_employee_by_id(pk)
        if user is None:
            raise NotFound("Employee not found.")

        temp_password = reset_employee_password(
            user=user,
            actor=request.user,
            request=request,
        )

        return Response(
            {
                "temporary_password": temp_password,
                "message": "Temporary password issued successfully.",
            },
            status=status.HTTP_200_OK,
        )


class EmployeeLookupView(APIView):
    permission_classes = [IsAuthenticatedPrincipal]

    def get(self, request):
        search = request.query_params.get("search", "").strip()
        limit = request.query_params.get("limit", "50")
        try:
            limit_val = min(max(int(limit), 1), 100)
        except ValueError:
            limit_val = 50

        qs = User.objects.filter(is_active=True, revoked_at__isnull=True).exclude(role="SUPER")
        if search:
            qs = qs.filter(
                Q(full_name__icontains=search)
                | Q(employee_code__icontains=search)
                | Q(designation__icontains=search)
                | Q(department__icontains=search)
            )

        results = qs.order_by("employee_code")[:limit_val]
        serializer = EmployeeLookupSerializer(results, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)
