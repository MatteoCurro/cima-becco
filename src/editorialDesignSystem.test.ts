import { describe, expect, it } from 'vitest';
import { compileString } from 'sass';
import theme from './cimabecco-v1/theme/theme.scss?raw';
import account from './cimabecco-v1/theme/_catalog-presentation.scss?raw';
import workspace from './cimabecco-v1/theme/_editorial-workspace.scss?raw';
import tokens from './cimabecco-v1/theme/_tokens.scss?raw';

function color(name: string) {
  const match = tokens.match(new RegExp('--' + name + ':\\s*#([0-9a-f]{3}|[0-9a-f]{6});', 'i'));
  if (!match) throw new Error('Missing palette token ' + name);
  return match[1].length === 3 ? [...match[1]].map(c => c + c).join('') : match[1];
}
function luminance(hex: string) {
  const channels = [0, 2, 4].map(i => {
    const n = parseInt(hex.slice(i, i + 2), 16) / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}
function contrast(a: string, b: string) {
  const [high, low] = [luminance(color(a)), luminance(color(b))].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

describe('editorial design system ownership', () => {
  it('keeps canonical normal text and primary action color pairs above WCAG AA 4.5:1', () => {
    expect(contrast('cbv1-text', 'paper')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('cbv1-green-soft', 'soft')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('cbv1-surface', 'cbv1-green')).toBeGreaterThanOrEqual(4.5);
    expect(contrast('cbv1-surface', 'cbv1-green-soft')).toBeGreaterThanOrEqual(4.5);
  });
  it('loads one workspace stylesheet from the shared theme', () => {
    expect(theme.match(/@use "editorial-workspace";/g)).toHaveLength(1);
    const files = Object.keys(import.meta.glob('./components/*.css'));
    for (const name of ['editorialAdmin', 'editorialAdminConsole', 'editorialAdminOverview', 'editorialWorkspaceShell', 'MyContentAccount']) {
      expect(files).not.toContain('./components/' + name + '.css');
    }
    const result = compileString(workspace);
    expect(result.css).toContain('.cb-admin-dashboard');
    expect(result.css).toContain('.cb-editorial-workspace');
  });
  it('uses the canonical palette for editorial and account surfaces and actions', () => {
    expect(tokens).toContain('--ac-page: var(--paper);');
    expect(tokens).toContain('--ac-brand: var(--cbv1-green);');
    expect(tokens).toContain('--ac-brand-tint: var(--soft);');
    expect(account).not.toMatch(/--ac-(?:page|brand|brand-tint):/);
    expect(workspace).not.toMatch(/--console-(?:bg|surface|ink|brand|pink|tint):/);
    expect(tokens).toContain('--cbv1-green:');
    expect(tokens).toContain('--paper:');
    expect(workspace).toContain('background: var(--cbv1-green);');
    expect(tokens).toContain('--cbv1-workspace-radius:');
  });
});
