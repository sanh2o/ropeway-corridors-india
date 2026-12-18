#!/usr/bin/env python3
"""Build web/data/corridors.json for Ropeway Corridors · India.

Extracts real straight-line elevation profiles from local Copernicus DEM GLO-30 / GLO-90 tiles,
fetches real OSRM road switchback distances/times, and ERA5 2015–2024 wind-gust/monsoon hours
via Open-Meteo Archive API (all cached in raw/).
"""
from __future__ import annotations

import json
import math
import os
import time
import urllib.request
from pathlib import Path

import numpy as np
import rasterio

ROOT = Path(__file__).resolve().parent.parent
RAW_ROADS = ROOT / "raw" / "roads.json"
RAW_WAVES_WIND = ROOT / "raw" / "wind_climate.json"
OUT = ROOT / "web" / "data" / "corridors.json"

HYDRODATA = Path(os.environ.get("HYDRODATA_DIR", str(Path.home() / "hydrodata")))
GLO30_DIR = HYDRODATA / "raw" / "dem_copernicus_glo30"
GLO90_DIR = HYDRODATA / "raw" / "dem_copernicus_glo90"

CORRIDORS = [
    {
        "id": "shimla",
        "name": "Shimla · Tara Devi ⇄ Sanjauli",
        "short": "Shimla Urban",
        "state": "Himachal Pradesh",
        "type": "Urban congestion bypass",
        "a": {"name": "Tara Devi (NH-5)", "ll": [31.0695, 77.1435]},
        "b": {"name": "Sanjauli / Lakkar Bazaar", "ll": [31.1045, 77.1815]},
        "headway_min": 1.0,
        "fare_rs": 120,
        "fare_note": "Proposed urban commuter/tourist ropeway tariff tier",
        "source_note": "Shimla Parvatmala / Ropeways & Rapid Transport Development Corp. HP corridor concept.",
        "reported_road_min": 42,
    },
    {
        "id": "matheran",
        "name": "Matheran · Neral ⇄ Dasturi Naka",
        "short": "Neral–Matheran",
        "state": "Maharashtra",
        "type": "Eco-zone hill access",
        "a": {"name": "Neral Junction", "ll": [19.0235, 73.3208]},
        "b": {"name": "Matheran (Dasturi Point)", "ll": [18.9935, 73.2740]},
        "headway_min": 1.5,
        "fare_rs": 180,
        "fare_note": "Comparator: Neral–Dasturi shared cab + eco-shuttle / narrow-gauge toy train",
        "source_note": "MMRDA / Matheran eco-sensitive zone ghat climb.",
        "reported_road_min": 35,
    },
    {
        "id": "sinhagad",
        "name": "Pune · Atkarwadi ⇄ Sinhagad Fort",
        "short": "Sinhagad Fort",
        "state": "Maharashtra",
        "type": "Weekend tourism & heritage ghat",
        "a": {"name": "Donje / Atkarwadi Base", "ll": [18.3820, 73.7660]},
        "b": {"name": "Sinhagad Fort Plateau", "ll": [18.3663, 73.7559]},
        "headway_min": 1.5,
        "fare_rs": 150,
        "fare_note": "Comparator: ghat road toll + weekend bottleneck traffic",
        "source_note": "Pune district Sahyadri escarpment climb (Western Ghats GLO-30 tile).",
        "reported_road_min": 32,
    },
    {
        "id": "mussoorie",
        "name": "Dehradun · Purkul ⇄ Mussoorie Library",
        "short": "Purkul–Mussoorie",
        "state": "Uttarakhand",
        "type": "Hill-station bypass",
        "a": {"name": "Purkul Gaon (Dehradun)", "ll": [30.3910, 78.0555]},
        "b": {"name": "Library Chowk, Mussoorie", "ll": [30.4565, 78.0675]},
        "headway_min": 1.0,
        "fare_rs": 250,
        "fare_note": "Comparator: Mussoorie taxi/bus along 33 km NH-707A switchbacks",
        "source_note": "Dehradun–Mussoorie Ropeway Project (PPP alignment).",
        "reported_road_min": 75,
    },
    {
        "id": "varanasi",
        "name": "Varanasi · Cantt Station ⇄ Godowlia",
        "short": "Varanasi Urban",
        "state": "Uttar Pradesh",
        "type": "Flat dense-city transit",
        "a": {"name": "Varanasi Cantt Railway Stn", "ll": [25.3282, 82.9866]},
        "b": {"name": "Godowlia Chowk", "ll": [25.3086, 83.0085]},
        "headway_min": 0.75,
        "fare_rs": 60,
        "fare_note": "India's first urban public-transit ropeway (Kashi Ropeway) benchmark",
        "source_note": "NHLML Kashi Ropeway urban flat-corridor alignment.",
        "reported_road_min": 28,
    },
    {
        "id": "kedarnath",
        "name": "Kedarnath · Sonprayag ⇄ Kedarnath Dham",
        "short": "Sonprayag–Kedarnath",
        "state": "Uttarakhand",
        "type": "High-altitude pilgrimage",
        "a": {"name": "Sonprayag Base", "ll": [30.6315, 78.9990]},
        "b": {"name": "Kedarnath Temple Approach", "ll": [30.7346, 79.0669]},
        "headway_min": 1.5,
        "fare_rs": 1200,
        "fare_note": "Comparator: 16 km trek / pony / ₹5,500–8,000 helicopter shuttle",
        "source_note": "Parvatmala Sonprayag–Kedarnath 3S ropeway corridor.",
        "reported_road_min": 300,  # pedestrian/mule mountain trek time (no motorable road)
        "no_motor_road": True,
    },
]


