import json
import os
import uuid
import time
from datetime import datetime, timedelta
import pytz

DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data")
QUEUE_FILE = os.path.join(DATA_DIR, "post_queue.json")

WAT = pytz.timezone("Africa/Lagos")
MAX_ATTEMPTS = 5
RETRY_INTERVAL_MINUTES = 30


class RetryHandler:
    def __init__(self):
        self._data = self._load()

    def add_to_queue(self, entry_id: str, platform: str, content: dict, failure_reason: str):
        now = datetime.now(WAT)
        item = {
            "queue_id": str(uuid.uuid4()),
            "entry_id": entry_id,
            "platform": platform,
            "content": content,
            "failure_reason": failure_reason,
            "attempt_count": 1,
            "max_attempts": MAX_ATTEMPTS,
            "first_failed_at": now.isoformat(),
            "next_retry_at": (now + timedelta(minutes=RETRY_INTERVAL_MINUTES)).isoformat(),
            "status": "pending_retry",
        }
        self._data["queue"].append(item)
        self._save()

    def get_due_items(self) -> list:
        now = datetime.now(WAT)
        due = []
        for item in self._data["queue"]:
            if item["status"] != "pending_retry":
                continue
            next_retry = datetime.fromisoformat(item["next_retry_at"])
            if next_retry.tzinfo is None:
                next_retry = WAT.localize(next_retry)
            if now >= next_retry:
                due.append(item)
        return due

    def mark_success(self, queue_id: str):
        self._data["queue"] = [
            i for i in self._data["queue"] if i["queue_id"] != queue_id
        ]
        self._save()

    def mark_failed(self, queue_id: str, reason: str):
        now = datetime.now(WAT)
        for item in self._data["queue"]:
            if item["queue_id"] == queue_id:
                item["attempt_count"] += 1
                item["failure_reason"] = reason
                if item["attempt_count"] >= MAX_ATTEMPTS:
                    item["status"] = "permanently_failed"
                else:
                    item["next_retry_at"] = (
                        now + timedelta(minutes=RETRY_INTERVAL_MINUTES)
                    ).isoformat()
                break
        self._save()

    def pending_count(self) -> int:
        return sum(1 for i in self._data["queue"] if i["status"] == "pending_retry")

    @staticmethod
    def with_retry(fn, max_attempts: int = 2, delay_seconds: int = 5):
        last_error = None
        for attempt in range(max_attempts):
            try:
                return fn()
            except Exception as e:
                last_error = e
                if attempt < max_attempts - 1:
                    time.sleep(delay_seconds)
        raise last_error

    def _load(self) -> dict:
        if os.path.exists(QUEUE_FILE):
            with open(QUEUE_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        return {"version": "1.0", "queue": []}

    def _save(self):
        with open(QUEUE_FILE, "w", encoding="utf-8") as f:
            json.dump(self._data, f, indent=2, ensure_ascii=False)
