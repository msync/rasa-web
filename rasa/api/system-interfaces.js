// One private browser projection of Rasa's closed system-interface vocabulary.
export const SYSTEM_INTERFACES = Object.freeze([
  "sys/fs",
  "sys/net",
  "sys/env",
  "sys/exit",
  "sys/clock",
  "sys/entropy",
]);

export const SYSTEM_INTERFACE_KEYS = Object.freeze(
  SYSTEM_INTERFACES.map((name) => name.slice("sys/".length)),
);
