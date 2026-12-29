import { registerRootComponent } from 'expo';
import { useEffect, useState } from 'react';
import { Button, Text, View } from 'react-native';
import { UnikitCommandError } from '@unikit-bridge/rustra/types';
import { forEachChunk } from '@unikit-bridge/rustra/react-native';
import * as api from './generated/react-native';
import { runProbe } from './probe';
const { add, divide, even, multiply } = api;

async function verify() {
  const a = await add(-20, 62);
  const b = await multiply(a, -3);
  const c = await divide(b, 2);
  if (a !== 42 || b !== -126 || c !== -63 || (await even(c)) !== false) {
    throw new Error('Unexpected Rust result');
  }
  for (const [call, code] of [
    [() => divide(1, 0), 'math.zero_divisor'],
    [() => add(2147483647, 1), 'math.overflow'],
  ] as const) {
    try {
      await call();
    } catch (error) {
      if (error instanceof UnikitCommandError && error.code === code) continue;
      throw error;
    }
    throw new Error(`Expected ${code}`);
  }
  const checks = ['6 checks passed'];
  if ('panicProbe' in api && typeof api.panicProbe === 'function') {
    try {
      await api.panicProbe(0);
      throw new Error('Expected Rust panic');
    } catch (error) {
      if (!(error instanceof UnikitCommandError && error.code === 'internal')) throw error;
    }
    if ((await add(40, 2)) !== 42) throw new Error('Recovery failed');
    checks.push('panic recovered');
  }
  if ('echoChunk' in api && typeof api.echoChunk === 'function') {
    const echo = api.echoChunk;
    const input = new Uint8Array(1024 * 1024 + 17);
    for (let i = 0; i < input.length; i++) input[i] = (i + (i >>> 16)) & 255;
    let received = 0;
    await forEachChunk(input, async (chunk, offset) => {
      const output = new Uint8Array(await echo(chunk));
      if (output.length !== chunk.length || offset !== received) throw new Error('Invalid chunk');
      for (let i = 0; i < output.length; i++) {
        if (output[i] !== input[offset + i]) throw new Error(`Mismatch at ${offset + i}`);
      }
      received += output.length;
    });
    if (received !== input.length) throw new Error('Incomplete transfer');
    checks.push(`${received} bytes verified`);
  }
  return checks.join('\n');
}

function App() {
  const [status, setStatus] = useState('Checking Rust…');
  const [value, setValue] = useState(0);
  const [report, setReport] = useState('');
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    void verify().then(
      (result) => {
        setStatus(result);
        setBusy(false);
      },
      (error) => setStatus(String(error)),
    );
  }, []);
  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 16 }}>
      <Text>UniKit · Rust via JSI</Text>
      <Text>{status}</Text>
      <Text style={{ fontSize: 40 }}>{value}</Text>
      <Button title="+ 1" onPress={() => void add(value, 1).then(setValue)} />
      <Button
        title="Run JS probe"
        disabled={busy}
        onPress={() => {
          setBusy(true);
          setReport('Measuring…');
          void runProbe()
            .then(setReport, (error) => setReport(String(error)))
            .finally(() => setBusy(false));
        }}
      />
      <Text selectable>{report}</Text>
    </View>
  );
}

registerRootComponent(App);
