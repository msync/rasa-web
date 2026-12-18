import { keyword, symbol } from "../data.js";
import {
  ENVELOPE,
  HEADER_BYTES,
  MAGIC,
  MAX_FRAME_BYTES,
  MAX_ITEMS,
  MAX_NESTING,
  TAG,
  asBytes,
  character,
  fail,
  projectI64,
  projectMap,
  textDecoder,
  validName,
} from "./schema.js";

export function decodeProviderRequest(frame) {
  const reader = new FrameReader(frame, ENVELOPE.request);
  const request = {
    package: reader.name("package"),
    export: reader.name("export"),
    args: reader.arguments(),
  };
  reader.finish();
  return request;
}

class FrameReader {
  constructor(frame, expectedEnvelope) {
    this.bytes = asBytes(frame);
    if (this.bytes.byteLength > MAX_FRAME_BYTES) {
      fail(`provider frame has ${this.bytes.byteLength} bytes; maximum is ${MAX_FRAME_BYTES}`);
    }
    if (this.bytes.byteLength < HEADER_BYTES
        || !MAGIC.every((byte, index) => this.bytes[index] === byte)) {
      fail("provider frame has no RPF2 header");
    }
    const envelope = this.bytes[MAGIC.byteLength];
    if (envelope !== expectedEnvelope) {
      fail(`provider frame has envelope ${envelope}, expected ${expectedEnvelope}`);
    }
    this.view = new DataView(
      this.bytes.buffer,
      this.bytes.byteOffset,
      this.bytes.byteLength,
    );
    this.offset = HEADER_BYTES;
    this.nodes = 0;
  }

  finish() {
    if (this.offset !== this.bytes.byteLength) fail("provider frame has trailing bytes");
  }

  take(length) {
    const end = this.offset + length;
    if (!Number.isSafeInteger(end) || end > this.bytes.byteLength) {
      fail("provider frame is truncated");
    }
    const start = this.offset;
    this.offset = end;
    return this.bytes.subarray(start, end);
  }

  byte() {
    return this.take(1)[0];
  }

  u32() {
    const offset = this.offset;
    this.take(4);
    return this.view.getUint32(offset, true);
  }

  i64() {
    const offset = this.offset;
    this.take(8);
    return projectI64(this.view.getBigInt64(offset, true));
  }

  u64() {
    const offset = this.offset;
    this.take(8);
    return this.view.getBigUint64(offset, true);
  }

  f64() {
    const offset = this.offset;
    this.take(8);
    const value = this.view.getFloat64(offset, true);
    if (!Number.isFinite(value)) fail("provider float must be finite");
    return value === 0 ? 0 : value;
  }

  count(noun) {
    const count = this.u32();
    if (count > MAX_ITEMS) fail(`provider ${noun} declares ${count} items`);
    return count;
  }

  raw() {
    return this.take(this.u32()).slice();
  }

  text(noun) {
    try {
      return textDecoder.decode(this.raw());
    } catch (error) {
      fail(`provider ${noun} is not UTF-8: ${error.message}`);
    }
  }

  name(noun) {
    const value = this.text(noun);
    validName(value, noun);
    return value;
  }

  arguments() {
    const count = this.count("arguments");
    this.reserveItems(count, 1, "arguments");
    const items = new Array(count);
    for (let index = 0; index < count; index += 1) items[index] = this.payload(0);
    return items;
  }

  payload(depth) {
    if (depth > MAX_NESTING) fail(`provider payload nesting exceeds ${MAX_NESTING}`);
    this.nodes += 1;
    if (this.nodes > MAX_ITEMS) fail("provider frame contains too many values");
    const tag = this.byte();
    switch (tag) {
      case TAG.nil: return null;
      case TAG.false: return false;
      case TAG.true: return true;
      case TAG.i64: return this.i64();
      case TAG.f64: return this.f64();
      case TAG.string: return this.text("string");
      case TAG.char: return character(this.u32());
      case TAG.keyword: return keyword(this.name("keyword"));
      case TAG.symbol: return symbol(this.name("symbol"));
      case TAG.bytes: return this.raw();
      case TAG.list: return { type: "list", items: this.sequence(depth) };
      case TAG.vector: return this.sequence(depth);
      case TAG.map: return this.map(depth);
      case TAG.set: return { type: "set", items: this.sequence(depth) };
      case TAG.resource:
        return {
          type: "resource",
          id: this.u64(),
          kind: this.name("resource kind"),
          owner: this.name("resource owner"),
        };
      default:
        fail(`provider payload has unknown tag ${tag}`);
    }
  }

  sequence(depth) {
    const count = this.count("collection");
    this.reserveItems(count, 1, "collection");
    const items = new Array(count);
    for (let index = 0; index < count; index += 1) items[index] = this.payload(depth + 1);
    return items;
  }

  map(depth) {
    const count = this.count("map");
    this.reserveItems(count, 2, "map");
    const entries = new Array(count);
    for (let index = 0; index < count; index += 1) {
      entries[index] = [this.payload(depth + 1), this.payload(depth + 1)];
    }
    return projectMap(entries);
  }

  reserveItems(count, wireBytesPerItem, noun) {
    const minimum = count * wireBytesPerItem;
    const remaining = this.bytes.byteLength - this.offset;
    if (!Number.isSafeInteger(minimum) || minimum > remaining) {
      fail(`provider ${noun} declares ${count} items but only ${remaining} frame bytes remain`);
    }
  }
}
