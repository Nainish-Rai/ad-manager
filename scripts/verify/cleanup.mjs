// Stop a verification run's own processes and delete its temp state; keep its evidence dir.
// Usage: pnpm -s verify:cleanup --run-id ID     (idempotent)
//        pnpm -s verify:cleanup --stale         (list runs whose processes are gone but are not marked cleaned)
// Only recorded process groups are signalled, after checking command line and start time. Never kills by name.
import { copyFileSync, existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'

import {
  distDirFor,
  identify,
  isListening,
  isValidRunId,
  parseArgs,
  readRun,
  REPO_ROOT,
  RUNS_ROOT,
  runJsonPath,
  stopGroup,
  tsconfigPathFor,
  writeRun,
} from './lib.mjs'

const args = parseArgs(process.argv.slice(2), { 'run-id': 'string', stale: 'boolean' })

if (args.stale) {
  console.log(JSON.stringify(staleRuns(), null, 2))
} else if (args['run-id']) {
  const result = await cleanup(args['run-id'])
  console.log(JSON.stringify(result, null, 2))
  process.exit(result.ok ? 0 : 1)
} else {
  console.error('usage: cleanup.mjs --run-id ID | --stale')
  process.exit(2)
}

async function cleanup(runId) {
  if (!isValidRunId(runId) || !existsSync(runJsonPath(runId))) {
    return { ok: false, runId, error: `no run.json for run id "${runId}"` }
  }
  const run = readRun(runId)
  if (run.status === 'cleaned') return { ok: true, runId, status: 'cleaned', noop: true }

  const notes = []
  const unconfirmed = []
  for (const [name, record] of Object.entries(run.processes ?? {})) {
    if (!record.command || !record.startedAt) {
      unconfirmed.push(name)
      notes.push(`${name}: pid ${record.pid} has no recorded command or start time; not signalled`)
      continue
    }
    const who = identify(record)
    if (who === 'ours' || who === 'orphans') {
      // A process group id is never reused while any member lives, so leftover members are still ours.
      await stopGroup(record.pgid)
      notes.push(`${name}: stopped process group ${record.pgid}`)
    } else if (who === 'other') {
      notes.push(`${name}: pid ${record.pid} is now another process; not signalled`)
    } else {
      notes.push(`${name}: already stopped`)
    }
  }
  if (unconfirmed.length > 0) {
    // Leave everything as it is so a person can decide; deleting the DB under a live server would be worse.
    return { ok: false, runId, status: run.status, notes }
  }

  const stillListening = []
  for (const [name, record] of Object.entries(run.processes ?? {})) {
    if (record.port && identify(record) !== 'other' && (await isListening(record.port)))
      stillListening.push(name)
  }

  restoreNextEnv(run)
  if (run.tmpDir && path.basename(run.tmpDir).startsWith(`ad-manager-verify-${runId}-`)) {
    rmSync(run.tmpDir, { recursive: true, force: true })
  }
  rmSync(path.join(REPO_ROOT, distDirFor(runId)), { recursive: true, force: true })
  rmSync(path.join(REPO_ROOT, tsconfigPathFor(runId)), { force: true })

  run.status = 'cleaned'
  run.cleanedAt = new Date().toISOString()
  run.cleanupNotes = notes
  writeRun(run)
  const ports = Object.values(run.processes ?? {}).map((record) => record.port)
  return {
    ok: stillListening.length === 0,
    runId,
    status: 'cleaned',
    ports,
    stillListening,
    notes,
    evidenceDir: run.evidenceDir,
  }
}

/** `next dev` points next-env.d.ts at the run's dist dir; put the developer's copy back if it still does. */
function restoreNextEnv(run) {
  const nextEnv = path.join(REPO_ROOT, 'next-env.d.ts')
  const original = run.tmpDir && path.join(run.tmpDir, 'next-env.d.ts.orig')
  if (!original || !existsSync(original) || !existsSync(nextEnv)) return
  if (readFileSync(nextEnv, 'utf8').includes(distDirFor(run.runId))) copyFileSync(original, nextEnv)
}

function staleRuns() {
  if (!existsSync(RUNS_ROOT)) return []
  return readdirSync(RUNS_ROOT)
    .filter((runId) => existsSync(runJsonPath(runId)))
    .map((runId) => readRun(runId))
    .filter((run) => run.status !== 'cleaned')
    .filter((run) =>
      Object.values(run.processes ?? {}).every((record) => ['gone', 'other'].includes(identify(record))),
    )
    .map((run) => ({ runId: run.runId, status: run.status, createdAt: run.createdAt, tmpDir: run.tmpDir }))
}
