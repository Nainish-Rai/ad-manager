// Launch an isolated verification run: temp migrated DB, seed, Destination fixtures and `next dev` on free ports.
// Usage: pnpm -s verify:launch [--run-id ID] [--no-ai] [--empty]
// Prints the run JSON (no passwords) on stdout and writes it, with passwords, to ~/.ad-manager-verify/<id>/run.json.
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

import { DESTINATIONS } from './destination-server.mjs'
import {
  distDirFor,
  ensurePrivateDir,
  evidenceDirFor,
  FIXTURES_DIR,
  freePort,
  generateRunId,
  gitFacts,
  httpStatus,
  isValidRunId,
  parseArgs,
  processInfo,
  REPO_ROOT,
  runJsonPath,
  stopGroup,
  tsconfigPathFor,
  waitFor,
  withoutSecrets,
  writeRun,
} from './lib.mjs'

const SIGN_IN_PATH = '/sign-in'
const READY_TIMEOUT_MS = 240_000
const PORT_ATTEMPTS = 3
/** Larger than any upload limit the app is likely to set; generated per run so git never carries it. */
const OVERSIZED_IMAGE_BYTES = 26 * 1024 * 1024

const args = parseArgs(process.argv.slice(2), { 'run-id': 'string', 'no-ai': 'boolean', empty: 'boolean' })
const runId = args['run-id'] ?? generateRunId()
const log = (message) => process.stderr.write(`[verify:launch ${runId}] ${message}\n`)

const started = []
let run

try {
  run = await launch()
  process.stdout.write(`${JSON.stringify(withoutSecrets(run), null, 2)}\n`)
} catch (error) {
  log(`FAILED: ${error.message}`)
  await abort(error)
  process.exit(1)
}

async function launch() {
  if (!isValidRunId(runId)) throw new Error(`invalid run id "${runId}" (letters, digits, . _ -)`)
  const evidenceDir = evidenceDirFor(runId)
  if (existsSync(evidenceDir)) {
    // Refuse before touching anything: the existing run's files are not ours to change.
    log(`run id already used: ${evidenceDir}`)
    process.exit(2)
  }
  ensurePrivateDir(path.dirname(evidenceDir))
  ensurePrivateDir(evidenceDir)
  for (const dir of ['screens', 'snapshots', 'db', 'downloads']) ensurePrivateDir(path.join(evidenceDir, dir))

  const tmpDir = mkdtempSync(path.join(os.tmpdir(), `ad-manager-verify-${runId}-`))
  const dbPath = path.join(tmpDir, 'app.db')
  const uploadsDir = path.join(tmpDir, 'uploads')
  const distDir = distDirFor(runId)
  const tsconfigPath = tsconfigPathFor(runId)
  const logs = {
    seed: path.join(evidenceDir, 'seed.log'),
    app: path.join(evidenceDir, 'app.log'),
    destinations: path.join(evidenceDir, 'destinations.log'),
  }
  const ai = args['no-ai'] ? 'unset' : process.env.MINIMAX_API_KEY ? 'available' : 'unset'
  run = {
    runId,
    status: 'starting',
    createdAt: new Date().toISOString(),
    ...gitFacts(),
    mode: { seeded: !args.empty, ai, noAiFlag: Boolean(args['no-ai']) },
    url: null,
    port: null,
    pid: null,
    pgid: null,
    dbPath,
    tmpDir,
    evidenceDir,
    distDir: path.join(REPO_ROOT, distDir),
    tsconfigPath: path.join(REPO_ROOT, tsconfigPath),
    logs,
    processes: {},
    accounts: {},
    fixtures: {},
  }
  writeRun(run)

  // Destination fixtures first: seeded Ads point at them.
  const destinations = await startDestinations(logs.destinations)
  const unreachablePort = await freePort()
  run.fixtures.destinations = {
    ...Object.fromEntries(DESTINATIONS.map((d) => [d.key, `${destinations.base}${d.path}`])),
    robotsTxt: `${destinations.base}/robots.txt`,
    unreachable: `http://127.0.0.1:${unreachablePort}/`,
  }
  run.fixtures.destinationStates = Object.fromEntries(DESTINATIONS.map((d) => [d.key, d.state]))
  run.fixtures.destinationStates.unreachable = 'unreachable'
  run.fixtures.files = fixtureFiles(tmpDir)
  writeRun(run)

  log(`migrating ${dbPath}`)
  const seedLog = []
  try {
    const client = createClient({ url: `file:${dbPath}` })
    await migrate(drizzle(client), { migrationsFolder: path.join(REPO_ROOT, 'src/server/db/migrations') })
    client.close()
    seedLog.push(`migrated ${dbPath}`)
  } catch (error) {
    writeFileSync(logs.seed, `migration failed: ${error.stack ?? error}\n`, { mode: 0o600 })
    throw new Error(`migrations failed, see ${logs.seed}`)
  }

  if (!args.empty) {
    try {
      const { seed } = await import('./seed.mjs')
      const seeded = await seed({
        dbPath,
        uploadsDir,
        destinationUrl: (key) => run.fixtures.destinations[key] ?? run.fixtures.destinations.unreachable,
      })
      run.accounts = seeded.accounts
      run.fixtures = { ...run.fixtures, ...seeded.fixtures }
      seedLog.push(
        `seeded ${Object.keys(seeded.accounts).length} accounts, ${Object.keys(seeded.fixtures.ads).length} ads`,
      )
    } catch (error) {
      writeFileSync(logs.seed, `${seedLog.join('\n')}\nseed failed: ${error.stack ?? error}\n`, {
        mode: 0o600,
      })
      throw new Error(`seed failed, see ${logs.seed}`)
    }
  }
  writeFileSync(logs.seed, `${seedLog.join('\n')}\n`, { mode: 0o600 })
  writeRun(run)

  await startApp(run)
  run.status = 'running'
  writeRun(run)
  return run
}

