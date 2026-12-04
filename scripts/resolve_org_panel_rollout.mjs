import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function resolveOrgPanelRollout(config, repositoryFlag = '') {
  if (!config || Array.isArray(config) || typeof config !== 'object' ||
      Object.keys(config).length !== 1 || !Object.hasOwn(config,'enabled') ||
      typeof config.enabled !== 'boolean') {
    throw new Error('Invalid organization panel release configuration');
  }
  // An absent or exactly true repository flag permits the *versioned* choice.
  // Exactly false (and malformed settings) veto it. Nothing can enable a dark file.
  return config.enabled && (repositoryFlag === '' || repositoryFlag === 'true');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config=JSON.parse(readFileSync(new URL('../config/organization-panel-release.json',import.meta.url),'utf8'));
  process.stdout.write(resolveOrgPanelRollout(config,process.env.CIMABECCO_EDITORIAL_REPOSITORY_FLAG) ? 'true\n':'false\n');
}
