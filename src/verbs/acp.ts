// `plumbbob acp`: serve plumbbob to an editor that speaks ACP (Zed) by running
// Claude's ACP bridge as a child and proxying it, so the skills, hooks and
// latch work as they do in any Claude session, and the build's cards gain
// buttons (src/lib/acp.ts). It is meant for an editor with a person at it: a
// client that answers permission requests by itself is not one. Stdout carries
// the protocol, so for the life of the verb anything else written there goes
// to stderr instead.

import { existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { createAcpProxy, parseStatus, type BuildStatus, type RpcMessage, type TurnMark } from '../lib/acp.ts'
import { spawnAcpAgent } from '../lib/acp-agent.ts'
import { findRepoRoot, isDirtyBeyond } from '../lib/git.ts'
import { SETTINGS_SCAFFOLD } from '../lib/settings.ts'
import { findSessionRoot, readRelay, readTurn, sidecarDir } from '../lib/sidecar.ts'
import { statusOutput } from './status.ts'

/** The longest line either side may send, the ACP SDK's own cap. */
const MAX_LINE_BYTES = 32 * 1024 * 1024

/** How long the agent has to exit once the editor has gone, before it is stopped. */
const GRACE_MS = 10_000

/** How long a stopped agent has before it is killed. */
const KILL_MS = 5_000

/** What `plumbbob acp` runs: an argv, or why it will not run one. */
type AgentChoice = { readonly argv: ReadonlyArray<string> } | { readonly refused: string }

/** The filesystem reads the bridge lookup makes, passed in so the lookup stays testable. */
export type BridgeFs = {
  readonly exists: (path: string) => boolean
  readonly list: (dir: string) => ReadonlyArray<string>
}

/**
 * Where Zed keeps its data on this platform, or null when it cannot be told:
 * macOS's Application Support, Windows' local app data, else the XDG data
 * directory.
 */
export function zedDataDir(home: string, platform: NodeJS.Platform, env: NodeJS.ProcessEnv): string | null {
  if (platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'Zed')
  }
  if (platform === 'win32') {
    return env['LOCALAPPDATA'] === undefined ? null : join(env['LOCALAPPDATA'], 'Zed')
  }
  return join(env['XDG_DATA_HOME'] ?? join(home, '.local', 'share'), 'zed')
}

/** A registry folder's version (`v_0.115.1_<hash>`) as three numbers, or null when it names none. */
function folderVersion(name: string): ReadonlyArray<number> | null {
  const m = /^v_(\d+)\.(\d+)\.(\d+)/.exec(name)
  return m === null ? null : [Number(m[1]), Number(m[2]), Number(m[3])]
}

/** Whether version `a` is later than version `b`. */
function later(a: ReadonlyArray<number>, b: ReadonlyArray<number>): boolean {
  const at = a.findIndex((n, i) => n !== b[i])
  return at !== -1 && (a[at] ?? 0) > (b[at] ?? 0)
}

/**
 * The Claude bridge Zed's agent registry installed, or null when there is
 * none: the newest versioned binary, else the older npx copy. Zed has moved
 * this folder before, so a miss is not an error; `--agent` is the way round.
 */
export function findZedBridge(dataDir: string | null, fs: BridgeFs): string | null {
  if (dataDir === null) {
    return null
  }
  const registry = join(dataDir, 'external_agents', 'registry')
  const versions = join(registry, 'claude-acp')
  const folders = fs.exists(versions) ? fs.list(versions) : []
  const ranked = folders
    .map((name) => ({ name, version: folderVersion(name) }))
    .filter((f): f is { name: string; version: ReadonlyArray<number> } => f.version !== null)
    .sort((a, b) => (later(a.version, b.version) ? -1 : later(b.version, a.version) ? 1 : 0))
  for (const { name } of ranked) {
    const bin = ['claude-agent-acp', 'claude-agent-acp.exe'].map((file) => join(versions, name, file)).find((path) => fs.exists(path))
    if (bin !== undefined) {
      return bin
    }
  }
  const npx = join(registry, 'npx', 'claude-acp', 'node_modules', '@agentclientprotocol', 'claude-agent-acp', 'dist', 'index.js')
  return fs.exists(npx) ? npx : null
}

/** Whether a path names a script node runs. */
function isScript(path: string): boolean {
  return /\.[cm]?js$/.test(path)
}

/**
 * The agent to run: the `--agent` value, else the bridge Zed installed, else
 * `claude-agent-acp` on PATH. A script path runs under this node; anything
 * else is one executable, run with no arguments and no shell. A missing value
 * is refused, never a quiet fall back to a different agent.
 */
export function agentCommand(args: ReadonlyArray<string>, bridge: () => string | null, exists: (path: string) => boolean): AgentChoice {
  const at = args.indexOf('--agent')
  if (at >= 0) {
    const value = args[at + 1]
    if (value === undefined || value.startsWith('-')) {
      return { refused: 'plumbbob acp: --agent needs the agent to run, a path or a command on PATH' }
    }
    if (isScript(value) && !exists(value)) {
      return { refused: `plumbbob acp: could not start the agent (${value}): no such file` }
    }
    return { argv: isScript(value) ? [process.execPath, value] : [value] }
  }
  const found = bridge()
  if (found === null) {
    return { argv: ['claude-agent-acp'] }
  }
  return { argv: isScript(found) ? [process.execPath, found] : [found] }
}

