from datetime import datetime, timezone


def utc_now() -> datetime:
    """Naive UTC timestamp (all DB datetimes are stored as naive UTC)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def as_naive_utc(value: datetime) -> datetime:
    if value.tzinfo is not None:
        return value.astimezone(timezone.utc).replace(tzinfo=None)
    return value
