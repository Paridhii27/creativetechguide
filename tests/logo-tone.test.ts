import { describe, expect, it } from "vitest";
import { isLostOnBlack, isLostOnWhite, readIco } from "@/lib/logo-tone";

type Px = [number, number, number, number];
const picture = (...parts: [Px, number][]) => new Uint8Array(parts.flatMap(([px, n]) => Array.from({ length: n }, () => px).flat()));
const CLEAR: Px = [0, 0, 0, 0];
const BLACK: Px = [0, 0, 0, 255];
const WHITE: Px = [255, 255, 255, 255];
const RED: Px = [240, 74, 48, 255];

describe("pictures on a black ground", () => {
  it("loses see-through logos drawn in black or very dark colours", () => {
    expect(isLostOnBlack(picture([CLEAR, 70], [BLACK, 30]))).toBe(true);
    expect(isLostOnBlack(picture([CLEAR, 70], [[10, 20, 70, 255], 30]))).toBe(true);
    expect(isLostOnBlack(picture([CLEAR, 100]))).toBe(true);
  });
  it("keeps white, coloured and partly coloured logos", () => {
    expect(isLostOnBlack(picture([CLEAR, 70], [WHITE, 30]))).toBe(false);
    expect(isLostOnBlack(picture([CLEAR, 70], [RED, 30]))).toBe(false);
    expect(isLostOnBlack(picture([CLEAR, 50], [BLACK, 15], [RED, 35]))).toBe(false);
  });
  it("keeps pictures that bring their own ground", () => {
    expect(isLostOnBlack(picture([BLACK, 100]))).toBe(false);
  });
});

describe(".ico files", () => {
  // 2×1, 32-bit: one opaque black pixel and one see-through pixel.
  const dib = Buffer.alloc(40 + 8 + 4);
  dib.writeUInt32LE(40, 0);
  dib.writeInt32LE(2, 4);
  dib.writeInt32LE(2, 8);
  dib.writeUInt16LE(32, 14);
  dib.set([0, 0, 0, 255, 0, 0, 0, 0], 40);
  const head = Buffer.alloc(22);
  head.writeUInt32LE(0x00010000, 0);
  head.writeUInt16LE(1, 4);
  head[6] = 2;
  head.writeUInt32LE(dib.length, 14);
  head.writeUInt32LE(22, 18);

  it("reads a bitmap icon's pixels", () => {
    expect(readIco(Buffer.concat([head, dib]))).toEqual({ rgba: new Uint8Array([0, 0, 0, 255, 0, 0, 0, 0]), width: 2, height: 1 });
  });
  it("ignores other files", () => {
    expect(readIco(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>"))).toBeNull();
  });
});

describe("isLostOnBlack with partly dark logos", () => {
  const RED: Px = [210, 40, 45, 255];
  const WHITE: Px = [255, 255, 255, 255];

  it("flags black lettering beside a coloured mark", () => {
    expect(isLostOnBlack(picture([CLEAR, 60], [BLACK, 22], [RED, 18]))).toBe(true);
  });

  it("leaves dark shapes that carry white detail", () => {
    expect(isLostOnBlack(picture([CLEAR, 20], [BLACK, 60], [WHITE, 20]))).toBe(false);
  });
});

describe("isLostOnWhite", () => {
  const WHITE: Px = [255, 255, 255, 255];
  const RED: Px = [210, 40, 45, 255];

  it("flags white and pale grey see-through logos", () => {
    expect(isLostOnWhite(picture([CLEAR, 60], [WHITE, 40]))).toBe(true);
    expect(isLostOnWhite(picture([CLEAR, 60], [[221, 221, 221, 255], 40]))).toBe(true);
  });

  it("flags a mostly white logo with some colour", () => {
    expect(isLostOnWhite(picture([CLEAR, 60], [WHITE, 28], [RED, 12]))).toBe(true);
  });

  it("leaves white pictures that have black detail, which a dark ground would hide", () => {
    expect(isLostOnWhite(picture([CLEAR, 20], [WHITE, 60], [BLACK, 20]))).toBe(false);
  });

  it("leaves coloured logos, opaque pictures and empty ones", () => {
    expect(isLostOnWhite(picture([CLEAR, 60], [RED, 40]))).toBe(false);
    expect(isLostOnWhite(picture([WHITE, 100]))).toBe(false);
    expect(isLostOnWhite(picture([CLEAR, 100]))).toBe(false);
  });
});
