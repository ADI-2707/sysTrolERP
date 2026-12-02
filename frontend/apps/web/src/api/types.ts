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
