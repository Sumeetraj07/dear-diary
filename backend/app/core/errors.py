from __future__ import annotations

from fastapi import HTTPException, status


def api_error(status_code: int, code: str, message: str) -> HTTPException:
    return HTTPException(
        status_code=status_code,
        detail={"code": code, "message": message},
    )


def not_found(resource: str = "Resource") -> HTTPException:
    return api_error(status.HTTP_404_NOT_FOUND, "not_found", f"{resource} not found.")


def forbidden(message: str = "You do not have permission to perform this action.") -> HTTPException:
    return api_error(status.HTTP_403_FORBIDDEN, "forbidden", message)


def unauthorized(message: str = "Authentication required.") -> HTTPException:
    return api_error(status.HTTP_401_UNAUTHORIZED, "unauthorized", message)


def conflict(code: str, message: str) -> HTTPException:
    return api_error(status.HTTP_409_CONFLICT, code, message)


def bad_request(code: str, message: str) -> HTTPException:
    return api_error(status.HTTP_400_BAD_REQUEST, code, message)
