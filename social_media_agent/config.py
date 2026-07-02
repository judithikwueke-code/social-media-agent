import os
from dotenv import load_dotenv

load_dotenv()

REQUIRED_KEYS = ["GEMINI_API_KEY", "FINDALLNG_API_BASE"]

OPTIONAL_KEYS = [
    "FINDALLNG_API_KEY",
    "TWITTER_API_KEY", "TWITTER_API_SECRET",
    "TWITTER_ACCESS_TOKEN", "TWITTER_ACCESS_SECRET", "TWITTER_BEARER_TOKEN",
    "FACEBOOK_PAGE_ID", "FACEBOOK_ACCESS_TOKEN",
    "INSTAGRAM_ACCOUNT_ID", "INSTAGRAM_ACCESS_TOKEN",
    "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_ACCESS_TOKEN",
    "THREADS_USER_ID", "THREADS_ACCESS_TOKEN",
]


class Config:
    def __init__(self):
        # Gemini
        self.GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")

        # Findall.ng
        self.FINDALLNG_API_BASE = os.getenv("FINDALLNG_API_BASE", "https://api.findall.ng/v1")
        self.FINDALLNG_API_KEY = os.getenv("FINDALLNG_API_KEY", "")

        # Twitter
        self.TWITTER_API_KEY = os.getenv("TWITTER_API_KEY", "")
        self.TWITTER_API_SECRET = os.getenv("TWITTER_API_SECRET", "")
        self.TWITTER_ACCESS_TOKEN = os.getenv("TWITTER_ACCESS_TOKEN", "")
        self.TWITTER_ACCESS_SECRET = os.getenv("TWITTER_ACCESS_SECRET", "")
        self.TWITTER_BEARER_TOKEN = os.getenv("TWITTER_BEARER_TOKEN", "")

        # Facebook
        self.FACEBOOK_PAGE_ID = os.getenv("FACEBOOK_PAGE_ID", "")
        self.FACEBOOK_ACCESS_TOKEN = os.getenv("FACEBOOK_ACCESS_TOKEN", "")

        # Instagram
        self.INSTAGRAM_ACCOUNT_ID = os.getenv("INSTAGRAM_ACCOUNT_ID", "")
        self.INSTAGRAM_ACCESS_TOKEN = os.getenv("INSTAGRAM_ACCESS_TOKEN", "")

        # WhatsApp
        self.WHATSAPP_PHONE_NUMBER_ID = os.getenv("WHATSAPP_PHONE_NUMBER_ID", "")
        self.WHATSAPP_ACCESS_TOKEN = os.getenv("WHATSAPP_ACCESS_TOKEN", "")

        # Threads
        self.THREADS_USER_ID = os.getenv("THREADS_USER_ID", "")
        self.THREADS_ACCESS_TOKEN = os.getenv("THREADS_ACCESS_TOKEN", "")

        # Timezone
        self.WAT_TIMEZONE = os.getenv("WAT_TIMEZONE", "Africa/Lagos")

    def validate(self):
        missing = [k for k in REQUIRED_KEYS if not os.getenv(k)]
        if missing:
            raise EnvironmentError(
                f"Missing required environment variables: {', '.join(missing)}\n"
                f"Copy .env.example to .env and fill in the values."
            )
        missing_optional = [k for k in OPTIONAL_KEYS if not os.getenv(k)]
        if missing_optional:
            print(f"[config] WARNING — optional keys not set (platform posting will be skipped): "
                  f"{', '.join(missing_optional)}")
        return True

    def has_twitter(self):
        return bool(self.TWITTER_API_KEY and self.TWITTER_ACCESS_TOKEN)

    def has_instagram(self):
        return bool(self.INSTAGRAM_ACCESS_TOKEN and self.INSTAGRAM_ACCOUNT_ID)

    def has_facebook(self):
        return bool(self.FACEBOOK_ACCESS_TOKEN and self.FACEBOOK_PAGE_ID)

    def has_whatsapp(self):
        return bool(self.WHATSAPP_ACCESS_TOKEN and self.WHATSAPP_PHONE_NUMBER_ID)

    def has_threads(self):
        return bool(self.THREADS_ACCESS_TOKEN and self.THREADS_USER_ID)
