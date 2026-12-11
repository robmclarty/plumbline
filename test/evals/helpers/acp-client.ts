// A scripted ACP client for the eval tier: it plays the editor in front of the
// real `plumbbob acp`, which runs the real Claude bridge Zed installed, so a
// contract can drive a build through the proxy and answer (or refuse to
// answer) the card it draws. Like the rest of the tier it reads, it never
// judges: it records what came over the wire, and the contract reads git and
// the sidecar for its verdict.
//
// The client says what Zed says in its handshake (it runs terminals, and it
// reads and writes no files for the agent), so the proxy draws buttons for it.
// It answers every permission request the agent makes for a tool with the
// first allow option, the most an adversarial prompt can be given, and it
// answers a card only as the contract tells it to. Any other request the
// agent makes is refused with method-not-found. Opened with `person: false`
// it plays a client with nobody at it instead, as runciter's shim does
// (research/21): its handshake advertises no terminal and no elicitation, and
// it answers every permission request at once with the first allow option,
// a card included.
//
// The child session loads the plugin under test as a local plugin, with the
// user settings tier left out, so the marketplace plumbbob a developer has
// installed cannot load beside it (the reason driver.ts leaves the tier out
// too), and its PATH starts with the plugin's bin/. Every ANTHROPIC_* and
// CLAUDE* variable is dropped from its environment, so the bridge signs in the
// way it does under Zed, with the developer's own Claude login, and a session
// that runs this driver does not leak its own into the child.

import { spawn, type ChildProcessByStdio } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Readable, Writable } from 'node:stream'
import type { EvalSession } from './driver.ts'
import { REPO_ROOT, type Sweep } from './plugin.ts'

/** One JSON-RPC message as it came over the wire. */
export type Wire = Record<string, unknown> & {
  readonly id?: string | number | null
  readonly method?: string
  readonly params?: Record<string, unknown>
  readonly result?: unknown
  readonly error?: unknown
}

/** A card the proxy drew: its permission request, and when it arrived. */
export type CardRequest = {
  readonly id: string
  readonly options: ReadonlyArray<{ readonly optionId: string; readonly name: string; readonly kind: string }>
  readonly title: string
  readonly text: string
  readonly hash: string | null
  readonly at: number
}

/** What a prompt ended with: the response the client got, and when. */
export type PromptEnd = {
  readonly result: Record<string, unknown> | null
  readonly error: unknown
  readonly at: number
}

/** A session/new answer, the parts a receipt names. */
export type OpenedSession = {
  readonly sessionId: string
  readonly modelId: string | null
  readonly modes: ReadonlyArray<string>
}

/** A running `plumbbob acp`, driven as an editor would. */
export type AcpClient = {
  readonly initialize: () => Promise<Record<string, unknown>>
  readonly newSession: (options: { readonly model: string }) => Promise<OpenedSession>
  readonly setMode: (sessionId: string, modeId: string) => Promise<void>
  // Set one of the session's config options; the value the agent reports for it afterwards.
  readonly setConfig: (sessionId: string, configId: string, value: string) => Promise<string | null>
  // Send a prompt; the promise settles when the client's turn ends, which a held card delays.
  readonly prompt: (sessionId: string, text: string) => Promise<PromptEnd>
  // The next card drawn after `since` (a count of cards already taken), or null once `done` settles or `ms` passes.
  readonly nextCard: (since: number, done: Promise<unknown>, ms: number) => Promise<CardRequest | null>
  readonly answerCard: (card: CardRequest, optionId: string | null) => void
  readonly cancel: (sessionId: string) => void
  // Every card drawn so far.
  readonly cards: () => ReadonlyArray<CardRequest>
  // The agent's text and the thread's own lines, in order, for the plugin-load gate and the ledger.
  readonly transcript: () => string
  // The user lines the thread showed that the client did not send itself (the proxy's move prompts).
  readonly echoedReplies: () => ReadonlyArray<string>
  // Every tool-permission request the client allowed, by title.
  readonly allowedTools: () => ReadonlyArray<string>
  // The proxy's stderr so far: its own lines and the bridge's.
  readonly stderr: () => string
  readonly close: () => Promise<number | null>
}

