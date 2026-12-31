#!/usr/bin/env bash
# Extracts a Protomaps basemap PMTiles archive for the NYC bounding box.
# Usage:
#   BBOX=-74.30,40.48,-73.68,40.93 OUT=nyc.pmtiles scripts/map/extract.sh 20261221
set -euo pipefail

BUILD_DATE="${1:-}"
if [[ -z "${BUILD_DATE}" ]]; then
  echo "Usage: [BBOX=west,south,east,north] [OUT=nyc.pmtiles] scripts/map/extract.sh <YYYYMMDD>" >&2
  exit 1
fi

BBOX="${BBOX:--74.30,40.48,-73.68,40.93}"
OUT="${OUT:-nyc.pmtiles}"
BUCKET="${MAP_BUCKET:-nyc-rentals-map}"
SOURCE_URL="https://build.protomaps.com/${BUILD_DATE}.pmtiles"

if ! command -v pmtiles >/dev/null 2>&1; then
  echo "pmtiles CLI is required. Install it from https://github.com/protomaps/go-pmtiles/releases" >&2
  exit 1
fi

echo "Extracting NYC tiles (${BBOX}) from ${SOURCE_URL} -> ${OUT}"
pmtiles extract "${SOURCE_URL}" "${OUT}" --bbox="${BBOX}"

echo "Done: $(ls -lh "${OUT}")"
echo "Upload locally:  pnpm exec wrangler r2 object put ${BUCKET}/nyc.pmtiles --file ${OUT} --content-type application/octet-stream --local"
echo "Upload remotely (after owner approval): pnpm exec wrangler r2 object put ${BUCKET}/nyc.pmtiles --file ${OUT} --content-type application/octet-stream --remote"
