import json
import random
import time
from collections import deque
from datetime import datetime
import pytz

import google.generativeai as genai

from utils.logger import setup_logger
from utils.hashtag_manager import HashtagManager

logger = setup_logger("content_generator")
WAT = pytz.timezone("Africa/Lagos")

SYSTEM_PREAMBLE = """You are the official social media voice for Findall.ng, Nigeria's free online marketplace.
Your tone is Nigerian English — educated, young, culturally aware, warm, and direct.
You use light Nigerian expressions naturally (e.g., "sharp sharp", "no dulling", "e dey move", "carry go")
but only where they feel organic, never forced. Never use American slang.
Always sound like a Lagos-based millennial who is proud of Nigerian commerce.
Never be generic or corporate. Be real. Be specific. Be human."""


LISTING_PROMPT = """{preamble}

Generate social media posts for this Findall.ng marketplace listing.

LISTING DATA:
- Item: {title}
- Price: ₦{price_ngn:,}
- Location: {location}
- Category: {category}
- Description: {description}
- Link: {listing_url}

Generate posts for ALL FIVE platforms. Return as valid JSON ONLY — no markdown, no explanation:
{{
  "instagram": {{
    "caption": "<3-5 lines, Nigerian English, leads with the value, highlights the deal>",
    "hashtags": ["<8-12 tags, always include #Findallng #NigerianMarketplace plus category tags>"],
    "cta": "<e.g. Tap the link in bio to grab this deal>",
    "image_prompt": "<Canva/AI-ready: lighting, mood, composition, Nigerian aesthetic, exact layout>"
  }},
  "facebook": {{
    "caption": "<4-8 lines, slightly more formal and detail-rich, trust-focused>",
    "hashtags": ["<exactly 2-3 tags including #Findallng>"],
    "cta": "<link CTA>"
  }},
  "twitter": {{
    "caption": "<STRICT MAX 200 chars — punchy, Nigerian voice, no filler words>",
    "hashtags": ["<exactly 2-3 tags — count them in the 240 char total limit>"],
    "cta": "<findall.ng/listing/ID>"
  }},
  "whatsapp": {{
    "caption": "<personal, reads like a message from a trusted friend, no hashtags, include full link>",
    "hashtags": [],
    "cta": "<findall.ng link>"
  }},
  "threads": {{
    "caption": "<casual, opinion-forward, hot-take energy about the deal>",
    "hashtags": ["<2-3 tags>"],
    "cta": "<short CTA>"
  }}
}}"""


ENGAGEMENT_PROMPT = """{preamble}

Generate ONE engagement post for Findall.ng. Subtype: {subtype}
(subtype is one of: question, poll, debate)

It is {current_time} WAT on {day_of_week}. Feel spontaneous — not scheduled.
Tap into what Nigerians actually debate: haggling culture, online vs market trust,
best cities for deals, fairly-used vs new, payment safety, delivery problems.

For polls: give 2-4 clear options people can comment.
For questions: end with a direct question inviting personal stories.
For debates: make a mild controversial statement about Nigerian shopping culture.

Return valid JSON ONLY — no markdown, no explanation:
{{
  "subtype": "{subtype}",
  "instagram": {{
    "caption": "<conversational, ends with engagement hook, 3-5 lines>",
    "hashtags": ["<8-10 tags>"],
    "cta": "<invite comment/share>",
    "image_prompt": "<visual description for this engagement post>"
  }},
  "facebook": {{
    "caption": "<4-6 lines, slightly more formal community tone>",
    "hashtags": ["<2-3 tags>"],
    "cta": "<comment CTA>"
  }},
  "twitter": {{
    "caption": "<under 200 chars, punchy, reply-bait>",
    "hashtags": ["<2-3 tags>"],
    "cta": "<reply ask>"
  }},
  "whatsapp": {{
    "caption": "<personal, like asking a friend, no hashtags>",
    "hashtags": [],
    "cta": "<findall.ng>"
  }},
  "threads": {{
    "caption": "<hot take / opinion starter>",
    "hashtags": ["<2-3 tags>"],
    "cta": "<reply CTA>"
  }}
}}"""


