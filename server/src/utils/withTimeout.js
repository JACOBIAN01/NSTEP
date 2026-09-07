// The googleapis client has no default request timeout, so a network stall can
// otherwise hang a call forever. That's fatal in more than one way depending on
// the caller: a hung login request would hang the student's whole HTTP request,
// and a hung fire-and-forget booking-log append would never reach its .catch(),
// so no sync_failures row would ever be recorded for the retry job to find.
export const SHEETS_REQUEST_TIMEOUT_MS = 10000

export function withTimeout(promise, label) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${SHEETS_REQUEST_TIMEOUT_MS}ms`)),
      SHEETS_REQUEST_TIMEOUT_MS,
    )
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}
