import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolveOrgPanelRollout } from './resolve_org_panel_rollout.mjs';

export const BOARD_GATES = Object.freeze({
  private: ['organization-board-private-release.json', 'CIMABECCO_ORG_PRIVATE_BOARD_REPOSITORY_FLAG'],
  public: ['organization-board-public-release.json', 'CIMABECCO_ORG_BOARD_PUBLICATION_REPOSITORY_FLAG'],
  direct: ['organization-board-direct-course-release.json', 'CIMABECCO_ORG_DIRECT_COURSE_REPOSITORY_FLAG'],
});

export function resolveOrgBoardRollout(mode, readConfig, environment = {}) {
  if (!Object.hasOwn(BOARD_GATES, mode)) throw new Error('Invalid organization Board rollout selector');
  const [file, key] = BOARD_GATES[mode];
  const approved = resolveOrgPanelRollout(readConfig(file), environment[key]);
  if (mode !== 'direct') return approved;
  // Unlike the existing Board defaults, this additional capability requires a
  // second, explicit choice. It cannot appear if the board or the entry points are off.
  return approved && environment[key] === 'true'
    && resolveOrgPanelRollout(readConfig('organization-panel-release.json'), environment.CIMABECCO_EDITORIAL_REPOSITORY_FLAG)
    && resolveOrgPanelRollout(readConfig('organization-dossier-management-release.json'), environment.CIMABECCO_ORG_DOSSIER_MANAGEMENT_REPOSITORY_FLAG)
    && resolveOrgBoardRollout('private', readConfig, environment)
    && resolveOrgBoardRollout('public', readConfig, environment);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, ...extra] = process.argv.slice(2);
  if (extra.length) throw new Error('Expected exactly one organization Board rollout selector');
  const readConfig = name => JSON.parse(readFileSync(new URL('../config/' + name, import.meta.url), 'utf8'));
  const enabled = resolveOrgBoardRollout(mode, readConfig, process.env);
  process.stdout.write(enabled ? 'true\n' : 'false\n');
}
