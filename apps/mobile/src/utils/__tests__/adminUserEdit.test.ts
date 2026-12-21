import { adminUserEdit } from '../adminUserEdit';

const original = { firstName: 'Sara', lastName: 'Haddad' };

describe('adminUserEdit', () => {
  it('sends only the names that changed, trimmed', () => {
    expect(adminUserEdit(original, { firstName: ' Sarah ', lastName: 'Haddad' })).toEqual({
      kind: 'changes',
      changes: { firstName: 'Sarah' },
    });
    expect(adminUserEdit(original, { firstName: 'Sara', lastName: 'Khoury' })).toEqual({
      kind: 'changes',
      changes: { lastName: 'Khoury' },
    });
  });

  it('sends nothing when nothing changed', () => {
    expect(adminUserEdit(original, { firstName: 'Sara ', lastName: ' Haddad' })).toEqual({
      kind: 'unchanged',
    });
  });

  it('refuses empty names', () => {
    expect(adminUserEdit(original, { firstName: '  ', lastName: 'Haddad' }).kind).toBe('invalid');
    expect(adminUserEdit(original, { firstName: 'Sara', lastName: '' }).kind).toBe('invalid');
  });
});
