#!/usr/bin/env python3
import argparse
import bisect
import copy
import json
import math
import shutil
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

EARTH_RADIUS_KM = 6371.0088
GRADIENT_WINDOW_KM = 0.5
KM_PRECISION = 3


def require(condition, message):
    if not condition:
        raise ValueError(message)


def segment_km(a, b):
    lon1, lat1 = a[:2]
    lon2, lat2 = b[:2]
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = phi2 - phi1
    dlambda = math.radians(lon2 - lon1)
    h = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return EARTH_RADIUS_KM * 2 * math.asin(math.sqrt(h))


def elevation_at(cumulative, elevations, distance):
    if distance <= 0:
        return elevations[0]
    if distance >= cumulative[-1]:
        return elevations[-1]
    index = bisect.bisect_right(cumulative, distance)
    while index < len(cumulative) and cumulative[index] == cumulative[index - 1]:
        index += 1
    if index == 0:
        return elevations[0]
    x0, x1 = cumulative[index - 1], cumulative[index]
    y0, y1 = elevations[index - 1], elevations[index]
    if x1 <= x0:
        return y1
    return y0 + (y1 - y0) * (distance - x0) / (x1 - x0)


def nearest_index(values, target):
    require(bool(values), "Cannot find a position in an empty profile")
    index = bisect.bisect_left(values, target)
    candidates = [i for i in (index - 1, index) if 0 <= i < len(values)]
    return min(candidates, key=lambda i: abs(values[i] - target))


def clean_number(value):
    return 0.0 if value == 0 else value


def read_coordinates(path):
    document = json.loads(path.read_text())
    require(isinstance(document, dict), f"{path}: expected a GeoJSON object")
    if document.get("type") == "FeatureCollection":
        features = document.get("features", [])
        require(len(features) == 1, f"{path}: expected exactly one GeoJSON feature")
        geometry = features[0].get("geometry", {})
    elif document.get("type") == "Feature":
        geometry = document.get("geometry", {})
    elif document.get("type") == "LineString":
        geometry = document
    else:
        raise ValueError(f"{path}: expected a GeoJSON FeatureCollection, Feature, or LineString")
    require(geometry.get("type") == "LineString", f"{path}: expected LineString geometry")
    coordinates = geometry.get("coordinates")
    require(isinstance(coordinates, list) and len(coordinates) >= 2, f"{path}: expected at least two coordinates")
    for coordinate in coordinates:
        require(isinstance(coordinate, list) and len(coordinate) >= 3, f"{path}: coordinates need longitude, latitude, and elevation")
        require(all(isinstance(value, (int, float)) and math.isfinite(value) for value in coordinate[:3]), f"{path}: non-numeric coordinate")
    return coordinates


def read_gpx_coordinates(path):
    root = ET.parse(path).getroot()
    coordinates = []
    for element in root.iter():
        if element.tag.rsplit("}", 1)[-1] != "trkpt":
            continue
        lon = element.attrib.get("lon")
        lat = element.attrib.get("lat")
        require(lon is not None and lat is not None, f"{path}: track point is missing longitude or latitude")
        try:
            lon_value, lat_value = float(lon), float(lat)
        except ValueError:
            raise ValueError(f"{path}: non-numeric track point coordinate")
        require(math.isfinite(lon_value) and math.isfinite(lat_value), f"{path}: non-finite track point coordinate")
        elevation = None
        for child in element:
            if child.tag.rsplit("}", 1)[-1] == "ele" and child.text is not None:
                try:
                    elevation = float(child.text)
                except ValueError:
                    raise ValueError(f"{path}: non-numeric elevation")
                require(math.isfinite(elevation), f"{path}: non-finite elevation")
                break
        coordinates.append([lon_value, lat_value, elevation])
    require(len(coordinates) >= 2, f"{path}: expected at least two track points")
    cumulative = [0.0]
    for a, b in zip(coordinates, coordinates[1:]):
        cumulative.append(cumulative[-1] + segment_km(a, b))
    known = [(index, point[2]) for index, point in enumerate(coordinates) if point[2] is not None]
    require(bool(known), f"{path}: no known elevations to interpolate from")
    known_indices = [index for index, _ in known]
    missing_count = 0
    for index, point in enumerate(coordinates):
        if point[2] is not None:
            continue
        missing_count += 1
        position = bisect.bisect_left(known_indices, index)
        previous = position - 1
        following = position
        if previous < 0:
            value = known[0][1]
        elif following >= len(known):
            value = known[-1][1]
        else:
            left_index, left_elevation = known[previous]
            right_index, right_elevation = known[following]
            left_distance = cumulative[left_index]
            right_distance = cumulative[right_index]
            if right_distance > left_distance:
                fraction = (cumulative[index] - left_distance) / (right_distance - left_distance)
            else:
                fraction = (index - left_index) / (right_index - left_index)
            fraction = max(0.0, min(1.0, fraction))
            value = left_elevation + (right_elevation - left_elevation) * fraction
        point[2] = clean_number(round(value, 3))
    return coordinates, missing_count


