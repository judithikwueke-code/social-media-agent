import requests
from utils.logger import setup_logger

logger = setup_logger("listing_fetcher")

# Mock listings used when API is unavailable or in dry-run without a real key
MOCK_LISTINGS = [
    {
        "id": "mock-001",
        "title": "iPhone 13 Pro Max 256GB — Space Grey",
        "price_ngn": 450000,
        "location": "Lagos Island, Lagos",
        "category": "electronics",
        "description": "Bought in 2022, used for 18 months. No scratches, battery health 89%. Comes with original box and charger. Selling because upgrading to 15 Pro.",
        "image_urls": ["https://placehold.co/600x400?text=iPhone+13+Pro+Max"],
        "listing_url": "https://findall.ng/listing/mock-001",
        "seller_name": "Chukwuemeka A.",
        "posted_at": "2026-03-25T09:00:00+01:00",
    },
    {
        "id": "mock-002",
        "title": "L-Shaped Sectional Sofa — Cream",
        "price_ngn": 85000,
        "location": "Lekki Phase 1, Lagos",
        "category": "furniture",
        "description": "5-seater L-shaped sofa, barely used. Moving to Abuja and can't take it. Perfect condition, no stains or tears. Available for inspection.",
        "image_urls": ["https://placehold.co/600x400?text=L-Shape+Sofa"],
        "listing_url": "https://findall.ng/listing/mock-002",
        "seller_name": "Folake B.",
        "posted_at": "2026-03-25T10:30:00+01:00",
    },
    {
        "id": "mock-003",
        "title": "Honda Generator — 2.5KVA I-Power",
        "price_ngn": 120000,
        "location": "Wuse 2, Abuja",
        "category": "electronics",
        "description": "2.5KVA generator, 3 years old, recently serviced. Starts on first pull. Selling because got solar. Reason to buy: this price is 60k below market.",
        "image_urls": ["https://placehold.co/600x400?text=Honda+Generator"],
        "listing_url": "https://findall.ng/listing/mock-003",
        "seller_name": "Musa I.",
        "posted_at": "2026-03-25T08:15:00+01:00",
    },
    {
        "id": "mock-004",
        "title": "Designer Ankara Fabric Set — 6 Yards",
        "price_ngn": 12000,
        "location": "Dugbe, Ibadan",
        "category": "fashion",
        "description": "Premium Dutch wax ankara, 6 yards, blue and gold pattern. Purchased for an event that was cancelled. Untouched. Original price was ₦22,000.",
        "image_urls": ["https://placehold.co/600x400?text=Ankara+Fabric"],
        "listing_url": "https://findall.ng/listing/mock-004",
        "seller_name": "Adaeze O.",
        "posted_at": "2026-03-24T14:00:00+01:00",
    },
    {
        "id": "mock-005",
        "title": "Samsung 55-Inch Smart TV — 4K",
        "price_ngn": 200000,
        "location": "GRA, Port Harcourt",
        "category": "electronics",
        "description": "Samsung 55-inch 4K Smart TV, 2 years old. Screen is perfect. All remotes included. Selling due to relocation abroad. Was ₦380,000 new.",
        "image_urls": ["https://placehold.co/600x400?text=Samsung+55+inch+TV"],
        "listing_url": "https://findall.ng/listing/mock-005",
        "seller_name": "Emeka C.",
        "posted_at": "2026-03-25T11:45:00+01:00",
    },
]


class ListingFetcher:
    def __init__(self, config):
        self.base_url = config.FINDALLNG_API_BASE.rstrip("/")
        self.api_key = config.FINDALLNG_API_KEY
        self.headers = {"Authorization": f"Bearer {self.api_key}"} if self.api_key else {}

    def fetch_top_listings(self, limit: int = 5) -> list:
        if not self.api_key:
            logger.info("No FINDALLNG_API_KEY set — using mock listings")
            return MOCK_LISTINGS[:limit]
        try:
            resp = requests.get(
                f"{self.base_url}/listings",
                params={"sort": "top", "limit": limit},
                headers=self.headers,
                timeout=10,
            )
            resp.raise_for_status()
            data = resp.json()
            listings = data.get("listings") or data.get("data") or data
            return [self._normalize(l) for l in listings[:limit]]
        except Exception as e:
            logger.warning(f"Findall.ng API error: {e} — falling back to mock listings")
            return MOCK_LISTINGS[:limit]

    def fetch_trending_categories(self) -> list:
        if not self.api_key:
            return ["electronics", "fashion", "furniture"]
        try:
            resp = requests.get(
                f"{self.base_url}/categories/trending",
                headers=self.headers,
                timeout=10,
            )
            resp.raise_for_status()
            data = resp.json()
            return data.get("categories") or data.get("data") or ["electronics", "fashion"]
        except Exception as e:
            logger.warning(f"Trending categories API error: {e}")
            return ["electronics", "fashion", "furniture"]

    def fetch_single_listing(self, listing_id: str) -> dict:
        if not self.api_key:
            return next((l for l in MOCK_LISTINGS if l["id"] == listing_id), MOCK_LISTINGS[0])
        try:
            resp = requests.get(
                f"{self.base_url}/listings/{listing_id}",
                headers=self.headers,
                timeout=10,
            )
            resp.raise_for_status()
            return self._normalize(resp.json())
        except Exception as e:
            logger.warning(f"Single listing fetch error: {e}")
            return MOCK_LISTINGS[0]

    def _normalize(self, raw: dict) -> dict:
        return {
            "id": str(raw.get("id") or raw.get("_id") or ""),
            "title": raw.get("title") or raw.get("name") or "Untitled Listing",
            "price_ngn": int(raw.get("price") or raw.get("price_ngn") or 0),
            "location": raw.get("location") or raw.get("city") or "Nigeria",
            "category": (raw.get("category") or "general").lower(),
            "description": raw.get("description") or "",
            "image_urls": raw.get("image_urls") or raw.get("images") or [],
            "listing_url": raw.get("listing_url") or raw.get("url") or f"https://findall.ng/listing/{raw.get('id', '')}",
            "seller_name": raw.get("seller_name") or raw.get("seller", {}).get("name") or "Seller",
            "posted_at": raw.get("posted_at") or raw.get("created_at") or "",
        }
