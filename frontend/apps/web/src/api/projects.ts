import { apiClient } from "./client";
import type { PaginatedResponse, RequestOptions } from "./types";
import type {
  ProjectListItem,
  ProjectDetailData,
  ProjectStepDetail,
  StepStatusType,
  AssignmentMatrixData,
} from "../projects/types";

export interface ProjectListParams {
  search?: string;
  status?: string;
  client_name?: string;
  is_active?: boolean;
  ordering?: string;
  page?: number;
  page_size?: number;
}

export interface CreateProjectPayload {
  code: string;
  name: string;
  client_name?: string;
  description?: string;
  member_ids?: number[];
}

export interface EmployeeSummary {
  id: number;
  employee_code: string;
  full_name: string;
  designation?: string;
  department?: string;
}

export async function fetchProjects(
  params?: ProjectListParams,
  options?: RequestOptions
): Promise<PaginatedResponse<ProjectListItem>> {
  const queryParams = new URLSearchParams();
  if (params?.search) queryParams.set("search", params.search);
  if (params?.status) queryParams.set("status", params.status);
  if (params?.client_name) queryParams.set("client_name", params.client_name);
  if (params?.is_active !== undefined) queryParams.set("is_active", String(params.is_active));
  if (params?.ordering) queryParams.set("ordering", params.ordering);
  if (params?.page) queryParams.set("page", String(params.page));
  if (params?.page_size) queryParams.set("page_size", String(params.page_size));

  const query = queryParams.toString() ? `?${queryParams.toString()}` : "";
  return apiClient.get<PaginatedResponse<ProjectListItem>>(`/api/projects/${query}`, options);
}

export async function createProject(
  payload: CreateProjectPayload
): Promise<ProjectListItem> {
  return apiClient.post<ProjectListItem>("/api/projects/", payload);
}

export interface AssignmentMatrixParams {
  page?: number;
  page_size?: number;
  project_page?: number;
  project_page_size?: number;
  employee_search?: string;
  project_search?: string;
}

export async function fetchEmployeeLookup(
  search?: string,
  limit?: number
): Promise<EmployeeSummary[]> {
  const queryParams = new URLSearchParams();
  if (search) queryParams.set("search", search);
  if (limit) queryParams.set("limit", String(limit));
  const query = queryParams.toString() ? `?${queryParams.toString()}` : "";
  return apiClient.get<EmployeeSummary[]>(`/api/employees/lookup/${query}`);
}

export async function fetchAssignmentMatrix(
  params?: AssignmentMatrixParams,
  options?: RequestOptions
): Promise<AssignmentMatrixData> {
  const queryParams = new URLSearchParams();
  if (params?.page) queryParams.set("page", String(params.page));
  if (params?.page_size) queryParams.set("page_size", String(params.page_size));
  if (params?.project_page) queryParams.set("project_page", String(params.project_page));
  if (params?.project_page_size) queryParams.set("project_page_size", String(params.project_page_size));
  if (params?.employee_search) queryParams.set("employee_search", params.employee_search);
  if (params?.project_search) queryParams.set("project_search", params.project_search);
  const query = queryParams.toString() ? `?${queryParams.toString()}` : "";
  return apiClient.get<AssignmentMatrixData>(`/api/projects/matrix/${query}`, options);
}

export async function fetchProjectDetail(
  idOrSlug: string | number
): Promise<ProjectDetailData> {
  return apiClient.get<ProjectDetailData>(`/api/projects/${idOrSlug}/`);
}

export async function updateStepStatus(
  projectId: number | string,
  stepId: number | string,
  status: StepStatusType,
  confirm: boolean = false,
  skip_reason?: string
): Promise<ProjectStepDetail> {
  return apiClient.post<ProjectStepDetail>(
    `/api/projects/${projectId}/steps/${stepId}/status/`,
    { status, confirm, skip_reason }
  );
}

export interface InsertSubStepPayload {
  after_step_id: number;
  name: string;
}

export async function insertSubStep(
  projectId: number | string,
  payload: InsertSubStepPayload
): Promise<ProjectStepDetail> {
  return apiClient.post<ProjectStepDetail>(
    `/api/projects/${projectId}/sub-steps/`,
    payload
  );
}

export async function updateSubStep(
  projectId: number | string,
  stepId: number | string,
  name: string
): Promise<ProjectStepDetail> {
  return apiClient.patch<ProjectStepDetail>(
    `/api/projects/${projectId}/steps/${stepId}/`,
    { name }
  );
}

export async function deleteSubStep(
  projectId: number | string,
  stepId: number | string
): Promise<void> {
  return apiClient.delete<void>(`/api/projects/${projectId}/steps/${stepId}/`);
}

export async function addProjectMember(
  projectId: number | string,
  userId: number
): Promise<void> {
  return apiClient.post<void>(`/api/projects/${projectId}/members/`, { user_id: userId });
}

export async function removeProjectMember(
  projectId: number | string,
  userId: number
): Promise<void> {
  return apiClient.delete<void>(`/api/projects/${projectId}/members/${userId}/`);
}
