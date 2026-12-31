import json
import logging
import time
import uuid

logger = logging.getLogger("naadodi.request")


class CorrelationIdMiddleware:
    """Propagates X-Correlation-ID and emits structured JSON latency logs."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        request_id = request.headers.get("X-Correlation-ID") or uuid.uuid4().hex
        request.correlation_id = request_id
        started = time.perf_counter()
        response = self.get_response(request)
        duration_ms = round((time.perf_counter() - started) * 1000, 1)
        response["X-Correlation-ID"] = request_id
        logger.info(
            json.dumps(
                {
                    "request_id": request_id,
                    "method": request.method,
                    "path": request.path,
                    "status": response.status_code,
                    "duration_ms": duration_ms,
                }
            )
        )
        return response
