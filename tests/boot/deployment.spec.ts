import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('Vercel has an explicit, reproducible static build contract', () => {
  const config = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
    framework?: null;
    installCommand?: string;
    buildCommand?: string;
    outputDirectory?: string;
    rewrites?: { source: string; destination: string }[];
  };
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
    engines?: { node?: string };
  };

  expect(config.framework).toBeNull();
  expect(config.installCommand).toBe('npm ci');
  expect(config.buildCommand).toBe('npm run build:web');
  expect(config.outputDirectory).toBe('dist');
  expect(config.rewrites?.[0]?.destination).toBe('/index.html');
  expect(config.rewrites?.[0]?.source).toContain('(?!.*');
  // Node 24 is pinned by `ts-fsrs` 6.0.1, whose engines field requires
  // `node >= 24.0.0` (see docs/memory-engin/phase-1-scheduler-foundation.md).
  expect(pkg.engines?.node).toMatch(/(?:>=|\^|~)?\s*24\.0\.0/);
});