def read_track(path):
    if path.suffix.lower() == ".gpx":
        return read_gpx_coordinates(path)
    return read_coordinates(path), 0


def convert_profile(coordinates, old_profile):
    require(isinstance(old_profile, list) and old_profile, "Existing profile must be a non-empty JSON array")
    old_total = old_profile[-1].get("km")
    require(isinstance(old_total, (int, float)) and old_total > 0, "Existing profile has an invalid final distance")
    old_distances = [point["km"] for point in old_profile]
    cumulative = [0.0]
    for a, b in zip(coordinates, coordinates[1:]):
        cumulative.append(cumulative[-1] + segment_km(a, b))
    total = cumulative[-1]
    require(total > 0, "GeoJSON track has zero length")
    elevations = [coordinate[2] for coordinate in coordinates]
    old_markers = []
    for old_point in old_profile:
        fraction = old_point["km"] / old_total
        for kind in ("kom", "sprint"):
            if kind in old_point:
                marker = copy.deepcopy(old_point[kind])
                require(isinstance(marker, list), f"Existing {kind} marker must be a list")
                old_markers.append((fraction, kind, marker))

    points = []
    for index, (coordinate, distance) in enumerate(zip(coordinates, cumulative)):
        if index == 0:
            gradient = 0.0
        else:
            low = max(0.0, distance - GRADIENT_WINDOW_KM / 2)
            high = min(total, distance + GRADIENT_WINDOW_KM / 2)
            if high - low < 0.001:
                gradient = 0.0
            else:
                rise = elevation_at(cumulative, elevations, high) - elevation_at(cumulative, elevations, low)
                gradient = clean_number(round(rise / (high - low) / 10, 1))
        old_index = nearest_index(old_distances, distance / total * old_total)
        points.append({
            "km": clean_number(round(distance, KM_PRECISION)),
            "elevation": coordinate[2],
            "gradient": gradient,
            "surface": old_profile[old_index].get("surface", "road"),
        })

    marker_count = 0
    for fraction, kind, marker in old_markers:
        index = nearest_index(cumulative, fraction * total)
        points[index].setdefault(kind, []).extend(marker)
        marker_count += len(marker)

    require(len(points) == len(coordinates), "Converted point count differs from GeoJSON")
    require([point["elevation"] for point in points] == elevations, "Converted elevations differ from GeoJSON")
    require(all(points[i]["km"] <= points[i + 1]["km"] for i in range(len(points) - 1)), "Converted distances are not monotonic")
    require(points[-1]["km"] == clean_number(round(total, KM_PRECISION)), "Converted final distance is invalid")
    require(all(math.isfinite(point["gradient"]) for point in points), "Converted gradient is not finite")
    require(sum(len(point.get("kom", [])) + len(point.get("sprint", [])) for point in points) == marker_count, "Markers were not preserved")
    return points, marker_count


def repo_path(repo, value):
    repo = repo.resolve()
    path = Path(value)
    candidate = path.resolve() if path.is_absolute() else (repo / path).resolve()
    try:
        candidate.relative_to(repo)
    except ValueError:
        raise ValueError(f"Path must be inside the repository: {value}")
    return candidate


def profile_path(repo, race):
    profiles_dir = (repo / "data/profiles").resolve()
    path = (profiles_dir / race["profileFile"]).resolve()
    try:
        path.relative_to(profiles_dir)
    except ValueError:
        raise ValueError(f"Profile path escapes data/profiles: {race['profileFile']}")
    return path


def load_entries(manifest_path):
    document = json.loads(manifest_path.read_text())
    entries = document if isinstance(document, list) else document.get("races") if isinstance(document, dict) else None
    require(isinstance(entries, list) and entries, "Manifest must be a non-empty array or an object with a races array")
    for entry in entries:
        require(isinstance(entry, dict), "Each manifest entry must be an object")
        require(isinstance(entry.get("race_id"), str) and entry["race_id"], "Each entry needs a race_id")
        require(isinstance(entry.get("source"), str) and entry["source"], "Each entry needs a source")
        if "destination_dir" in entry:
            require(isinstance(entry["destination_dir"], str) and entry["destination_dir"], "destination_dir must be a non-empty string")
    return entries


