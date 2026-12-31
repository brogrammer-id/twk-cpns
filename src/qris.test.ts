import { expect, test } from "bun:test";
import { crc16, merchantName, toDynamicQris } from "./qris";
import { STATIC_QRIS } from "./config";

test("crc16 cocok dengan QRIS statis asli", () => {
  expect(crc16(STATIC_QRIS.slice(0, -4))).toBe(STATIC_QRIS.slice(-4));
});

test("toDynamicQris menyisipkan nominal dan CRC valid", () => {
  const dyn = toDynamicQris(STATIC_QRIS, 10000);
  expect(dyn).toContain("010212");
  expect(dyn).toContain("540510000" + "5802ID");
  expect(crc16(dyn.slice(0, -4))).toBe(dyn.slice(-4));
  expect(dyn.startsWith("000201010212")).toBe(true);
});

test("menolak nominal tidak valid dan payload rusak", () => {
  expect(() => toDynamicQris(STATIC_QRIS, 0)).toThrow();
  expect(() => toDynamicQris(STATIC_QRIS, 1.5)).toThrow();
  expect(() => toDynamicQris(STATIC_QRIS.slice(0, -1) + "0", 1000)).toThrow();
});

test("merchantName", () => {
  expect(merchantName(STATIC_QRIS)).toBe("IKHSAN HERIYAWAN, Digital");
});