/** The build's state in a directory, as `status --json` prints it, or null when it does not read as one. */
function readStatus(cwd: string): BuildStatus | null {
  return parseStatus(JSON.parse(statusOutput(cwd, ['--json'])))
}

/** The turn ledger where the session lives: TURN, and the TURN of the last card the CLI printed. */
function readMark(cwd: string): TurnMark {
  const root = findSessionRoot(cwd)
  if (root === null) {
    return { turn: null, decisionAt: null }
  }
  const relay = readRelay(root)
  return { turn: readTurn(root), decisionAt: relay?.tier === 'decision' ? relay.turn : null }
}

/**
 * Why a new thread may not open here: the repo uses plumbbob, no build is
 * active and the tree is dirty, the case `start` refuses
 * (D22 (clean-baseline)), so a build never begins over someone's edits. A repo
 * with no `.plumbbob/` opens whatever its tree holds: the thread is a plain Claude
 * thread there until a plan starts, and `start` makes the same refusal then. A
 * tree whose state will not read is refused too, since a check that cannot run
 * must not wave a thread through.
 */
export function refusal(cwd: string): string | null {
  const root = findRepoRoot(cwd)
  if (root === null || !existsSync(sidecarDir(root))) {
    return null
  }
  try {
    const state = readStatus(cwd)?.state
    if (state === undefined) {
      return "plumbbob: could not read the build's state here, so no thread opens. Run `plumbbob status` to see why."
    }
    const idle = state === 'no-session' || state === 'no-build'
    return idle && isDirtyBeyond(root, [SETTINGS_SCAFFOLD])
      ? 'plumbbob: the working tree is dirty and no build is active. Commit or stash first, then open a new thread.'
      : null
  } catch {
    return 'plumbbob: could not read the working tree (git status failed), so no thread opens. Run `git status` here to see why.'
  }
}

/** A splitter of a byte stream into lines. */
type LineSplitter = { readonly push: (chunk: Buffer) => void; readonly end: () => void }

/**
 * Split a byte stream into lines at LF alone, as ACP frames it, dropping one
 * CR before it. Not `readline`, which also splits at U+2028 and U+2029, both
 * legal unescaped inside a JSON string, and would cut a message in two. Each
 * line decodes whole, so a character split across chunks survives. A line
 * longer than `max` is dropped, and `onOversize` says so.
 */
export function createLineSplitter(onLine: (line: string) => void, onOversize: (bytes: number) => void, max = MAX_LINE_BYTES): LineSplitter {
  let parts: Buffer[] = []
  let size = 0
  let skipping = false
  const emit = (last: Buffer): void => {
    const total = size + last.length
    const line = Buffer.concat([...parts, last])
    parts = []
    size = 0
    if (skipping || total > max) {
      if (!skipping) onOversize(total)
      skipping = false
      return
    }
    onLine(line.subarray(0, line.at(-1) === 0x0d ? line.length - 1 : line.length).toString('utf8'))
  }
  const push = (chunk: Buffer): void => {
    let start = 0
    for (let at = chunk.indexOf(0x0a); at !== -1; at = chunk.indexOf(0x0a, start)) {
      emit(chunk.subarray(start, at))
      start = at + 1
    }
    const rest = chunk.subarray(start)
    if (skipping || rest.length === 0) {
      return
    }
    size += rest.length
    if (size > max) {
      onOversize(size)
      parts = []
      size = 0
      skipping = true
      return
    }
    parts.push(rest)
  }
  const end = (): void => {
    if (size > 0) emit(Buffer.alloc(0))
    parts = []
    size = 0
    skipping = false
  }
  return { push, end }
}

