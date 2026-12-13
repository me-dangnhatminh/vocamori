// VM fixtures populate these exports at runtime, often with injected dependencies.
export function createModuleShim<Exports = Record<string, any>>(): { exports: Exports } {
  return { exports: {} as Exports };
}