async function startDestinations(logFile) {
  for (let attempt = 0; attempt < PORT_ATTEMPTS; attempt++) {
    const port = await freePort()
    const child = spawnGroup(
      process.execPath,
      [path.join(REPO_ROOT, 'scripts/verify/destination-server.mjs'), '--port', String(port)],
      {
        logFile,
        env: process.env,
      },
    )
    const record = await recordProcess('destinations', child, port)
    const base = `http://127.0.0.1:${port}`
    const ready = await waitFor(async () => (await httpStatus(`${base}/clean`)) === 200, {
      timeoutMs: 10_000,
      abort: () => child.exitCode !== null,
    })
    if (ready) return { base, record }
    log(`destination server did not start on port ${port}, retrying`)
    await stopRecorded('destinations')
  }
  throw new Error(`destination fixture server never started, see ${logFile}`)
}

async function startApp(run) {
  const tsconfig = run.tsconfigPath
  mkdirSync(path.dirname(tsconfig), { recursive: true })
  writeFileSync(
    tsconfig,
    `${JSON.stringify({ extends: path.relative(path.dirname(tsconfig), path.join(REPO_ROOT, 'tsconfig.json')) })}\n`,
  )
  // `next dev` rewrites next-env.d.ts to point at its dist dir; keep the developer's copy to restore.
  const nextEnv = path.join(REPO_ROOT, 'next-env.d.ts')
  const nextEnvOriginal = existsSync(nextEnv) ? readFileSync(nextEnv, 'utf8') : null
  if (nextEnvOriginal !== null) writeFileSync(path.join(run.tmpDir, 'next-env.d.ts.orig'), nextEnvOriginal)

  const operatorEmails = Object.values(run.accounts)
    .filter((account) => account.operator)
    .map((account) => account.email)
  for (let attempt = 0; attempt < PORT_ATTEMPTS; attempt++) {
    const port = await freePort()
    const url = `http://127.0.0.1:${port}`
    const env = {
      ...process.env,
      // Set explicitly (even when empty) so the developer's .env.local cannot override them.
      DATABASE_URL: `file:${run.dbPath}`,
      BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
      BETTER_AUTH_URL: url,
      // The Destination scanner refuses private addresses; let it reach only this run's fixture server and the
      // closed port behind `unreachable`.
      DESTINATION_ALLOWED_PRIVATE_HOSTS: [run.fixtures.destinations.robotsTxt, run.fixtures.destinations.unreachable]
        .map((url) => new URL(url).host)
        .join(','),
      OPERATOR_EMAILS: operatorEmails.length ? operatorEmails.join(',') : 'operator@verify.example.com',
      // Relative to the repo: Next resolves both against the project dir.
      VERIFY_DIST_DIR: distDirFor(runId),
      VERIFY_TSCONFIG: tsconfigPathFor(runId),
      NEXT_TELEMETRY_DISABLED: '1',
      PORT: String(port),
    }
    if (args['no-ai']) env.MINIMAX_API_KEY = ''
    log(`starting next dev on ${url}`)
    const child = spawnGroup(
      process.execPath,
      [
        path.join(REPO_ROOT, 'node_modules/next/dist/bin/next'),
        'dev',
        '--hostname',
        '127.0.0.1',
        '--port',
        String(port),
      ],
      { logFile: run.logs.app, env, append: attempt > 0 },
    )
    const record = await recordProcess('app', child, port)
    Object.assign(run, { url, port, pid: record.pid, pgid: record.pgid })
    writeRun(run)
    const ready = await waitFor(async () => (await httpStatus(`${url}${SIGN_IN_PATH}`, 30_000)) === 200, {
      timeoutMs: READY_TIMEOUT_MS,
      intervalMs: 1000,
      abort: () => child.exitCode !== null,
    })
    if (nextEnvOriginal !== null && readFileSync(nextEnv, 'utf8') !== nextEnvOriginal)
      writeFileSync(nextEnv, nextEnvOriginal)
    if (ready) return
    const appLog = existsSync(run.logs.app) ? readFileSync(run.logs.app, 'utf8') : ''
    await stopRecorded('app')
    if (child.exitCode !== null && /EADDRINUSE|address already in use/i.test(appLog)) {
      log(`port ${port} was taken, retrying`)
      continue
    }
    throw new Error(`dev server never answered ${SIGN_IN_PATH} with 200, see ${run.logs.app}`)
  }
  throw new Error(`no free port after ${PORT_ATTEMPTS} attempts, see ${run.logs.app}`)
}

