import { SUPABASE_CONFIGURED } from './api';

/**
 * Deliberately independent from Supabase's URL/key.
 * A public key being present is NOT proof that account RLS, deletion,
 * email confirmations and privacy tests are ready for real users.
 */
export const COMMUNITY_ACCOUNTS_READY =
  SUPABASE_CONFIGURED && import.meta.env.VITE_COMMUNITY_ACCOUNTS_ENABLED === 'true';

/** Il login beta serve gli account già verificati; nessuna nuova signup esposta.
 * Il flag controlla solo il frontend: l'API Auth resta regolata da Supabase. */
export const COMMUNITY_PUBLIC_SIGNUP_ENABLED =
  COMMUNITY_ACCOUNTS_READY && import.meta.env.VITE_COMMUNITY_PUBLIC_SIGNUP_ENABLED === 'true';