EDUCATIONAL_PROMPT = """{preamble}

Generate ONE educational post for Findall.ng. Topic: "{topic}"

Topic guide:
- how_to_list: Step-by-step on creating a standout listing on Findall.ng (clear photos, specific title, honest desc)
- negotiate_safely: Safe price negotiation tips in Nigerian online markets
- spot_fakes: Red flags for fake listings or scam sellers in Nigeria
- get_seen: SEO/visibility tips for sellers to get more views and inquiries
- seller_stories: Short, relatable seller success story (fictional but real-feeling, 1-2 paragraphs)
- buyer_tips: Complete buying guide — inspection, payment, safe meetup

For Instagram, specify carousel slides (5 slides minimum):
- Slide 1: Bold hook / title card
- Slides 2-4: One key tip per slide, short and punchy
- Final slide: CTA with Findall.ng branding

Return valid JSON ONLY — no markdown, no explanation:
{{
  "topic": "{topic}",
  "instagram": {{
    "caption": "<teaser caption, 2-3 lines, save-worthy>",
    "hashtags": ["<8-10 tags>"],
    "cta": "<save + findall.ng>",
    "image_prompt": "<first slide visual>",
    "carousel_slides": [
      {{"slide_number": 1, "headline": "...", "body": "...", "design_note": "..."}},
      {{"slide_number": 2, "headline": "...", "body": "...", "design_note": "..."}},
      {{"slide_number": 3, "headline": "...", "body": "...", "design_note": "..."}},
      {{"slide_number": 4, "headline": "...", "body": "...", "design_note": "..."}},
      {{"slide_number": 5, "headline": "...", "body": "...", "design_note": "..."}}
    ]
  }},
  "facebook": {{
    "caption": "<4-8 lines with actual tips listed out, community tone>",
    "hashtags": ["<2-3 tags>"],
    "cta": "<findall.ng>"
  }},
  "twitter": {{
    "caption": "<thread starter OR punchy single tweet, under 200 chars>",
    "hashtags": ["<2-3 tags>"],
    "cta": "<findall.ng>"
  }},
  "whatsapp": {{
    "caption": "<practical tip in friendly tone, no hashtags>",
    "hashtags": [],
    "cta": "<findall.ng>"
  }},
  "threads": {{
    "caption": "<knowledge drop, confident tone>",
    "hashtags": ["<2-3 tags>"],
    "cta": "<findall.ng>"
  }}
}}"""


DEAL_PROMPT = """{preamble}

This is the DEAL OF THE WEEK — the most premium content we post all week. High energy.
This deserves attention. Make it feel like event content, not a regular post.

LISTING DATA:
- Item: {title}
- Price: ₦{price_ngn:,}
- Location: {location}
- Category: {category}
- Description: {description}
- Link: {listing_url}

Include:
1. A Reels script (15-30 seconds): hook → reveal → CTA
2. Carousel slides (5 slides): "Why this is the deal of the week"
3. Full platform posts — more premium and detailed than a regular listing post

Return valid JSON ONLY — no markdown, no explanation:
{{
  "deal_of_week": true,
  "instagram": {{
    "caption": "<high-energy, Nigerian English, creates urgency naturally>",
    "hashtags": ["<10-12 tags>"],
    "cta": "<strong CTA>",
    "image_prompt": "<premium product reveal visual>",
    "reels_script": {{
      "hook": "<0-3 sec — on-screen text + voiceover that stops the scroll>",
      "body": "<3-20 sec — item reveal, price drop, key reasons to want this>",
      "cta": "<20-30 sec — clear action, link in bio, urgency>",
      "music_suggestion": "<genre/mood, e.g. afrobeats upbeat 120bpm>"
    }},
    "carousel_slides": [
      {{"slide_number": 1, "headline": "Deal of the Week", "body": "...", "design_note": "..."}},
      {{"slide_number": 2, "headline": "...", "body": "...", "design_note": "..."}},
      {{"slide_number": 3, "headline": "...", "body": "...", "design_note": "..."}},
      {{"slide_number": 4, "headline": "...", "body": "...", "design_note": "..."}},
      {{"slide_number": 5, "headline": "See It on Findall.ng", "body": "...", "design_note": "..."}}
    ]
  }},
  "facebook": {{
    "caption": "<6-10 lines, feature article energy, trust and value focused>",
    "hashtags": ["<3 tags>"],
    "cta": "<findall.ng link>"
  }},
  "twitter": {{
    "caption": "<under 200 chars, big reveal energy>",
    "hashtags": ["<3 tags>"],
    "cta": "<findall.ng link>"
  }},
  "whatsapp": {{
    "caption": "<excited friend sharing a scoop, no hashtags>",
    "hashtags": [],
    "cta": "<findall.ng link>"
  }},
  "threads": {{
    "caption": "<this is the post that gets shared — make it quotable>",
    "hashtags": ["<3 tags>"],
    "cta": "<findall.ng link>"
  }}
}}"""


