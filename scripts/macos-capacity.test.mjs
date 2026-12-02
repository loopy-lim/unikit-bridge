import test from 'node:test';
import assert from 'node:assert/strict';
import { capacityOnly } from './macos-capacity.mjs';

const mac = {id:1, name:'rust (macos-latest)', conclusion:'cancelled', runner_name:'', steps:[], labels:['macos-latest']};
const gate = {name:'gate', conclusion:'failure'};
const evidence = () => [{message:'The job was not acquired by Runner of type hosted even after multiple attempts'}];
test('only unassigned hosted macOS capacity loss may retry', () => {
  assert.equal(capacityOnly([mac,gate,{name:'rn-ios',conclusion:'skipped'}], evidence), true);
  for (const changed of [{runner_name:'host'}, {steps:[{}]}, {labels:['self-hosted']}, {conclusion:'failure'}, {name:'unrelated'}]) assert.equal(capacityOnly([{...mac,...changed},gate],evidence),false);
  assert.equal(capacityOnly([mac,gate],()=>[]),false);
  assert.equal(capacityOnly([mac,gate,{name:'ts-tests',conclusion:'failure'}],evidence),false);
  assert.equal(capacityOnly([gate],evidence),false);
});
