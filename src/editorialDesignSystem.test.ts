import { describe, expect, it } from 'vitest';
import { compileString } from 'sass';
import theme from './cimabecco-v1/theme/theme.scss?raw';
import account from './cimabecco-v1/theme/_catalog-presentation.scss?raw';
import workspace from './cimabecco-v1/theme/_editorial-workspace.scss?raw';
import tokens from './cimabecco-v1/theme/_tokens.scss?raw';

describe('editorial design system ownership', () => {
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
    expect(account).toContain('--ac-page: var(--paper);');
    expect(account).toContain('--ac-brand: var(--cbv1-green);');
    expect(account).toContain('--ac-brand-tint: var(--soft);');
    expect(workspace).not.toMatch(/--console-(?:bg|surface|ink|brand|pink|tint):/);
    expect(tokens).toContain('--cbv1-green:');
    expect(tokens).toContain('--paper:');
    expect(workspace).toContain('background: var(--cbv1-green);');
  });
});