THEME_PROMPT = """{preamble}

It is Monday. Generate the content theme for the week starting {week_start_date}.
Trending categories on Findall.ng this week: {trending_categories}

Create a weekly theme that:
- Ties trending categories into a compelling narrative
- Gives a focus direction and tone for the week's posts
- Suggests 3 content angles to use across the week

Return valid JSON ONLY — no markdown, no explanation:
{{
  "week": "{iso_week}",
  "theme_name": "<catchy 3-5 word theme name>",
  "focus_categories": ["<category>", "..."],
  "tone_direction": "<one sentence on the mood/energy for this week>",
  "content_angles": [
    {{"angle": "<specific post angle>", "suggested_post_type": "engagement|educational|listing|brand_storytelling"}},
    {{"angle": "<angle 2>", "suggested_post_type": "..."}},
    {{"angle": "<angle 3>", "suggested_post_type": "..."}}
  ],
  "hashtag_theme": ["<3-5 theme-specific hashtags for the week>"]
}}"""


REPLY_PROMPT = """{preamble}

Reply to this comment on our Findall.ng {platform} post.
Post context: {post_context}
Comment: "{comment_text}"

Rules:
- Maximum 2 sentences
- Nigerian English, warm and specific to what they said
- If question about a listing → encourage them to check the link or contact seller
- If praise → receive warmly and invite more engagement
- If complaint → acknowledge genuinely and direct to DM for resolution
- Never be defensive or corporate. Never say "Thanks for your comment."

Return ONLY the reply text. No JSON. No explanation."""


import os
FALLBACK_FILE = os.path.join(os.path.dirname(os.path.dirname(__file__)), "fallback", "fallback_posts.json")