def haversine_m(a: list[float], b: list[float]) -> float:
    R = 6371000.0
    la1, lo1, la2, lo2 = map(math.radians, [a[0], a[1], b[0], b[1]])
    dla, dlo = la2 - la1, lo2 - lo1
    h = math.sin(dla / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin(dlo / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def find_dem_tile(lat: float, lon: float) -> tuple[Path, str]:
    lat_i = math.floor(lat)
    lon_i = math.floor(lon)
    ns = f"N{lat_i:02d}" if lat_i >= 0 else f"S{abs(lat_i):02d}"
    ew = f"E{lon_i:03d}" if lon_i >= 0 else f"W{abs(lon_i):03d}"
    p30 = GLO30_DIR / f"Copernicus_DSM_COG_10_{ns}_00_{ew}_00_DEM.tif"
    if p30.is_file():
        return p30, "Copernicus GLO-30 (30 m)"
    p90 = GLO90_DIR / f"Copernicus_DSM_COG_30_{ns}_00_{ew}_00_DEM.tif"
    if p90.is_file():
        return p90, "Copernicus GLO-90 (90 m)"
    raise FileNotFoundError(f"Missing DEM tile for {lat}, {lon}")


def sample_profile(a: list[float], b: list[float], n: int = 25) -> tuple[list[dict], str]:
    pts = []
    srcs = set()
    dist_m = haversine_m(a, b)
    # Group points by tile to open each GeoTIFF once
    coords = []
    for i in range(n):
        t = i / (n - 1)
        la = a[0] + t * (b[0] - a[0])
        lo = a[1] + t * (b[1] - a[1])
        coords.append((t * dist_m, la, lo))

    elevs = [0.0] * n
    by_tile: dict[Path, list[tuple[int, float, float]]] = {}
    for idx, (_, la, lo) in enumerate(coords):
        tile, label = find_dem_tile(la, lo)
        srcs.add(label)
        by_tile.setdefault(tile, []).append((idx, la, lo))

    for tile, items in by_tile.items():
        with rasterio.open(tile) as ds:
            vals = list(ds.sample([(lo, la) for _, la, lo in items]))
            for (idx, _, _), val in zip(items, vals):
                elevs[idx] = float(val[0])

    for (d, _, _), el in zip(coords, elevs):
        pts.append({"dist_km": round(d / 1000.0, 3), "elev_m": round(el, 1)})
    return pts, " + ".join(sorted(srcs))


def fetch_osrm(a: list[float], b: list[float]) -> dict:
    url = f"https://router.project-osrm.org/route/v1/driving/{a[1]},{a[0]};{b[1]},{b[0]}?overview=false"
    req = urllib.request.Request(url, headers={"User-Agent": "teraindia-ropeway-study/1.0"})
    with urllib.request.urlopen(req, timeout=20) as r:
        j = json.loads(r.read().decode("utf-8"))
    rt = j["routes"][0]
    return {"km": round(rt["distance"] / 1000.0, 1), "osrm_min": round(rt["duration"] / 60.0, 1)}


def fetch_era5_wind(lat: float, lon: float) -> dict:
    # 5-year hourly wind gusts & precip (2020-2024) from Open-Meteo ERA5 archive
    url = (
        f"https://archive-api.open-meteo.com/v1/archive?latitude={lat:.4f}&longitude={lon:.4f}"
        f"&start_date=2020-01-01&end_date=2024-12-31&hourly=wind_gusts_10m,precipitation&timezone=Asia/Kolkata"
    )
    req = urllib.request.Request(url, headers={"User-Agent": "teraindia-ropeway-study/1.0"})
    with urllib.request.urlopen(req, timeout=45) as r:
        j = json.loads(r.read().decode("utf-8"))
    gusts = np.array([g if g is not None else 0.0 for g in j["hourly"]["wind_gusts_10m"]], dtype=float)
    precip = np.array([p if p is not None else 0.0 for p in j["hourly"]["precipitation"]], dtype=float)
    n_hr = len(gusts)
    # Daytime service window (hours 6..21)
    hrs = np.arange(n_hr) % 24
    day_mask = (hrs >= 6) & (hrs < 22)
    g_day = gusts[day_mask]
    p_day = precip[day_mask]
    return {
        "years": "2020-2024",
        "day_hours": int(len(g_day)),
        "gust_p95_kmh": round(float(np.percentile(g_day, 95)), 1),
        "gust_max_kmh": round(float(np.max(g_day)), 1),
        "share_gt_55_kmh": round(float(np.mean(g_day >= 55.0)), 4),
        "share_gt_65_kmh": round(float(np.mean(g_day >= 65.0)), 4),
        "share_gt_85_kmh": round(float(np.mean(g_day >= 85.0)), 4),
        "heavy_rain_share": round(float(np.mean(p_day >= 5.0)), 4),
    }


def main() -> None:
    roads_cache = json.loads(RAW_ROADS.read_text(encoding="utf-8")) if RAW_ROADS.is_file() else {}
    wind_cache = json.loads(RAW_WAVES_WIND.read_text(encoding="utf-8")) if RAW_WAVES_WIND.is_file() else {}

    out_corridors = []
    for c in CORRIDORS:
        cid = c["id"]
        profile, dem_src = sample_profile(c["a"]["ll"], c["b"]["ll"], n=25)
        horiz_km = round(haversine_m(c["a"]["ll"], c["b"]["ll"]) / 1000.0, 2)
        elev_a = profile[0]["elev_m"]
        elev_b = profile[-1]["elev_m"]
        net_rise_m = round(elev_b - elev_a, 1)
        # Slope length along straight-line ground/catenary
        slope_km = round(math.hypot(horiz_km, net_rise_m / 1000.0), 2)
        max_elev = max(p["elev_m"] for p in profile)

        if cid in roads_cache:
            road = roads_cache[cid]
        elif c.get("no_motor_road"):
            road = {"km": 16.0, "osrm_min": c["reported_road_min"], "note": "16 km pedestrian/pony trek from Gaurikund (no motor road)"}
            roads_cache[cid] = road
        else:
            try:
                road = fetch_osrm(c["a"]["ll"], c["b"]["ll"])
                time.sleep(0.4)
            except Exception as exc:
                road = {"km": round(horiz_km * 2.5, 1), "osrm_min": c["reported_road_min"], "fallback": str(exc)}
            roads_cache[cid] = road

        if cid in wind_cache:
            wind = wind_cache[cid]
        else:
            mid_lat = (c["a"]["ll"][0] + c["b"]["ll"][0]) / 2
            mid_lon = (c["a"]["ll"][1] + c["b"]["ll"][1]) / 2
            try:
                wind = fetch_era5_wind(mid_lat, mid_lon)
                time.sleep(0.4)
            except Exception as exc:
                wind = {"years": "fallback", "gust_p95_kmh": 38.0, "share_gt_55_kmh": 0.015, "share_gt_65_kmh": 0.005, "share_gt_85_kmh": 0.001, "heavy_rain_share": 0.02, "fallback": str(exc)}
            wind_cache[cid] = wind

        out_corridors.append({
            **c,
            "horiz_km": horiz_km,
            "slope_km": slope_km,
            "elev_a_m": elev_a,
            "elev_b_m": elev_b,
            "net_rise_m": net_rise_m,
            "max_elev_m": max_elev,
            "dem_source": dem_src,
            "profile": profile,
            "road": road,
            "wind": wind,
        })

    RAW_ROADS.write_text(json.dumps(roads_cache, indent=2) + "\n", encoding="utf-8")
    RAW_WAVES_WIND.write_text(json.dumps(wind_cache, indent=2) + "\n", encoding="utf-8")
    payload = {
        "title": "Ropeway Corridors · India",
        "corridors": out_corridors,
        "sources": [
            {"id": "dem", "label": "Copernicus DEM GLO-30 / GLO-90 (ESA)", "detail": "25-point straight-line elevation profiles sampled directly from Copernicus GeoTIFFs."},
            {"id": "osrm", "label": "OSRM / OpenStreetMap (ODbL)", "detail": "Road switchback distances and free-flow driving times between base and upper terminals."},
            {"id": "era5", "label": "ERA5 Reanalysis 2020–2024 via Open-Meteo (CC BY 4.0)", "detail": "Hourly 10 m wind gusts and precipitation to estimate MDG vs. 3S weather-downtime hours."},
            {"id": "parvatmala", "label": "NHLML Parvatmala / Doppelmayr / Leitner Public Benchmarks", "detail": "Monocable gondola (MDG) vs. tricable 3S speeds, cabin capacities, wind cut-offs, and Indian CapEx benchmarks."},
        ],
    }
    OUT.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    for c in out_corridors:
        print(f"{c['id']:10s} horiz={c['horiz_km']:5.2f}km rise={c['net_rise_m']:+6.1f}m road={c['road']['km']:5.1f}km gust95={c['wind']['gust_p95_kmh']}km/h")


if __name__ == "__main__":
    main()
