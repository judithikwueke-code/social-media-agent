from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from typing import Optional


@dataclass
class CarouselSlide:
    slide_number: int
    headline: str
    body: str
    design_note: str = ""


@dataclass
class PostContent:
    caption: str
    hashtags: list = field(default_factory=list)
    image_url: Optional[str] = None
    image_prompt: Optional[str] = None
    cta: str = ""
    post_type: str = "listing"          # listing | engagement | educational | deal_of_week | brand_storytelling
    carousel_slides: Optional[list] = None
    reels_script: Optional[dict] = None
    listing_id: Optional[str] = None
    listing_url: Optional[str] = None

    def full_text(self) -> str:
        parts = [self.caption]
        if self.hashtags:
            parts.append(" ".join(self.hashtags))
        return "\n\n".join(parts)


@dataclass
class PostResult:
    success: bool
    platform: str
    platform_post_id: Optional[str] = None
    error_message: Optional[str] = None
    posted_at: Optional[datetime] = None
    dry_run: bool = False


class PlatformAPIError(Exception):
    pass


class BasePlatform(ABC):
    platform_name: str = "base"

    def __init__(self, config, dry_run: bool = False):
        self.config = config
        self.dry_run = dry_run

    @abstractmethod
    def post(self, content: PostContent) -> PostResult:
        pass

    @abstractmethod
    def fetch_comments(self, post_id: str, since: datetime) -> list:
        pass

    @abstractmethod
    def reply_to_comment(self, comment_id: str, text: str) -> bool:
        pass

    @abstractmethod
    def search_mentions(self, query: str, since: datetime) -> list:
        pass

    def is_configured(self) -> bool:
        return True

    def _dry_run_result(self, content: PostContent) -> PostResult:
        from datetime import timezone
        return PostResult(
            success=True,
            platform=self.platform_name,
            platform_post_id=f"dry_run_{self.platform_name}_{int(datetime.now(timezone.utc).timestamp())}",
            posted_at=datetime.now(timezone.utc),
            dry_run=True,
        )

    def _handle_api_error(self, response, context: str):
        try:
            detail = response.json()
        except Exception:
            detail = response.text[:200]
        raise PlatformAPIError(
            f"[{self.platform_name}] {context} failed — "
            f"HTTP {response.status_code}: {detail}"
        )
