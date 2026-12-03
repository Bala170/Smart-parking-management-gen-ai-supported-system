from sqlalchemy.orm import Session

from app.models.nonce import NonceRecord


def check_and_mark_nonce(db: Session, nonce: str, purpose: str, reference_id: str) -> bool:
    """Return True if the nonce is fresh (and record it in the current transaction),
    False if it was already used (replay)."""
    if db.query(NonceRecord).filter(NonceRecord.nonce == nonce).first():
        return False
    db.add(NonceRecord(nonce=nonce, purpose=purpose, reference_id=reference_id))
    db.flush()
    return True
