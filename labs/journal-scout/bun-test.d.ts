// The project has no bun-types; this is the small part of bun:test the scout tests use,
// so `tsc --noEmit` (bun run check) type-checks the test files too.
declare module "bun:test" {
  interface Matchers {
    not: Matchers;
    toBe(v: unknown): void;
    toEqual(v: unknown): void;
    toContain(v: unknown): void;
    toMatch(v: RegExp | string): void;
    toBeTrue(): void;
    toBeFalse(): void;
    toHaveLength(n: number): void;
    toBeGreaterThan(n: number): void;
  }
  export function describe(name: string, fn: () => void): void;
  export function test(name: string, fn: () => void | Promise<void>): void;
  export function expect(v: unknown): Matchers;
}
