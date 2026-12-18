import { describe, expect, it } from 'vitest';
import { withoutBlanks } from './superadmin.api';

describe('withoutBlanks', () => {
  it('drops blank optional strings so the backend validators do not reject them', () => {
    expect(withoutBlanks({ full_name: 'Ali', phone: '', password: '  ', role: 'ADMIN', is_active: false }))
      .toEqual({ full_name: 'Ali', role: 'ADMIN', is_active: false });
  });
});
