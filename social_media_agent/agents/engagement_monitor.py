import json
import os
from datetime import datetime, timedelta
import pytz

from utils.logger import setup_logger

WAT = pytz.timezone("Africa/Lagos")
DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data")
REPORTS_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "reports")
DASHBOARD_FILE = os.path.join(DATA_DIR, "performance_dashboard.json")
CALENDAR_FILE = os.path.join(DATA_DIR, "content_calendar.json")

logger = setup_logger("engagement_monitor")

BRAND_KEYWORDS = ["findall", "findall.ng", "findallng", "#findallng"]
REPLY_COOLDOWN_HOURS = 2


class EngagementMonitor:
    def __init__(self, config, platforms: dict, generator):
        self.config = config
        self.platforms = platforms
        self.generator = generator
        self._replied_ids = set()

    def check_and_reply_comments(self):
        since = datetime.now(WAT) - timedelta(hours=REPLY_COOLDOWN_HOURS)
        calendar = self._load_calendar()
        recent_posts = [
            e for e in calendar.get("entries", [])
            if self._is_recent(e.get("date", ""), hours=48)
        ]

        for entry in recent_posts:
            for platform_name, platform_data in entry.get("platforms", {}).items():
                post_id = platform_data.get("platform_post_id")
                if not post_id or post_id.startswith("dry_run"):
                    continue
                platform = self.platforms.get(platform_name)
                if not platform:
                    continue
                try:
                    comments = platform.fetch_comments(post_id, since)
                    for comment in comments:
                        comment_id = comment.get("id")
                        if comment_id in self._replied_ids:
                            continue
                        comment_text = comment.get("text") or comment.get("message", "")
                        if not comment_text:
                            continue
                        reply = self.generator.generate_reply(
                            platform=platform_name,
                            post_context=platform_data.get("caption", "")[:200],
                            comment_text=comment_text,
                        )
                        success = platform.reply_to_comment(comment_id, reply)
                        if success:
                            self._replied_ids.add(comment_id)
                            logger.info(f"Replied to comment {comment_id} on {platform_name}")
                        else:
                            logger.warning(f"Failed to reply to {comment_id} on {platform_name}")
                except Exception as e:
                    logger.warning(f"Comment check error [{platform_name}]: {e}")

    def monitor_brand_mentions(self):
        since = datetime.now(WAT) - timedelta(minutes=35)
        for platform_name, platform in self.platforms.items():
            for keyword in ["findall.ng", "Findallng", "#Findallng"]:
                try:
                    mentions = platform.search_mentions(keyword, since)
                    for mention in mentions:
                        mention_id = mention.get("id", "")
                        if mention_id in self._replied_ids:
                            continue
                        logger.info(f"Brand mention on {platform_name}: {mention.get('text', '')[:80]}")
                        # Log to dashboard — do not auto-reply to mentions (avoid spam)
                        self._log_mention(platform_name, mention)
                except Exception as e:
                    logger.debug(f"Mention search error [{platform_name}/{keyword}]: {e}")

    def _log_mention(self, platform: str, mention: dict):
        dashboard = self._load_dashboard()
        if "mentions" not in dashboard:
            dashboard["mentions"] = []
        dashboard["mentions"].append({
            "platform": platform,
            "mention_id": mention.get("id", ""),
            "text": mention.get("text", "")[:200],
            "timestamp": mention.get("timestamp", datetime.now(WAT).isoformat()),
            "logged_at": datetime.now(WAT).isoformat(),
        })
        self._save_dashboard(dashboard)

    def _is_recent(self, date_str: str, hours: int = 48) -> bool:
        try:
            post_date = datetime.strptime(date_str, "%Y-%m-%d")
            post_date = WAT.localize(post_date)
            return datetime.now(WAT) - post_date <= timedelta(hours=hours)
        except Exception:
            return False

    def _load_calendar(self) -> dict:
        if os.path.exists(CALENDAR_FILE):
            with open(CALENDAR_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        return {"entries": []}

    def _load_dashboard(self) -> dict:
        if os.path.exists(DASHBOARD_FILE):
            with open(DASHBOARD_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        return {"version": "1.0", "weekly_summaries": [], "post_metrics": []}

    def _save_dashboard(self, data: dict):
        with open(DASHBOARD_FILE, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)


def generate_sunday_report():
    os.makedirs(REPORTS_DIR, exist_ok=True)
    today = datetime.now(WAT)
    report_date = today.strftime("%Y-%m-%d")
    report_path = os.path.join(REPORTS_DIR, f"report_{report_date}.md")

    calendar = {}
    dashboard = {}
    if os.path.exists(CALENDAR_FILE):
        with open(CALENDAR_FILE, "r", encoding="utf-8") as f:
            calendar = json.load(f)
    if os.path.exists(DASHBOARD_FILE):
        with open(DASHBOARD_FILE, "r", encoding="utf-8") as f:
            dashboard = json.load(f)

    iso_week = today.isocalendar()[1]
    week_entries = [e for e in calendar.get("entries", [])
                    if e.get("week_number") == iso_week]

    total_posts = len(week_entries)
    by_type = {}
    by_platform = {}
    failures = 0
    for entry in week_entries:
        ct = entry.get("content_type", "listing")
        by_type[ct] = by_type.get(ct, 0) + 1
        for pname, pdata in entry.get("platforms", {}).items():
            by_platform[pname] = by_platform.get(pname, 0) + 1
            if pdata.get("status") == "failed":
                failures += 1

    report = f"""# Findall.ng Social Media — Weekly Performance Report
**Week {iso_week} | {report_date}**
*Generated automatically by Agent 3*

---

## Summary

| Metric | Value |
|--------|-------|
| Total posts this week | {total_posts} |
| Successful posts | {total_posts - failures} |
| Failed posts | {failures} |
| Platforms active | {len(by_platform)} |

---

## Content Mix

| Type | Count | Target |
|------|-------|--------|
| Listing showcases | {by_type.get('listing', 0)} | 40% |
| Engagement posts | {by_type.get('engagement', 0)} | 25% |
| Educational posts | {by_type.get('educational', 0)} | 20% |
| Brand storytelling | {by_type.get('brand_storytelling', 0)} | 15% |

---

## Platform Breakdown

{chr(10).join(f'- **{p.capitalize()}**: {c} posts' for p, c in by_platform.items()) or '- No posts recorded'}

---

## What Worked This Week

*(Review engagement data from platform dashboards to populate this section)*

- Content types that received the most engagement
- Hashtags with highest reach
- Best-performing listing post

---

## What Did Not Work

- Posts with zero engagement or high failure rates
- Timing issues or platform-specific problems

---

## Recommendations for Next Week

1. Continue with current posting frequency if engagement is trending up
2. Review underperforming platforms and adjust tone/timing
3. Experiment with one new content format (e.g., Reels for educational content)

---

## Bold Experiment to Try Next Week

Run a "Name Your Price" engagement post — ask followers what they'd pay for the top listing of the week. Generates debate + drives traffic to the listing.

---

*Report auto-generated by Findall.ng Social Media Agent 3 | findall.ng*
"""

    with open(report_path, "w", encoding="utf-8") as f:
        f.write(report)

    logger.info(f"Sunday report saved: {report_path}")
    return report_path
