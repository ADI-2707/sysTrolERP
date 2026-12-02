export interface ApiErrorEnvelope {
  code: string;
  message: string;
  fields?: Record<string, string[]>;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string[]>;
  readonly retryAfterSeconds?: number;

  constructor(status: number, envelope: ApiErrorEnvelope, retryAfterSeconds?: number) {
    super(envelope.message || "An API error occurred");
    this.name = "ApiClientError";
    this.status = status;
    this.code = envelope.code || "unknown_error";
    this.fields = envelope.fields || {};
    this.retryAfterSeconds = retryAfterSeconds;
  }

  getDisplayMessage(): string {
    if (this.message && this.message !== "Validation failed.") {
      return this.message;
    }
    for (const messages of Object.values(this.fields)) {
      if (Array.isArray(messages) && messages.length > 0 && messages[0]) {
        return messages[0];
      }
    }
    return this.message || "An API error occurred";
  }
}

export function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) {
    return err.getDisplayMessage() || fallback;
  }
  if (err instanceof Error) {
    return err.message || fallback;
  }
  return fallback;
}

export function isAbortError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "name" in err &&
    (err as { name?: unknown }).name === "AbortError"
  );
}

export interface ParsedFormError {
  generalError: string | null;
  fieldErrors: Record<string, string[]>;
  retryAfterSeconds?: number;
}

export function parseFormError(
  err: unknown,
  knownFields: readonly string[],
  fallbackMessage: string
): ParsedFormError {
  if (err instanceof ApiClientError) {
    if (err.status === 429 || err.code === "throttled" || err.code === "account_locked") {
      return {
        generalError: getErrorMessage(
          err,
          "Too many requests. Please wait and try again."
        ),
        fieldErrors: {},
        retryAfterSeconds: err.retryAfterSeconds,
      };
    }
    const fieldKeys = Object.keys(err.fields || {});
    if (fieldKeys.length > 0) {
      const hasKnownField = knownFields.some((k) => Boolean(err.fields[k]?.length));
      const hasNonFieldErrors = Boolean(err.fields.non_field_errors?.length);
      return {
        fieldErrors: err.fields,
        generalError:
          !hasKnownField || hasNonFieldErrors
            ? getErrorMessage(err, fallbackMessage)
            : null,
      };
    }
    return {
      fieldErrors: {},
      generalError: getErrorMessage(err, fallbackMessage),
    };
  }
  return {
    fieldErrors: {},
    generalError: getErrorMessage(err, fallbackMessage),
  };
}

export interface RequestOptions {
  headers?: Record<string, string>;
  signal?: AbortSignal;
  params?: Record<string, string | number | boolean | undefined>;
}

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}
