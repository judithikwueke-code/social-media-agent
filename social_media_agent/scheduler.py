"""
APScheduler-based job runner for Findall.ng Social Media Agent.
All times are Africa/Lagos (WAT = UTC+1).
"""
from datetime import datetime, timedelta
import pytz

from apscheduler.schedulers.blocking import BlockingScheduler
from apscheduler.triggers.cron import CronTrigger
from apscheduler.triggers.date import DateTrigger

from config import Config
from agents.content_generator import ContentGenerator
from agents.listing_fetcher import ListingFetcher
from utils.calendar_manager import CalendarManager
from utils.retry_handler import RetryHandler
from utils.logger import setup_logger
from platforms.instagram import InstagramPlatform
from platforms.facebook import FacebookPlatform
from platforms.twitter import TwitterPlatform
from platforms.whatsapp import WhatsAppPlatform
from platforms.threads import ThreadsPlatform
from platforms.base import PostContent

WAT = pytz.timezone("Africa/Lagos")

# Listing post times spread across the day (WAT)
LISTING_SPREAD = [
    (7, 0),
    (9, 35),
    (12, 15),
    (15, 20),
    (18, 5),
]


class AgentScheduler:
    def __init__(self, config: Config):
        self.config = config
        self.logger = setup_logger("scheduler")
        self.calendar = CalendarManager()
        self.fetcher = ListingFetcher(config)
        self.generator = ContentGenerator(config)
        self.retry_handler = RetryHandler()
        self.platforms = {
            "instagram": InstagramPlatform(config),
            "facebook": FacebookPlatform(config),
            "twitter": TwitterPlatform(config),
            "whatsapp": WhatsAppPlatform(config),
            "threads": ThreadsPlatform(config),
        }
        self._scheduler = BlockingScheduler(timezone=WAT)

    def start(self):
        self._register_jobs()
        self.logger.info("Scheduler started — all jobs registered. Waiting for triggers...")
        self._scheduler.start()

    def shutdown(self):
        if self._scheduler.running:
            self._scheduler.shutdown()

    def _register_jobs(self):
        s = self._scheduler

        # 07:00 WAT daily — fetch listings + schedule 5 spread posts
        s.add_job(self.job_morning_listings, CronTrigger(hour=7, minute=0, timezone=WAT),
                  id="morning_listings", name="Morning Listing Posts",
                  max_instances=1, misfire_grace_time=300)

        # 12:00 WAT daily — engagement post
        s.add_job(self.job_midday_engagement, CronTrigger(hour=12, minute=0, timezone=WAT),
                  id="midday_engagement", name="Midday Engagement Post",
                  max_instances=1, misfire_grace_time=300)

        # 18:00 WAT daily — educational post
        s.add_job(self.job_evening_education, CronTrigger(hour=18, minute=0, timezone=WAT),
                  id="evening_education", name="Evening Educational Post",
                  max_instances=1, misfire_grace_time=300)

        # Friday 09:00 WAT — Deal of the Week
        s.add_job(self.job_friday_deal, CronTrigger(day_of_week="fri", hour=9, minute=0, timezone=WAT),
                  id="friday_deal", name="Friday Deal of the Week",
                  max_instances=1, misfire_grace_time=600)

        # Monday 08:00 WAT — Weekly theme
        s.add_job(self.job_monday_theme, CronTrigger(day_of_week="mon", hour=8, minute=0, timezone=WAT),
                  id="monday_theme", name="Monday Weekly Theme",
                  max_instances=1, misfire_grace_time=600)

        # Sunday 20:00 WAT — Performance report
        s.add_job(self.job_sunday_report, CronTrigger(day_of_week="sun", hour=20, minute=0, timezone=WAT),
                  id="sunday_report", name="Sunday Performance Report",
                  max_instances=1, misfire_grace_time=1800)

        # Every 30 min — Engagement monitor (comment replies + mentions)
        s.add_job(self.job_engagement_monitor, CronTrigger(minute="*/30", timezone=WAT),
                  id="engagement_monitor", name="Engagement Monitor",
                  max_instances=1, misfire_grace_time=60)

        # Every 30 min — Retry queue
        s.add_job(self.job_retry_queue, CronTrigger(minute="*/30", timezone=WAT),
                  id="retry_queue", name="Post Queue Retry",
                  max_instances=1, misfire_grace_time=60)

        # Wednesday 10:00 WAT — Influencer outreach list
        s.add_job(self.job_influencer_weekly,
                  CronTrigger(day_of_week="wed", hour=10, minute=0, timezone=WAT),
                  id="influencer_weekly", name="Weekly Influencer List",
                  max_instances=1, misfire_grace_time=1800)

        # Thursday 10:00 WAT — Competitor tracking
        s.add_job(self.job_competitor_weekly,
                  CronTrigger(day_of_week="thu", hour=10, minute=0, timezone=WAT),
                  id="competitor_weekly", name="Weekly Competitor Tracking",
                  max_instances=1, misfire_grace_time=1800)

        jobs = self._scheduler.get_jobs()
        self.logger.info(f"Registered {len(jobs)} jobs: {[j.id for j in jobs]}")

    # ── Job implementations ────────────────────────────────────────────────────

    def job_morning_listings(self):
        self.logger.info("JOB: morning_listings — fetching top 5 listings")
        try:
            listings = self.fetcher.fetch_top_listings(limit=5)
            now = datetime.now(WAT)
            for i, listing in enumerate(listings):
                h, m = LISTING_SPREAD[i]
                run_time = now.replace(hour=h, minute=m, second=0, microsecond=0)
                if run_time <= now:
                    run_time += timedelta(days=1)
                content_data = self.generator.generate_listing_posts(listing)
                # Schedule each listing post at its spread time
                self._scheduler.add_job(
                    self._post_listing,
                    DateTrigger(run_date=run_time, timezone=WAT),
                    args=[listing, content_data],
                    id=f"listing_{listing['id']}_{i}",
                    name=f"Listing Post: {listing['title'][:30]}",
                    replace_existing=True,
                )
                self.logger.info(f"  Scheduled listing {i+1}: '{listing['title'][:40]}' at {run_time.strftime('%H:%M WAT')}")
        except Exception as e:
            self.logger.error(f"job_morning_listings error: {e}")

    def _post_listing(self, listing: dict, content_data: dict):
        self.logger.info(f"Posting listing: {listing['title'][:40]}")
        date_str = datetime.now(WAT).strftime("%Y-%m-%d")
        time_str = datetime.now(WAT).strftime("%H:%M")
        platform_statuses = {}

        for platform_name, platform_data in content_data.items():
            if not isinstance(platform_data, dict):
                continue
            result = self._post_to_platform(platform_name, platform_data,
                                             post_type="listing", listing=listing)
            platform_statuses[platform_name] = {
                "status": "posted" if result.success else "failed",
                "platform_post_id": result.platform_post_id,
                "error": result.error_message,
                "caption": platform_data.get("caption", ""),
                "hashtags": platform_data.get("hashtags", []),
                "cta": platform_data.get("cta", ""),
                "image_prompt": platform_data.get("image_prompt", ""),
            }
            if not result.success and result.error_message:
                self.retry_handler.add_to_queue(
                    entry_id=f"{listing['id']}_{platform_name}",
                    platform=platform_name,
                    content=platform_data,
                    failure_reason=result.error_message,
                )

        self.calendar.record_post("listing", date_str, time_str,
                                  listing_id=listing["id"], platforms=platform_statuses)

    def job_midday_engagement(self):
        self.logger.info("JOB: midday_engagement")
        try:
            content_data = self.generator.generate_engagement_post()
            date_str = datetime.now(WAT).strftime("%Y-%m-%d")
            platform_statuses = {}
            for platform_name, platform_data in content_data.items():
                if platform_name == "subtype" or not isinstance(platform_data, dict):
                    continue
                result = self._post_to_platform(platform_name, platform_data, post_type="engagement")
                platform_statuses[platform_name] = {
                    "status": "posted" if result.success else "failed",
                    "platform_post_id": result.platform_post_id,
                    "caption": platform_data.get("caption", ""),
                }
            self.calendar.record_post("engagement", date_str, "12:00", platforms=platform_statuses)
        except Exception as e:
            self.logger.error(f"job_midday_engagement error: {e}")

    def job_evening_education(self):
        self.logger.info("JOB: evening_education")
        try:
            topic = self.calendar.get_todays_education_topic()
            content_data = self.generator.generate_educational_post(topic)
            date_str = datetime.now(WAT).strftime("%Y-%m-%d")
            platform_statuses = {}
            for platform_name, platform_data in content_data.items():
                if platform_name == "topic" or not isinstance(platform_data, dict):
                    continue
                result = self._post_to_platform(platform_name, platform_data, post_type="educational")
                platform_statuses[platform_name] = {
                    "status": "posted" if result.success else "failed",
                    "platform_post_id": result.platform_post_id,
                    "caption": platform_data.get("caption", ""),
                }
            self.calendar.record_post("educational", date_str, "18:00", platforms=platform_statuses)
        except Exception as e:
            self.logger.error(f"job_evening_education error: {e}")

    def job_friday_deal(self):
        self.logger.info("JOB: friday_deal — generating Deal of the Week")
        try:
            listings = self.fetcher.fetch_top_listings(limit=1)
            if not listings:
                self.logger.warning("No listings available for Deal of the Week")
                return
            deal = listings[0]
            content_data = self.generator.generate_deal_of_week(deal)
            date_str = datetime.now(WAT).strftime("%Y-%m-%d")
            platform_statuses = {}
            for platform_name, platform_data in content_data.items():
                if not isinstance(platform_data, dict):
                    continue
                result = self._post_to_platform(platform_name, platform_data, post_type="deal_of_week")
                platform_statuses[platform_name] = {
                    "status": "posted" if result.success else "failed",
                    "platform_post_id": result.platform_post_id,
                }
            self.calendar.record_post("deal_of_week", date_str, "09:00",
                                      listing_id=deal["id"], platforms=platform_statuses)
        except Exception as e:
            self.logger.error(f"job_friday_deal error: {e}")

    def job_monday_theme(self):
        self.logger.info("JOB: monday_theme — generating weekly content theme")
        try:
            categories = self.fetcher.fetch_trending_categories()
            theme = self.generator.generate_weekly_theme(categories)
            self.calendar.save_weekly_theme(theme)
            self.logger.info(f"Weekly theme set: {theme.get('theme_name', '?')}")
        except Exception as e:
            self.logger.error(f"job_monday_theme error: {e}")

    def job_sunday_report(self):
        self.logger.info("JOB: sunday_report — generating performance report")
        try:
            from agents.engagement_monitor import generate_sunday_report
            generate_sunday_report()
        except Exception as e:
            self.logger.error(f"job_sunday_report error: {e}")

    def job_engagement_monitor(self):
        self.logger.debug("JOB: engagement_monitor — checking comments and mentions")
        try:
            from agents.engagement_monitor import EngagementMonitor
            monitor = EngagementMonitor(self.config, self.platforms, self.generator)
            monitor.check_and_reply_comments()
            monitor.monitor_brand_mentions()
        except Exception as e:
            self.logger.error(f"job_engagement_monitor error: {e}")

    def job_retry_queue(self):
        pending = self.retry_handler.pending_count()
        if pending == 0:
            return
        self.logger.info(f"JOB: retry_queue — {pending} items pending")
        due = self.retry_handler.get_due_items()
        for item in due:
            platform_name = item["platform"]
            platform = self.platforms.get(platform_name)
            if not platform:
                continue
            content = item["content"]
            post_content = PostContent(
                caption=content.get("caption", ""),
                hashtags=content.get("hashtags", []),
                cta=content.get("cta", ""),
                post_type=content.get("post_type", "listing"),
            )
            result = platform.post(post_content)
            if result.success:
                self.logger.info(f"Retry succeeded: {item['queue_id']}")
                self.retry_handler.mark_success(item["queue_id"])
            else:
                self.logger.warning(f"Retry failed: {item['queue_id']} — {result.error_message}")
                self.retry_handler.mark_failed(item["queue_id"], result.error_message or "unknown")

    def job_influencer_weekly(self):
        self.logger.info("JOB: influencer_weekly")
        try:
            from agents.influencer_outreach import InfluencerOutreach
            outreach = InfluencerOutreach(self.config)
            outreach.generate_weekly_list()
        except Exception as e:
            self.logger.error(f"job_influencer_weekly error: {e}")

    def job_competitor_weekly(self):
        self.logger.info("JOB: competitor_weekly")
        try:
            from agents.competitor_tracker import CompetitorTracker
            tracker = CompetitorTracker(self.config)
            tracker.run_weekly_tracking()
        except Exception as e:
            self.logger.error(f"job_competitor_weekly error: {e}")

    def _post_to_platform(self, platform_name: str, data: dict,
                           post_type: str = "listing", listing: dict = None) -> object:
        platform = self.platforms.get(platform_name)
        if not platform:
            from platforms.base import PostResult
            return PostResult(success=False, platform=platform_name,
                              error_message="Platform not registered")
        content = PostContent(
            caption=data.get("caption", ""),
            hashtags=data.get("hashtags", []),
            cta=data.get("cta", ""),
            image_prompt=data.get("image_prompt"),
            post_type=post_type,
            carousel_slides=data.get("carousel_slides"),
            reels_script=data.get("reels_script"),
            listing_id=listing["id"] if listing else None,
            listing_url=listing["listing_url"] if listing else None,
        )
        return platform.post(content)