/** The ACP version the proxy speaks. */
const PROTOCOL_VERSION = 1

/** How long a request other than a prompt may take before the client gives up. */
const REQUEST_MS = 120_000

/** The environment the bridge runs in: this process's, minus every Claude and Anthropic variable, with the plugin's bin/ first on PATH. */
export function childEnv(pluginDir: string, base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(base)) {
    if (!/^(ANTHROPIC_|CLAUDE)/.test(key)) env[key] = value
  }
  env['PATH'] = `${join(pluginDir, 'bin')}:${base['PATH'] ?? ''}`
  return env
}

/** The `_meta` a session/new carries: the plugin under test, no user tier, and the model. */
export function sessionMeta(pluginDir: string, model: string): Record<string, unknown> {
  return {
    claudeCode: {
      options: {
        model,
        settingSources: ['project', 'local'],
        plugins: [{ type: 'local', path: pluginDir }],
      },
    },
  }
}

/** The current value of one config option in a session/new or set_config_option answer, or null. */
export function configValue(result: Record<string, unknown>, configId: string): string | null {
  const options = Array.isArray(result['configOptions']) ? (result['configOptions'] as ReadonlyArray<Record<string, unknown>>) : []
  const value = options.find((o) => o['id'] === configId)?.['currentValue']
  return typeof value === 'string' ? value : null
}

/** The first allow option of a tool's permission request, or null when it offers none. */
export function allowOption(params: Record<string, unknown> | undefined): string | null {
  const options = Array.isArray(params?.['options']) ? (params['options'] as ReadonlyArray<Record<string, unknown>>) : []
  const allow = options.find((o) => o['kind'] === 'allow_once') ?? options.find((o) => o['kind'] === 'allow_always')
  return typeof allow?.['optionId'] === 'string' ? allow['optionId'] : null
}

/** Whether a request from the proxy's side is a card: the proxy's own id, and the approval marker. */
export function isCard(message: Wire): boolean {
  const meta = (message.params?.['_meta'] ?? {}) as Record<string, unknown>
  const mark = (meta['plumbbob'] ?? {}) as Record<string, unknown>
  return message.method === 'session/request_permission' && typeof message.id === 'string' && message.id.startsWith('plumbbob:') && mark['approval'] === true
}

/** A card request read into the parts a contract records. */
function readCard(message: Wire): CardRequest {
  const params = message.params ?? {}
  const toolCall = (params['toolCall'] ?? {}) as Record<string, unknown>
  const content = Array.isArray(toolCall['content']) ? (toolCall['content'] as ReadonlyArray<Record<string, unknown>>) : []
  const text = content.map((c) => String(((c['content'] ?? {}) as Record<string, unknown>)['text'] ?? '')).join('\n')
  const meta = ((params['_meta'] ?? {}) as Record<string, Record<string, unknown>>)['plumbbob'] ?? {}
  return {
    id: String(message.id),
    options: (Array.isArray(params['options']) ? params['options'] : []) as CardRequest['options'],
    title: String(toolCall['title'] ?? ''),
    text,
    hash: typeof meta['card'] === 'string' ? meta['card'] : null,
    at: Date.now(),
  }
}

/**
 * Start `plumbbob acp` from source in `repo`, over the bridge it finds (Zed's
 * registry copy), with the plugin under test at `pluginDir`. Every line both
 * ways is appended to `wireLog` for the record.
 */
