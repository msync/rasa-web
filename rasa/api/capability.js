import { keyword, payloadName } from "./data.js";
import { SYSTEM_INTERFACES } from "./system-interfaces.js";

export class ResourceTable {
  #nextId = 1;
  #resources = new Map();

  constructor(prefix) {
    this.prefix = String(prefix);
  }

  insert(kind, value) {
    const id = `${this.prefix}/${kind}/${this.#nextId++}`;
    this.#resources.set(id, { kind, value });
    return id;
  }

  get(id, kind = null) {
    const entry = this.#resources.get(id);
    if (!entry) throw new Error(`unknown resource handle ${id}`);
    if (kind && entry.kind !== kind) {
      throw new Error(`resource ${id} has kind ${entry.kind}, expected ${kind}`);
    }
    return entry.value;
  }
}

export class CapabilityError extends Error {
  constructor(kind, message, data = {}) {
    super(message);
    this.name = "CapabilityError";
    this.kind = kind;
    this.data = data;
  }
}

export class World {
  #imports;

  constructor(imports = []) {
    this.#imports = new Set(systemImports(imports));
  }

  static fromManifest(world = {}) {
    return new World(
      Object.entries(world)
        .filter(([, admitted]) => admitted === true)
        .map(([name]) => name),
    );
  }

  allows(imports) {
    return imports.every((entry) => this.#imports.has(systemInterface(entry)));
  }

  entries() {
    return [...this.#imports].sort();
  }
}

export class CapabilityRegistry {
  #operations = new Map();

  declare(packageName, exportName, imports = []) {
    const id = capabilityId(packageName, exportName);
    const existing = this.#operations.get(id) || {};
    this.#operations.set(id, { ...existing, imports: systemImports(imports) });
    return this;
  }

  register(packageName, exportName, handler, { imports = null } = {}) {
    const id = capabilityId(packageName, exportName);
    const existing = this.#operations.get(id) || { imports: [] };
    const declared = imports === null ? existing.imports : systemImports(imports);
    if (imports !== null && existing.imports.length > 0
        && declared.join("\0") !== existing.imports.join("\0")) {
      throw new Error(`browser provider imports for ${id} do not match the package declaration`);
    }
    this.#operations.set(id, { imports: declared, handler });
    return this;
  }

  operation(packageName, exportName) {
    const id = capabilityId(packageName, exportName);
    const operation = this.#operations.get(id);
    if (!operation?.handler) {
      throw new CapabilityError(
        "adapter-missing",
        `browser capability adapter is missing for ${id}`,
        capabilityErrorData(packageName, exportName),
      );
    }
    return operation;
  }

  entries() {
    return [...this.#operations.entries()]
      .filter(([, operation]) => typeof operation.handler === "function")
      .map(([id]) => id);
  }
}

export class CapabilityHost {
  #link = new Map();
  #world;

  constructor({ registry = new CapabilityRegistry(), world = new World() } = {}) {
    this.registry = registry;
    this.#world = world instanceof World ? world : World.fromManifest(world);
    this.lastTrace = null;
  }

  get world() {
    return this.#world;
  }

  call(request) {
    const trace = { request, response: null };
    try {
      const packageName = payloadName(request.package);
      const exportName = payloadName(request.export);
      const args = Array.isArray(request.args) ? request.args : [];
      const id = capabilityId(packageName, exportName);
      Object.assign(trace, { packageName, exportName, capability: id, argsCount: args.length });
      let operation = this.#link.get(id);
      if (!operation) {
        const candidate = this.registry.operation(packageName, exportName);
        if (!this.#world.allows(candidate.imports)) {
          throw new CapabilityError(
            "world-denied",
            `browser World denies ${candidate.imports.join(", ")} required by ${id}`,
            capabilityErrorData(packageName, exportName, { imports: candidate.imports }),
          );
        }
        operation = Object.freeze({
          imports: Object.freeze([...candidate.imports]),
          handler: candidate.handler,
        });
        const next = new Map(this.#link);
        next.set(id, operation);
        this.#link = next;
      }
      Object.assign(trace, { imports: operation.imports, executionTrust: "trusted" });
      const value = operation.handler(args);
      if (isPromiseLike(value)) {
        this.lastTrace = { ...trace, status: "pending", suspended: true };
        return value.then(
          (resolved) => this.#complete(trace, resolved, true),
          (error) => this.#fail(trace, error, true),
        );
      }
      return this.#complete(trace, value, false);
    } catch (error) {
      return this.#fail(trace, error, false);
    }
  }

  #complete(trace, value, suspended) {
    const response = providerOk(value);
    this.lastTrace = {
      ...trace,
      status: "completed",
      ...(suspended ? { suspended: true, resumed: true } : {}),
      response,
    };
    return response;
  }

  #fail(trace, error, suspended) {
    const kind = error instanceof CapabilityError ? error.kind : "provider-error";
    const response = providerError(
      kind,
      error.message || String(error),
      providerErrorData(trace, error),
    );
    this.lastTrace = {
      ...trace,
      status: "failed",
      ...(suspended ? { suspended: true, resumed: true } : {}),
      kind,
      error: error.message,
      response,
    };
    return response;
  }
}

export function capabilityId(packageName, exportName) {
  return `${packageName}/${exportName}`;
}

function systemInterface(value) {
  const name = String(value);
  const normalized = name.startsWith("sys/") ? name : `sys/${name}`;
  if (!SYSTEM_INTERFACES.includes(normalized)) {
    throw new Error(`unknown system interface ${name}; expected ${SYSTEM_INTERFACES.join(", ")}`);
  }
  return normalized;
}

function systemImports(values) {
  return [...new Set(values.map(systemInterface))].sort();
}

export function ok(value) {
  return { status: keyword("ok"), value };
}

export function failed(kind, message, data = {}) {
  return { status: keyword("error"), kind: keyword(kind), message, ...data };
}

export function providerOk(value) {
  return { status: "ok", value };
}

export function providerError(kind, message, data = null) {
  const response = { status: "error", kind: String(kind), message: String(message) };
  if (data && Object.keys(data).length > 0) response.data = data;
  return response;
}

function providerErrorData(trace, error) {
  if (error instanceof CapabilityError) return error.data || {};
  return capabilityErrorData(trace.packageName, trace.exportName, {
    "rasa.browser/name": error?.name || "Error",
  });
}

function capabilityErrorData(packageName, exportName, extra = {}) {
  const data = {
    "rasa.host/target": keyword("wasm-browser"),
    ...extra,
  };
  if (packageName && exportName) {
    data["rasa.host/capability"] = keyword(capabilityId(packageName, exportName));
  }
  return data;
}

function isPromiseLike(value) {
  return Boolean(value && typeof value.then === "function");
}
