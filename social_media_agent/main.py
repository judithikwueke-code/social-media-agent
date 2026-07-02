"""
Findall.ng Social Media Manager Agent — Agent 3 of 10
Usage:
  python main.py --dry-run              # Full daily cycle, prints JSON, nothing posts
  python main.py --dry-run --date 2026-03-28   # Simulate a specific date
  python main.py --dry-run --platform twitter  # Dry-run single platform
  python main.py                        # Live mode — starts scheduler
"""
import argparse
import json
import sys
import os
from datetime import datetime, date, timedelta

import pytz

# Add project root to path
sys.path.insert(0, os.path.dirname(__file__))

from config import Config
from agents.content_generator import ContentGenerator
from agents.listing_fetcher import ListingFetcher
from utils.calendar_manager import CalendarManager
from utils.logger import setup_logger

WAT = pytz.timezone("Africa/Lagos")


def parse_args():
    parser = argparse.ArgumentParser(description="Findall.ng Social Media Agent")
    parser.add_argument("--dry-run", action="store_true",
                        help="Generate content and print as JSON — nothing posts live")
    parser.add_argument("--date", type=str, default=None,
                        help="Simulate a specific date (YYYY-MM-DD)")
    parser.add_argument("--platform", type=str, default=None,
                        choices=["instagram", "facebook", "twitter", "whatsapp", "threads"],
                        help="Restrict output to one platform")
    return parser.parse_args()


def build_listing_post_entry(listing: dict, platform_content: dict,
                              scheduled_time: str, platform_filter: str = None) -> dict:
    platforms_out = {}
    for platform, data in platform_content.items():
        if platform_filter and platform != platform_filter:
            continue
        if not isinstance(data, dict):
            continue
        platforms_out[platform] = {
            "caption": data.get("caption", ""),
            "hashtags": data.get("hashtags", []),
            "cta": data.get("cta", ""),
            "image_prompt": data.get("image_prompt", ""),
            "carousel_slides": data.get("carousel_slides"),
            "reels_script": data.get("reels_script"),
            "status": "dry_run",
        }
    return {
        "listing_id": listing["id"],
        "title": listing["title"],
        "price_ngn": listing["price_ngn"],
        "location": listing["location"],
        "category": listing["category"],
        "listing_url": listing["listing_url"],
        "scheduled_post_time": scheduled_time,
        "platforms": platforms_out,
    }


