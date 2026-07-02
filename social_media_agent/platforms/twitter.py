import tweepy
from datetime import datetime, timezone
from platforms.base import BasePlatform, PostContent, PostResult
from utils.logger import setup_logger

logger = setup_logger("platform.twitter")
MAX_TWEET_CHARS = 240


class TwitterPlatform(BasePlatform):
    platform_name = "twitter"

    def __init__(self, config, dry_run: bool = False):
        super().__init__(config, dry_run)
        self._client = None
        if self.is_configured():
            self._client = tweepy.Client(
                bearer_token=config.TWITTER_BEARER_TOKEN,
                consumer_key=config.TWITTER_API_KEY,
                consumer_secret=config.TWITTER_API_SECRET,
                access_token=config.TWITTER_ACCESS_TOKEN,
                access_token_secret=config.TWITTER_ACCESS_SECRET,
            )

    def is_configured(self) -> bool:
        return bool(self.config.TWITTER_API_KEY and self.config.TWITTER_ACCESS_TOKEN)

    def post(self, content: PostContent) -> PostResult:
        if self.dry_run:
            logger.info(f"[DRY-RUN] Twitter post: {content.caption[:60]}...")
            return self._dry_run_result(content)
        if not self.is_configured() or not self._client:
            return PostResult(success=False, platform=self.platform_name,
                              error_message="Twitter not configured")
        try:
            text = self._build_tweet(content)
            resp = self._client.create_tweet(text=text)
            tweet_id = str(resp.data["id"])
            return PostResult(success=True, platform=self.platform_name,
                              platform_post_id=tweet_id, posted_at=datetime.now(timezone.utc))
        except tweepy.TweepyException as e:
            return PostResult(success=False, platform=self.platform_name, error_message=str(e))

    def _build_tweet(self, content: PostContent) -> str:
        hashtag_str = " ".join(content.hashtags) if content.hashtags else ""
        full = f"{content.caption}\n\n{hashtag_str}".strip()
        if len(full) <= MAX_TWEET_CHARS:
            return full
        # Trim caption to fit
        available = MAX_TWEET_CHARS - len(hashtag_str) - 2
        return f"{content.caption[:available].rstrip()}\n\n{hashtag_str}".strip()

    def fetch_comments(self, post_id: str, since: datetime) -> list:
        if not self._client:
            return []
        try:
            since_id = None
            resp = self._client.search_recent_tweets(
                query=f"conversation_id:{post_id}",
                tweet_fields=["created_at", "author_id", "text"],
                max_results=10,
            )
            if not resp.data:
                return []
            since_ts = since.timestamp()
            return [
                {"id": str(t.id), "text": t.text, "author_id": str(t.author_id),
                 "timestamp": t.created_at.isoformat() if t.created_at else ""}
                for t in resp.data
                if t.created_at and t.created_at.timestamp() >= since_ts
            ]
        except Exception as e:
            logger.warning(f"Twitter fetch_comments error: {e}")
            return []

    def reply_to_comment(self, comment_id: str, text: str) -> bool:
        if not self._client:
            return False
        try:
            self._client.create_tweet(text=text[:MAX_TWEET_CHARS],
                                      in_reply_to_tweet_id=comment_id)
            return True
        except Exception as e:
            logger.warning(f"Twitter reply error: {e}")
            return False

    def search_mentions(self, query: str, since: datetime) -> list:
        if not self._client:
            return []
        try:
            resp = self._client.search_recent_tweets(
                query=f"{query} -is:retweet",
                tweet_fields=["created_at", "author_id", "text"],
                max_results=20,
            )
            if not resp.data:
                return []
            since_ts = since.timestamp()
            return [
                {"id": str(t.id), "text": t.text, "author_id": str(t.author_id),
                 "timestamp": t.created_at.isoformat() if t.created_at else ""}
                for t in resp.data
                if t.created_at and t.created_at.timestamp() >= since_ts
            ]
        except Exception as e:
            logger.warning(f"Twitter search_mentions error: {e}")
            return []
