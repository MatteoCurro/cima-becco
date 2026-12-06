import { defineConfig } from 'vitest/config';

// Local, opt-in proof. Node filesystem access and third-party GPX inputs stay out of public CI.
export default defineConfig({
  test: { environment: 'jsdom', include: ['tests/fixtures/trailTitleRealProof.test.ts'] },
});
