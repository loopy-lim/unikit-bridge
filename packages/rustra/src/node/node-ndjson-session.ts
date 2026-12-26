import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { parseUnikitErrorString, UnikitCommandError } from '../types/index.js';
import type { LoopResponseFrame } from './node-loop-contract.js';

const MAX_GROUP = 256;
const MAX_SMALL_FRAME = 256;
const SURROGATE_OR_LARGE_EXPONENT = /\\u[dD]|\d[eE]\+?\d{2}/;

type Call = {
  id: number;
  command: string;
  resolve: (frame: LoopResponseFrame) => void;
  reject: (error: UnikitCommandError) => void;
};

function setLoopReference(proc: ChildProcessWithoutNullStreams, action: 'ref' | 'unref') {
  proc[action]();
  for (const stream of [proc.stdin, proc.stdout, proc.stderr]) {
    const pipe = stream as { ref?(): void; unref?(): void };
    pipe[action]?.();
  }
}

function settle(call: Call, frame: LoopResponseFrame) {
  if (typeof frame.ok !== 'boolean') {
    call.reject(
      new UnikitCommandError('invoke.malformed', 'Runtime response is missing a boolean ok field'),
    );
  } else if (frame.ok) call.resolve(frame);
  else if (frame.error == null || typeof frame.error === 'string')
    call.reject(parseUnikitErrorString(frame.error ?? 'invoke failed'));
  else
    call.reject(new UnikitCommandError('invoke.malformed', 'Runtime error field must be a string'));
}

function isReply(value: unknown, id: number): value is LoopResponseFrame {
  if (
    !value ||
    typeof value !== 'object' ||
    !('id' in value) ||
    value.id !== id ||
    !('ok' in value)
  )
    return false;
  return value.ok === true
    ? 'result' in value
    : value.ok === false && 'error' in value && typeof value.error === 'string';
}

function settleBatch(calls: Call[], frame: LoopResponseFrame) {
  if (frame.ok !== true) {
    for (const call of calls) settle(call, frame);
    return;
  }
  const results = frame.result;
  const replies: unknown[] =
    Array.isArray(results) && results.length === calls.length ? results : [];
  for (const [i, call] of calls.entries()) {
    const reply = replies[i];
    if (isReply(reply, call.id)) settle(call, reply);
    else
      call.reject(new UnikitCommandError('invoke.malformed', 'Invalid automatic batch response'));
  }
}

export function createNdjsonSession(proc: ChildProcessWithoutNullStreams, managed: boolean) {
  const pending = new Map<number, [Call, ...Call[]]>();
  let autoBatch = false;
  let idle = false;
  let queued: { calls: [Call, ...Call[]]; lines: [string, ...string[]] } | undefined;

  function releaseIfIdle() {
    if (managed && !queued && pending.size === 0) {
      setLoopReference(proc, 'unref');
      idle = true;
    }
  }

  function send(calls: [Call, ...Call[]], line: string) {
    const id = calls[0].id;
    pending.set(id, calls);
    const failed = (error: unknown) => {
      if (!error || !pending.delete(id)) return;
      const failure = new UnikitCommandError(
        'transport.error',
        `write failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        true,
      );
      for (const call of calls) call.reject(failure);
      releaseIfIdle();
    };
    try {
      proc.stdin.write(`${line}\n`, failed);
    } catch (error) {
      failed(error);
    }
  }

  function flush() {
    if (!queued) return;
    const { calls, lines } = queued;
    queued = undefined;
    send(
      calls,
      calls.length === 1
        ? lines[0]
        : `{"id":${calls[0].id},"command":"__unikit_batch_settled","args":[${lines.join(',')}]}`,
    );
  }

  return {
    get inFlight() {
      return pending.size + (queued ? 1 : 0);
    },
    write(id: number, command: string, line: string, allowBatch: boolean) {
      return new Promise<LoopResponseFrame>((resolve, reject) => {
        if (idle) {
          setLoopReference(proc, 'ref');
          idle = false;
        }
        const call = { id, command, resolve, reject };
        if (
          autoBatch &&
          allowBatch &&
          !command.startsWith('__') &&
          line.length <= MAX_SMALL_FRAME &&
          !SURROGATE_OR_LARGE_EXPONENT.test(line)
        ) {
          if (!queued) {
            queued = { calls: [call], lines: [line] };
            queueMicrotask(flush);
            return;
          }
          queued.calls.push(call);
          queued.lines.push(line);
          if (queued.calls.length === MAX_GROUP) flush();
          return;
        }
        flush();
        if (managed && !autoBatch && !proc.stdin.writableCorked) {
          proc.stdin.cork();
          queueMicrotask(() => proc.stdin.uncork());
        }
        send([call], line);
      });
    },
    accept(frame: LoopResponseFrame) {
      const calls = pending.get(frame.id);
      if (!calls) return false;
      pending.delete(frame.id);
      const first = calls[0];
      if (managed && first.command === '__unikit_capabilities' && frame.ok === true)
        autoBatch = (frame.result as { autoBatch?: unknown } | null)?.autoBatch === 'settled-v1';
      if (calls.length === 1) settle(first, frame);
      else settleBatch(calls, frame);
      releaseIfIdle();
      return first.command === '__hello' && frame.ok === true;
    },
    rejectAll(error: UnikitCommandError) {
      if (queued) for (const call of queued.calls) call.reject(error);
      queued = undefined;
      for (const calls of pending.values()) for (const call of calls) call.reject(error);
      pending.clear();
    },
  };
}
