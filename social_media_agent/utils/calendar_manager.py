import json
import os
import uuid
from datetime import datetime, date
import pytz

DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data")
CALENDAR_FILE = os.path.join(DATA_DIR, "content_calendar.json")
THEME_FILE = os.path.join(DATA_DIR, "weekly_theme.json")

WAT = pytz.timezone("Africa/Lagos")

WEEKLY_TOPICS = [
    "how_to_list",
    "negotiate_safely",
    "spot_fakes",
    "get_seen",
    "seller_stories",
    "buyer_tips",
]

CONTENT_MIX_TARGETS = {
    "listing": 0.40,
    "engagement": 0.25,
    "educational": 0.20,
    "brand_storytelling": 0.15,
}


class CalendarManager:
    def __init__(self):
        self._calendar = self._load_calendar()
        self._theme_data = self._load_theme()

    def get_todays_education_topic(self) -> str:
        iso_week = date.today().isocalendar()[1]
        return WEEKLY_TOPICS[iso_week % len(WEEKLY_TOPICS)]

    def get_weekly_theme(self) -> dict:
        return self._theme_data.get("current") or {}

    def save_weekly_theme(self, theme: dict):
        self._theme_data["current"] = theme
        with open(THEME_FILE, "w", encoding="utf-8") as f:
            json.dump(self._theme_data, f, indent=2, ensure_ascii=False)

    def record_post(self, post_type: str, date_str: str, scheduled_time: str,
                    listing_id: str = None, platforms: dict = None) -> str:
        entry_id = str(uuid.uuid4())
        entry = {
            "entry_id": entry_id,
            "date": date_str,
            "scheduled_time": scheduled_time,
            "timezone": "Africa/Lagos",
            "post_type": post_type,
            "content_type": post_type,
            "week_number": datetime.strptime(date_str, "%Y-%m-%d").isocalendar()[1],
            "listing_id": listing_id,
            "platforms": platforms or {},
        }
        self._calendar["entries"].append(entry)
        self._save_calendar()
        return entry_id

    def update_post_status(self, entry_id: str, platform: str, status: str,
                           platform_post_id: str = None, error: str = None):
        for entry in self._calendar["entries"]:
            if entry["entry_id"] == entry_id:
                if platform not in entry["platforms"]:
                    entry["platforms"][platform] = {}
                entry["platforms"][platform]["status"] = status
                if platform_post_id:
                    entry["platforms"][platform]["platform_post_id"] = platform_post_id
                if error:
                    entry["platforms"][platform]["error"] = error
                entry["platforms"][platform]["updated_at"] = datetime.now(WAT).isoformat()
                self._save_calendar()
                return

    def get_week_mix_status(self, iso_week: int = None) -> dict:
        if iso_week is None:
            iso_week = date.today().isocalendar()[1]
        week_entries = [
            e for e in self._calendar["entries"]
            if e.get("week_number") == iso_week
        ]
        counts = {k: 0 for k in CONTENT_MIX_TARGETS}
        for e in week_entries:
            ct = e.get("content_type", "listing")
            if ct in counts:
                counts[ct] += 1
        total = sum(counts.values()) or 1
        actuals = {k: v / total for k, v in counts.items()}
        gaps = {k: CONTENT_MIX_TARGETS[k] - actuals.get(k, 0) for k in CONTENT_MIX_TARGETS}
        return {"counts": counts, "actuals": actuals, "gaps": gaps, "total": total}

    def most_needed_content_type(self) -> str:
        status = self.get_week_mix_status()
        return max(status["gaps"], key=status["gaps"].get)

    def is_friday(self, dt: datetime = None) -> bool:
        dt = dt or datetime.now(WAT)
        return dt.weekday() == 4

    def is_monday(self, dt: datetime = None) -> bool:
        dt = dt or datetime.now(WAT)
        return dt.weekday() == 0

    def is_sunday(self, dt: datetime = None) -> bool:
        dt = dt or datetime.now(WAT)
        return dt.weekday() == 6

    def _load_calendar(self) -> dict:
        if os.path.exists(CALENDAR_FILE):
            with open(CALENDAR_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        return {"version": "1.0", "entries": []}

    def _load_theme(self) -> dict:
        if os.path.exists(THEME_FILE):
            with open(THEME_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        return {"version": "1.0", "current": None}

    def _save_calendar(self):
        with open(CALENDAR_FILE, "w", encoding="utf-8") as f:
            json.dump(self._calendar, f, indent=2, ensure_ascii=False)
