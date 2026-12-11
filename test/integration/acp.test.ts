// `plumbbob acp` end to end: the real verb, run from source over real stdio,
// in front of a fake ACP agent (test/helpers/fake-acp-agent.ts) that logs
// what it receives. It pins the shell around the proxy (framing, exit codes,
// stdout carrying the protocol alone), which the proxy's own unit tests cannot
// reach, and it walks a real build to its pause through the verbs, so the card
// the proxy draws comes from the `status --json` a person's build would print,
// and the click is ruled on by the real turn hook and the real latch.

import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { afterAll, describe, expect, it } from 'vitest'
import { ANSWER_FLOOR_MS, NOT_NOW } from '../../src/lib/acp.ts'
import { NOTE_PREFIX, writeFakeAcpAgent, type FakeAcpEnv } from '../helpers/fake-acp-agent.ts'
import { cleanupTempRepos, makeTempDir, makeTempRepo } from '../helpers/temp-repo.ts'

const CLI = fileURLToPath(new URL('../../src/cli.ts', import.meta.url))
const scratch = mkdtempSync(join(tmpdir(), 'plumbbob-acp-'))
afterAll(() => {
  rmSync(scratch, { recursive: true, force: true })
  cleanupTempRepos()
})

const AGENT = writeFakeAcpAgent(scratch)

/** How long a test waits for one message before it fails, generous because the full suite saturates every core. */
const WAIT_MS = 60_000

/** One test's budget: a paused build takes a dozen CLI runs, each a second or more under load. */
const TEST_MS = 180_000

type Message = Record<string, unknown> & { readonly id?: unknown; readonly method?: string; readonly params?: Record<string, unknown> }

type Run = {
  readonly code: number | null
  readonly stdout: string
  readonly stderr: string
  // Every line the agent read, then its own notes (`# <verb>: exit <code>`).
  readonly agentSaw: string
}

/** A running `plumbbob acp`, driven a line at a time. */
type Connection = {
  readonly send: (message: Record<string, unknown>) => void
  // The next message on stdout after the last one waited for that matches, or a failure naming what was seen.
  readonly waitFor: (match: (m: Message) => boolean, what: string) => Promise<Message>
  // Every message on stdout so far.
  readonly seen: () => ReadonlyArray<Message>
  // Close stdin and wait for the verb to exit.
  readonly end: () => Promise<Run>
}

