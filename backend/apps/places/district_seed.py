import re

KERALA_DISTRICTS: tuple[str, ...] = (
    "Alappuzha",
    "Ernakulam",
    "Idukki",
    "Kannur",
    "Kasaragod",
    "Kollam",
    "Kottayam",
    "Kozhikode",
    "Malappuram",
    "Palakkad",
    "Pathanamthitta",
    "Thiruvananthapuram",
    "Thrissur",
    "Wayanad",
)

# Common historical/alternate spellings found in Indian GeoJSON datasets
DISTRICT_ALIASES: dict[str, str] = {
    "alleppey": "Alappuzha",
    "alappuzha": "Alappuzha",
    "ernakulam": "Ernakulam",
    "cochin": "Ernakulam",
    "kochi": "Ernakulam",
    "idukki": "Idukki",
    "kannur": "Kannur",
    "cannanore": "Kannur",
    "kasaragod": "Kasaragod",
    "kasargod": "Kasaragod",
    "kollam": "Kollam",
    "quilon": "Kollam",
    "kottayam": "Kottayam",
    "kozhikode": "Kozhikode",
    "calicut": "Kozhikode",
    "malappuram": "Malappuram",
    "palakkad": "Palakkad",
    "palghat": "Palakkad",
    "pathanamthitta": "Pathanamthitta",
    "thiruvananthapuram": "Thiruvananthapuram",
    "trivandrum": "Thiruvananthapuram",
    "thrissur": "Thrissur",
    "trichur": "Thrissur",
    "wayanad": "Wayanad",
    "wynad": "Wayanad",
}

STARTER_CATEGORIES: tuple[tuple[str, str, str], ...] = (
    ("Hills", "hills", "mountain"),
    ("Beaches", "beaches", "waves"),
    ("Waterfalls", "waterfalls", "droplets"),
    ("Heritage", "heritage", "landmark"),
    ("Backwaters", "backwaters", "sailboat"),
)


def canonical_district_name(raw_name: str) -> str | None:
    """Maps alternate/historical Kerala district names to canonical spellings."""
    cleaned = re.sub(r"[^a-z]+", "", raw_name.lower())
    return DISTRICT_ALIASES.get(cleaned)


def extract_district_name(properties: dict, name_field: str | None = None) -> str | None:
    """Finds the district name from common GeoJSON property keys."""
    if name_field and properties.get(name_field):
        return canonical_district_name(str(properties[name_field]))
    for key in ("DISTRICT", "district", "dtname", "NAME_2", "name", "Name"):
        val = properties.get(key)
        if val:
            matched = canonical_district_name(str(val))
            if matched:
                return matched
    return None
