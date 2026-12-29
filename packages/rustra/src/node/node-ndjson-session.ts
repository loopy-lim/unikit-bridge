import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { parseUnikitErrorString, UnikitCommandError } from '../types/index.js';
import type { LoopResponseFrame } from './node-loop-contract.js';
import { tier2Outcome } from '../types/frame-engine-contract.js';
import {
  encodeFrameGroup,
  encodeMixedRequest,
  mixedFrameReader,
  type MixedOptions,
  type MixedRequest,
} from './node-mixed-frames.js';

const MAX_GROUP = 256;
const SLOT_MASK = 2048 - 1;
const MAX_SMALL_FRAME = 256;
const SURROGATE_OR_LARGE_EXPONENT = /\\u[dD]|\d[eE]\+?\d{2}/;

type Call = {
  id: number;
  command: string;
  resolve: (value: unknown) => void;
  envelope: boolean;
  group?: Call[];
  reject: (error: Error) => void;
  codec?: MixedRequest['codec'];
};

class PendingCalls {
  private readonly slots: (Call | undefined)[] = [];
  private readonly overflow = new Map<number, Call>();
  size = 0;

  add(call: Call) {
    const slot = call.id & SLOT_MASK;
    if (this.slots[slot]) this.overflow.set(call.id, call);
    else this.slots[slot] = call;
    this.size++;
  }

  take(id: number) {
    const slot = id & SLOT_MASK;
    let call = this.slots[slot];
    if (call?.id === id) this.slots[slot] = undefined;
    else {
      call = this.overflow.get(id);
      if (!call) return;
      this.overflow.delete(id);
    }
    this.size--;
    return call;
  }

  rejectAll(error: Error) {
    function reject(first: Call) {
      if (first.group) for (const call of first.group) call.reject(error);
      else first.reject(error);
    }
    for (const call of this.slots) if (call) reject(call);
    for (const call of this.overflow.values()) reject(call);
    this.slots.length = 0;
    this.overflow.clear();
    this.size = 0;
  }
}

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
  } else if (frame.ok) call.resolve(call.envelope ? frame : frame.result);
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