/** Start a command in its own process group, output to `logFile`, detached from this process. */
function spawnGroup(command, argv, { logFile, env, append = false }) {
  const fd = openSync(logFile, append ? 'a' : 'w', 0o600)
  const child = spawn(command, argv, { cwd: REPO_ROOT, env, detached: true, stdio: ['ignore', fd, fd] })
  closeSync(fd)
  child.unref()
  started.push(child)
  return child
}

async function recordProcess(name, child, port) {
  // ps needs a moment to report the new process's command line.
  let info
  await waitFor(async () => Boolean((info = processInfo(child.pid))), { timeoutMs: 3000, intervalMs: 50 })
  const record = {
    pid: child.pid,
    pgid: info?.pgid ?? child.pid,
    command: info?.command ?? null,
    startedAt: info?.startedAt ?? null,
    port,
  }
  run.processes[name] = record
  return record
}

async function stopRecorded(name) {
  const record = run?.processes[name]
  if (!record) return
  await stopGroup(record.pgid)
  delete run.processes[name]
}

async function abort(error) {
  if (!run) return
  for (const name of Object.keys(run.processes)) await stopRecorded(name)
  for (const child of started) if (child.exitCode === null) await stopGroup(child.pid)
  if (run.tmpDir) {
    const original = path.join(run.tmpDir, 'next-env.d.ts.orig')
    if (existsSync(original)) copyFileSync(original, path.join(REPO_ROOT, 'next-env.d.ts'))
    rmSync(run.tmpDir, { recursive: true, force: true })
  }
  rmSync(path.join(REPO_ROOT, distDirFor(runId)), { recursive: true, force: true })
  rmSync(path.join(REPO_ROOT, tsconfigPathFor(runId)), { force: true })
  if (existsSync(runJsonPath(runId))) {
    run.status = 'failed'
    run.error = error.message
    writeRun(run)
  }
}

/** Fixture file paths; the oversized image is generated into the run's temp dir. */
function fixtureFiles(tmpDir) {
  const dir = path.join(tmpDir, 'fixtures')
  mkdirSync(dir, { recursive: true })
  const oversized = path.join(dir, 'oversized.png')
  writeFileSync(oversized, noisePng(OVERSIZED_IMAGE_BYTES))
  const f = (relative) => path.join(FIXTURES_DIR, relative)
  return {
    images: {
      textOverlay: f('images/text-overlay-lose-30-lbs.png'),
      beforeAfter: f('images/before-after-two-panel.png'),
      noText: f('images/no-text.png'),
      oversized,
      wrongType: f('images/wrong-type.gif'),
    },
    pdfs: {
      withText: f('pdfs/prescribing-information-text.pdf'),
      imageOnly: f('pdfs/image-only-no-text.pdf'),
    },
    csv: {
      meta: f('csv/meta-performance.csv'),
      google: f('csv/google-performance.csv'),
      partialMatch: f('csv/meta-partial-match.csv'),
      unrecognizedColumns: f('csv/unrecognized-columns.csv'),
    },
  }
}

/** A valid, incompressible RGB PNG of at least `bytes` bytes. */
function noisePng(bytes) {
  const width = 2048
  const height = Math.ceil(bytes / (width * 3))
  const raw = Buffer.alloc((width * 3 + 1) * height)
  randomBytes(raw.length).copy(raw)
  for (let y = 0; y < height; y++) raw[y * (width * 3 + 1)] = 0 // filter byte: none
  const chunk = (type, data) => {
    const head = Buffer.alloc(8)
    head.writeUInt32BE(data.length, 0)
    head.write(type, 4, 'ascii')
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(zlib.crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 0)
    return Buffer.concat([head, data, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr.writeUInt8(8, 8) // bit depth
  ihdr.writeUInt8(2, 9) // colour type: RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 0 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
