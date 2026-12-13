import { describe, expect, it } from 'vitest';
import { caiHasCompleteBasicProfile } from './caiBasicProfile';

const headOffice = { addressLines: ['Via Roma 1', '00100 Roma (RM)'] };
const mail = { type: 'email', value: 'sezione@example.org' };
const phone = { type: 'telefono', value: '+39 06 12345678' };

describe('CAI basic profile completeness', () => {
  it('accepts a single-source public office, email and telephone without editorial material', () => {
    expect(caiHasCompleteBasicProfile({ headOffice, contacts: [mail, phone] })).toBe(true);
  });
  it('does not count PEC alone as ordinary email or count a missing telephone', () => {
    expect(caiHasCompleteBasicProfile({ headOffice, contacts: [{ ...mail, type: 'pec' }, phone] })).toBe(false);
    expect(caiHasCompleteBasicProfile({ headOffice, contacts: [mail] })).toBe(false);
  });
  it('does not assume a locality or accept a malformed phone or email', () => {
    expect(caiHasCompleteBasicProfile({ headOffice: { addressLines: ['Via Roma 1', ' '] }, contacts: [mail, phone] })).toBe(false);
    expect(caiHasCompleteBasicProfile({ headOffice, contacts: [mail, { ...phone, value: 'n.d. 123456' }] })).toBe(false);
    expect(caiHasCompleteBasicProfile({ headOffice, contacts: [{ ...mail, value: 'sezione@example' }, phone] })).toBe(false);
  });
});
