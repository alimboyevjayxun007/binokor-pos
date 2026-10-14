import { describe, expect, it } from 'vitest';
import { averageCheck, netProfit, percentDelta, sharePercent } from './report-math.util.js';

describe('percentDelta', () => {
  it("oldingi qiymat 0 bo'lganda 0 qaytaradi (nolga bo'linish yo'q)", () => {
    expect(percentDelta(0, 150000)).toBe(0);
  });

  it("musbat o'sishni to'g'ri hisoblaydi", () => {
    expect(percentDelta(100, 120)).toBe(20);
  });

  it('pasayishni manfiy foiz sifatida qaytaradi', () => {
    expect(percentDelta(200, 150)).toBe(-25);
  });

  it('natijani 1 kasr xonagacha yaxlitlaydi', () => {
    expect(percentDelta(300, 310)).toBe(3.3);
  });
});

describe('averageCheck', () => {
  it("sotuvlar soni 0 bo'lganda nolga bo'linmasdan 0 qaytaradi", () => {
    expect(averageCheck(500000, 0)).toBe(0);
  });

  it("tushumni sotuvlar soniga bo'lib, yaxlitlab qaytaradi", () => {
    expect(averageCheck(300000, 4)).toBe(75000);
  });
});

describe('sharePercent', () => {
  it("yig'indi 0 bo'lganda 0 qaytaradi", () => {
    expect(sharePercent(50000, 0)).toBe(0);
  });

  it('ulush foizini yaxlitlab hisoblaydi', () => {
    expect(sharePercent(250000, 1000000)).toBe(25);
  });
});

describe('netProfit', () => {
  it("tushum tannarxdan katta bo'lganda musbat foyda qaytaradi", () => {
    expect(netProfit(100000, 60000)).toBe(40000);
  });

  it("tushum tannarxdan kichik bo'lganda manfiy chiqishi kerak (zarar)", () => {
    expect(netProfit(50000, 80000)).toBe(-30000);
  });
});