def run_dry_run(config: Config, sim_date: date = None, platform_filter: str = None):
    logger = setup_logger("main", dry_run=True)
    logger.info("=== DRY-RUN MODE — nothing will be posted ===")

    sim_date = sim_date or date.today()
    sim_dt = WAT.localize(datetime.combine(sim_date, datetime.min.time()))

    calendar = CalendarManager()
    fetcher = ListingFetcher(config)
    generator = ContentGenerator(config, dry_run=True)

    is_friday = sim_dt.weekday() == 4
    is_monday = sim_dt.weekday() == 0
    is_sunday = sim_dt.weekday() == 6

    output = {
        "$schema": "findall-dryrun-v1",
        "generated_at": datetime.now(WAT).isoformat(),
        "simulated_date": sim_date.isoformat(),
        "day_of_week": sim_dt.strftime("%A"),
        "is_friday": is_friday,
        "is_monday": is_monday,
        "is_sunday": is_sunday,
        "weekly_theme": {},
        "morning_listings": {},
        "midday_engagement": {},
        "evening_education": {},
        "fallback_used": False,
        "gemini_calls_made": 0,
        "errors": [],
    }

    # Monday: weekly theme
    if is_monday:
        logger.info("Monday — generating weekly theme...")
        try:
            categories = fetcher.fetch_trending_categories()
            theme = generator.generate_weekly_theme(categories)
            calendar.save_weekly_theme(theme)
            output["weekly_theme"] = theme
        except Exception as e:
            output["errors"].append(f"weekly_theme: {e}")
            logger.error(f"Theme generation error: {e}")
    else:
        output["weekly_theme"] = calendar.get_weekly_theme() or {
            "theme_name": "Nigerian Value Week",
            "focus_categories": ["electronics", "fashion"],
            "tone_direction": "Celebrate smart Nigerian buyers and sellers.",
            "hashtag_theme": ["#FindallWeek", "#NaijaValue"],
        }

    # Friday: Deal of the Week
    if is_friday:
        logger.info("Friday — generating Deal of the Week...")
        try:
            listings = fetcher.fetch_top_listings(limit=1)
            deal_listing = listings[0] if listings else None
            if deal_listing:
                deal_content = generator.generate_deal_of_week(deal_listing)
                platforms_out = {}
                for platform, data in deal_content.items():
                    if platform_filter and platform != platform_filter:
                        continue
                    if isinstance(data, dict):
                        platforms_out[platform] = {**data, "status": "dry_run"}
                output["deal_of_week"] = {
                    "listing": deal_listing,
                    "platforms": platforms_out,
                }
        except Exception as e:
            output["errors"].append(f"deal_of_week: {e}")
            logger.error(f"Deal of the Week error: {e}")

    # Morning: top 5 listings spread across the day
    logger.info("Generating morning listings (top 5)...")
    post_times = ["07:00 WAT", "09:35 WAT", "12:15 WAT", "15:20 WAT", "18:05 WAT"]
    listing_entries = []
    try:
        listings = fetcher.fetch_top_listings(limit=5)
        for i, listing in enumerate(listings):
            logger.info(f"  Generating listing post {i+1}/5: {listing['title'][:40]}")
            content = generator.generate_listing_posts(listing)
            entry = build_listing_post_entry(listing, content, post_times[i], platform_filter)
            listing_entries.append(entry)
    except Exception as e:
        output["errors"].append(f"morning_listings: {e}")
        logger.error(f"Morning listings error: {e}")

    output["morning_listings"] = {
        "job_time": "07:00 WAT",
        "listings_fetched": len(listing_entries),
        "listings": listing_entries,
    }

    # Midday: engagement post
    logger.info("Generating midday engagement post...")
    try:
        engagement = generator.generate_engagement_post()
        platforms_out = {}
        for platform, data in engagement.items():
            if platform == "subtype":
                continue
            if platform_filter and platform != platform_filter:
                continue
            if isinstance(data, dict):
                platforms_out[platform] = {**data, "status": "dry_run"}
        output["midday_engagement"] = {
            "job_time": "12:00 WAT",
            "subtype": engagement.get("subtype", "question"),
            "platforms": platforms_out,
        }
    except Exception as e:
        output["errors"].append(f"midday_engagement: {e}")
        logger.error(f"Engagement post error: {e}")

    # Evening: educational post
    logger.info("Generating evening educational post...")
    try:
        topic = calendar.get_todays_education_topic()
        educational = generator.generate_educational_post(topic)
        platforms_out = {}
        for platform, data in educational.items():
            if platform == "topic":
                continue
            if platform_filter and platform != platform_filter:
                continue
            if isinstance(data, dict):
                platforms_out[platform] = {**data, "status": "dry_run"}
        output["evening_education"] = {
            "job_time": "18:00 WAT",
            "topic": topic,
            "platforms": platforms_out,
        }
    except Exception as e:
        output["errors"].append(f"evening_education: {e}")
        logger.error(f"Education post error: {e}")

    # Sunday: performance report preview
    if is_sunday:
        output["sunday_report"] = {
            "note": "Performance report will be generated and saved to reports/",
            "status": "dry_run_skipped",
        }

    output["gemini_calls_made"] = generator.get_gemini_call_count()
    output["fallback_used"] = generator.get_gemini_call_count() == 0

    sys.stdout.buffer.write(
        json.dumps(output, indent=2, ensure_ascii=False, default=str).encode("utf-8")
    )
    sys.stdout.buffer.write(b"\n")
    logger.info(f"=== DRY-RUN COMPLETE — {generator.get_gemini_call_count()} Gemini calls, "
                f"{len(output['errors'])} errors ===")


def run_live():
    from scheduler import AgentScheduler
    logger = setup_logger("main")
    config = Config()
    config.validate()
    logger.info("Starting Findall.ng Social Media Agent in LIVE mode...")
    scheduler = AgentScheduler(config)
    try:
        scheduler.start()
    except KeyboardInterrupt:
        logger.info("Agent stopped by user.")
        scheduler.shutdown()


if __name__ == "__main__":
    args = parse_args()

    if args.dry_run:
        config = Config()
        sim_date = None
        if args.date:
            sim_date = date.fromisoformat(args.date)
        run_dry_run(config, sim_date=sim_date, platform_filter=args.platform)
    else:
        run_live()
