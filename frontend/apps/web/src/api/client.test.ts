import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { apiClient } from "./client";
import { ApiClientError, getErrorMessage, isAbortError, parseFormError } from "./types";

describe("ApiClient", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    document.cookie = "csrftoken=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;";
    apiClient.clearCsrfToken();
  });

  it("performs GET request and parses JSON response", async () => {
    const mockData = { id: 1, name: "Test" };
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => mockData,
    });

    const result = await apiClient.get<typeof mockData>("/api/test/");
    expect(result).toEqual(mockData);
    expect(global.fetch).toHaveBeenCalledWith("/api/test/", expect.objectContaining({
      method: "GET",
      headers: expect.objectContaining({ Accept: "application/json" }),
      credentials: "same-origin",
    }));
  });

  it("appends query parameters on GET request", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({}),
    });

    await apiClient.get("/api/test/", { params: { active: true, page: 2 } });
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/test/?active=true&page=2",
      expect.anything()
    );
  });

  it("attaches CSRF token and JSON body on POST request", async () => {
    document.cookie = "csrftoken=test-csrf-token; path=/";
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ success: true }),
    });

    const payload = { username: "admin", password: "password123" };
    const result = await apiClient.post("/api/auth/login/", payload);

    expect(result).toEqual({ success: true });
    expect(global.fetch).toHaveBeenCalledWith(
      "/api/auth/login/",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "Content-Type": "application/json",
          "X-CSRFToken": "test-csrf-token",
        }),
        body: JSON.stringify(payload),
      })
    );
  });

  it("fetches CSRF token if cookie is absent during mutative request", async () => {
    global.fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ csrfToken: "fetched-csrf-token" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ created: true }),
      });

    const result = await apiClient.post("/api/projects/", { name: "Project X" });
    expect(result).toEqual({ created: true });
    expect(global.fetch).toHaveBeenNthCalledWith(
      1,
      "/api/auth/csrf/",
      expect.anything()
    );
    expect(global.fetch).toHaveBeenNthCalledWith(
      2,
      "/api/projects/",
      expect.objectContaining({
        headers: expect.objectContaining({
          "X-CSRFToken": "fetched-csrf-token",
        }),
      })
    );
  });

  it("throws ApiClientError with error envelope on 400 response", async () => {
    const errorBody = {
      code: "validation_error",
      message: "Validation failed.",
      fields: { title: ["This field is required."] },
    };

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => errorBody,
    });

    await expect(apiClient.post("/api/projects/", {})).rejects.toThrow(ApiClientError);
    try {
      await apiClient.post("/api/projects/", {});
    } catch (err) {
      const apiErr = err as ApiClientError;
      expect(apiErr.status).toBe(400);
      expect(apiErr.code).toBe("validation_error");
      expect(apiErr.message).toBe("Validation failed.");
      expect(apiErr.fields).toEqual({ title: ["This field is required."] });
    }
  });

  it("notifies 401 listeners on unauthorized response", async () => {
    const onUnauthorized = vi.fn();
    const unsubscribe = apiClient.onUnauthorized(onUnauthorized);

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ code: "authentication_failed", message: "Unauthorized." }),
    });

    await expect(apiClient.get("/api/auth/me/")).rejects.toThrow();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);

    unsubscribe();
    await expect(apiClient.get("/api/auth/me/")).rejects.toThrow();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("handles 204 No Content without parsing JSON", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 204,
    });

    const result = await apiClient.delete("/api/projects/1/");
    expect(result).toBeUndefined();
  });

  it("parses Retry-After header into retryAfterSeconds on 429 response", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      headers: new Headers({ "Retry-After": "120" }),
      json: async () => ({ code: "account_locked", message: "Locked." }),
    });

    await expect(apiClient.post("/api/auth/login/", {})).rejects.toMatchObject({
      status: 429,
      code: "account_locked",
      retryAfterSeconds: 120,
    });
  });

  it("extracts specific field message from getErrorMessage when Validation failed", () => {
    const valErr = new ApiClientError(400, {
      code: "validation_error",
      message: "Validation failed.",
      fields: { status: ["Cannot approve timesheet in status APPROVED."] },
    });
    expect(getErrorMessage(valErr, "Fallback")).toBe("Cannot approve timesheet in status APPROVED.");

    const conflictErr = new ApiClientError(409, {
      code: "conflict",
      message: "This record conflicts with an existing record or was modified concurrently.",
      fields: {},
    });
    expect(getErrorMessage(conflictErr, "Fallback")).toBe(
      "This record conflicts with an existing record or was modified concurrently."
    );
    expect(getErrorMessage(new Error("Network down"), "Fallback")).toBe("Network down");
    expect(getErrorMessage("unexpected", "Fallback")).toBe("Fallback");
  });

  it("refreshes CSRF token and retries once on 403 csrf_failed", async () => {
    document.cookie = "csrftoken=stale-csrf-token; path=/";
    global.fetch = vi.fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        json: async () => ({
          code: "csrf_failed",
          message: "Security token expired or invalid.",
          fields: {},
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ csrfToken: "fresh-csrf-token" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ saved: true }),
      });

    const result = await apiClient.post("/api/timesheets/submit/", {});
    expect(result).toEqual({ saved: true });
    expect(global.fetch).toHaveBeenNthCalledWith(2, "/api/auth/csrf/", expect.anything());
    expect(global.fetch).toHaveBeenNthCalledWith(
      3,
      "/api/timesheets/submit/",
      expect.objectContaining({
        headers: expect.objectContaining({ "X-CSRFToken": "fresh-csrf-token" }),
      })
    );
  });

  it("passes unauthorized error code and message to onUnauthorized listeners", async () => {
    const onUnauthorized = vi.fn();
    const unsubscribe = apiClient.onUnauthorized(onUnauthorized);

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({
        code: "account_revoked",
        message: "User account has been revoked.",
      }),
    });

    await expect(apiClient.get("/api/auth/me/")).rejects.toThrow();
    expect(onUnauthorized).toHaveBeenCalledWith({
      code: "account_revoked",
      message: "User account has been revoked.",
    });
    unsubscribe();
  });

  it("parses 429 cooldown, field errors, and non_field_errors in parseFormError", () => {
    const throttled = new ApiClientError(
      429,
      { code: "throttled", message: "Too many attempts." },
      45
    );
    expect(parseFormError(throttled, ["new_password"], "Fallback")).toEqual({
      generalError: "Too many attempts.",
      fieldErrors: {},
      retryAfterSeconds: 45,
    });

    const knownFieldErr = new ApiClientError(400, {
      code: "validation_error",
      message: "Validation failed.",
      fields: { new_password: ["Password is too common."] },
    });
    expect(parseFormError(knownFieldErr, ["new_password"], "Fallback")).toEqual({
      fieldErrors: { new_password: ["Password is too common."] },
      generalError: null,
    });

    const nonFieldErr = new ApiClientError(400, {
      code: "validation_error",
      message: "Validation failed.",
      fields: { non_field_errors: ["New password cannot reuse recent passwords."] },
    });
    expect(parseFormError(nonFieldErr, ["new_password"], "Fallback")).toEqual({
      fieldErrors: { non_field_errors: ["New password cannot reuse recent passwords."] },
      generalError: "New password cannot reuse recent passwords.",
    });

    expect(parseFormError(new Error("Offline"), ["new_password"], "Fallback")).toEqual({
      fieldErrors: {},
      generalError: "Offline",
    });
  });

  it("identifies AbortError via isAbortError helper", () => {
    const domAbort = new DOMException("The operation was aborted.", "AbortError");
    const errAbort = new Error("Aborted");
    errAbort.name = "AbortError";

    expect(isAbortError(domAbort)).toBe(true);
    expect(isAbortError(errAbort)).toBe(true);
    expect(isAbortError(new Error("Network error"))).toBe(false);
    expect(isAbortError("string")).toBe(false);
  });
});
