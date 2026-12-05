import {readFileSync} from 'node:fs';
import {resolveOrgPanelRollout} from './resolve_org_panel_rollout.mjs';

const config=JSON.parse(readFileSync(new URL('../config/organization-account-workspace-release.json',import.meta.url),'utf8'));
const enabled=resolveOrgPanelRollout(config,process.env.CIMABECCO_ACCOUNT_WORKSPACE_REPOSITORY_FLAG);
process.stdout.write(enabled?'true\n':'false\n');
