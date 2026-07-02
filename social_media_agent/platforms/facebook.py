import requests
from datetime import datetime, timezone
from platforms.base import BasePlatform, PostContent, PostResult, PlatformAPIError
from utils.logger import setup_logger

logger = setup_logger("platform.facebook")
GRAPH_BASE = "https://graph.facebook.com/v19.0"


class FacebookPlatform(BasePlatform):
    platform_name = "facebook"

    def is_configured(self) -> bool:
        return bool(self.config.FACEBOOK_ACCESS_TOKEN and self.config.FACEBOOK_PAGE_ID)

    def post(self, content: PostContent) -> PostResult:
        if self.dry_run:
            logger.info(f"[DRY-RUN] Facebook post: {content.caption[:60]}...")
            return self._dry_run_result(content)
        if not self.is_configured():
            return PostResult(success=False, platform=self.platform_name,
                              error_message="Facebook not configured")
        try:
            page_id = self.config.FACEBOOK_PAGE_ID
            token = self.config.FACEBOOK_ACCESS_TOKEN
            payload = {"message": content.full_text(), "access_token": token}
            if content.image_url:
                # Post with photo
                resp = requests.post(f"{GRAPH_BASE}/{page_id}/photos",
                                     json={**payload, "url": content.image_url}, timeout=15)
            else:
                resp = requests.post(f"{GRAPH_BASE}/{page_id}/feed", json=payload, timeout=15)
            if not resp.ok:
                self._handle_api_error(resp, "post to page feed")
            post_id = resp.json().get("id") or resp.json().get("post_id")
            return PostResult(success=True, platform=self.platform_name,
                              platform_post_id=str(post_id), posted_at=datetime.now(timezone.utc))
        except PlatformAPIError as e:
            return PostResult(success=False, platform=self.platform_name, error_message=str(e))

    def fetch_comments(self, post_id: str, since: datetime) -> list:
        if not self.is_configured():
            return []
        token = self.config.FACEBOOK_ACCESS_TOKEN
        resp = requests.get(f"{GRAPH_BASE}/{post_id}/comments",
                            params={"fields": "id,message,created_time,from",
                                    "access_token": token}, timeout=10)
        if not resp.ok:
            return []
        since_ts = since.timestamp()
        return [c for c in resp.json().get("data", [])
                if _parse_ts(c.get("created_time", "")) >= since_ts]

    def reply_to_comment(self, comment_id: str, text: str) -> bool:
        if not self.is_configured():
            return False
        resp = requests.post(f"{GRAPH_BASE}/{comment_id}/comments",
                             json={"message": text,
                                   "access_token": self.config.FACEBOOK_ACCESS_TOKEN}, timeout=10)
        return resp.ok

    def search_mentions(self, query: str, since: datetime) -> list:
        return []  # Page mention search requires special permissions


def _parse_ts(ts_str: str) -> float:
    try:
        return datetime.fromisoformat(ts_str.replace("Z", "+00:00")).timestamp()
    except Exception:
        return 0.0
