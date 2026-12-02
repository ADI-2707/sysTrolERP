from rest_framework import status
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.permissions import IsAdminOrSuper, IsAuthenticatedPrincipal
from apps.core.pagination import StandardPageNumberPagination
from apps.projects.models import Project, ProjectStep
from apps.projects.selectors import get_assignment_matrix, list_projects_for_user
from apps.projects.serializers import (
    CustomStepUpdateSerializer,
    ProjectCreateSerializer,
    ProjectDetailSerializer,
    ProjectListSerializer,
    ProjectMemberAddSerializer,
    ProjectMemberItemSerializer,
    ProjectMembersSyncSerializer,
    ProjectStepDetailSerializer,
    StepStatusUpdateSerializer,
    SubStepCreateSerializer,
)
from apps.projects.services import (
    add_project_member,
    create_project,
    delete_custom_step,
    insert_sub_step,
    remove_project_member,
    sync_project_members,
    update_custom_step,
    update_step_status,
)


class ProjectListCreateView(APIView):
    permission_classes = [IsAuthenticatedPrincipal]
    pagination_class = StandardPageNumberPagination

    def get(self, request):
        search = request.query_params.get("search", "")
        status_filter = request.query_params.get("status", "")
        client_name = request.query_params.get("client_name", "")
        ordering = request.query_params.get("ordering", "-created_at")
        is_active_param = request.query_params.get("is_active", None)

        is_active = None
        if is_active_param is not None and is_active_param != "":
            is_active = is_active_param.lower() in ("true", "1")

        qs = list_projects_for_user(
            request.user,
            search=search,
            status_filter=status_filter,
            client_name=client_name,
            is_active=is_active,
            ordering=ordering,
        )

        paginator = self.pagination_class()
        page = paginator.paginate_queryset(qs, request)
        serializer = ProjectListSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)

    def post(self, request):
        role = getattr(request.user, "role", "")
        if role not in ("ADMIN", "SUPER"):
            return Response(
                {
                    "code": "permission_denied",
                    "message": "Only admins can create projects.",
                    "fields": {},
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        serializer = ProjectCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        project = create_project(
            creator=request.user,
            request=request,
            **serializer.validated_data,
        )

        resp_serializer = ProjectListSerializer(project)
        return Response(resp_serializer.data, status=status.HTTP_201_CREATED)


class ProjectDetailView(APIView):
    permission_classes = [IsAuthenticatedPrincipal]

    def get(self, request, pk):
        try:
            project = Project.objects.prefetch_related("steps", "assignments__employee").get(pk=pk)
        except Project.DoesNotExist:
            raise NotFound("Project not found.")

        is_employee = getattr(request.user, "role", "") == "EMPLOYEE"
        if is_employee and not project.is_active:
            raise PermissionDenied("Employees can only view active projects.")

        serializer = ProjectDetailSerializer(project)
        return Response(serializer.data, status=status.HTTP_200_OK)


class ProjectStepStatusView(APIView):
    permission_classes = [IsAdminOrSuper]

    def post(self, request, project_id, step_id):
        try:
            step = ProjectStep.objects.select_related("project").get(
                pk=step_id, project_id=project_id
            )
        except ProjectStep.DoesNotExist:
            raise NotFound("Project step not found.")

        serializer = StepStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        updated_step = update_step_status(
            step=step,
            new_status=serializer.validated_data["status"],
            confirm=serializer.validated_data.get("confirm", False),
            actor=request.user,
            skip_reason=serializer.validated_data.get("skip_reason", ""),
            request=request,
        )

        return Response(ProjectStepDetailSerializer(updated_step).data, status=status.HTTP_200_OK)


class ProjectSubStepCreateView(APIView):
    permission_classes = [IsAdminOrSuper]

    def post(self, request, project_id):
        serializer = SubStepCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        new_step = insert_sub_step(
            project_id=project_id,
            after_step_id=serializer.validated_data["after_step_id"],
            name=serializer.validated_data["name"],
            actor=request.user,
            request=request,
        )

        return Response(ProjectStepDetailSerializer(new_step).data, status=status.HTTP_201_CREATED)


class ProjectStepDetailManageView(APIView):
    permission_classes = [IsAdminOrSuper]

    def patch(self, request, project_id, step_id):
        serializer = CustomStepUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        updated_step = update_custom_step(
            project_id=project_id,
            step_id=step_id,
            name=serializer.validated_data["name"],
            actor=request.user,
            request=request,
        )
        return Response(ProjectStepDetailSerializer(updated_step).data, status=status.HTTP_200_OK)

    def delete(self, request, project_id, step_id):
        delete_custom_step(
            project_id=project_id,
            step_id=step_id,
            actor=request.user,
            request=request,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class ProjectMemberManageView(APIView):
    permission_classes = [IsAdminOrSuper]

    def post(self, request, project_id):
        serializer = ProjectMemberAddSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        assignment = add_project_member(
            project_id=project_id,
            user_id=serializer.validated_data["user_id"],
            actor=request.user,
            request=request,
        )
        return Response(
            ProjectMemberItemSerializer(assignment).data, status=status.HTTP_201_CREATED
        )

    def put(self, request, project_id):
        serializer = ProjectMembersSyncSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        assignments = sync_project_members(
            project_id=project_id,
            user_ids=serializer.validated_data["user_ids"],
            actor=request.user,
            request=request,
        )
        return Response(
            ProjectMemberItemSerializer(assignments, many=True).data, status=status.HTTP_200_OK
        )


class ProjectMemberDeleteView(APIView):
    permission_classes = [IsAdminOrSuper]

    def delete(self, request, project_id, user_id):
        remove_project_member(
            project_id=project_id,
            user_id=user_id,
            actor=request.user,
            request=request,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class ProjectMatrixView(APIView):
    permission_classes = [IsAdminOrSuper]

    def get(self, request):
        try:
            page = max(int(request.query_params.get("page", 1)), 1)
        except (ValueError, TypeError):
            page = 1

        try:
            page_size = min(max(int(request.query_params.get("page_size", 50)), 1), 200)
        except (ValueError, TypeError):
            page_size = 50

        try:
            project_page = max(int(request.query_params.get("project_page", 1)), 1)
        except (ValueError, TypeError):
            project_page = 1

        try:
            project_page_size = min(
                max(int(request.query_params.get("project_page_size", 25)), 1), 50
            )
        except (ValueError, TypeError):
            project_page_size = 25

        matrix_data = get_assignment_matrix(
            page=page,
            page_size=page_size,
            project_page=project_page,
            project_page_size=project_page_size,
            employee_search=request.query_params.get("employee_search", ""),
            project_search=request.query_params.get("project_search", ""),
        )
        return Response(matrix_data, status=status.HTTP_200_OK)
