/** Anagrafica utile anche quando tutti i campi arrivano dalla stessa fonte ufficiale. */
type Contact = { type: string; value: string };
type BasicCaiProfile = {
  headOffice?: { addressLines?: string[] } | null;
  contacts?: Contact[];
};

export function caiHasCompleteBasicProfile(profile: BasicCaiProfile): boolean {
  const lines = profile.headOffice?.addressLines ?? [];
  if (lines.length < 2 || !lines[0]?.trim() || !lines.at(-1)?.trim()) return false;
  const contacts = profile.contacts ?? [];
  return contacts.some(c => c.type === 'email' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.value.trim())) &&
    contacts.some(c => c.type === 'telefono' && /^\+?[\d\s()./-]+$/.test(c.value.trim()) &&
      /^\d{6,15}$/.test(c.value.replace(/\D/g, '')));
}
