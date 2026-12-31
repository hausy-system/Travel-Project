import json
import sys
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from apps.core.triage import (
    bayesian_rating,
    hash_fingerprint,
    is_safe_next_path,
    normalize_kerala_name,
    triage_review_text,
)


class TriageAndNormalizationTests(unittest.TestCase):
    def test_transliteration_variants(self):
        self.assertEqual(normalize_kerala_name("Vazhachal"), normalize_kerala_name("Vazhachaal"))
        self.assertEqual(normalize_kerala_name("Kakkadampoyil"), normalize_kerala_name("Kakkadam Poyil"))
        self.assertEqual(normalize_kerala_name("Meenmutty"), normalize_kerala_name("Meenmutti"))
        self.assertEqual(normalize_kerala_name("Munroe"), normalize_kerala_name("Munro"))

    def test_safe_next_path_prevents_open_redirect(self):
        self.assertTrue(is_safe_next_path("/places/kappil-beach"))
        self.assertFalse(is_safe_next_path("https://evil.example"))
        self.assertFalse(is_safe_next_path("//evil.example"))
        self.assertFalse(is_safe_next_path("/\\evil"))

    def test_bayesian_rating_shrinkage(self):
        single_five = bayesian_rating(5.0, 1)
        many_good = bayesian_rating(4.6, 50)
        self.assertGreater(many_good, single_five)

    def test_fingerprint_is_deterministic_and_salted(self):
        a = hash_fingerprint("1.2.3.4", "salt-a", "2026-12-31")
        b = hash_fingerprint("1.2.3.4", "salt-b", "2026-12-31")
        self.assertEqual(len(a), 64)
        self.assertNotEqual(a, b)

    def test_eval_seed_zero_false_positives_and_full_spam_recall(self):
        eval_file = BACKEND_DIR / "ai_eval" / "manglish_eval_seed.jsonl"
        for line in eval_file.read_text(encoding="utf-8").splitlines():
            row = json.loads(line)
            res = triage_review_text(row["text"])
            self.assertEqual(
                res.hold_for_review,
                row["expected_hold"],
                msg=f"Mismatch for {row['lang']}/{row['district']}: {row['text']} -> {res}",
            )

    def test_photo_review_always_held(self):
        res = triage_review_text("Lovely spot at sunrise.", has_photos=True)
        self.assertTrue(res.hold_for_review)
        self.assertIn("has_photos", res.flags)


if __name__ == "__main__":
    unittest.main()
