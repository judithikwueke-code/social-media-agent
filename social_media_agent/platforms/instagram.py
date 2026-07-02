import requests
from datetime import datetime, timezone
from platforms.base import BasePlatform, PostContent, PostResult, PlatformAPIError
from utils.logger import setup_logger

logger = setup_logger("platform.instagram")
GRAPH_BASE = "https://graph.facebook.com/v19.0"


class InstagramPlatform(BasePlatform):
    platform_name = "instagram"

    def is_configured(self) -> bool:
        return bool(self.config.INSTAGRAM_ACCESS_TOKEN and self.config.INSTAGRAM_ACCOUNT_ID)

    def post(self, content: PostContent) -> PostResult:
        if self.dry_run:
            logger.info(f"[DRY-RUN] Instagram post: {content.caption[:60]}...")
            return self._dry_run_result(content)
        if not self.is_configured():
            return PostResult(success=False, platform=self.platform_name,
                              error_message="Instagram not configured")
        try:
            if content.carousel_slides and len(content.carousel_slides) > 1:
                post_id = self._post_carousel(content)
            else:
                post_id = self._post_single(content)
            return PostResult(success=True, platform=self.platform_name,
                              platform_post_id=post_id, posted_at=datetime.now(timezone.utc))
        except PlatformAPIError as e:
            return PostResult(success=False, platform=self.platform_name, error_message=str(e))

    def _post_single(self, content: PostContent) -> str:
        account_id = self.config.INSTAGRAM_ACCOUNT_ID
        token = self.config.INSTAGRAM_ACCESS_TOKEN
        image_url = content.image_url or "https://placehold.co/1080x1080?text=Findall.ng"
        payload = {"caption": content.full_text(), "image_url": image_url, "access_token": token}
        resp = requests.post(f"{GRAPH_BASE}/{account_id}/media", json=payload, timeout=15)
        if not resp.ok:
            self._handle_api_error(resp, "create media container")
        container_id = resp.json()["id"]
        pub = requests.post(f"{GRAPH_BASE}/{account_id}/media_publish",
                            json={"creation_id": container_id, "access_token": token}, timeout=15)
        if not pub.ok:
            self._handle_api_error(pub, "publish media")
        return pub.json()["id"]

    def _post_carousel(self, content: PostContent) -> str:
        account_id = self.config.INSTAGRAM_ACCOUNT_ID
        token = self.config.INSTAGRAM_ACCESS_TOKEN
        image_url = content.image_url or "https://placehold.co/1080x1080?text=Findall.ng"
        child_ids = []
        for _ in range(min(len(content.carousel_slides), 10)):
            resp = requests.post(f"{GRAPH_BASE}/{account_id}/media",
                                 json={"image_url": image_url, "is_carousel_item": True,
                                       "access_token": token}, timeout=15)
            if not resp.ok:
                self._handle_api_error(resp, "create carousel child")
            child_ids.append(resp.json()["id"])
        resp = requests.post(f"{GRAPH_BASE}/{account_id}/media",
                             json={"media_type": "CAROUSEL", "children": ",".join(child_ids),
                                   "caption": content.full_text(), "access_token": token}, timeout=15)
        if not resp.ok:
            self._handle_api_error(resp, "create carousel container")
        pub = requests.post(f"{GRAPH_BASE}/{account_id}/media_publish",
                            json={"creation_id": resp.json()["id"], "access_token": token}, timeout=15)
        if not pub.ok:
            self._handle_api_error(pub, "publish carousel")
        return pub.json()["id"]

    def fetch_comments(self, post_id: str, since: datetime) -> list:
        if not self.is_configured():
            return []
        token = self.config.INSTAGRAM_ACCESS_TOKEN
        resp = requests.get(f"{GRAPH_BASE}/{post_id}/comments",
                            params={"fields": "id,text,timestamp,username", "access_token": token},
                            timeout=10)
        if not resp.ok:
            return []
        since_ts = since.timestamp()
        return [c for c in resp.json().get("data", [])
                if _parse_ts(c.get("timestamp", "")) >= since_ts]

    def reply_to_comment(self, comment_id: str, text: str) -> bool:
        if not self.is_configured():
            return False
        resp = requests.post(f"{GRAPH_BASE}/{comment_id}/replies",
                             json={"message": text,
                                   "access_token": self.config.INSTAGRAM_ACCESS_TOKEN}, timeout=10)
        return resp.ok

    def search_mentions(self, query: str, since: datetime) -> list:
        return []  # Instagram Graph API does not support keyword mention search


def _parse_ts(ts_str: str) -> float:
    try:
        return datetime.fromisoformat(ts_str.replace("Z", "+00:00")).timestamp()
    except Exception:
        return 0.0
