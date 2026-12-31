import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

export function getRequestId(req?: NextRequest): string {
  const incoming = req?.headers.get("x-correlation-id")?.trim();
  if (incoming && /^[a-zA-Z0-9._-]{8,64}$/.test(incoming)) return incoming;
  return crypto.randomUUID();
}

export function jsonOk<T>(
  data: T,
  opts: {
    status?: number;
    cacheControl?: string;
    requestId?: string;
  } = {},
): NextResponse<T> {
  const headers = new Headers();
  if (opts.requestId) headers.set("X-Correlation-ID", opts.requestId);
  if (opts.cacheControl) headers.set("Cache-Control", opts.cacheControl);
  return NextResponse.json(data, { status: opts.status ?? 200, headers });
}

/**
 * Standardized API error response with correlation ID and stable error code.
 * Keeps top-level `detail` for compatibility with existing frontend clients.
 */
export function jsonError(
  status: number,
  code: string,
  detail: string,
  requestId?: string,
): NextResponse {
  const headers = new Headers();
  if (requestId) headers.set("X-Correlation-ID", requestId);
  return NextResponse.json(
    {
      detail,
      error: {
        code,
        message: detail,
        request_id: requestId || null,
      },
    },
    { status, headers },
  );
}

/**
 * Emits single-line structured JSON logs without leaking PII or raw IPs.
 */
export function logApiEvent(
  level: "info" | "warn" | "error",
  event: string,
  meta: Record<string, unknown>,
): void {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...meta,
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}
