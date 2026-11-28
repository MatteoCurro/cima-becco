import { SUPABASE_CONFIGURED } from './api';

/**
 * Deliberately independent from Supabase's URL/key.
 * A public key being present is NOT proof that account RLS, deletion,
 * email confirmations and privacy tests are ready for real users.
 */
export const COMMUNITY_ACCOUNTS_READY =
  SUPABASE_CONFIGURED && import.meta.env.VITE_COMMUNITY_ACCOUNTS_ENABLED === 'true';
