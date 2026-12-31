#!/usr/bin/env python3
"""Generates light, dark, and high-contrast MapLibre style JSON files for NYC Rentals.

Colors match `src/styles/tokens.css`. Output files keep `{origin}` placeholders that
`scripts/map/upload-styles.mjs` rewrites to the target `/map` origin before uploading to R2.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

LABEL_FONT = "Inter Tight Regular"
LABEL_FONT_BOLD = "Inter Tight Bold"

ATTRIBUTION = (
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors '
    "| Transit: MTA, NYC Ferry, Citi Bike"
)

# Palettes mirror src/styles/tokens.css so streets, water, lots, and transit match the app chrome.
PALETTES: dict[str, dict[str, str]] = {
    "light": {
        "map": "#e4e2da",
        "water": "#dfe2e0",
        "street": "#d3d0c6",
        "lot": "#fbfaf6",
        "ink": "#111111",
        "soft": "#5f5e58",
        "bus": "#2f6f8f",
        "rail": "#5a4a8c",
        "ferry": "#00727e",
        "bike": "#4c7a1f",
    },
    "dark": {
        "map": "#1e1e1b",
        "water": "#0c1013",
        "street": "#33322e",
        "lot": "#22221f",
        "ink": "#edece6",
        "soft": "#a9a79e",
        "bus": "#6fb6d6",
        "rail": "#a99ae0",
        "ferry": "#4cc2ce",
        "bike": "#93c45c",
    },
    "light-contrast": {
        "map": "#ffffff",
        "water": "#d5e3ea",
        "street": "#a8a8a8",
        "lot": "#ffffff",
        "ink": "#000000",
        "soft": "#333333",
        "bus": "#1d4f6b",
        "rail": "#3f2e70",
        "ferry": "#005560",
        "bike": "#2f570d",
    },
    "dark-contrast": {
        "map": "#000000",
        "water": "#14252e",
        "street": "#4f4f4f",
        "lot": "#111111",
        "ink": "#ffffff",
        "soft": "#e0e0e0",
        "bus": "#8bd0ef",
        "rail": "#c1b5f5",
        "ferry": "#70dde8",
        "bike": "#b0e07b",
    },
}


def build_style(name: str, palette: dict[str, str]) -> dict:
    return {
        "version": 8,
        "name": f"NYC Rentals ({name})",
        "glyphs": "{origin}/fonts/{fontstack}/{range}.pbf",
        "sources": {
            "protomaps": {
                "type": "vector",
                "url": "pmtiles://{origin}/nyc.pmtiles",
                "attribution": ATTRIBUTION,
            },
            "transit-subway-lines": {
                "type": "geojson",
                "data": "{origin}/transit/subway-lines.geojson",
            },
            "transit-subway-stations": {
                "type": "geojson",
                "data": "{origin}/transit/subway-stations.geojson",
            },
            "transit-bus-routes": {
                "type": "geojson",
                "data": "{origin}/transit/bus-routes.geojson",
            },
            "transit-commuter-rail": {
                "type": "geojson",
                "data": "{origin}/transit/commuter-rail.geojson",
            },
            "transit-ferry": {
                "type": "geojson",
                "data": "{origin}/transit/ferry.geojson",
            },
            "transit-citibike": {
                "type": "geojson",
                "data": "{origin}/transit/citibike.geojson",
            },
        },
        "layers": [
            {"id": "background", "type": "background", "paint": {"background-color": palette["map"]}},
            {
                "id": "water",
                "type": "fill",
                "source": "protomaps",
                "source-layer": "water",
                "paint": {"fill-color": palette["water"]},
            },
            {
                "id": "buildings",
                "type": "fill",
                "source": "protomaps",
                "source-layer": "buildings",
                "minzoom": 13,
                "paint": {"fill-color": palette["lot"], "fill-outline-color": palette["street"]},
            },
            {
                "id": "roads",
                "type": "line",
                "source": "protomaps",
                "source-layer": "roads",
                "paint": {
                    "line-color": palette["street"],
                    "line-width": ["interpolate", ["linear"], ["zoom"], 10, 0.5, 14, 2, 17, 6],
                },
            },
            {
                "id": "transit-bus-routes",
                "type": "line",
                "source": "transit-bus-routes",
                "minzoom": 12,
                "paint": {
                    "line-color": palette["bus"],
                    "line-opacity": 0.65,
                    "line-width": [
                        "match",
                        ["get", "service_class"],
                        "sbs",
                        2.5,
                        "express",
                        2.0,
                        1.2,
                    ],
                },
            },
            {
                "id": "transit-commuter-rail",
                "type": "line",
                "source": "transit-commuter-rail",
                "paint": {
                    "line-color": ["coalesce", ["get", "color"], palette["rail"]],
                    "line-width": 2.2,
                    "line-dasharray": [3, 1.5],
                },
            },
            {
                "id": "transit-ferry-routes",
                "type": "line",
                "source": "transit-ferry",
                "filter": ["==", ["geometry-type"], "LineString"],
                "paint": {
                    "line-color": palette["ferry"],
                    "line-width": 2,
                    "line-dasharray": [2, 2],
                },
            },
            {
                "id": "transit-subway-lines",
                "type": "line",
                "source": "transit-subway-lines",
                "paint": {
                    "line-color": ["coalesce", ["get", "color"], palette["ink"]],
                    "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.8, 14, 3.2],
                },
            },
            {
                "id": "transit-ferry-terminals",
                "type": "circle",
                "source": "transit-ferry",
                "filter": ["==", ["geometry-type"], "Point"],
                "minzoom": 11,
                "paint": {
                    "circle-radius": 5,
                    "circle-color": palette["ferry"],
                    "circle-stroke-color": palette["map"],
                    "circle-stroke-width": 1.5,
                },
            },
            {
                "id": "transit-citibike-stations",
                "type": "circle",
                "source": "transit-citibike",
                "minzoom": 14,
                "paint": {
                    "circle-radius": 3.5,
                    "circle-color": palette["bike"],
                    "circle-stroke-color": palette["map"],
                    "circle-stroke-width": 1,
                },
            },
            {
                "id": "transit-subway-stations",
                "type": "circle",
                "source": "transit-subway-stations",
                "minzoom": 12,
                "paint": {
                    "circle-radius": ["interpolate", ["linear"], ["zoom"], 12, 3.5, 15, 5.5],
                    "circle-color": palette["lot"],
                    "circle-stroke-color": palette["ink"],
                    "circle-stroke-width": 1.8,
                },
            },
            {
                "id": "place-labels",
                "type": "symbol",
                "source": "protomaps",
                "source-layer": "places",
                "layout": {
                    "text-field": ["get", "name"],
                    "text-font": [LABEL_FONT_BOLD],
                    "text-size": ["interpolate", ["linear"], ["zoom"], 10, 11, 15, 14],
                },
                "paint": {
                    "text-color": palette["ink"],
                    "text-halo-color": palette["map"],
                    "text-halo-width": 1.5,
                },
            },
            {
                "id": "road-labels",
                "type": "symbol",
                "source": "protomaps",
                "source-layer": "roads",
                "minzoom": 13,
                "layout": {
                    "symbol-placement": "line",
                    "text-field": ["get", "name"],
                    "text-font": [LABEL_FONT],
                    "text-size": 11,
                },
                "paint": {
                    "text-color": palette["soft"],
                    "text-halo-color": palette["map"],
                    "text-halo-width": 1.2,
                },
            },
        ],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Build MapLibre style JSON files for NYC Rentals.")
    parser.add_argument("--out-dir", default=".wrangler/r2/styles", help="Directory for generated style JSON files.")
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    for name, palette in PALETTES.items():
        style = build_style(name, palette)
        out_path = out_dir / f"{name}.json"
        out_path.write_text(json.dumps(style, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {len(PALETTES)} MapLibre styles to {out_dir}")


if __name__ == "__main__":
    main()
