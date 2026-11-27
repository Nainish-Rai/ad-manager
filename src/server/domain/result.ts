/** Expected outcomes are values, not exceptions (#2, section 3). */
export type Result<T, Reason extends string> = { ok: true; value: T } | { ok: false; reason: Reason }

export function ok<T>(value: T): { ok: true; value: T } {
  return { ok: true, value }
}

export function err<Reason extends string>(reason: Reason): { ok: false; reason: Reason } {
  return { ok: false, reason }
}

/** Every service body that a later slice fills in returns this until then. */
export function notImplemented(): { ok: false; reason: 'not_implemented' } {
  return err('not_implemented')
}
