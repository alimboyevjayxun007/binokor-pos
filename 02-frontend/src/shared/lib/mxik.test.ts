import { describe, expect, it } from 'vitest';
import { isValidMxikCode } from './mxik';

describe('isValidMxikCode — POS-04', () => {
  it("bo'sh satr qabul qilinadi (to'ldirilmagan, majburiy emas)", () => {
    expect(isValidMxikCode('')).toBe(true);
    expect(isValidMxikCode('   ')).toBe(true);
  });

  it('aniq 17 raqam qabul qilinadi', () => {
    expect(isValidMxikCode('06601001001000000')).toBe(true);
  });

  it('16 raqam (bir belgi kam) rad etiladi', () => {
    expect(isValidMxikCode('0660100100100000')).toBe(false);
  });

  it('18 raqam (bir belgi ortiq) rad etiladi', () => {
    expect(isValidMxikCode('066010010010000001')).toBe(false);
  });

  it('harflar bilan rad etiladi', () => {
    expect(isValidMxikCode('0660100100100000A')).toBe(false);
  });
});
