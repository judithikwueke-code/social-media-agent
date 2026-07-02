import requests
import time
from datetime import datetime, timezone
from platforms.base import BasePlatform, PostContent, PostResult, PlatformAPIError
from utils.logger import setup_logger

logger = setup_logger("platform.threads")
GRAPH_BASE = "https://graph.threads.net/v1.0"


class ThreadsPlatform(BasePlatform):
    platform_name = "threads"

    def is_configured(self) -> bool:
        return bool(self.config.THREADS_ACCESS_TOKEN and self.config.THREADS_USER_ID)

    def post(self, content: PostContent) -> PostResult:
        if self.dry_run:
            logger.info(f"[DRY-RUN] Threads post: {content.caption[:60]}...")
            return self._dry_run_result(content)
        if not self.is_configured():
            return PostResult(success=False, platform=self.platform_name,
                              error_message="Threads not configured")
        try:
            user_id = self.config.THREADS_USER_ID
            token = self.config.THREADS_ACCESS_TOKEN
            caption = content.full_text()
            # Step 1: Create media container
            payload = {"text": caption, "access_token": token}
            if content.image_url:
                payload["media_type"] = "IMAGE"
                payload["image_url"] = content.image_url
            else:
                payload["media_type"] = "TEXT"
            resp = requests.post(f"{GRAPH_BASE}/{user_id}/threads", json=payload, timeout=15)
            if not resp.ok:
                self._handle_api_error(resp, "create threads container")
            container_id = resp.json()["id"]
            # Step 2: Brief wait for processing
            time.sleep(3)
            # Step 3: Publish
            pub = requests.post(f"{GRAPH_BASE}/{user_id}/threads_publish",
                                json={"creation_id": container_id, "access_token": token},
                                timeout=15)
            if not pub.ok:
                self._handle_api_error(pub, "publish threads post")
            return PostResult(success=True, platform=self.platform_name,
                              platform_post_id=pub.json()["id"],
                              posted_at=datetime.now(timezone.utc))
        except PlatformAPIError as e:
            return PostResult(success=False, platform=self.platform_name, error_message=str(e))

    def fetch_comments(self, post_id: str, since: datetime) -> list:
        if not self.is_configured():
            return []
        token = self.config.THREADS_ACCESS_TOKEN
        resp = requests.get(f"{GRAPH_BASE}/{post_id}/replies",
                            params={"fields": "id,text,timestamp,username",
                                    "access_token": token}, timeout=10)
        if not resp.ok:
            return []
        since_ts = since.timestamp()
        return [c for c in resp.json().get("data", [])
                if _parse_ts(c.get("timestamp", "")) >= since_ts]

    def reply_to_comment(self, comment_id: str, text: str) -> bool:
        if not self.is_configured():
            return False
        user_id = self.config.THREADS_USER_ID
        token = self.config.THREADS_ACCESS_TOKEN
        # Create reply container then publish
        resp = requests.post(f"{GRAPH_BASE}/{user_id}/threads",
                             json={"media_type": "TEXT", "text": text,
                                   "reply_to_id": comment_id, "access_token": token}, timeout=10)
        if not resp.ok:
            return False
        time.sleep(2)
        pub = requests.post(f"{GRAPH_BASE}/{user_id}/threads_publish",
                            json={"creation_id": resp.json()["id"], "access_token": token},
                            timeout=10)
        return pub.ok

    def search_mentions(self, query: str, since: datetime) -> list:
        return []  # Threads API does not currently support mention search


def _parse_ts(ts_str: str) -> float:
    try:
        return datetime.fromisoformat(ts_str.replace("Z", "+00:00")).timestamp()
    except Exception:
        return 0.0
