// What tests/unit/guard.test.ts and tests/unit/packages.test.ts both read
// from a source file: its imports.

/**
 * Static imports and re-exports, which may span lines; side-effect and dynamic
 * imports. Group 1 is `type ` on a type-only import; the specifier is group 2
 * (import/export … from) or group 3 (side-effect or dynamic).
 */
export const importRe = /\b(?:import|export)\s+(type\s+)?[^'";]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(?\s*['"]([^'"]+)['"]/g;

/** The package a bare specifier names: `@scope/name` or `name`, without a subpath. */
export function packageName(spec: string): string {
  const parts = spec.split('/');
  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}
