from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.deps import get_current_user, require_admin
from app.models.parking_session import ParkingSession
from app.models.retrieval import RetrievalRequest
from app.models.user import User
from app.schemas.retrieval import RetrievalAction, RetrievalResponse
from app.services.audit import log_event
from app.services.billing import billing_state
from app.services.exit_gate import retrieval_to_dict
from app.services.notify import notify
from app.services.parking import complete_session
from app.utils.time import utc_now

router = APIRouter()


@router.get("/my", response_model=list[RetrievalResponse])
def my_retrievals(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    rows = (db.query(RetrievalRequest).filter(RetrievalRequest.user_id == current_user.id)
            .order_by(RetrievalRequest.id.desc()).all())
    return [retrieval_to_dict(db, r) for r in rows]


admin_router = APIRouter()


@admin_router.get("", response_model=list[RetrievalResponse])
def admin_retrievals(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    rows = db.query(RetrievalRequest).order_by(RetrievalRequest.id.desc()).limit(300).all()
    return [retrieval_to_dict(db, r) for r in rows]


@admin_router.post("/{retrieval_id}/action", response_model=RetrievalResponse)
def act_on_retrieval(retrieval_id: int, data: RetrievalAction, request: Request, db: Session = Depends(get_db),
                     admin: User = Depends(require_admin)):
    """Operator decision on a held exit (e.g. payment hold resolved, or security hold)."""
    r = db.get(RetrievalRequest, retrieval_id)
    if not r:
        raise HTTPException(404, "Retrieval request not found")
    if r.gate_status == "OPENED":
        raise HTTPException(400, "Gate already opened for this request")
    session = db.get(ParkingSession, r.session_id)
    now = utc_now()
    if data.action == "REJECT":
        r.auth_status, r.gate_status = "REJECTED", "LOCKED"
        r.notes = data.notes or "Rejected by operator"
        notify(db, r.user_id, "Exit held by operator",
               f"Exit for {session.session_code} was held by the operator: {r.notes}", "Security", "security")
    else:
        if session.status != "ACTIVE":
            raise HTTPException(400, "Session already closed")
        state = billing_state(db, session, now)
        if state["amount_due"] > 0:
            raise HTTPException(402, f"₹{state['amount_due']:.2f} still due. Record the payment first.")
        complete_session(db, session, r.method or "MANUAL", r.gate_node)
        r.auth_status, r.gate_status, r.payment_status, r.amount_due = "AUTHORIZED", "OPENED", "Paid", 0
        r.notes = data.notes or "Released by operator"
    r.processed_by, r.processed_at = admin.id, now
    log_event(db, f"RETRIEVAL_{data.action}D" if data.action == "AUTHORIZE" else "RETRIEVAL_REJECTED",
              action="ADMIN_GATE_DECISION", status="SUCCESS" if data.action == "AUTHORIZE" else "REJECTED",
              user_id=r.user_id, vehicle_id=r.vehicle_id, gate_node=r.gate_node, request=request,
              details=f"{r.request_code} {data.action} by {admin.email}")
    db.commit()
    db.refresh(r)
    return retrieval_to_dict(db, r)
