export function randomUUID() {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return "00000000-0000-4000-8000-000000000000";
}

export function createHash() {
  return {
    update() { return this; },
    digest() { return ""; },
  };
}

export default { randomUUID, createHash };
