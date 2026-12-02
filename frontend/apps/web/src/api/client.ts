import { ApiClientError, type ApiErrorEnvelope, type RequestOptions } from "./types";

export interface UnauthorizedDetail {
  code?: string;
  message?: string;
}

type UnauthorizedListener = (detail?: UnauthorizedDetail) => void;

class ApiClient {
  private unauthorizedListeners: Set<UnauthorizedListener> = new Set();
  private csrfToken: string | null = null;

  public onUnauthorized(listener: UnauthorizedListener): () => void {
    this.unauthorizedListeners.add(listener);
    return () => {
      this.unauthorizedListeners.delete(listener);
    };
  }

  private notifyUnauthorized(detail?: UnauthorizedDetail): void {
    for (const listener of this.unauthorizedListeners) {
      try {
        listener(detail);
      } catch {}
    }
  }

  public clearCsrfToken(): void {
    this.csrfToken = null;
  }

  public getCookie(name: string): string | null {
    if (typeof document === "undefined") return null;
    const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
    return match ? decodeURIComponent(match[1]) : null;
  }

  public async refreshCsrfToken(): Promise<string | null> {
    this.clearCsrfToken();
    try {
      const res = await fetch("/api/auth/csrf/", {
        method: "GET",
        headers: { Accept: "application/json" },
        credentials: "same-origin",
      });
      if (res.ok) {
        const data = (await res.json()) as { csrfToken?: string };
        if (data.csrfToken) {
          this.csrfToken = data.csrfToken;
          return data.csrfToken;
        }
      }
    } catch {}

    return this.getCookie("csrftoken");
  }

  public async getCsrfToken(): Promise<string | null> {
    const fromCookie = this.getCookie("csrftoken");
    if (fromCookie) {
      this.csrfToken = fromCookie;
      return fromCookie;
    }

    if (this.csrfToken) {
      return this.csrfToken;
    }

    return this.refreshCsrfToken();
  }

  private async parseErrorEnvelope(
    response: Response,
    fallbackMessage?: string
  ): Promise<ApiErrorEnvelope> {
    try {
      return (await response.json()) as ApiErrorEnvelope;
    } catch {
      return {
        code: `http_${response.status}`,
        message: fallbackMessage || response.statusText || "Request failed",
        fields: {},
      };
    }
  }

  private parseRetryAfter(response: Response): number | undefined {
    const raw = response.headers?.get("Retry-After");
    if (!raw) return undefined;
    const parsed = Number.parseInt(raw.trim(), 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
    const dateMs = Date.parse(raw);
    if (Number.isFinite(dateMs)) {
      const diffSec = Math.ceil((dateMs - Date.now()) / 1000);
      return diffSec > 0 ? diffSec : undefined;
    }
    return undefined;
  }

  private buildUrl(path: string, params?: RequestOptions["params"]): string {
    if (!params) return path;
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) {
        query.append(key, String(value));
      }
    }
    const queryString = query.toString();
    if (!queryString) return path;
    return path.includes("?") ? `${path}&${queryString}` : `${path}?${queryString}`;
  }

  public async request<T>(
    path: string,
    method: string,
    body?: unknown,
    options: RequestOptions = {},
    hasRetriedCsrf = false,
    csrfOverride?: string
  ): Promise<T> {
    const url = this.buildUrl(path, options.params);
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...options.headers,
    };
    const userTimezone =
      typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "";
    if (userTimezone) {
      headers["X-Client-Timezone"] = userTimezone;
    }

    const isMutative = ["POST", "PUT", "PATCH", "DELETE"].includes(method.toUpperCase());
    if (isMutative) {
      const token = csrfOverride ?? (await this.getCsrfToken());
      if (token) {
        headers["X-CSRFToken"] = token;
      }
    }

    let requestBody: BodyInit | undefined;
    if (body !== undefined) {
      if (typeof FormData !== "undefined" && body instanceof FormData) {
        requestBody = body;
      } else {
        headers["Content-Type"] = "application/json";
        requestBody = JSON.stringify(body);
      }
    }

    const response = await fetch(url, {
      method,
      headers,
      body: requestBody,
      credentials: "same-origin",
      signal: options.signal,
    });

    if (!response.ok) {
      const envelope = await this.parseErrorEnvelope(response);
      if (response.status === 401) {
        this.notifyUnauthorized({ code: envelope.code, message: envelope.message });
      }
      if (
        isMutative &&
        response.status === 403 &&
        !hasRetriedCsrf &&
        (envelope.code === "csrf_failed" || envelope.message.toLowerCase().includes("csrf"))
      ) {
        const freshToken = await this.refreshCsrfToken();
        if (freshToken) {
          return this.request<T>(path, method, body, options, true, freshToken);
        }
      }
      throw new ApiClientError(response.status, envelope, this.parseRetryAfter(response));
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await response.json()) as T;
  }

  public async downloadFile(
    path: string,
    options: RequestOptions = {}
  ): Promise<{ blob: Blob; filename: string }> {
    const url = this.buildUrl(path, options.params);
    const headers: Record<string, string> = {
      ...options.headers,
    };
    const userTimezone =
      typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "";
    if (userTimezone) {
      headers["X-Client-Timezone"] = userTimezone;
    }

    const response = await fetch(url, {
      method: "GET",
      headers,
      credentials: "same-origin",
      signal: options.signal,
    });

    if (!response.ok) {
      const envelope = await this.parseErrorEnvelope(
        response,
        `Request failed with status ${response.status}`
      );
      if (response.status === 401) {
        this.notifyUnauthorized({ code: envelope.code, message: envelope.message });
      }
      throw new ApiClientError(response.status, envelope, this.parseRetryAfter(response));
    }

    let filename = "download";
    const disposition = response.headers.get("Content-Disposition");
    if (disposition && disposition.includes("filename=")) {
      const match = disposition.match(/filename="?([^";]+)"?/);
      if (match && match[1]) {
        filename = match[1];
      }
    }

    const blob = await response.blob();
    return { blob, filename };
  }

  public get<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, "GET", undefined, options);
  }

  public post<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, "POST", body, options);
  }

  public put<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, "PUT", body, options);
  }

  public patch<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, "PATCH", body, options);
  }

  public delete<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, "DELETE", undefined, options);
  }
}

export const apiClient = new ApiClient();
