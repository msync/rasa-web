import {
  isKeyword,
  isList,
  isMapEntries,
  isSet,
  isSymbol,
  keyword,
} from "../data.js";
import {
  ENVELOPE,
  HEADER_BYTES,
  MAGIC,
  MAX_NESTING,
  TAG,
  asBytes,
  asI64,
  asU64,
  checkedFrameSize,
  codePoint,
  fail,
  textEncoder,
  validCount,
  validName,
} from "./schema.js";

export function encodeProviderResponse(response) {
  const error = response?.status === "error";
  const envelope = error ? ENVELOPE.responseError : ENVELOPE.responseOk;
  const bodyBytes = error ? errorSize(response) : payloadSize(response?.value, 0);
  const writer = new FrameWriter(envelope, checkedFrameSize(HEADER_BYTES + bodyBytes));
  if (error) {
    writer.name(response.kind, "error kind");
    writer.text(response.message);
    const hasData = response.data !== undefined && response.data !== null;
    writer.byte(hasData ? 1 : 0);
    if (hasData) writer.payload(response.data, 0);
  } else {
    writer.payload(response?.value, 0);
  }
  return writer.finish();
}

class FrameWriter {
  constructor(envelope, size) {
    this.bytes = new Uint8Array(size);
    this.bytes.set(MAGIC);
    this.bytes[MAGIC.byteLength] = envelope;
    this.view = new DataView(this.bytes.buffer);
    this.offset = HEADER_BYTES;
  }

  finish() {
    if (this.offset !== this.bytes.byteLength) {
      fail(`provider response size is ${this.offset}, expected ${this.bytes.byteLength}`);
    }
    return this.bytes;
  }

  byte(value) {
    this.bytes[this.offset] = value;
    this.offset += 1;
  }

  u32(value) {
    this.view.setUint32(this.offset, value, true);
    this.offset += 4;
  }

  i64(value) {
    this.view.setBigInt64(this.offset, asI64(value), true);
    this.offset += 8;
  }

  u64(value) {
    this.view.setBigUint64(this.offset, asU64(value), true);
    this.offset += 8;
  }

  f64(value) {
    if (!Number.isFinite(value)) fail("provider float must be finite");
    this.view.setFloat64(this.offset, value === 0 ? 0 : value, true);
    this.offset += 8;
  }

  raw(value) {
    const source = asBytes(value);
    this.u32(source.byteLength);
    this.bytes.set(source, this.offset);
    this.offset += source.byteLength;
  }

  text(value) {
    this.raw(textEncoder.encode(String(value)));
  }

  name(value, noun) {
    const name = String(value ?? "");
    validName(name, noun);
    this.text(name);
  }

  payload(value, depth) {
    if (depth > MAX_NESTING) fail(`provider payload nesting exceeds ${MAX_NESTING}`);
    if (value === null || value === undefined) {
      this.byte(TAG.nil);
    } else if (value === false) {
      this.byte(TAG.false);
    } else if (value === true) {
      this.byte(TAG.true);
    } else if (typeof value === "bigint" || Number.isInteger(value)) {
      this.byte(TAG.i64);
      this.i64(value);
    } else if (typeof value === "number") {
      this.byte(TAG.f64);
      this.f64(value);
    } else if (typeof value === "string") {
      this.byte(TAG.string);
      this.text(value);
    } else if (value instanceof Uint8Array) {
      this.byte(TAG.bytes);
      this.raw(value);
    } else if (isKeyword(value)) {
      this.byte(TAG.keyword);
      this.name(value.name, "keyword");
    } else if (isSymbol(value)) {
      this.byte(TAG.symbol);
      this.name(value.name, "symbol");
    } else if (value?.type === "char") {
      this.byte(TAG.char);
      this.u32(codePoint(value.value));
    } else if (isList(value)) {
      this.sequence(TAG.list, value.items, depth);
    } else if (isSet(value)) {
      this.sequence(TAG.set, value.items, depth);
    } else if (isMapEntries(value)) {
      this.map(value.entries, depth);
    } else if (value?.type === "resource") {
      this.byte(TAG.resource);
      this.u64(value.id);
      this.name(value.kind, "resource kind");
      this.name(value.owner, "resource owner");
    } else if (Array.isArray(value)) {
      this.sequence(TAG.vector, value, depth);
    } else if (typeof value === "object") {
      this.map(objectEntries(value), depth);
    } else {
      fail(`provider cannot encode ${typeof value}`);
    }
  }

  sequence(tag, items, depth) {
    validCount(items.length);
    this.byte(tag);
    this.u32(items.length);
    for (const item of items) this.payload(item, depth + 1);
  }

  map(entries, depth) {
    validCount(entries.length);
    this.byte(TAG.map);
    this.u32(entries.length);
    for (const [key, value] of entries) {
      this.payload(key, depth + 1);
      this.payload(value, depth + 1);
    }
  }
}

function errorSize(response) {
  const kind = String(response?.kind ?? "");
  validName(kind, "error kind");
  const message = String(response?.message ?? "");
  const data = response?.data;
  return textSize(kind) + textSize(message) + 1
    + (data === undefined || data === null ? 0 : payloadSize(data, 0));
}

function payloadSize(value, depth) {
  if (depth > MAX_NESTING) fail(`provider payload nesting exceeds ${MAX_NESTING}`);
  if (value === null || value === undefined || typeof value === "boolean") return 1;
  if (typeof value === "bigint" || Number.isInteger(value)) {
    asI64(value);
    return 9;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) fail("provider float must be finite");
    return 9;
  }
  if (typeof value === "string") return 1 + textSize(value);
  if (value instanceof Uint8Array) return 1 + rawSize(value.byteLength);
  if (isKeyword(value) || isSymbol(value)) {
    validName(value.name, value.type);
    return 1 + textSize(value.name);
  }
  if (value?.type === "char") {
    codePoint(value.value);
    return 5;
  }
  if (isList(value) || isSet(value)) return sequenceSize(value.items, depth);
  if (isMapEntries(value)) return mapSize(value.entries, depth);
  if (value?.type === "resource") {
    asU64(value.id);
    validName(value.kind, "resource kind");
    validName(value.owner, "resource owner");
    return 1 + 8 + textSize(value.kind) + textSize(value.owner);
  }
  if (Array.isArray(value)) return sequenceSize(value, depth);
  if (typeof value === "object") return mapSize(objectEntries(value), depth);
  fail(`provider cannot encode ${typeof value}`);
}

function sequenceSize(items, depth) {
  validCount(items.length);
  let size = 5;
  for (const item of items) size = checkedFrameSize(size + payloadSize(item, depth + 1));
  return size;
}

function mapSize(entries, depth) {
  validCount(entries.length);
  let size = 5;
  for (const [key, value] of entries) {
    size = checkedFrameSize(size + payloadSize(key, depth + 1));
    size = checkedFrameSize(size + payloadSize(value, depth + 1));
  }
  return size;
}

function objectEntries(value) {
  return Object.entries(value).map(([key, item]) => [keyword(key), item]);
}

function textSize(value) {
  return rawSize(textEncoder.encode(String(value)).byteLength);
}

function rawSize(length) {
  if (!Number.isSafeInteger(length) || length < 0 || length > 0xffffffff) {
    fail(`provider byte payload has ${length} bytes`);
  }
  return 4 + length;
}
