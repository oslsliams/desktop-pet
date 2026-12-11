// The Aptabase app key for Kile's anonymous usage stats (see src/main/usage.ts).
// Get it from aptabase.com → your app → Instructions. It looks like "A-US-1234567890".
// App keys aren't secret (every analytics SDK ships them inside the app).
// Empty = stats are switched off entirely, and Kile never asks.
// For testing: KILE_APTABASE_KEY in the environment overrides this.
export const APTABASE_APP_KEY = process.env.KILE_APTABASE_KEY || "A-US-9523234557";