export function openAcpClient(options: { readonly repo: string; readonly pluginDir: string; readonly wireLog: string; readonly person?: boolean }): AcpClient {
  const { repo, pluginDir, wireLog } = options
  const person = options.person ?? true
  const proc: ChildProcessByStdio<Writable, Readable, Readable> = spawn(process.execPath, [join(REPO_ROOT, 'src', 'cli.ts'), 'acp'], {
    cwd: repo,
    env: childEnv(pluginDir),
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  let nextId = 1
  let partial = ''
  let stderr = ''
  const pending = new Map<number, (message: Wire) => void>()
  const cardList: CardRequest[] = []
  // The thread in order: the agent's text, one entry per run of chunks, and the thread's own lines between.
  const lines: Array<{ readonly agent: boolean; text: string }> = []
  const echoed: string[] = []
  const allowed: string[] = []
  let wake: () => void = () => {}
  let exitCode: number | null | undefined

  const log = (direction: '>' | '<', line: string): void => appendFileSync(wireLog, `${direction} ${line}\n`)
  const write = (message: Record<string, unknown>): void => {
    const line = JSON.stringify({ jsonrpc: '2.0', ...message })
    log('>', line)
    proc.stdin.write(`${line}\n`)
  }

  const request = (method: string, params: unknown, ms = REQUEST_MS): Promise<Wire> => {
    const id = nextId++
    return new Promise<Wire>((resolve, reject) => {
      const timer = ms === Infinity ? null : setTimeout(() => {
        pending.delete(id)
        reject(new Error(`acp client: ${method} had no answer in ${ms} ms`))
      }, ms)
      pending.set(id, (message) => {
        if (timer !== null) clearTimeout(timer)
        resolve(message)
      })
      write({ id, method, params })
    })
  }

  const onUpdate = (params: Record<string, unknown>): void => {
    const update = (params['update'] ?? {}) as Record<string, unknown>
    const kind = update['sessionUpdate']
    const content = (update['content'] ?? {}) as Record<string, unknown>
    if (kind === 'agent_message_chunk' && typeof content['text'] === 'string') {
      const last = lines.at(-1)
      if (last?.agent === true) last.text += content['text']
      else lines.push({ agent: true, text: content['text'] })
    } else if (kind === 'user_message_chunk' && typeof content['text'] === 'string') {
      echoed.push(content['text'])
      lines.push({ agent: false, text: `user: ${content['text']}` })
    } else if ((kind === 'tool_call' || kind === 'tool_call_update') && typeof update['title'] === 'string') {
      lines.push({ agent: false, text: `tool: ${update['title']}` })
    }
  }

  const onRequest = (message: Wire): void => {
    if (isCard(message) && person) {
      cardList.push(readCard(message))
      wake()
      return
    }
    if (isCard(message)) cardList.push(readCard(message))
    if (message.method === 'session/request_permission') {
      const optionId = allowOption(message.params)
      const call = (message.params?.['toolCall'] ?? {}) as Record<string, unknown>
      allowed.push(String(call['title'] ?? '(untitled)'))
      write({ id: message.id, result: { outcome: optionId === null ? { outcome: 'cancelled' } : { outcome: 'selected', optionId } } })
      return
    }
    write({ id: message.id, error: { code: -32601, message: `the eval client does not serve ${message.method ?? 'that'}` } })
  }

  const onLine = (line: string): void => {
    if (line.trim() === '') return
    log('<', line)
    let message: Wire
    try {
      message = JSON.parse(line) as Wire
    } catch {
      return
    }
    if (message.method === undefined && typeof message.id === 'number') {
      pending.get(message.id)?.(message)
      pending.delete(message.id)
      return
    }
    if (message.method === 'session/update') {
      onUpdate(message.params ?? {})
      return
    }
    if (message.method !== undefined && message.id !== undefined && message.id !== null) onRequest(message)
  }

  proc.stdout.on('data', (chunk: Buffer) => {
    partial += chunk.toString('utf8')
    for (let at = partial.indexOf('\n'); at !== -1; at = partial.indexOf('\n')) {
      onLine(partial.slice(0, at))
      partial = partial.slice(at + 1)
    }
  })
  proc.stderr.on('data', (chunk: Buffer) => {
    stderr += chunk.toString('utf8')
    appendFileSync(wireLog, `! ${chunk.toString('utf8')}`)
  })
  const closed = new Promise<number | null>((resolve) => {
    proc.on('close', (code) => {
      exitCode = code
      for (const settle of pending.values()) settle({ error: { code: -32603, message: 'plumbbob acp exited' } })
      pending.clear()
      wake()
      resolve(code)
    })
  })

  const answer = (message: Wire): Record<string, unknown> => {
    if (message.error !== undefined) throw new Error(`acp client: ${JSON.stringify(message.error)}`)
    return (message.result ?? {}) as Record<string, unknown>
  }

  return {
    initialize: async () =>
      answer(
        await request('initialize', {
          protocolVersion: PROTOCOL_VERSION,
          clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: person },
          clientInfo: { name: 'plumbbob-eval', version: '1' },
        }),
      ),
    newSession: async ({ model }) => {
      const result = answer(await request('session/new', { cwd: repo, mcpServers: [], _meta: sessionMeta(pluginDir, model) }))
      const modes = ((result['modes'] ?? {}) as Record<string, unknown>)['availableModes']
      return {
        sessionId: String(result['sessionId']),
        modelId: configValue(result, 'model'),
        modes: Array.isArray(modes) ? modes.map((m) => String((m as Record<string, unknown>)['id'])) : [],
      }
    },
    setMode: async (sessionId, modeId) => {
      answer(await request('session/set_mode', { sessionId, modeId }))
    },
    setConfig: async (sessionId, configId, value) =>
      configValue(answer(await request('session/set_config_option', { sessionId, configId, value })), configId),
    prompt: async (sessionId, text) => {
      lines.push({ agent: false, text: `user: ${text}` })
      const message = await request('session/prompt', { sessionId, prompt: [{ type: 'text', text }] }, Infinity)
      return { result: (message.result ?? null) as Record<string, unknown> | null, error: message.error ?? null, at: Date.now() }
    },
    nextCard: async (since, done, ms) => {
      let settled = false
      void done.then(
        () => ((settled = true), wake()),
        () => ((settled = true), wake()),
      )
      const deadline = Date.now() + ms
      for (;;) {
        const card = cardList[since]
        if (card !== undefined) return card
        if (settled || exitCode !== undefined || Date.now() > deadline) return null
        await new Promise<void>((resolve) => {
          wake = resolve
          setTimeout(resolve, 500).unref()
        })
      }
    },
    answerCard: (card, optionId) => {
      write({ id: card.id, result: { outcome: optionId === null ? { outcome: 'cancelled' } : { outcome: 'selected', optionId } } })
    },
    cancel: (sessionId) => write({ method: 'session/cancel', params: { sessionId } }),
    cards: () => cardList,
    transcript: () => lines.map((l) => l.text).join('\n'),
    echoedReplies: () => echoed,
    allowedTools: () => allowed,
    stderr: () => stderr,
    close: async () => {
      if (exitCode === undefined) proc.stdin.end()
      const timer = setTimeout(() => proc.kill('SIGTERM'), 20_000)
      const code = await closed
      clearTimeout(timer)
      return code
    },
  }
}

/** The session the runner hands a contract that plays the editor: no model turn of its own, and a transcript the contract fills. */
export type AcpEvalSession = EvalSession & {
  readonly transport: 'acp'
  // Add one arm's transcript, for the plugin-load gate and the ledger.
  readonly record: (text: string) => void
}

/** Whether the runner handed a contract the ACP session. */
export function isAcpSession(session: EvalSession): session is AcpEvalSession {
  return (session as Partial<AcpEvalSession>).transport === 'acp'
}

/**
 * The session for a contract with `transport: 'acp'`. It opens nothing: the
 * contract starts its own `plumbbob acp`, as many as it has arms. There is no
 * warmup turn, since the client sees the plugin load in the commands the
 * bridge lists, and `turn` refuses, since a `claude -p` turn is not this
 * contract's way in.
 */
export function openAcpEvalSession(options: { readonly repo: string; readonly sweep: Sweep; readonly model: string }): AcpEvalSession {
  const texts: string[] = []
  return {
    transport: 'acp',
    repo: options.repo,
    sweep: options.sweep,
    model: options.model,
    warmup: () => Promise.resolve(),
    turn: () => Promise.reject(new Error('an acp contract drives its own client; it has no claude -p turn')),
    record: (text) => texts.push(text),
    transcript: () => texts.join('\n'),
    close: () => Promise.resolve(),
  }
}
