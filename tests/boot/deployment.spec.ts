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
  expect(pkg.engines?.node).toMatch(/(?:>=|\^|~)?\s*22\.13/);
});
