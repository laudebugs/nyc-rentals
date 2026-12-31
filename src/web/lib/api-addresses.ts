export const MANAGERS_API_ADDRESS = "/api/managers";

export const buildingApiAddress = (bbl: string): string => `/api/buildings/${encodeURIComponent(bbl)}`;

export const managerApiAddress = (slug: string): string => `${MANAGERS_API_ADDRESS}/${encodeURIComponent(slug)}`;
