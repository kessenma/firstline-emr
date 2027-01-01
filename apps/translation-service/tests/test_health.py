"""The /health answer keeps `config` and `download_progress`.

The web dashboard's Configuration and model download cards read those two keys
(apps/web/components/adminDashboard/sections/translation-service). FastAPI drops
every key the response model does not name, so the model must name them.

Runs with the standard library's unittest; needs fastapi and httpx (the test
client), not the translation models: the app is used without its lifespan, so
no model is loaded or downloaded.

    python -m unittest discover -s tests
"""

import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
os.environ.pop("TRANSLATION_API_KEY", None)

import app as service  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

PROGRESS_KEYS = {"status", "progress_percent", "downloaded_mb", "total_mb", "error"}


class HealthAnswerTest(unittest.TestCase):
    def setUp(self):
        # Not used as a context manager: the lifespan (model loading) does not run.
        self.client = TestClient(service.app)

    def test_health_answers(self):
        res = self.client.get("/health")
        self.assertEqual(res.status_code, 200)
        body = res.json()
        for key in ("status", "models_loaded", "uptime_seconds", "cache_size", "timestamp"):
            self.assertIn(key, body)

    def test_config_is_kept(self):
        body = self.client.get("/health").json()
        self.assertEqual(
            body.get("config"),
            {
                "port": service.TRANSLATION_PORT,
                "cache_max_size": service.CACHE_MAX_SIZE,
                "cache_eviction_time_seconds": service.CACHE_EVICTION_TIME,
            },
        )

    def test_download_progress_is_kept_for_both_directions(self):
        body = self.client.get("/health").json()
        progress = body.get("download_progress")
        self.assertIsInstance(progress, dict)
        for direction in ("ar_en", "en_ar"):
            self.assertEqual(set(progress[direction]), PROGRESS_KEYS)
            self.assertEqual(progress[direction]["status"], "pending")
            # Whole numbers stay whole in the JSON (the card prints them as they come).
            self.assertIs(type(progress[direction]["progress_percent"]), int)

    def test_download_progress_reports_an_error_text(self):
        saved = dict(service.MODEL_DOWNLOAD_PROGRESS["ar_en"])
        try:
            service.MODEL_DOWNLOAD_PROGRESS["ar_en"].update(status="error", error="disk full")
            progress = self.client.get("/health").json()["download_progress"]["ar_en"]
            self.assertEqual(progress["status"], "error")
            self.assertEqual(progress["error"], "disk full")
        finally:
            service.MODEL_DOWNLOAD_PROGRESS["ar_en"].clear()
            service.MODEL_DOWNLOAD_PROGRESS["ar_en"].update(saved)


if __name__ == "__main__":
    unittest.main()
