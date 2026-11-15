import { describe, expect, it } from 'vitest';
import { convertToBase } from './unit-conversion.util.js';

describe('convertToBase — RET-01', () => {
  it("bazaviy birlik tanlanganda (factor=1) miqdor o'zgarmaydi", () => {
    expect(convertToBase(10, 1)).toBe(10);
  });

  it('"qop"da sotilgan sement uchun bazaviy (tonna) miqdorni to\'g\'ri hisoblaydi', () => {
    // 1 tonna = 20 qop => 1 qop = 0.05 tonna
    expect(convertToBase(4, 0.05)).toBe(0.2);
    expect(convertToBase(20, 0.05)).toBe(1);
  });

  it('natijani 3 kasr xonaga yaxlitlaydi', () => {
    expect(convertToBase(3, 1 / 3)).toBe(1);
  });

  it('factor_to_base 0 yoki manfiy bo\'lsa xato tashlaydi', () => {
    expect(() => convertToBase(5, 0)).toThrow(RangeError);
    expect(() => convertToBase(5, -1)).toThrow(RangeError);
  });

  it('miqdor 0 yoki manfiy bo\'lsa xato tashlaydi', () => {
    expect(() => convertToBase(0, 1)).toThrow(RangeError);
    expect(() => convertToBase(-2, 1)).toThrow(RangeError);
  });
});
