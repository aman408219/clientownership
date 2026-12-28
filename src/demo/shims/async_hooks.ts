// Per-request state is only used with a database, so there is never a store here.
export class AsyncLocalStorage {
  getStore() {
    return undefined;
  }
}
