import { describe, expect, it, vi } from 'vitest';
import { isStaleModuleError, tryAutoRecoverStaleModule } from '../ErrorBoundary';

function createMemoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

describe('ErrorBoundary stale-module recovery', () => {
  it('identifies Vite dynamic import and ESM missing-export errors accurately', () => {
    expect(isStaleModuleError(new Error('Failed to fetch dynamically imported module: /src/pages/TeamProfilePage.tsx'))).toBe(true);
    expect(
      isStaleModuleError(
        new SyntaxError("The requested module '/src/data/teamData.ts' does not provide an export named 'getTeamCarUrl'"),
      ),
    ).toBe(true);
    expect(isStaleModuleError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isStaleModuleError(new TypeError("Cannot read properties of undefined (reading 'map')"))).toBe(false);
    expect(isStaleModuleError(null)).toBe(false);
  });

  it('triggers a single reload and enforces the 15s cooldown window', () => {
    const storage = createMemoryStorage();
    const reload = vi.fn();

    const firstRecovered = tryAutoRecoverStaleModule(
      new Error('Failed to fetch dynamically imported module: /chunk.js'),
      { now: 100_000, storage, reload, forceInTest: true },
    );
    expect(firstRecovered).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);

    // Repeated crash 4s later within cooldown must NOT loop-reload
    const secondRecovered = tryAutoRecoverStaleModule(
      new Error("does not provide an export named 'getDriverPortraitUrl'"),
      { now: 104_000, storage, reload, forceInTest: true },
    );
    expect(secondRecovered).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);

    // After cooldown expires (>15s), recovery can fire once again
    const thirdRecovered = tryAutoRecoverStaleModule(
      new Error('Loading chunk 42 failed.'),
      { now: 120_000, storage, reload, forceInTest: true },
    );
    expect(thirdRecovered).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('never triggers reload for unrelated runtime errors', () => {
    const storage = createMemoryStorage();
    const reload = vi.fn();

    const recovered = tryAutoRecoverStaleModule(
      new TypeError('undefined is not a function'),
      { now: 100_000, storage, reload, forceInTest: true },
    );
    expect(recovered).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});
