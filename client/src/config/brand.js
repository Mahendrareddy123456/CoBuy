/**
 * Centralized branding configuration.
 * Defaults to CoBuy; set VITE_BRAND_NAME=SplitMate in client/.env to switch labels globally.
 */
export const BRAND = Object.freeze({
  name: import.meta.env.VITE_BRAND_NAME || 'CoBuy',
  tagline: import.meta.env.VITE_BRAND_TAGLINE || "Don't Buy Alone. Split the Deal.",
  reference: 'SplitMate UI Concept',
});
