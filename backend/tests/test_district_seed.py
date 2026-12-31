import sys
import unittest
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from apps.places.district_seed import (
    KERALA_DISTRICTS,
    STARTER_CATEGORIES,
    canonical_district_name,
    extract_district_name,
)


class DistrictSeedTests(unittest.TestCase):
    def test_all_14_canonical_districts_present(self):
        self.assertEqual(len(KERALA_DISTRICTS), 14)
        self.assertEqual(len(set(KERALA_DISTRICTS)), 14)

    def test_historical_and_alternate_spellings(self):
        self.assertEqual(canonical_district_name("Trivandrum"), "Thiruvananthapuram")
        self.assertEqual(canonical_district_name("Calicut"), "Kozhikode")
        self.assertEqual(canonical_district_name("Alleppey"), "Alappuzha")
        self.assertEqual(canonical_district_name("Trichur"), "Thrissur")
        self.assertEqual(canonical_district_name("Cannanore"), "Kannur")
        self.assertEqual(canonical_district_name("Quilon"), "Kollam")
        self.assertEqual(canonical_district_name("Palghat"), "Palakkad")
        self.assertEqual(canonical_district_name("Kasargod"), "Kasaragod")
        self.assertIsNone(canonical_district_name("Chennai"))

    def test_extract_district_from_common_geojson_keys(self):
        self.assertEqual(extract_district_name({"DISTRICT": "Calicut"}), "Kozhikode")
        self.assertEqual(extract_district_name({"dtname": "Idukki"}), "Idukki")
        self.assertEqual(
            extract_district_name({"custom_col": "Alleppey"}, name_field="custom_col"),
            "Alappuzha",
        )

    def test_starter_categories(self):
        self.assertEqual(len(STARTER_CATEGORIES), 5)


if __name__ == "__main__":
    unittest.main()
