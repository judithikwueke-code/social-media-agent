import json
import os
import requests
from datetime import datetime
import pytz
from bs4 import BeautifulSoup

from utils.logger import setup_logger

WAT = pytz.timezone("Africa/Lagos")
DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data")
logger = setup_logger("competitor_tracker")

COMPETITORS = [
    {"name": "Jiji.ng", "url": "https://jiji.ng", "social": "@JijiNigeria"},
    {"name": "Kusnap", "url": "https://kusnap.com", "social": "@KusnapNG"},
    {"name": "OLX Nigeria", "url": "https://olx.com.ng", "social": "@OLXNigeria"},
]

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                  "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
}


class CompetitorTracker:
    def __init__(self, config):
        self.config = config

    def run_weekly_tracking(self) -> dict:
        today = datetime.now(WAT).strftime("%Y-%m-%d")
        output_path = os.path.join(DATA_DIR, f"competitor_report_{today}.json")
        report = {
            "generated_at": datetime.now(WAT).isoformat(),
            "week": datetime.now(WAT).isocalendar()[1],
            "competitors": [],
            "gaps_identified": [],
            "recommendations": [],
        }

        for competitor in COMPETITORS:
            logger.info(f"Tracking: {competitor['name']}")
            data = self._fetch_competitor_data(competitor)
            report["competitors"].append(data)

        report["gaps_identified"] = self._identify_gaps(report["competitors"])
        report["recommendations"] = self._generate_recommendations(report["gaps_identified"])

        with open(output_path, "w", encoding="utf-8") as f:
            json.dump(report, f, indent=2, ensure_ascii=False)

        logger.info(f"Competitor report saved: {output_path}")
        return report

    def _fetch_competitor_data(self, competitor: dict) -> dict:
        data = {
            "name": competitor["name"],
            "url": competitor["url"],
            "social_handle": competitor["social"],
            "fetched_at": datetime.now(WAT).isoformat(),
            "status": "ok",
            "categories_visible": [],
            "listing_count_estimate": None,
            "featured_categories": [],
            "notes": [],
        }
        try:
            resp = requests.get(competitor["url"], headers=HEADERS, timeout=10)
            if resp.ok:
                soup = BeautifulSoup(resp.text, "html.parser")
                # Extract visible category links or navigation items
                nav_links = soup.find_all("a", href=True)
                categories = []
                for link in nav_links[:50]:
                    text = link.get_text(strip=True)
                    if 2 < len(text) < 40 and not text.startswith("http"):
                        categories.append(text)
                data["categories_visible"] = list(dict.fromkeys(categories))[:20]

                # Look for listing count hints
                count_hints = soup.find_all(text=lambda t: t and "listing" in t.lower())
                if count_hints:
                    data["listing_count_estimate"] = count_hints[0].strip()[:100]
            else:
                data["status"] = f"http_{resp.status_code}"
        except Exception as e:
            data["status"] = f"error: {str(e)[:80]}"
            logger.warning(f"Failed to fetch {competitor['name']}: {e}")

        return data

    def _identify_gaps(self, competitors: list) -> list:
        gaps = []
        all_categories = []
        for comp in competitors:
            all_categories.extend(comp.get("categories_visible", []))

        # Gaps Findall.ng could exploit
        gaps.append({
            "gap": "Free listing emphasis",
            "insight": "Jiji.ng and OLX charge for featured listings. "
                       "Findall.ng being 100% free is a key differentiator to emphasise.",
            "action": "Post weekly content highlighting 'Always free — no charges ever'",
        })
        gaps.append({
            "gap": "Nigerian cultural tone",
            "insight": "Competitor social media tends to be generic/corporate. "
                       "Findall.ng has an opportunity to dominate with authentic Nigerian voice.",
            "action": "Double down on Naija slang, Nigerian humour, and local cultural references.",
        })
        gaps.append({
            "gap": "Safety and trust content",
            "insight": "Competitors don't invest heavily in buyer safety education. "
                       "This builds loyalty and differentiates Findall.ng.",
            "action": "Maintain weekly 'stay safe' educational posts and scam alert content.",
        })
        gaps.append({
            "gap": "Community engagement",
            "insight": "Competitor pages post listings but rarely spark conversation. "
                       "Engagement posts on Findall.ng can dominate this space.",
            "action": "Keep 25% of content as community engagement — polls, debates, questions.",
        })
        return gaps

    def _generate_recommendations(self, gaps: list) -> list:
        return [
            f"PRIORITY ACTION: {g['action']}" for g in gaps
        ]
