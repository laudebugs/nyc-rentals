import type { Day } from "./days";

/** The day in New York, wherever the person is. */
export const todayInNewYork = (): Day => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