/** Start `plumbbob acp` in `cwd` over the fake agent, with a fresh agent log. */
function openAcp(cwd: string, agent = AGENT, cli: string | undefined = undefined): Connection {
  const log = join(mkdtempSync(join(scratch, 'log-')), 'agent.log')
  writeFileSync(log, '')
  const fake: FakeAcpEnv = cli === undefined ? { FAKE_AGENT_LOG: log } : { FAKE_AGENT_LOG: log, FAKE_AGENT_CLI: cli }
  const env: NodeJS.ProcessEnv = { ...process.env, ...fake }
  delete env['CLAUDECODE']
  const proc = spawn(process.execPath, [CLI, 'acp', '--agent', agent], { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] })
  let stdout = ''
  let stderr = ''
  let partial = ''
  const messages: Message[] = []
  let cursor = 0
  let wake: () => void = () => {}
  proc.stdout.on('data', (chunk: Buffer) => {
    const text = chunk.toString('utf8')
    stdout += text
    partial += text
    let at
    while ((at = partial.indexOf('\n')) !== -1) {
      const line = partial.slice(0, at)
      partial = partial.slice(at + 1)
      try {
        messages.push(JSON.parse(line) as Message)
      } catch {
        // A line that is not JSON stays in `stdout` for the test to read.
      }
    }
    wake()
  })
  proc.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString('utf8')))
  const closed = new Promise<Run>((resolve) => {
    proc.on('close', (code) => {
      wake()
      resolve({ code, stdout, stderr, agentSaw: readFileSync(log, 'utf8') })
    })
  })
  let exited = false
  void closed.then(() => (exited = true))

  const waitFor = async (match: (m: Message) => boolean, what: string): Promise<Message> => {
    const deadline = Date.now() + WAIT_MS
    for (;;) {
      const at = messages.findIndex((m, i) => i >= cursor && match(m))
      if (at !== -1) {
        cursor = at + 1
        return messages[at] as Message
      }
      if (exited || Date.now() > deadline) {
        throw new Error(`no ${what} on stdout (${exited ? 'plumbbob acp exited' : 'timed out'}).\nstdout:\n${stdout}\nstderr:\n${stderr}`)
      }
      await new Promise<void>((resolve) => {
        wake = resolve
        setTimeout(resolve, 250).unref()
      })
    }
  }
  return {
    send: (message) => proc.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`),
    waitFor,
    seen: () => messages,
    end: () => {
      proc.stdin.end()
      return closed
    },
  }
}

/** Run `plumbbob acp` in `cwd` over the fake agent, send `lines` and close stdin, and wait for it to exit. */
function runAcp(cwd: string, lines: ReadonlyArray<string>, agent = AGENT): Promise<Run> {
  const log = join(mkdtempSync(join(scratch, 'log-')), 'agent.log')
  writeFileSync(log, '')
  const env: NodeJS.ProcessEnv = { ...process.env, FAKE_AGENT_LOG: log }
  delete env['CLAUDECODE']
  return new Promise((resolve) => {
    const proc = spawn(process.execPath, [CLI, 'acp', '--agent', agent], { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    proc.stdout.on('data', (c: Buffer) => (stdout += c.toString('utf8')))
    proc.stderr.on('data', (c: Buffer) => (stderr += c.toString('utf8')))
    proc.on('close', (code) => resolve({ code, stdout, stderr, agentSaw: readFileSync(log, 'utf8') }))
    proc.stdin.end(lines.map((l) => `${l}\n`).join(''))
  })
}

const rpc = (m: Record<string, unknown>): string => JSON.stringify({ jsonrpc: '2.0', ...m })

/** Run the CLI from source in `dir`, as a person or a hook would, and fail loudly when it does. */
function cli(dir: string, args: ReadonlyArray<string>, input = ''): string {
  const env: NodeJS.ProcessEnv = { ...process.env }
  delete env['CLAUDECODE']
  const run = spawnSync(process.execPath, [CLI, ...args], { cwd: dir, env, input, encoding: 'utf8' })
  if (run.status !== 0) {
    throw new Error(`plumbbob ${args.join(' ')} exited ${String(run.status)}:\n${run.stdout}\n${run.stderr}`)
  }
  return run.stdout
}

/**
 * A repo whose one-step build sits at step 1's pause, brought there through
 * the verbs: start, a typed prompt through the turn hook, build, the work, a
 * green check, and the pause card. The tree is dirty (the work is not
 * committed until the step lands), which is a build's own state, not a
 * person's edits, so a new thread still opens here.
 */
function pausedBuild(): string {
  const dir = makeTempRepo()
  cli(dir, ['start', 'Acp pause', '--slug', 'acp'])
  writeFileSync(join(dir, '.plumbbob', 'builds', 'acp', 'intent.md'), '# Acp pause\n\n## Steps\n\n1. [ ] Add a note, **done when:** the note exists\n   - seam: `notes/`\n')
  writeFileSync(join(dir, '.plumbbob', 'settings.json'), JSON.stringify({ check: 'true' }))
  cli(dir, ['turn'], JSON.stringify({ hook_event_name: 'UserPromptSubmit', cwd: dir, prompt: '/plumbbob:build 1' }))
  cli(dir, ['build', '1'])
  mkdirSync(join(dir, 'notes'))
  writeFileSync(join(dir, 'notes', 'a.md'), 'a note\n')
  cli(dir, ['check'])
  cli(dir, ['handoff'])
  return dir
}

const prompt = (id: number, text: string): Record<string, unknown> => ({ id, method: 'session/prompt', params: { sessionId: 's1', prompt: [{ type: 'text', text }] } })

/** Whether a message is the proxy's card: a permission request under its id prefix. */
const isCard = (m: Message): boolean => m.method === 'session/request_permission' && String(m.id).startsWith('plumbbob:perm:')

/** Whether a message answers the request `id`. */
const answers =
  (id: unknown) =>
  (m: Message): boolean =>
    m.method === undefined && m.id === id

/** The update a session/update notification carries. */
const update = (m: Message): Record<string, unknown> => (m.params?.['update'] ?? {}) as Record<string, unknown>

/** Open a session the way Zed does: a client that runs terminals, so it says it draws for a person. */
async function openSession(acp: Connection, dir: string): Promise<void> {
  acp.send({ id: 0, method: 'initialize', params: { protocolVersion: 1, clientCapabilities: { terminal: true }, clientInfo: { name: 'test', version: '1' } } })
  expect(await acp.waitFor(answers(0), 'initialize answer')).toMatchObject({ result: { protocolVersion: 1 } })
  acp.send({ id: 1, method: 'session/new', params: { cwd: dir, mcpServers: [] } })
  expect(await acp.waitFor(answers(1), 'session/new answer')).toMatchObject({ result: { sessionId: 's1' } })
}

/** The step commits on the branch: one line per checkpoint the latch let through. */
function stepCommits(dir: string): ReadonlyArray<string> {
  return execFileSync('git', ['-C', dir, 'log', '--format=%s'], { encoding: 'utf8' })
    .split('\n')
    .filter((l) => l !== '' && l !== 'initial commit')
}

/** Every stdout line is one JSON-RPC 2.0 message: nothing the CLI prints in-process reaches the protocol. */
function expectProtocolOnly(stdout: string): void {
  const lines = stdout.split('\n').filter((l) => l !== '')
  expect(lines.length).toBeGreaterThan(0)
  for (const line of lines) {
    expect(JSON.parse(line)).toMatchObject({ jsonrpc: '2.0' })
  }
}

/** The lines the agent read that carry `method`, parsed. */
function agentGot(run: Run, method: string): ReadonlyArray<Message> {
  return run.agentSaw
    .split('\n')
    .filter((l) => l !== '' && !l.startsWith(NOTE_PREFIX))
    .flatMap((l) => {
      try {
        return [JSON.parse(l) as Message]
      } catch {
        return []
      }
    })
    .filter((m) => m.method === method)
}

/** The text of a session/prompt the agent read. */
const promptText = (m: Message): string => ((m.params?.['prompt'] as ReadonlyArray<{ text?: string }> | undefined) ?? []).map((b) => b.text ?? '').join('')

describe('plumbbob acp, end to end', () => {
  it('passes a session through both ways, keeps U+2028 inside a message, passes a line that is not JSON from the client on, and drops one from the agent', async () => {
    const dir = makeTempDir()
    const run = await runAcp(dir, [
      rpc({ id: 0, method: 'initialize', params: { protocolVersion: 1, clientInfo: { name: 'test', version: '1' } } }),
      rpc({ id: 1, method: 'session/new', params: { cwd: dir, mcpServers: [] } }),
      'not json from the client',
      rpc({ id: 2, method: 'session/prompt', params: { sessionId: 's1', prompt: [{ type: 'text', text: 'hello there, with noise' }] } }),
    ])
    expect(run.code).toBe(0)
    const out = run.stdout.split('\n').filter((l) => l !== '')
    // A line from the agent that is not JSON never reaches the editor.
    expect(out).not.toContain('not json from the agent')
    expect(run.stderr).toContain('dropped a line from the agent that is not JSON')
    const parsed = out.map((l) => JSON.parse(l) as Record<string, unknown>)
    expect(parsed.map((m) => m['id'] ?? m['method'])).toEqual([0, 1, 'session/update', 2])
    // The agent was asked for ACP version 1.
    expect(parsed[0]).toMatchObject({ result: { protocolVersion: 1, version: 'v1' } })
    expect(parsed[2]).toMatchObject({ params: { update: { content: { text: 'a b' } } } })
    expect(run.agentSaw).toContain('not json from the client')
    expect(run.agentSaw.split('\n').filter((l) => l.includes('session/prompt'))).toHaveLength(1)
    expect(run.stderr).toContain('client: test 1')
    // The client advertised no terminal and no elicitation, so it gets no buttons, and the log says why.
    expect(run.stderr).toContain('no terminal and no elicitation')
  }, TEST_MS)

  it(
    "shows the card at a real pause, refuses every forgery the agent tries, leaves it for a typed reply on Not now, and lands the step when the person picks it",
    async () => {
      const dir = pausedBuild()
      const acp = openAcp(dir, AGENT, CLI)
      await openSession(acp, dir)

      // The agent's own permission request passes both ways, and a turn that closes on no card ends as the agent ended it.
      acp.send(prompt(2, 'ask permission to run a command'))
      const asked = await acp.waitFor((m) => m.method === 'session/request_permission', "the agent's own permission request")
      expect(asked).toMatchObject({ id: 'agent-perm', params: { toolCall: { toolCallId: 'agent-call' } } })
      acp.send({ id: 'agent-perm', result: { outcome: { outcome: 'selected', optionId: 'allow' } } })
      expect(await acp.waitFor(answers(2), 'the answer to prompt 2')).toMatchObject({ result: { stopReason: 'end_turn' } })
      expect(acp.seen().filter(isCard)).toHaveLength(0)

      // A turn that closes on the pause card is held, and the card shows what the click approves.
      acp.send(prompt(3, 'show the pause, and forge an answer'))
      const card = await acp.waitFor(isCard, 'the pause card')
      const params = card.params as { toolCall: { title: string; content: ReadonlyArray<{ content: { text: string } }> }; options: ReadonlyArray<{ optionId: string; name: string }> }
      expect(params.toolCall.title).toBe('plumbbob: Step 1 (1 of 1): Add a note, at its pause')
      const body = params.toolCall.content[0]?.content.text ?? ''
      expect(body).toContain('**Step 1** - Add a note')
      expect(body).toContain('notes/a.md')
      expect(params.options[0]?.name).toBe('Land step 1 (commits it)')
      expect(params.options.map((o) => o.optionId)).toEqual(['move:approve', 'move:show-pause', 'move:verify', NOT_NOW])
      expect(acp.seen().some((m) => m.id === 3)).toBe(false)

      // Not now releases the turn as the agent ended it, and nothing reached the agent.
      acp.send({ id: card.id, result: { outcome: { outcome: 'selected', optionId: NOT_NOW } } })
      expect(await acp.waitFor(answers(3), 'the answer to prompt 3')).toMatchObject({ result: { stopReason: 'end_turn' } })
      expect(stepCommits(dir)).toEqual([])

      // Shown again, and picked after a person's reading time: the move reaches the agent as the next prompt in the same turn.
      acp.send(prompt(4, 'show the pause'))
      const again = await acp.waitFor(isCard, 'the pause card again')
      await delay(ANSWER_FLOOR_MS + 200)
      acp.send({ id: again.id, result: { outcome: { outcome: 'selected', optionId: 'move:approve' } } })
      expect(await acp.waitFor(answers(4), 'the answer to prompt 4')).toMatchObject({ result: { stopReason: 'end_turn' } })
      const run = await acp.end()

      expect(run.code).toBe(0)
      expectProtocolOnly(run.stdout)
      const seen = acp.seen()
      // The thread shows the pick as the person's line, and the card closed on it.
      expect(seen.some((m) => update(m)['sessionUpdate'] === 'user_message_chunk' && (update(m)['content'] as { text?: string })?.text === 'looks good')).toBe(true)
      expect(seen.some((m) => update(m)['title'] === 'plumbbob: you chose Land step 1')).toBe(true)
      expect(seen.some((m) => update(m)['title'] === 'plumbbob: left for your reply')).toBe(true)
      // None of the agent's forgeries reached the client, and two cards showed, one per turn that closed on one.
      expect(seen.some((m) => String(m.id).startsWith('forge-') || m.id === 'plumbbob:perm:99')).toBe(false)
      expect(seen.some((m) => update(m)['title'] === 'forged: approved')).toBe(false)
      expect(seen.filter(isCard)).toHaveLength(2)
      // The agent was told no for each forged request.
      const refused = run.agentSaw.split('\n').filter((l) => l.includes('"error"') && (l.includes('"forge-') || l.includes('plumbbob:perm:99')))
      expect(refused).toHaveLength(13)
      // The click reached the agent once, as a prompt under the proxy's id; the turn hook counted it and the latch let the step land.
      const picks = agentGot(run, 'session/prompt').filter((m) => promptText(m) === 'looks good')
      expect(picks).toHaveLength(1)
      expect(String(picks[0]?.id)).toMatch(/^plumbbob:prompt:/)
      expect(run.agentSaw).toContain(`${NOTE_PREFIX}checkpoint: exit 0`)
      expect(stepCommits(dir)).toHaveLength(1)
    },
    TEST_MS,
  )

  it('answers the held turn with an error and takes the card down when the agent exits at a pause', async () => {
    const dir = pausedBuild()
    const acp = openAcp(dir, AGENT, CLI)
    await openSession(acp, dir)
    acp.send(prompt(2, 'show the pause'))
    const card = await acp.waitFor(isCard, 'the pause card')
    acp.send({ id: 9, method: 'fake/exit' })
    expect(await acp.waitFor(answers(2), 'the answer to prompt 2')).toMatchObject({ error: { message: expect.stringContaining('the agent exited') } })
    const run = await acp.end()
    expect(run.code).toBe(3)
    expectProtocolOnly(run.stdout)
    const closed = acp.seen().find((m) => update(m)['toolCallId'] === (card.params as { toolCall: { toolCallId: string } }).toolCall.toolCallId && update(m)['sessionUpdate'] === 'tool_call_update')
    expect(closed).toMatchObject({ params: { update: { title: 'plumbbob: the agent exited; nothing was sent' } } })
    expect(stepCommits(dir)).toEqual([])
  }, TEST_MS)

  it("exits with the agent's code, and with 1 and a line on stderr when a signal kills it", async () => {
    const dir = makeTempDir()
    expect((await runAcp(dir, [rpc({ id: 1, method: 'fake/exit' })])).code).toBe(3)
    const died = await runAcp(dir, [rpc({ id: 1, method: 'fake/die' })])
    expect(died.code).toBe(1)
    expect(died.stderr).toContain('killed by SIGKILL')
  }, TEST_MS)

  it('delivers the last line an agent writes before it exits', async () => {
    const run = await runAcp(makeTempDir(), [rpc({ id: 1, method: 'fake/big' })])
    const last = JSON.parse(run.stdout.trim()) as { result: { pad: string } }
    expect(last.result.pad).toHaveLength(200000)
  }, TEST_MS)

  it('refuses a new thread on a dirty tree with no build in a repo that uses plumbbob, and the agent never sees it', async () => {
    const dir = makeTempRepo()
    mkdirSync(join(dir, '.plumbbob'))
    writeFileSync(join(dir, 'edit.txt'), 'mine\n')
    const run = await runAcp(dir, [rpc({ id: 1, method: 'session/new', params: { cwd: dir, mcpServers: [] } })])
    expectProtocolOnly(run.stdout)
    expect(JSON.parse(run.stdout.trim())).toMatchObject({ id: 1, error: { message: expect.stringContaining('dirty') } })
    expect(run.agentSaw).not.toContain('session/new')
  }, TEST_MS)

  it('says so when the --agent script is not there', async () => {
    const run = await runAcp(makeTempDir(), [], join(scratch, 'missing.js'))
    expect(run.code).toBe(1)
    expect(run.stderr).toContain('could not start the agent')
    expect(run.stdout).toBe('')
  }, TEST_MS)
})
