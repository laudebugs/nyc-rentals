import type { Page } from "@playwright/test";

/** A valid PMTiles file that holds no tile: a header, an empty index and empty details. */
function emptyTiles(): Buffer {
  const HEADER_BYTES = 127;
  const file = Buffer.alloc(HEADER_BYTES + 3);
  file.write("PMTiles", 0, "ascii");
  file.writeUInt8(3, 7); // the version
  file.writeBigUInt64LE(BigInt(HEADER_BYTES), 8); // the index: one byte that says "no entries"
  file.writeBigUInt64LE(1n, 16);
  file.writeBigUInt64LE(BigInt(HEADER_BYTES + 1), 24); // the details: "{}"
  file.writeBigUInt64LE(2n, 32);
  file.writeBigUInt64LE(BigInt(file.length), 40);
  file.writeBigUInt64LE(BigInt(file.length), 56);
  file.writeUInt8(1, 97); // the index is not compressed
  file.writeUInt8(1, 98); // nor are the tiles
  file.writeUInt8(1, 99); // which are vector tiles
  file.writeUInt8(15, 101); // the closest zoom
  file.write("{}", HEADER_BYTES + 1, "ascii");
  return file;
}

/** Gives the page a map without streets or stops. Returns the addresses of the transit files it asked for. */
export async function stubMap(page: Page): Promise<string[]> {
  const transitFiles: string[] = [];
  const tiles = emptyTiles();
  await page.route("**/map/nyc.pmtiles", (route) =>
    route.fulfill({
      status: 206,
      body: tiles,
      headers: { "content-range": `bytes 0-${tiles.length - 1}/${tiles.length}`, etag: '"empty"' },
    }),
  );
  await page.route("**/map/transit/*.geojson", (route) => {
    transitFiles.push(new URL(route.request().url()).pathname);
    return route.fulfill({ json: { type: "FeatureCollection", features: [] } });
  });
  return transitFiles;
}

/** Makes the map fail, as when its files cannot be reached. */
export async function breakMap(page: Page) {
  await page.route("**/map/**", (route) => route.fulfill({ status: 500 }));
}