/** Whether a parsed line is one JSON-RPC message: an object, not an array or a bare value. */
function isMessage(value: unknown): value is RpcMessage {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Write one line to stderr, never the protocol stream. */
function say(line: string): void {
  process.stderr.write(`plumbbob acp: ${line}\n`)
}

/**
 * Run the proxy until the agent exits. The exit code is the agent's, or 1 when
 * it could not start or was killed by a signal.
 */
export function acp(cwd: string, args: ReadonlyArray<string>): Promise<number> {
  const choice = agentCommand(args, () => findZedBridge(zedDataDir(homedir(), process.platform, process.env), { exists: existsSync, list: readdirSync }), existsSync)
  if ('refused' in choice) {
    process.stderr.write(`${choice.refused}\n`)
    return Promise.resolve(1)
  }
  const [command, ...rest] = choice.argv as [string, ...string[]]
  say(`agent: ${choice.argv.join(' ')}`)
  const child = spawnAcpAgent(command, rest, cwd)
  const stdout = process.stdout
  const writeOut = stdout.write.bind(stdout)
  // Stdout is the protocol: a stray write from anywhere in the process goes to stderr.
  stdout.write = process.stderr.write.bind(process.stderr) as typeof stdout.write
  let clientGone = false
  let agentGone = false
  const timers: NodeJS.Timeout[] = []

  /** Stop the agent once `ms` has passed, and kill it if it will not stop. */
  const stopAgentIn = (ms: number): void => {
    if (timers.length > 0) return
    const stop = setTimeout(() => {
      child.kill('SIGTERM')
      timers.push(setTimeout(() => child.kill('SIGKILL'), KILL_MS).unref())
    }, ms)
    timers.push(stop.unref())
  }

  /** Write one line to a side, pausing the other side while it is full. */
  const writeLine = (line: string, side: 'client' | 'child'): void => {
    if (side === 'client') {
      if (clientGone) return
      if (!writeOut(`${line}\n`)) {
        child.stdout.pause()
        stdout.once('drain', () => child.stdout.resume())
      }
      return
    }
    if (agentGone || !child.stdin.writable) return
    if (!child.stdin.write(`${line}\n`)) {
      process.stdin.pause()
      child.stdin.once('drain', () => process.stdin.resume())
    }
  }
  const toClient = (m: RpcMessage): void => writeLine(JSON.stringify(m), 'client')
  const toChild = (m: RpcMessage): void => writeLine(JSON.stringify(m), 'child')

  const proxy = createAcpProxy({ toClient, toChild, readStatus, readMark, refusal, now: () => performance.now(), log: say })

  /**
   * Hand one line from a side to the proxy. A line from the client that is not
   * JSON passes on to the agent as it came; one from the agent is dropped, so
   * nothing reaches the editor that the proxy has not read as a message, and a
   * line two parsers would read differently cannot go around its checks.
   */
  const handle = (line: string, from: 'client' | 'child'): void => {
    if (line.trim() === '') return
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch {
      if (from === 'client') writeLine(line, 'child')
      else say('dropped a line from the agent that is not JSON')
      return
    }
    if (!isMessage(parsed)) {
      say(`dropped a line from the ${from} that is not one JSON-RPC message`)
      return
    }
    try {
      if (from === 'client') proxy.fromClient(parsed)
      else proxy.fromChild(parsed)
    } catch (err) {
      say(`could not handle a message from the ${from}: ${err instanceof Error ? err.message : String(err)}`)
      if (from === 'client' && parsed.method !== undefined && parsed.id !== undefined && parsed.id !== null) {
        toClient({ jsonrpc: '2.0', id: parsed.id, error: { code: -32603, message: 'plumbbob acp: could not handle that request' } })
      }
    }
  }

  const fromClient = createLineSplitter((line) => handle(line, 'client'), (n) => say(`dropped a ${n}-byte line from the client`))
  const fromChild = createLineSplitter((line) => handle(line, 'child'), (n) => say(`dropped a ${n}-byte line from the agent`))
  process.stdin.on('data', (chunk: Buffer) => fromClient.push(chunk))
  child.stdout.on('data', (chunk: Buffer) => fromChild.push(chunk))
  child.stdout.on('end', () => fromChild.end())
  process.stdin.on('end', () => {
    fromClient.end()
    child.stdin.end()
    stopAgentIn(GRACE_MS)
  })
  // A broken pipe means the other side has gone; neither is a crash.
  stdout.on('error', () => {
    clientGone = true
    child.stdin.end()
    stopAgentIn(GRACE_MS)
  })
  child.stdin.on('error', (err: NodeJS.ErrnoException) => {
    agentGone = true
    if (err.code !== 'EPIPE' && err.code !== 'ERR_STREAM_DESTROYED') say(`writing to the agent failed: ${err.message}`)
  })
  // A signal for the proxy is the agent's too; the proxy exits once the agent has.
  const signals = ['SIGTERM', 'SIGINT', 'SIGHUP'] as const
  const forward = (signal: NodeJS.Signals): void => {
    child.kill(signal)
    stopAgentIn(KILL_MS)
  }
  for (const signal of signals) process.on(signal, forward)

  return new Promise((resolve) => {
    let done = false
    const finish = (code: number): void => {
      if (done) return
      done = true
      proxy.shutdown()
      for (const timer of timers) clearTimeout(timer)
      for (const signal of signals) process.off(signal, forward)
      stdout.write = writeOut
      // Resolve once stdout has flushed: the bin entry exits at once, and a pipe is not flushed by an exit.
      if (clientGone) resolve(code)
      else writeOut('', () => resolve(code))
    }
    child.on('error', (err) => {
      say(`could not start the agent (${command}): ${err.message}. Pass --agent with the path to an ACP agent, such as the claude-agent-acp Zed installs.`)
      finish(1)
    })
    child.on('close', (code, signal) => {
      agentGone = true
      if (signal !== null) say(`the agent was killed by ${signal}`)
      finish(signal !== null ? 1 : (code ?? 1))
    })
  })
}
