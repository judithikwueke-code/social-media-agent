import json
import os
from datetime import datetime, timedelta
import pytz

DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data")
USED_HASHTAGS_FILE = os.path.join(DATA_DIR, "used_hashtags.json")

WAT = pytz.timezone("Africa/Lagos")

REQUIRED = ["#Findallng", "#NigerianMarketplace"]

POOL_BY_CATEGORY = {
    "electronics": ["#NaijaTech", "#LagosGadgets", "#PhoneDeals", "#UsedPhones", "#TechNaija", "#NigeriaElectronics", "#GadgetNG"],
    "fashion": ["#NaijaFashion", "#LagosStyle", "#ThriftedNG", "#UsedFashion", "#AffordableFashion", "#StyleNaija", "#AnkaraStyle"],
    "furniture": ["#FurnitureNaija", "#NigerianHomes", "#LagosApartment", "#HomeDecorNG", "#UsedFurniture", "#AffordableLiving", "#HomeNG"],
    "vehicles": ["#NaijaAutos", "#LagosAutos", "#CarsNG", "#UsedCars", "#AutoNaija", "#NigeriaMotors", "#CarDeals"],
    "property": ["#NaijaRealEstate", "#LagosProperty", "#AbujaProperty", "#RentNG", "#HouseNG", "#PropertyNaija", "#RealEstateNG"],
    "agriculture": ["#NaijaFarmer", "#AgricNG", "#FarmProduceNG", "#NigeriaFarm", "#FoodNG", "#LocalProduce", "#AgricBusiness"],
    "services": ["#NaijaServices", "#HireNaija", "#FreelanceNG", "#NigeriaSkills", "#ServiceProviderNG", "#BusinessNG"],
    "babies": ["#NaijaMom", "#BabyItemsNG", "#KidsNaija", "#NigerianParents", "#BabyDeals", "#NaijaKids"],
    "general": ["#NaijaFinds", "#ShopNaija", "#BuyNigeria", "#SellNaija", "#NaijaDeals", "#MarketplaceNG", "#LagosDeals", "#AbujaDeals", "#PHDeals", "#KanoDeals"],
}

POOL_GENERAL = [
    "#NaijaFinds", "#ShopNaija", "#BuyNigeria", "#SellNaija",
    "#NaijaDeals", "#MarketplaceNG", "#LagosDeals", "#AbujaDeals",
    "#PHDeals", "#ShopSmart", "#AffordableNG", "#OnlineShoppingNG",
    "#BuySecondhand", "#SaveMoney", "#NaijaBuyers", "#NaijaSellers",
]

PLATFORM_LIMITS = {
    "instagram": (8, 12),
    "facebook": (2, 3),
    "twitter": (2, 3),
    "threads": (2, 3),
    "whatsapp": (0, 0),
}

UNIQUENESS_WINDOW_DAYS = 7
PRUNE_DAYS = 30


class HashtagManager:
    def __init__(self):
        self._data = self._load()

    def get_hashtag_set(self, platform: str, category: str = "general", extra: list = None) -> list:
        min_count, max_count = PLATFORM_LIMITS.get(platform, (0, 0))
        if max_count == 0:
            return []

        category_pool = POOL_BY_CATEGORY.get(category, []) + POOL_BY_CATEGORY.get("general", [])
        combined_pool = list(dict.fromkeys(category_pool + POOL_GENERAL))

        if extra:
            combined_pool = list(dict.fromkeys(extra + combined_pool))

        # Build set avoiding recent duplicates
        for attempt in range(20):
            import random
            fill_count = max_count - len(REQUIRED)
            candidates = [t for t in combined_pool if t not in REQUIRED]
            random.shuffle(candidates)
            selected = REQUIRED + candidates[:fill_count]
            selected = selected[:max_count]

            tag_key = ",".join(sorted(selected))
            if not self._was_used_recently(tag_key):
                return selected

        # If all combinations exhausted, return best guess
        return selected

    def record_used(self, hashtags: list):
        now = datetime.now(WAT).isoformat()
        tag_key = ",".join(sorted(hashtags))
        self._data["sets"].append({"key": tag_key, "used_at": now})
        self._prune()
        self._save()

    def _was_used_recently(self, tag_key: str) -> bool:
        cutoff = datetime.now(WAT) - timedelta(days=UNIQUENESS_WINDOW_DAYS)
        for entry in self._data["sets"]:
            if entry["key"] == tag_key:
                used_at = datetime.fromisoformat(entry["used_at"])
                if used_at.tzinfo is None:
                    used_at = WAT.localize(used_at)
                if used_at > cutoff:
                    return True
        return False

    def _prune(self):
        cutoff = datetime.now(WAT) - timedelta(days=PRUNE_DAYS)
        self._data["sets"] = [
            e for e in self._data["sets"]
            if datetime.fromisoformat(e["used_at"]) > cutoff
        ]

    def _load(self) -> dict:
        if os.path.exists(USED_HASHTAGS_FILE):
            with open(USED_HASHTAGS_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        return {"version": "1.0", "sets": []}

    def _save(self):
        with open(USED_HASHTAGS_FILE, "w", encoding="utf-8") as f:
            json.dump(self._data, f, indent=2, ensure_ascii=False)
