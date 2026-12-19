// The name of a version of the site, such as a demo-shop defect or an A/B variant. Only a
// short code, like the values in track.js: never free text.

// Keep equal to VARIANT_PATTERN in the API (backend/app/attempts.py).
export const VARIANT_PATTERN = /^[a-z0-9][a-z0-9,_-]{0,63}$/;

// The name if it is a valid code, else null.
export const variantCode = name => (typeof name === 'string' && VARIANT_PATTERN.test(name) ? name : null);