class ContentGenerator:
    def __init__(self, config, dry_run: bool = False):
        self.config = config
        self.dry_run = dry_run
        self.hashtag_manager = HashtagManager()
        self._call_timestamps = deque(maxlen=15)
        self._fallback_posts = self._load_fallback()
        self._gemini_calls = 0

        if config.GEMINI_API_KEY:
            genai.configure(api_key=config.GEMINI_API_KEY)
            self._model = genai.GenerativeModel("gemini-1.5-flash")
        else:
            self._model = None
            logger.warning("No GEMINI_API_KEY — all content will use fallback posts")

    def generate_listing_posts(self, listing: dict) -> dict:
        prompt = LISTING_PROMPT.format(
            preamble=SYSTEM_PREAMBLE,
            title=listing["title"],
            price_ngn=listing["price_ngn"],
            location=listing["location"],
            category=listing["category"],
            description=listing["description"][:400],
            listing_url=listing["listing_url"],
        )
        result = self._call_gemini_json(prompt)
        if result:
            self._inject_hashtags(result, listing.get("category", "general"))
            return result
        return self._select_fallback("listing")

    def generate_engagement_post(self) -> dict:
        now = datetime.now(WAT)
        subtype = random.choice(["question", "poll", "debate"])
        prompt = ENGAGEMENT_PROMPT.format(
            preamble=SYSTEM_PREAMBLE,
            subtype=subtype,
            current_time=now.strftime("%I:%M %p"),
            day_of_week=now.strftime("%A"),
        )
        result = self._call_gemini_json(prompt)
        if result:
            self._inject_hashtags(result, "general")
            return result
        fallback = self._select_fallback("engagement")
        fallback["subtype"] = subtype
        return fallback

    def generate_educational_post(self, topic: str) -> dict:
        prompt = EDUCATIONAL_PROMPT.format(
            preamble=SYSTEM_PREAMBLE,
            topic=topic,
        )
        result = self._call_gemini_json(prompt)
        if result:
            self._inject_hashtags(result, "general")
            return result
        fallback = self._select_fallback("educational")
        fallback["topic"] = topic
        return fallback

    def generate_deal_of_week(self, listing: dict) -> dict:
        prompt = DEAL_PROMPT.format(
            preamble=SYSTEM_PREAMBLE,
            title=listing["title"],
            price_ngn=listing["price_ngn"],
            location=listing["location"],
            category=listing["category"],
            description=listing["description"][:400],
            listing_url=listing["listing_url"],
        )
        result = self._call_gemini_json(prompt)
        if result:
            self._inject_hashtags(result, listing.get("category", "general"))
            return result
        fallback = self._select_fallback("deal_of_week")
        return fallback

    def generate_weekly_theme(self, trending_categories: list) -> dict:
        from datetime import date, timedelta
        today = date.today()
        monday = today - timedelta(days=today.weekday())
        iso_week = f"{today.year}-W{today.isocalendar()[1]:02d}"
        prompt = THEME_PROMPT.format(
            preamble=SYSTEM_PREAMBLE,
            week_start_date=monday.strftime("%Y-%m-%d"),
            trending_categories=", ".join(trending_categories),
            iso_week=iso_week,
        )
        result = self._call_gemini_json(prompt)
        if result:
            return result
        return {
            "week": iso_week,
            "theme_name": "Nigerian Value Week",
            "focus_categories": trending_categories[:2],
            "tone_direction": "Celebrate smart Nigerian buyers and sellers finding real value.",
            "content_angles": [
                {"angle": "Best deals in trending categories this week", "suggested_post_type": "listing"},
                {"angle": "How to spot great value vs hype", "suggested_post_type": "educational"},
                {"angle": "What Nigerians are buying most this week", "suggested_post_type": "engagement"},
            ],
            "hashtag_theme": ["#FindallWeek", "#NaijaValue", "#ShopSmartNG"],
        }

    def generate_reply(self, platform: str, post_context: str, comment_text: str) -> str:
        prompt = REPLY_PROMPT.format(
            preamble=SYSTEM_PREAMBLE,
            platform=platform,
            post_context=post_context[:200],
            comment_text=comment_text[:300],
        )
        if self._model is None:
            return "Thank you! Check findall.ng for more details."
        try:
            self._rate_limit()
            response = self._model.generate_content(prompt)
            self._gemini_calls += 1
            return response.text.strip()
        except Exception as e:
            logger.warning(f"Reply generation failed: {e}")
            return "Thanks for reaching out! Kindly check findall.ng for more details or send us a DM."

    def get_gemini_call_count(self) -> int:
        return self._gemini_calls

    def _call_gemini_json(self, prompt: str) -> dict | None:
        if self._model is None:
            return None
        try:
            self._rate_limit()
            response = self._model.generate_content(prompt)
            self._gemini_calls += 1
            text = response.text.strip()
            # Strip markdown code fences if present
            if text.startswith("```"):
                text = text.split("```")[1]
                if text.startswith("json"):
                    text = text[4:]
            return json.loads(text.strip())
        except json.JSONDecodeError as e:
            logger.warning(f"Gemini returned non-JSON: {e}")
            return None
        except Exception as e:
            logger.warning(f"Gemini API call failed: {e}")
            return None

    def _rate_limit(self):
        now = time.time()
        self._call_timestamps.append(now)
        if len(self._call_timestamps) == 15:
            oldest = self._call_timestamps[0]
            elapsed = now - oldest
            if elapsed < 60:
                sleep_time = 60 - elapsed + 0.5
                logger.debug(f"Gemini rate limit: sleeping {sleep_time:.1f}s")
                time.sleep(sleep_time)

    def _inject_hashtags(self, result: dict, category: str):
        for platform in ["instagram", "facebook", "twitter", "threads"]:
            if platform in result and isinstance(result[platform], dict):
                existing = result[platform].get("hashtags", [])
                fresh = self.hashtag_manager.get_hashtag_set(platform, category, extra=existing)
                result[platform]["hashtags"] = fresh

    def _select_fallback(self, post_type: str) -> dict:
        posts = [p for p in self._fallback_posts if p.get("post_type") == post_type]
        if not posts:
            posts = self._fallback_posts
        chosen = random.choice(posts)
        logger.info(f"Using fallback post: {chosen['id']}")
        return dict(chosen.get("platforms", {}))

    def _load_fallback(self) -> list:
        try:
            with open(FALLBACK_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                return data.get("posts", [])
        except Exception as e:
            logger.error(f"Failed to load fallback posts: {e}")
            return []
