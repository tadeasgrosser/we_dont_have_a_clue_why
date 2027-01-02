# GeoJSON profile converter

`convert_geojson_profiles.py` converts GeoJSON `LineString` tracks and GPX `<trkpt>` tracks into the profile JSON arrays used by `data/profiles/`. It uses only the Python standard library.

Each race must already have an entry in `data/races.json`. The manifest maps that race ID to a `.geojson` or `.gpx` source file inside the repository. An optional `destination_dir` moves the source into a folder after a successful write, which is useful for organizing classics and week tours.

## Usage

Run a dry run first:

```bash
python3 scripts/convert_geojson_profiles.py /path/to/manifest.json
```

Apply the conversion:

```bash
python3 scripts/convert_geojson_profiles.py /path/to/manifest.json --write
```

Use `--repo /path/to/repository` when the script is not run from its repository checkout.

## Manifest

The manifest can be a JSON array or an object with a `races` array:

```json
[
  {
    "race_id": "paris_roubaix",
    "source": "incoming/paris_roubaix.geojson",
    "destination_dir": "classics"
  },
  {
    "race_id": "tdf_2026_s03",
    "source": "incoming/tour2026_03.geojson",
    "destination_dir": "tdf2026"
  }
]
```

For a week tour, repeat entries with the full stage race IDs, such as `vuelta_2026_s01` through `vuelta_2026_s21`, and use the same `destination_dir` for the series.

The converter:

- preserves exactly the number of coordinates in each GeoJSON or GPX track, including repeated points;
- preserves every known elevation and existing KOM/sprint marker; for GPX points without `<ele>`, interpolates elevation from neighboring known points and reports the count;
- calculates cumulative distance from the coordinates and updates only the corresponding race `distance` field;
- uses a 0.5 km centered window for gradients to reduce GPS noise;
- writes normal profile JSON to the race's existing `profileFile`;
- refuses duplicate race entries, missing files, duplicate destinations, and paths outside the repository.

Without `--write`, it reports the planned changes without modifying files.
