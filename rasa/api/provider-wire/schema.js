import {
  isKeyword,
  isSymbol,
  mapEntries,
} from "../data.js";

export const MAGIC = Uint8Array.of(0x52, 0x50, 0x46, 0x32); // RPF2
export const HEADER_BYTES = MAGIC.byteLength + 1;
export const MAX_FRAME_BYTES = 16 * 1024 * 1024;
export const MAX_NESTING = 64;
export const MAX_ITEMS = 1_000_000;

export const ENVELOPE = Object.freeze({
  request: 1,
  responseOk: 2,
  responseError: 3,
});

export const TAG = Object.freeze({
  nil: 0,
  false: 1,
  true: 2,
  i64: 3,
  f64: 4,
  string: 5,
  char: 6,
  keyword: 7,
  symbol: 8,
  bytes: 9,
  list: 10,
  vector: 11,
  map: 12,
  set: 13,
  resource: 14,
});

export const textDecoder = new TextDecoder("utf-8", { fatal: true });
export const textEncoder = new TextEncoder();

const MIN_SAFE_I64 = BigInt(Number.MIN_SAFE_INTEGER);
const MAX_SAFE_I64 = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_I64 = -(1n << 63n);
const MAX_I64 = (1n << 63n) - 1n;
const MAX_U64 = (1n << 64n) - 1n;

export function projectI64(value) {
  return value >= MIN_SAFE_I64 && value <= MAX_SAFE_I64 ? Number(value) : value;
}

export function projectMap(entries) {
  const object = {};
  const names = new Set();
  for (const [key] of entries) {
    const name = mapKeyName(key);
    if (name === null || names.has(name)) return mapEntries(entries);
    names.add(name);
  }
  for (const [key, value] of entries) {
    Object.defineProperty(object, mapKeyName(key), {
      configurable: true,
      enumerable: true,
      value,
      writable: true,
    });
  }
  return object;
}

export function character(value) {
  const scalar = Number(value);
  if (scalar > 0x10ffff || (scalar >= 0xd800 && scalar <= 0xdfff)) {
    fail("provider character is not a Unicode scalar");
  }
  return { type: "char", value: String.fromCodePoint(scalar) };
}

export function codePoint(value) {
  const points = [...String(value ?? "")];
  if (points.length !== 1) fail("provider character must contain one Unicode scalar");
  return points[0].codePointAt(0);
}

export function validName(value, noun) {
  if (!value || /[\s\p{Cc}]/u.test(value)) {
    fail(`provider ${noun} is not one non-empty token: ${JSON.stringify(value)}`);
  }
}

export function validCount(value) {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_ITEMS) {
    fail(`provider collection has ${value} items`);
  }
}

export function checkedFrameSize(size) {
  if (!Number.isSafeInteger(size) || size > MAX_FRAME_BYTES) {
    fail(`provider frame has ${size} bytes; maximum is ${MAX_FRAME_BYTES}`);
  }
  return size;
}

export function asI64(value) {
  if (typeof value === "number" && !Number.isSafeInteger(value)) {
    fail("provider integer must be a safe JavaScript integer or bigint");
  }
  const integer = BigInt(value);
  if (integer < MIN_I64 || integer > MAX_I64) fail("provider integer is outside i64");
  return integer;
}

export function asU64(value) {
  if (typeof value === "number" && !Number.isSafeInteger(value)) {
    fail("provider resource id must be a safe JavaScript integer or bigint");
  }
  const integer = BigInt(value);
  if (integer < 0 || integer > MAX_U64) fail("provider resource id is outside u64");
  return integer;
}

export function asBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  return Uint8Array.from(value || []);
}

export function fail(message) {
  throw new Error(message);
}

function mapKeyName(value) {
  if (isKeyword(value) || isSymbol(value)) return value.name;
  return typeof value === "string" ? value : null;
}
