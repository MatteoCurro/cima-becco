import { defineConfig } from 'vitest/config';

// Local, opt-in proofs. Keep Node files and third-party GPX inputs out of browser CI.
export default defineConfig({
  test: { environment: 'jsdom', include: [
    'tests/fixtures/trailTitleCatalogProof.test.ts',
    'tests/fixtures/trailTitleRealProof.test.ts',
  ] },
});
