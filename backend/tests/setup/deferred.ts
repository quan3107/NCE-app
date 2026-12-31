// tests/setup/deferred.ts lets shutdown tests release pending work on Node 20 and later.
export function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
