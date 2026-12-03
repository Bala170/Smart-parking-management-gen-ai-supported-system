import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api.v1.api import api_router
from app.core.config import settings
from app.core.db import SessionLocal

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("parkwise")


@asynccontextmanager
async def lifespan(_: FastAPI):
    logger.info("Parkwise API starting (%s), database: %s", settings.ENVIRONMENT,
                settings.DATABASE_URL.split("@")[-1])
    if settings.EXPOSE_DEV_OTP:
        logger.warning("EXPOSE_DEV_OTP is ON: OTPs are echoed in API responses (development only)")
    yield


app = FastAPI(title=settings.PROJECT_NAME, version="2.0.0", lifespan=lifespan,
              openapi_url=f"{settings.API_V1_STR}/openapi.json", docs_url=f"{settings.API_V1_STR}/docs")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.BACKEND_CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix=settings.API_V1_STR)


@app.get(f"{settings.API_V1_STR}/health", tags=["health"])
def health_check():
    db = SessionLocal()
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
    except Exception:  # pragma: no cover - reported, not raised
        db_ok = False
    finally:
        db.close()
    return {"status": "ok" if db_ok else "degraded", "database": db_ok, "environment": settings.ENVIRONMENT,
            "dev_otp": settings.EXPOSE_DEV_OTP}
