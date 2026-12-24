import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';
import {
  evalCommandNative,
  evalCommandWasm,
  reloadSwappedEngine,
} from '../modules/UnikitWasmSpike/src';

jest.mock('../modules/UnikitWasmSpike/src', () => ({
  loadBundledEngine: async () => ({
    engineVersion: 2,
    contractHash: 'test',
    instantiateMs: 1,
  }),
  reloadSwappedEngine: jest.fn(async () => ({
    engineVersion: 3,
    contractHash: 'test',
    instantiateMs: 1,
  })),
  makeEnvelope: async () => [42],
  evalCommandWasm: jest.fn(async () => ({ hex: '2a', ms: 1 })),
  evalCommandNative: jest.fn(async () => ({ hex: '2a', ms: 1 })),
}));

test('compares both commands before and after a successful engine swap', async () => {
  let app: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    app = ReactTestRenderer.create(<App />);
  });
  expect(reloadSwappedEngine).toHaveBeenCalledTimes(1);
  expect(evalCommandWasm).toHaveBeenCalledTimes(4);
  expect(evalCommandNative).toHaveBeenCalledTimes(4);
  await ReactTestRenderer.act(async () => app.unmount());
});
