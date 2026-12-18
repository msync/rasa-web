const WASM_CODE_ABI = "rasa.wasm-code.v1";
const LINK_EXPORTS = Object.freeze(["available", "resolve", "call"]);

export class BrowserCodeInstaller {
  #active = false;
  #closed = false;
  #linkSlots = null;
  #projectionFunctions = null;
  #runtime = null;
  #table = null;

  async instantiateCore(module, imports = {}) {
    const instance = await WebAssembly.instantiate(module, imports);
    const exports = instance.exports;
    if (exports.$imports instanceof WebAssembly.Table) {
      if (this.#table) throw new Error("browser projection exposed more than one private Link table");
      this.#table = exports.$imports;
      this.#projectionFunctions = new Map(
        Object.entries(exports)
          .filter(([name, value]) => /^\d+$/.test(name) && typeof value === "function")
          .map(([name, value]) => [Number(name), value]),
      );
    }
    const linkModule = linkImportModule(module);
    if (linkModule !== null) {
      if (this.#linkSlots) {
        throw new Error("browser projection wired the private Link imports more than once");
      }
      if (!this.#projectionFunctions) {
        throw new Error("browser projection wired private Link imports before exposing their table");
      }
      const linkSlots = LINK_EXPORTS.map((name) => {
        const projected = imports[linkModule][name];
        const slot = [...this.#projectionFunctions]
          .find(([, value]) => value === projected)?.[0];
        if (slot === undefined) {
          throw new Error(`browser projection did not identify the private Link slot for ${name}`);
        }
        return Object.freeze({ name, slot });
      });
      if (new Set(linkSlots.map(({ slot }) => slot)).size !== linkSlots.length) {
        throw new Error("browser projection aliased private Link operations to one table slot");
      }
      this.#linkSlots = Object.freeze(linkSlots);
    }
    if (
      exports.memory instanceof WebAssembly.Memory
      && linkModule !== null
    ) {
      if (this.#runtime) throw new Error("browser projection exposed more than one guest runtime");
      this.#runtime = exports;
    }
    return instance;
  }

  ready() {
    return !this.#closed
      && this.#linkSlots !== null
      && this.#table !== null
      && this.#runtime !== null;
  }

  validateProjection() {
    if (!this.ready()) {
      throw new Error(
        `browser projection has not initialized its private code seam `
        + `(link=${this.#linkSlots !== null}, table=${this.#table !== null}, runtime=${this.#runtime !== null})`,
      );
    }
    const availableSlot = this.#linkSlots.find(({ name }) => name === "available")?.slot;
    const available = this.#table.get(availableSlot);
    if (typeof available !== "function") {
      throw new Error("browser projection private Link availability slot is empty");
    }
    let count;
    try {
      count = available();
    } catch (error) {
      throw new Error(
        `browser projection private Link availability signature is invalid: ${error.message}`,
        { cause: error },
      );
    }
    if (count !== 0) {
      throw new Error(`browser projection fallback Link reports ${count} installed functions`);
    }
  }

  async install(prepared) {
    if (this.#closed) throw new Error("browser code installer is closed");
    if (!this.ready()) {
      throw new Error(
        `browser projection has not initialized its private code seam `
        + `(link=${this.#linkSlots !== null}, table=${this.#table !== null}, runtime=${this.#runtime !== null})`,
      );
    }
    if (prepared?.codeAbi !== WASM_CODE_ABI) {
      throw new Error(`unsupported Rasa Wasm code ABI ${prepared?.codeAbi}`);
    }
    const bytes = bytesFor(prepared.module);
    const verifyStarted = now();
    const artifactId = await contentId(bytes);
    if (artifactId !== prepared.artifactId) {
      throw new Error(`prepared code identity ${artifactId} does not match ${prepared.artifactId}`);
    }
    const compileStarted = now();
    const module = await WebAssembly.compile(bytes);
    const instantiateStarted = now();
    const instance = await WebAssembly.instantiate(module, importsFor(module, this.#runtime));
    const installedAt = now();
    for (const name of LINK_EXPORTS) {
      if (typeof instance.exports[name] !== "function") {
        throw new Error(`installed code module does not export ${name}`);
      }
    }
    return new InstalledCode(this, instance, Object.freeze({
      artifactId,
      codeAbi: WASM_CODE_ABI,
      functionCount: prepared.functionCount,
      targetReport: prepared.targetReport,
      moduleBytes: bytes.byteLength,
      timings: Object.freeze({
        verifyMs: compileStarted - verifyStarted,
        compileMs: instantiateStarted - compileStarted,
        instantiateMs: installedAt - instantiateStarted,
      }),
    }));
  }

  async select(instance, operation) {
    if (this.#closed) throw new Error("browser code installer is closed");
    if (this.#active) throw new Error("another installed Rasa program is already active");
    if (typeof operation !== "function") throw new TypeError("installed-code operation must be a function");
    this.#active = true;
    const previous = this.#linkSlots.map(({ slot }) => this.#table.get(slot));
    try {
      this.#linkSlots.forEach(({ name, slot }) => this.#table.set(slot, instance.exports[name]));
      return await operation();
    } finally {
      previous.forEach((entry, index) => this.#table.set(this.#linkSlots[index].slot, entry));
      this.#active = false;
    }
  }

  close() {
    if (this.#active) throw new Error("cannot close browser code installer during execution");
    this.#closed = true;
    this.#linkSlots = null;
    this.#projectionFunctions = null;
    this.#runtime = null;
    this.#table = null;
  }
}

class InstalledCode {
  #active = false;
  #closed = false;
  #installer;
  #instance;

  constructor(installer, instance, evidence) {
    this.#installer = installer;
    this.#instance = instance;
    this.evidence = evidence;
  }

  async run(operation) {
    if (this.#closed) throw new Error("installed Rasa code is closed");
    if (this.#active) throw new Error("installed Rasa code is already running");
    this.#active = true;
    try {
      return await this.#installer.select(this.#instance, operation);
    } finally {
      this.#active = false;
    }
  }

  close() {
    if (this.#active) throw new Error("cannot close installed Rasa code during execution");
    this.#closed = true;
    this.#instance = null;
  }
}

function linkImportModule(module) {
  const functions = new Map();
  for (const item of WebAssembly.Module.imports(module)) {
    if (item.kind !== "function") continue;
    const names = functions.get(item.module) || new Set();
    names.add(item.name);
    functions.set(item.module, names);
  }
  const candidates = [...functions]
    .filter(([, names]) => (
      names.size === LINK_EXPORTS.length
      && LINK_EXPORTS.every((name) => names.has(name))
    ))
    .map(([name]) => name);
  if (candidates.length > 1) {
    throw new Error("browser projection exposed more than one private Link import module");
  }
  return candidates[0] ?? null;
}

function importsFor(module, runtime) {
  const imports = {};
  for (const item of WebAssembly.Module.imports(module)) {
    if (item.module === "env" && item.name === "memory") {
      (imports.env ||= {}).memory = runtime.memory;
      continue;
    }
    if (item.module === "__main_module__" && typeof runtime[item.name] === "function") {
      (imports.__main_module__ ||= {})[item.name] = runtime[item.name];
      continue;
    }
    throw new Error(`installed code requested unsupported import ${item.module}.${item.name}`);
  }
  return imports;
}

function bytesFor(value) {
  if (value instanceof Uint8Array) return value;
  if (ArrayBuffer.isView(value)) {
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  }
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  throw new TypeError("prepared code module must be bytes");
}

async function contentId(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return `sha256:${[...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

function now() {
  return globalThis.performance?.now() ?? Date.now();
}
