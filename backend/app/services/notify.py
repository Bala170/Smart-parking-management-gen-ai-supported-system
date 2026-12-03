from sqlalchemy.orm import Session

from app.models.notification import Notification
from app.utils.time import utc_now


def notify(db: Session, user_id: int, title: str, message: str,
           category: str = "System", severity: str = "info") -> Notification:
    item = Notification(user_id=user_id, title=title, message=message, category=category,
                        severity=severity, read=False, created_at=utc_now())
    db.add(item)
    return item
