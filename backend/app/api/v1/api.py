from fastapi import APIRouter

from app.api.v1.endpoints import (admin, audit, auth, delegation, gate, monitoring, notifications, parking_sessions,
                                  parking_slots, payments, recovery, retrieval, tokens, users, vehicles)

api_router = APIRouter()
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(vehicles.router, prefix="/vehicles", tags=["vehicles"])
api_router.include_router(parking_slots.router, prefix="/parking-slots", tags=["parking-slots"])
api_router.include_router(parking_sessions.router, prefix="/parking-sessions", tags=["parking-sessions"])
api_router.include_router(tokens.router, prefix="/tokens", tags=["tokens"])
api_router.include_router(payments.router, prefix="/payments", tags=["payments"])
api_router.include_router(recovery.router, prefix="/recovery", tags=["recovery"])
api_router.include_router(delegation.router, prefix="/delegation", tags=["delegation"])
api_router.include_router(retrieval.router, prefix="/retrieval", tags=["retrieval"])
api_router.include_router(notifications.router, prefix="/notifications", tags=["notifications"])
api_router.include_router(gate.router, prefix="/gate", tags=["gate-hardware"])
api_router.include_router(monitoring.router, prefix="/monitoring", tags=["monitoring"])

# Operator / admin console
api_router.include_router(admin.router, prefix="/admin", tags=["admin"])
api_router.include_router(users.router, prefix="/admin/users", tags=["admin"])
api_router.include_router(vehicles.admin_router, prefix="/admin/vehicles", tags=["admin"])
api_router.include_router(payments.admin_router, prefix="/admin/payments", tags=["admin"])
api_router.include_router(delegation.admin_router, prefix="/admin/delegations", tags=["admin"])
api_router.include_router(retrieval.admin_router, prefix="/admin/retrievals", tags=["admin"])
api_router.include_router(audit.router, prefix="/admin/audit", tags=["admin"])
