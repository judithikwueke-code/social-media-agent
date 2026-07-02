import requests
from datetime import datetime, timezone
from platforms.base import BasePlatform, PostContent, PostResult, PlatformAPIError
from utils.logger import setup_logger

logger = setup_logger("platform.whatsapp")
CLOUD_API_BASE = "https://graph.facebook.com/v19.0"


class WhatsAppPlatform(BasePlatform):
    platform_name = "whatsapp"

    def is_configured(self) -> bool:
        return bool(self.config.WHATSAPP_ACCESS_TOKEN and self.config.WHATSAPP_PHONE_NUMBER_ID)

    def post(self, content: PostContent) -> PostResult:
        if self.dry_run:
            logger.info(f"[DRY-RUN] WhatsApp status: {content.caption[:60]}...")
            return self._dry_run_result(content)
        if not self.is_configured():
            return PostResult(success=False, platform=self.platform_name,
                              error_message="WhatsApp not configured")
        try:
            phone_id = self.config.WHATSAPP_PHONE_NUMBER_ID
            token = self.config.WHATSAPP_ACCESS_TOKEN
            # WhatsApp Cloud API — send text message
            # Note: Status updates require WhatsApp Business API with approved templates
            # For broadcast, message is sent to the business number itself as a status
            caption = self._strip_hashtags(content.caption)
            if content.image_url:
                payload = {
                    "messaging_product": "whatsapp",
                    "type": "image",
                    "image": {"link": content.image_url, "caption": caption},
                }
            else:
                payload = {
                    "messaging_product": "whatsapp",
                    "type": "text",
                    "text": {"body": caption},
                }
            resp = requests.post(
                f"{CLOUD_API_BASE}/{phone_id}/messages",
                json=payload,
                headers={"Authorization": f"Bearer {token}"},
                timeout=15,
            )
            if not resp.ok:
                self._handle_api_error(resp, "send WhatsApp message")
            msg_id = resp.json().get("messages", [{}])[0].get("id", "")
            return PostResult(success=True, platform=self.platform_name,
                              platform_post_id=msg_id, posted_at=datetime.now(timezone.utc))
        except PlatformAPIError as e:
            return PostResult(success=False, platform=self.platform_name, error_message=str(e))

    def _strip_hashtags(self, text: str) -> str:
        words = text.split()
        return " ".join(w for w in words if not w.startswith("#")).strip()

    def fetch_comments(self, post_id: str, since: datetime) -> list:
        return []  # WhatsApp has no public comment thread

    def reply_to_comment(self, comment_id: str, text: str) -> bool:
        return False  # Direct reply handled separately via DM flow

    def search_mentions(self, query: str, since: datetime) -> list:
        return []  # Not applicable for WhatsApp
