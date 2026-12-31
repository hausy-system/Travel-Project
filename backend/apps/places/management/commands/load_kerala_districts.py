import json
from pathlib import Path

from django.contrib.gis.geos import GEOSGeometry, MultiPolygon, Polygon
from django.core.management.base import BaseCommand, CommandError
from django.utils.text import slugify

from apps.places.district_seed import (
    KERALA_DISTRICTS,
    STARTER_CATEGORIES,
    extract_district_name,
)
from apps.places.models import Category, District


class Command(BaseCommand):
    help = (
        "Load all 14 Kerala district boundaries from a GeoJSON FeatureCollection "
        "(EPSG:4326) and seed the 5 starter categories."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "geojson_path",
            nargs="?",
            help="Path to a GeoJSON FeatureCollection containing Kerala district polygons.",
        )
        parser.add_argument(
            "--name-field",
            default=None,
            help="Explicit GeoJSON property key containing the district name.",
        )
        parser.add_argument(
            "--categories-only",
            action="store_true",
            help="Only seed the 5 starter categories without loading district polygons.",
        )
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Validate GeoJSON features and report what would change without writing to DB.",
        )

    def handle(self, *args, **options):
        dry_run: bool = options["dry_run"]
        if options["categories_only"]:
            self._seed_categories(dry_run=dry_run)
            return

        geojson_path = options.get("geojson_path")
        if not geojson_path:
            raise CommandError("Provide a GeoJSON file path or pass --categories-only.")

        path = Path(geojson_path)
        if not path.is_file():
            raise CommandError(f"GeoJSON file not found: {path}")

        data = json.loads(path.read_text(encoding="utf-8"))
        if data.get("type") != "FeatureCollection":
            raise CommandError("Expected a GeoJSON FeatureCollection.")

        loaded: set[str] = set()
        name_field = options["name_field"]

        for idx, feature in enumerate(data.get("features", []), start=1):
            props = feature.get("properties") or {}
            district_name = extract_district_name(props, name_field=name_field)
            if not district_name:
                self.stdout.write(
                    self.style.WARNING(f"Skipping feature #{idx}: unrecognized district ({props})")
                )
                continue

            geom_raw = feature.get("geometry")
            if not geom_raw:
                raise CommandError(f"Feature #{idx} ({district_name}) has no geometry.")

            geom = GEOSGeometry(json.dumps(geom_raw), srid=4326)
            if isinstance(geom, Polygon):
                geom = MultiPolygon(geom, srid=4326)
            elif not isinstance(geom, MultiPolygon):
                raise CommandError(
                    f"Feature #{idx} ({district_name}) must be Polygon or MultiPolygon, got {geom.geom_type}."
                )

            if not geom.valid:
                self.stdout.write(
                    self.style.WARNING(
                        f"Fixing invalid geometry for {district_name}: {geom.valid_reason}"
                    )
                )
                geom = geom.buffer(0)
                if isinstance(geom, Polygon):
                    geom = MultiPolygon(geom, srid=4326)

            if not dry_run:
                District.objects.update_or_create(
                    slug=slugify(district_name),
                    defaults={"name": district_name, "boundary": geom},
                )
            loaded.add(district_name)
            self.stdout.write(
                f"{'[DRY-RUN] ' if dry_run else ''}Loaded {district_name} ({geom.num_geom} polygon(s))"
            )

        missing = sorted(set(KERALA_DISTRICTS) - loaded)
        if missing:
            self.stdout.write(
                self.style.WARNING(f"Missing Kerala districts ({len(missing)}): {', '.join(missing)}")
            )
        else:
            self.stdout.write(self.style.SUCCESS("All 14 Kerala districts processed."))

        self._seed_categories(dry_run=dry_run)

    def _seed_categories(self, dry_run: bool) -> None:
        for name, slug, icon in STARTER_CATEGORIES:
            if not dry_run:
                Category.objects.update_or_create(
                    slug=slug, defaults={"name": name, "icon": icon, "is_active": True}
                )
            self.stdout.write(
                f"{'[DRY-RUN] ' if dry_run else ''}Category ready: {name} ({slug})"
            )
