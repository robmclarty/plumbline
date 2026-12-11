import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { agentCommand, createLineSplitter, findZedBridge, refusal, zedDataDir, type BridgeFs } from '../acp.ts'
import { start } from '../start.ts'
import { cleanupTempRepos, makeTempDir, makeTempRepo } from '../../../test/helpers/temp-repo.ts'
import { captureIoAsync } from '../../../test/helpers/capture-io.ts'

afterAll(cleanupTempRepos)

describe('agentCommand', () => {
  const none = (): string | null => null
  const there = (): boolean => true

  it('runs the bridge Zed installed, under node when it is a script, else claude-agent-acp on PATH', () => {
    expect(agentCommand([], () => '/zed/claude-agent-acp', there)).toEqual({ argv: ['/zed/claude-agent-acp'] })
    expect(agentCommand([], () => '/zed/dist/index.js', there)).toEqual({ argv: [process.execPath, '/zed/dist/index.js'] })
    expect(agentCommand([], none, there)).toEqual({ argv: ['claude-agent-acp'] })
  })

  it('runs --agent as given: a script under node, anything else as one executable', () => {
    for (const script of ['a.js', 'a.mjs', 'a.cjs']) {
      expect(agentCommand(['--agent', script], none, there)).toEqual({ argv: [process.execPath, script] })
    }
    expect(agentCommand(['--agent', '/bin/agent'], () => '/zed/bridge', there)).toEqual({ argv: ['/bin/agent'] })
  })

  it('refuses --agent with no value rather than run some other agent', () => {
    for (const args of [['--agent'], ['--agent', '--other']]) {
      const choice = agentCommand(args, () => '/zed/bridge', there)
      expect(choice).toEqual({ refused: expect.stringContaining('--agent needs the agent to run') })
    }
  })

  it('refuses a script that is not there, naming it', () => {
    expect(agentCommand(['--agent', '/missing/agent.js'], none, () => false)).toEqual({ refused: expect.stringContaining('/missing/agent.js') })
  })
})

describe('zedDataDir', () => {
  it('reads each platform where Zed keeps its data', () => {
    expect(zedDataDir('/h', 'darwin', {})).toBe(join('/h', 'Library', 'Application Support', 'Zed'))
    expect(zedDataDir('/h', 'linux', {})).toBe(join('/h', '.local', 'share', 'zed'))
    expect(zedDataDir('/h', 'linux', { XDG_DATA_HOME: '/x' })).toBe(join('/x', 'zed'))
    expect(zedDataDir('/h', 'win32', { LOCALAPPDATA: 'C:/L' })).toBe(join('C:/L', 'Zed'))
    expect(zedDataDir('/h', 'win32', {})).toBeNull()
  })
})

describe('findZedBridge', () => {
  /** A filesystem of the given paths, every parent a listable folder. */
  function fsOf(paths: ReadonlyArray<string>): BridgeFs {
    const all = new Set<string>()
    for (const path of paths) {
      let at = path
      while (at !== '/' && at !== '.') {
        all.add(at)
        at = join(at, '..')
      }
    }
    return {
      exists: (path) => all.has(path),
      list: (dir) => [...all].filter((p) => join(p, '..') === dir).map((p) => p.slice(dir.length + 1)),
    }
  }
  const versions = join('/zed', 'external_agents', 'registry', 'claude-acp')
  const npx = join('/zed', 'external_agents', 'registry', 'npx', 'claude-acp', 'node_modules', '@agentclientprotocol', 'claude-agent-acp', 'dist', 'index.js')

  it('takes the newest versioned binary, by version and not by name', () => {
    const fs = fsOf([
      join(versions, 'v_0.9.0_aa', 'claude-agent-acp'),
      join(versions, 'v_0.115.1_bb', 'claude-agent-acp'),
      join(versions, 'v_0.115.0_cc', 'claude-agent-acp'),
      npx,
    ])
    expect(findZedBridge('/zed', fs)).toBe(join(versions, 'v_0.115.1_bb', 'claude-agent-acp'))
  })

  it('skips a version folder with no binary, then falls back to the npx copy, then to nothing', () => {
    expect(findZedBridge('/zed', fsOf([join(versions, 'v_0.116.0_dd', 'README'), npx]))).toBe(npx)
    expect(findZedBridge('/zed', fsOf(['/elsewhere/file']))).toBeNull()
    expect(findZedBridge(null, fsOf([npx]))).toBeNull()
  })
})

describe('createLineSplitter', () => {
  /** Feed chunks and collect the lines and the oversize reports. */
  function split(chunks: ReadonlyArray<Buffer>, max?: number): { lines: string[]; big: number[] } {
    const lines: string[] = []
    const big: number[] = []
    const splitter = createLineSplitter(
      (line) => lines.push(line),
      (n) => big.push(n),
      max,
    )
    for (const chunk of chunks) splitter.push(chunk)
    splitter.end()
    return { lines, big }
  }

  it('splits at LF alone, so U+2028 and U+2029 inside a string keep a message whole', () => {
    const message = JSON.stringify({ jsonrpc: '2.0', method: 'session/update', params: { text: 'a\u2028b\u2029c' } })
    const bytes = Buffer.from(`${message}\n`)
    // Cut the stream inside the three-byte U+2028.
    const cut = bytes.indexOf(Buffer.from('\u2028')) + 1
    const { lines } = split([bytes.subarray(0, cut), bytes.subarray(cut)])
    expect(lines).toEqual([message])
    expect(JSON.parse(lines[0] ?? '')).toMatchObject({ params: { text: 'a\u2028b\u2029c' } })
  })

  it('drops one CR before the LF, and keeps the last line when the stream ends without one', () => {
    expect(split([Buffer.from('one\r\ntwo\nthree')]).lines).toEqual(['one', 'two', 'three'])
  })

  it('drops a line longer than the cap and says so, then reads on', () => {
    const { lines, big } = split([Buffer.from('x'.repeat(10)), Buffer.from('x'.repeat(10)), Buffer.from('\nok\n')], 15)
    expect(lines).toEqual(['ok'])
    expect(big).toHaveLength(1)
  })
})

describe('refusal: a new thread on a dirty tree', () => {
  it('opens outside a repo and in a clean one', () => {
    expect(refusal(makeTempDir())).toBeNull()
    expect(refusal(makeTempRepo())).toBeNull()
  })

  it('opens a dirty repo that never ran plumbbob, where the thread is a plain one until a plan starts', () => {
    const dir = makeTempRepo()
    writeFileSync(join(dir, 'edit.txt'), 'mine\n')
    expect(refusal(dir)).toBeNull()
  })

  it('refuses a dirty repo that uses plumbbob and has no build, from a subdirectory too', () => {
    const dir = makeTempRepo()
    mkdirSync(join(dir, '.plumbbob'))
    mkdirSync(join(dir, 'sub'))
    writeFileSync(join(dir, 'sub', 'edit.txt'), 'mine\n')
    expect(refusal(dir)).toContain('dirty')
    expect(refusal(join(dir, 'sub'))).toContain('dirty')
  })

  it('lets the untracked settings scaffold stand, as start does', () => {
    const dir = makeTempRepo()
    mkdirSync(join(dir, '.plumbbob'))
    writeFileSync(join(dir, '.plumbbob', 'settings.json'), '{}\n')
    expect(refusal(dir)).toBeNull()
  })

  it('opens a dirty tree while a build is active', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['Active']))
    writeFileSync(join(dir, 'edit.txt'), 'mine\n')
    expect(refusal(dir)).toBeNull()
  })
})