def prepare(repo, entries):
    races_path = repo / "data/races.json"
    races = json.loads(races_path.read_text())
    race_by_id = {race["id"]: race for race in races}
    require(len(race_by_id) == len(races), "data/races.json contains duplicate race IDs")
    prepared = []
    seen_races = set()
    seen_sources = set()
    seen_destinations = set()
    seen_profiles = set()
    for entry in entries:
        race_id = entry["race_id"]
        require(race_id in race_by_id, f"Unknown race ID: {race_id}")
        require(race_id not in seen_races, f"Race appears more than once: {race_id}")
        seen_races.add(race_id)
        race = race_by_id[race_id]
        source = repo_path(repo, entry["source"])
        require(source.is_file(), f"Source file does not exist: {source}")
        require(source not in seen_sources, f"Source file appears more than once: {source}")
        seen_sources.add(source)
        destination = None
        if "destination_dir" in entry:
            destination_dir = repo_path(repo, entry["destination_dir"])
            destination = destination_dir / source.name
            require(destination != source, f"Source and destination are identical: {source}")
            require(not destination.exists(), f"Destination already exists: {destination}")
            require(destination not in seen_destinations, f"Destination appears more than once: {destination}")
            seen_destinations.add(destination)
        target_profile = profile_path(repo, race)
        require(target_profile.is_file(), f"Profile does not exist: {target_profile}")
        require(target_profile not in seen_profiles, f"Profile is targeted more than once: {target_profile}")
        seen_profiles.add(target_profile)
        old_profile = json.loads(target_profile.read_text())
        coordinates, imputed_elevations = read_track(source)
        points, marker_count = convert_profile(coordinates, old_profile)
        new_race = copy.deepcopy(race)
        new_race["distance"] = points[-1]["km"]
        prepared.append({
            "race": race,
            "new_race": new_race,
            "source": source,
            "destination": destination,
            "profile_path": target_profile,
            "points": points,
            "coordinates": coordinates,
            "imputed_elevations": imputed_elevations,
            "marker_count": marker_count,
        })
    return races_path, races, prepared


def write_outputs(races_path, races, prepared):
    updates = {item["race"]["id"]: item["new_race"] for item in prepared}
    new_races = [updates.get(race["id"], race) for race in races]
    for item in prepared:
        item["profile_path"].write_text(json.dumps(item["points"], ensure_ascii=False, indent=2) + "\n")
    races_path.write_text(json.dumps(new_races, ensure_ascii=False, indent=2) + "\n")
    for item in prepared:
        destination = item["destination"]
        if destination is not None:
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.move(str(item["source"]), str(destination))
    for item in prepared:
        saved = json.loads(item["profile_path"].read_text())
        require(len(saved) == len(item["coordinates"]), f"Saved point count mismatch: {item['profile_path']}")
        require([point["elevation"] for point in saved] == [coordinate[2] for coordinate in item["coordinates"]], f"Saved elevation mismatch: {item['profile_path']}")
    json.loads(races_path.read_text())


def run(repo, manifest_path, write):
    entries = load_entries(manifest_path)
    races_path, races, prepared = prepare(repo, entries)
    total_points = 0
    for item in prepared:
        race = item["race"]
        total_points += len(item["points"])
        destination = f"; move to {item['destination'].relative_to(repo)}" if item["destination"] is not None else ""
        imputed = f"; imputed_elevations={item['imputed_elevations']}" if item["imputed_elevations"] else ""
        print(f"{race['id']}: {len(item['points'])} points; distance {race['distance']} -> {item['new_race']['distance']} km; markers={item['marker_count']}{imputed}{destination}")
    print(f"Prepared {len(prepared)} races with {total_points} exact source/output points")
    if write:
        write_outputs(races_path, races, prepared)
        print(f"Wrote {len(prepared)} profiles and updated {races_path.relative_to(repo)}")
    else:
        print("Dry run only; pass --write to apply changes")


def main():
    parser = argparse.ArgumentParser(description="Convert GeoJSON/GPX tracks into existing cycling profile JSON files using a race manifest.")
    parser.add_argument("manifest", type=Path, help="JSON array of race_id, source, and optional destination_dir entries")
    parser.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[1], help="Repository root; defaults to the script's repository")
    parser.add_argument("--write", action="store_true", help="Write profiles and race distances; without this flag, only report a dry run")
    args = parser.parse_args()
    try:
        run(args.repo.resolve(), args.manifest.resolve(), args.write)
    except (OSError, ValueError, json.JSONDecodeError, ET.ParseError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
