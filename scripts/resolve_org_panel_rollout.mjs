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

export function resolveOrgMediaRollout(panelConfig, panelFlag, mediaConfig, mediaFlag) {
  const panel = resolveOrgPanelRollout(panelConfig, panelFlag);
  const media = resolveOrgPanelRollout(mediaConfig, mediaFlag);
  return panel && media;
}

export function resolveOrgMediaWorkspaceRollout(mediaEnabled, workspaceConfig, workspaceFlag) {
  const workspace = resolveOrgPanelRollout(workspaceConfig, workspaceFlag);
  return mediaEnabled && workspace;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, ...extra] = process.argv.slice(2);
  if (extra.length || (mode !== undefined && !['--media','--media-workspace','--dossier-management','--contacts'].includes(mode))) throw new Error('Invalid rollout selector');
  const read = name => JSON.parse(readFileSync(new URL('../config/'+name,import.meta.url),'utf8'));
  const config = read('organization-panel-release.json');
  const panelFlag = process.env.CIMABECCO_EDITORIAL_REPOSITORY_FLAG;
  const mediaEnabled = () => resolveOrgMediaRollout(config,panelFlag,
    read('organization-media-release.json'),process.env.CIMABECCO_EDITORIAL_MEDIA_REPOSITORY_FLAG);
  const enabled = mode === '--contacts'
    ? resolveOrgPanelRollout(read('organization-contacts-release.json')) && resolveOrgPanelRollout(config,panelFlag)
    : mode === '--media'
    ? mediaEnabled()
    : mode === '--media-workspace'
      ? resolveOrgMediaWorkspaceRollout(mediaEnabled(),read('organization-media-workspace-release.json'),
        process.env.CIMABECCO_EDITORIAL_MEDIA_WORKSPACE_REPOSITORY_FLAG)
    : mode === '--dossier-management'
      ? resolveOrgPanelRollout(read('organization-dossier-management-release.json'),
        process.env.CIMABECCO_ORG_DOSSIER_MANAGEMENT_REPOSITORY_FLAG)
      : resolveOrgPanelRollout(config,panelFlag);
  process.stdout.write(enabled ? 'true\n':'false\n');
}
