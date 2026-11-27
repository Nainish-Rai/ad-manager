// Shared helpers for the verification harness: run paths, run.json, ports and owned process groups.
import { execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
export const FIXTURES_DIR = path.join(REPO_ROOT, 'scripts/verify/fixtures')
export const RUNS_ROOT = path.join(os.homedir(), '.ad-manager-verify')

const RUN_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/

export function isValidRunId(runId) {
  return RUN_ID_PATTERN.test(runId)
}

export function generateRunId() {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
  return `v-${stamp}-${Math.random().toString(36).slice(2, 6)}`
}

export function evidenceDirFor(runId) {
  return path.join(RUNS_ROOT, runId)
}

export function runJsonPath(runId) {
  return path.join(evidenceDirFor(runId), 'run.json')
}

/** Next.js build dir for a run. Under node_modules so git, ESLint, Prettier and tsc already ignore it. */
export function distDirFor(runId) {
  return path.join('node_modules/.cache/ad-manager-verify', runId)
}

/** Per-run tsconfig extending the repo's, so `next dev` writes its type includes there and not in tsconfig.json. */
export function tsconfigPathFor(runId) {
  return path.join('.next/verify', `${runId}.tsconfig.json`)
}

export function readRun(runId) {
  return JSON.parse(readFileSync(runJsonPath(runId), 'utf8'))
}

/** Write run.json atomically with mode 600; it holds the run's passwords. */
export function writeRun(run) {
  const file = runJsonPath(run.runId)
  const tmp = `${file}.tmp`
  writeFileSync(tmp, `${JSON.stringify(run, null, 2)}\n`, { mode: 0o600 })
  chmodSync(tmp, 0o600)
  renameSync(tmp, file)
}

export function ensurePrivateDir(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  chmodSync(dir, 0o700)
}

/** A port nothing listens on right now. The caller binds it soon after; a lost race is retried by the caller. */
export function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

export function isListening(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' })
    socket.once('connect', () => {
      socket.destroy()
      resolve(true)
    })
    socket.once('error', () => resolve(false))
  })
}

/** `ps` facts used to recognise a process we started: its group, start time and command line. */
export function processInfo(pid) {
  try {
    const out = execFileSync('ps', ['-o', 'pgid=', '-o', 'lstart=', '-o', 'command=', '-p', String(pid)], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    // lstart is a fixed five-field date: "Sat Nov 28 02:05:11 2026".
    const match = out.match(/^(\d+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]+\s+\d{4})\s+(.*)$/)
    if (!match) return undefined
    return { pgid: Number(match[1]), startedAt: match[2].replace(/\s+/g, ' '), command: match[3] }
  } catch {
    return undefined
  }
}

/** Members of a process group, by pid. */
export function groupMembers(pgid) {
  try {
    const out = execFileSync('ps', ['-A', '-o', 'pid=', '-o', 'pgid='], { encoding: 'utf8' })
    return out
      .split('\n')
      .map((line) => line.trim().split(/\s+/).map(Number))
      .filter(([pid, group]) => pid && group === pgid)
      .map(([pid]) => pid)
  } catch {
    return []
  }
}

/**
 * Whether a recorded process is still the one we started: same pid, group, start time and command line.
 * Returns 'gone', 'ours' or 'other' (the pid was reused and must never be signalled).
 */
export function identify(recorded) {
  const info = processInfo(recorded.pid)
  if (!info) return groupMembers(recorded.pgid).length > 0 ? 'orphans' : 'gone'
  const same =
    info.pgid === recorded.pgid && info.startedAt === recorded.startedAt && info.command === recorded.command
  return same ? 'ours' : 'other'
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** SIGTERM the whole group, then SIGKILL whatever is left after `graceMs`. */
export async function stopGroup(pgid, graceMs = 8000) {
  try {
    process.kill(-pgid, 'SIGTERM')
  } catch {
    return
  }
  const deadline = Date.now() + graceMs
  while (Date.now() < deadline) {
    if (groupMembers(pgid).length === 0) return
    await sleep(200)
  }
  try {
    process.kill(-pgid, 'SIGKILL')
  } catch {
    // already gone
  }
  await sleep(300)
}

export async function waitFor(check, { timeoutMs, intervalMs = 500, abort }) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (abort?.()) return false
    if (await check()) return true
    await sleep(intervalMs)
  }
  return false
}

export async function httpStatus(url, timeoutMs = 5000) {
  try {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) })
    await response.body?.cancel()
    return response.status
  } catch {
    return 0
  }
}

export function gitFacts() {
  const git = (args) => {
    try {
      return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8' }).trim()
    } catch {
      return null
    }
  }
  return { commit: git(['rev-parse', 'HEAD']), branch: git(['rev-parse', '--abbrev-ref', 'HEAD']) }
}

export function parseArgs(argv, spec) {
  const args = {}
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--') continue
    const name = arg.replace(/^--/, '')
    if (!arg.startsWith('--') || !(name in spec)) throw new Error(`Unknown argument: ${arg}`)
    if (spec[name] === 'boolean') args[name] = true
    else {
      const value = argv[++i]
      if (value === undefined) throw new Error(`${arg} needs a value`)
      args[name] = value
    }
  }
  return args
}

/** Copy a run object without account passwords, for stdout. */
export function withoutSecrets(run) {
  const accounts = {}
  for (const [key, account] of Object.entries(run.accounts ?? {})) {
    accounts[key] = { ...account }
    delete accounts[key].password
  }
  return { ...run, accounts }
}
