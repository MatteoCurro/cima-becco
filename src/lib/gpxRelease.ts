import release from '../data/gpxWorkspaceReleaseV1.json';

type GpxReleaseInput = {
  production: boolean;
  versioned: boolean;
  fixtureEnabled: boolean;
  accountsEnabled: boolean;
  accountWorkspaceEnabled: boolean;
  editorialAdminEnabled: boolean;
};

export function gpxWorkspaceEnabled(input: GpxReleaseInput): boolean {
  if (!input.production) return input.fixtureEnabled;
  return input.versioned && input.accountsEnabled &&
    input.accountWorkspaceEnabled && input.editorialAdminEnabled;
}

/** One switch for private history, save controls and administrator review. */
export const GPX_WORKSPACE_ENABLED = gpxWorkspaceEnabled({
  production: import.meta.env.PROD,
  versioned: release.enabled === true,
  fixtureEnabled: import.meta.env.VITE_COMMUNITY_GPX_ENABLED === 'true',
  accountsEnabled: import.meta.env.VITE_COMMUNITY_ACCOUNTS_ENABLED === 'true',
  accountWorkspaceEnabled: import.meta.env.VITE_EDITORIAL_ACCOUNT_WORKSPACE_ENABLED === 'true',
  editorialAdminEnabled: import.meta.env.VITE_EDITORIAL_ADMIN_ENABLED === 'true',
});
