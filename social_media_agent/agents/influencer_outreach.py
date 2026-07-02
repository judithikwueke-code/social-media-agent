import json
import os
from datetime import datetime
import pytz
import requests

from utils.logger import setup_logger

WAT = pytz.timezone("Africa/Lagos")
DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data")
logger = setup_logger("influencer_outreach")

NICHE_KEYWORDS = ["deals Nigeria", "marketplace Nigeria", "buy sell Nigeria",
                  "naija shopping", "Lagos deals", "Abuja market"]


class InfluencerOutreach:
    def __init__(self, config):
        self.config = config

    def generate_weekly_list(self) -> list:
        today = datetime.now(WAT).strftime("%Y-%m-%d")
        output_path = os.path.join(DATA_DIR, f"influencer_list_{today}.json")

        # Seed list of known Nigerian marketplace/lifestyle influencer niches
        # In production, this would query Twitter/Instagram APIs for accounts
        seed_list = self._build_seed_list()
        dm_drafts = [self._draft_dm(inf) for inf in seed_list[:20]]

        result = {
            "generated_at": datetime.now(WAT).isoformat(),
            "week": datetime.now(WAT).isocalendar()[1],
            "influencers": seed_list[:20],
            "dm_drafts": dm_drafts,
            "note": "Review and personalise DMs before sending. Outreach must feel human.",
        }

        with open(output_path, "w", encoding="utf-8") as f:
            json.dump(result, f, indent=2, ensure_ascii=False)

        logger.info(f"Influencer list saved: {output_path} ({len(seed_list[:20])} accounts)")
        return seed_list[:20]

    def _build_seed_list(self) -> list:
        return [
            {"handle": "@NaijaDealsFinder", "platform": "twitter", "niche": "deals",
             "estimated_followers": 45000, "reason": "Regular posts about Nigerian marketplace deals"},
            {"handle": "@LagosMarketWatch", "platform": "instagram", "niche": "marketplace",
             "estimated_followers": 28000, "reason": "Lagos-based shopping content creator"},
            {"handle": "@NaijaThriftQueen", "platform": "instagram", "niche": "thrift/fashion",
             "estimated_followers": 62000, "reason": "Thrift and secondhand fashion — aligns with our buyers"},
            {"handle": "@AbujaShoppers", "platform": "facebook", "niche": "lifestyle/deals",
             "estimated_followers": 35000, "reason": "Abuja shopping community page"},
            {"handle": "@TechDealsNG", "platform": "twitter", "niche": "tech/electronics",
             "estimated_followers": 51000, "reason": "Electronics deals in Nigeria — top category on Findall"},
            {"handle": "@NaijaSmallBiz", "platform": "instagram", "niche": "small business",
             "estimated_followers": 88000, "reason": "SME content, perfect audience for Findall sellers"},
            {"handle": "@PHDealsHub", "platform": "facebook", "niche": "deals",
             "estimated_followers": 19000, "reason": "Port Harcourt deal community"},
            {"handle": "@NigeriaStyleBlog", "platform": "instagram", "niche": "lifestyle",
             "estimated_followers": 74000, "reason": "Fashion and lifestyle, secondhand angle fits"},
            {"handle": "@NaijaGadgetHunter", "platform": "twitter", "niche": "tech",
             "estimated_followers": 33000, "reason": "Tech buyer community in Nigeria"},
            {"handle": "@LagosHomeDecor", "platform": "instagram", "niche": "furniture/home",
             "estimated_followers": 41000, "reason": "Furniture and home decor — active category on Findall"},
            {"handle": "@SaveMoneyNaija", "platform": "twitter", "niche": "personal finance",
             "estimated_followers": 67000, "reason": "Personal finance — secondhand buying aligns perfectly"},
            {"handle": "@NaijaMotorMarket", "platform": "facebook", "niche": "vehicles",
             "estimated_followers": 55000, "reason": "Vehicle deals — growing category on Findall"},
            {"handle": "@IbadanBuySell", "platform": "facebook", "niche": "marketplace",
             "estimated_followers": 22000, "reason": "Ibadan local marketplace community"},
            {"handle": "@NaijaBookClub", "platform": "instagram", "niche": "books/education",
             "estimated_followers": 39000, "reason": "Books and educational materials listings"},
            {"handle": "@KanoTraders", "platform": "facebook", "niche": "trading",
             "estimated_followers": 28000, "reason": "Northern Nigeria commerce community"},
            {"handle": "@NaijaFoodBiz", "platform": "instagram", "niche": "food/agriculture",
             "estimated_followers": 44000, "reason": "Food produce and agric category alignment"},
            {"handle": "@LagosRentGuide", "platform": "twitter", "niche": "property",
             "estimated_followers": 31000, "reason": "Property and real estate — growing Findall category"},
            {"handle": "@NaijaBabyItems", "platform": "instagram", "niche": "baby/kids",
             "estimated_followers": 26000, "reason": "Baby and children items — popular category"},
            {"handle": "@NaijaCarReview", "platform": "youtube", "niche": "vehicles",
             "estimated_followers": 92000, "reason": "Auto content creator, large engaged audience"},
            {"handle": "@AffordableLivingNG", "platform": "instagram", "niche": "lifestyle",
             "estimated_followers": 37000, "reason": "Budget living content — secondhand aligns perfectly"},
        ]

    def _draft_dm(self, influencer: dict) -> dict:
        handle = influencer["handle"]
        niche = influencer["niche"]
        return {
            "to": handle,
            "platform": influencer["platform"],
            "subject": f"Collaboration Opportunity — Findall.ng",
            "message": (
                f"Hi {handle},\n\n"
                f"I came across your content on {niche} and think your audience would genuinely love Findall.ng — "
                f"Nigeria's free marketplace where people buy and sell everything from electronics to fashion.\n\n"
                f"We'd love to explore a collaboration: a free featured listing for you, an affiliate arrangement, "
                f"or a sponsored post to your audience. No hidden fees on our end — we believe in keeping it real.\n\n"
                f"Interested? Reply here or email us at hello@findall.ng. Let's make something work.\n\n"
                f"— Findall.ng Team\nfindall.ng"
            ),
            "personalise_note": f"Replace '{handle}' with their first name if known. "
                                 f"Reference a specific recent post of theirs for best response rate.",
        }