export function createNdjsonSession(
  proc: ChildProcessWithoutNullStreams,
  managed: boolean,
  options?: MixedOptions,
) {
  const pending = new PendingCalls();
  let autoBatch = false;
  let verified = false;
  let maxLineBytes = Infinity;
  let mixed: MixedOptions | undefined;
  let consecutiveSingles = 0;
  const scratch: Uint8Array[] = [];
  let idle = false;
  let queued: { calls: [Call, ...Call[]]; lines: string[]; frames: MixedRequest[] } | undefined;
  const readFrame = mixedFrameReader((id, body) => {
    const call = pending.take(id);
    if (!call?.codec) {
      if (call) pending.add(call);
      throw new UnikitCommandError('invoke.malformed', 'Unexpected Node frame id');
    }
    const length = body[4]! | (body[5]! << 8) | (body[6]! << 16) | (body[7]! << 24);
    if (
      body[0] !== 1 ||
      body[1] ||
      body[2] ||
      body[3] ||
      body.length === 8 ||
      (length !== 0 && length !== body.length - 8)
    ) {
      call.reject(new UnikitCommandError('invoke.malformed', 'Invalid Node frame header'));
      releaseIfIdle();
      return;
    }
    const outcome = tier2Outcome(call.codec, body, call.command, true);
    if (outcome.ok) call.resolve(outcome.value);
    else call.reject(outcome.error);
    releaseIfIdle();
  });

  function releaseIfIdle() {
    if (managed && !idle && !queued && pending.size === 0) {
      setLoopReference(proc, 'unref');
      idle = true;
    }
  }

  function send(calls: [Call, ...Call[]], payload: string | Buffer) {
    if (typeof payload === 'string') {
      const first = calls[0];
      if (calls.length > 1) first.group = calls;
      pending.add(first);
    } else for (const call of calls) pending.add(call);
    const failed = (error: unknown) => {
      if (!error) return;
      const failure = new UnikitCommandError(
        'transport.error',
        `write failed: ${error instanceof Error ? error.message : 'unknown error'}`,
        true,
      );
      for (const call of calls) {
        pending.take(call.id);
        call.reject(failure);
      }
      releaseIfIdle();
    };
    try {
      proc.stdin.write(typeof payload === 'string' ? `${payload}\n` : payload, failed);
    } catch (error) {
      failed(error);
    }
  }

  function flush() {
    if (!queued) return;
    const { calls, lines, frames } = queued;
    queued = undefined;
    if (mixed)
      consecutiveSingles = calls.length === 1 && !pending.size ? consecutiveSingles + 1 : 0;
    if (frames.length) return send(calls, encodeFrameGroup(frames, scratch));
    send(
      calls,
      calls.length === 1
        ? lines[0]!
        : `{"id":${calls[0].id},"command":"__unikit_batch_settled","args":[${lines.join(',')}]}`,
    );
  }

  return {
    get inFlight() {
      return pending.size + (queued ? 1 : 0);
    },
    encode(id: number, command: string, args: unknown) {
      if (!mixed || consecutiveSingles >= 2) return;
      return encodeMixedRequest(mixed, id, command, args, scratch);
    },
    get maxLineBytes() {
      return maxLineBytes;
    },
    readFrame,
    write(
      id: number,
      command: string,
      payload: string | MixedRequest,
      allowBatch: boolean,
      envelope: boolean,
    ) {
      return new Promise<unknown>((resolve, reject) => {
        if (idle) {
          setLoopReference(proc, 'ref');
          idle = false;
        }
        const binary = typeof payload !== 'string';
        const call = {
          id,
          command,
          resolve,
          reject,
          envelope,
          codec: binary ? payload.codec : undefined,
        };
        if (
          autoBatch &&
          allowBatch &&
          !command.startsWith('__') &&
          (binary
            ? payload.bytes.length <= MAX_SMALL_FRAME
            : payload.length <= MAX_SMALL_FRAME && !SURROGATE_OR_LARGE_EXPONENT.test(payload))
        ) {
          if (queued && binary !== Boolean(queued.frames.length)) flush();
          if (!queued) {
            queued = { calls: [call], lines: [], frames: [] };
            queueMicrotask(flush);
          } else queued.calls.push(call);
          if (binary) queued.frames.push(payload);
          else queued.lines.push(payload);
          if (queued.calls.length === MAX_GROUP) flush();
          return;
        }
        flush();
        if (managed && !autoBatch && !proc.stdin.writableCorked) {
          proc.stdin.cork();
          queueMicrotask(() => proc.stdin.uncork());
        }
        send([call], binary ? encodeFrameGroup([payload], scratch) : payload);
      });
    },
    accept(frame: LoopResponseFrame) {
      const first = pending.take(frame.id);
      if (!first) return false;
      if (managed && first.command === '__unikit_contract') {
        verified =
          !!options?.contractHash && frame.ok === true && frame.result === options.contractHash;
        if (!verified) mixed = undefined;
      }
      if (managed && first.command === '__unikit_capabilities' && frame.ok === true) {
        const capabilities = frame.result as {
          autoBatch?: unknown;
          frame?: unknown;
          maxLineBytes?: unknown;
        } | null;
        const limit = capabilities?.maxLineBytes;
        maxLineBytes =
          typeof limit === 'number' && Number.isSafeInteger(limit) && limit > 0
            ? limit
            : capabilities?.frame === 'mixed-v1'
              ? 16 * 1024 * 1024
              : Infinity;
        autoBatch =
          capabilities?.autoBatch === 'settled-v1' &&
          maxLineBytes >= MAX_GROUP * (3 * MAX_SMALL_FRAME + 1) + 128;
        mixed = verified && capabilities?.frame === 'mixed-v1' ? options : undefined;
        consecutiveSingles = 0;
      }
      if (first.group) settleBatch(first.group, frame);
      else settle(first, frame);
      releaseIfIdle();
      return first.command === '__hello' && frame.ok === true;
    },
    rejectAll(error: UnikitCommandError) {
      idle = true;
      if (queued) for (const call of queued.calls) call.reject(error);
      queued = undefined;
      pending.rejectAll(error);
    },
  };
}
