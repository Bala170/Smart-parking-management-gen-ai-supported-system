"""OTP / SMS delivery. Configure SMS_PROVIDER=twilio with credentials for real SMS."""
import base64
import json
import logging
import urllib.parse
import urllib.request

from app.core.config import settings

logger = logging.getLogger("parkwise.sms")


def mask_phone(phone: str | None) -> str:
    if not phone:
        return "unregistered"
    digits = phone.strip()
    return digits[:3] + "*" * max(len(digits) - 6, 0) + digits[-3:] if len(digits) > 6 else "***"


def send_sms(phone: str, message: str) -> bool:
    provider = settings.SMS_PROVIDER.lower()
    if provider == "twilio" and settings.TWILIO_ACCOUNT_SID:
        url = f"https://api.twilio.com/2010-04-01/Accounts/{settings.TWILIO_ACCOUNT_SID}/Messages.json"
        data = urllib.parse.urlencode({"To": phone, "From": settings.TWILIO_FROM_NUMBER, "Body": message}).encode()
        auth = base64.b64encode(f"{settings.TWILIO_ACCOUNT_SID}:{settings.TWILIO_AUTH_TOKEN}".encode()).decode()
        req = urllib.request.Request(url, data=data, headers={"Authorization": f"Basic {auth}"})
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                json.loads(resp.read() or b"{}")
            return True
        except Exception as exc:  # network / provider failure must not crash the request
            logger.error("SMS delivery to %s failed: %s", mask_phone(phone), exc)
            return False
    logger.warning("[SMS:console] to %s: %s", phone, message)
    return True
