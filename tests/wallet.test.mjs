import test from 'node:test';
import assert from 'node:assert/strict';
import { connectWallet } from '../src/utils/web3.js';

const account = '0x' + '12'.repeat(20);
const sepolia = '0xaa36a7';

function wallet(t, switchNetwork) {
  let chain = '0x1';
  const calls = [];
  globalThis.window = { ethereum: { async request({ method, params }) {
    calls.push(method);
    if (method === 'eth_chainId') return chain;
    if (method === 'wallet_switchEthereumChain') {
      assert.deepEqual(params, [{ chainId: sepolia }]);
      chain = switchNetwork();
      return null;
    }
    if (method === 'eth_requestAccounts' || method === 'eth_accounts') return [account];
    throw Error('Unexpected wallet operation: ' + method);
  } } };
  t.after(() => { delete globalThis.window; });
  return calls;
}

test('Connect Wallet requests Sepolia once and connects after approval', async t => {
  const calls = wallet(t, () => sepolia);
  assert.equal(await (await connectWallet()).signer.getAddress(), account);
  await connectWallet();
  assert.equal(calls.filter(m => m === 'wallet_switchEthereumChain').length, 1);
});

test('a wallet that stays on mainnet cannot proceed', async t => {
  const calls = wallet(t, () => '0x1');
  await assert.rejects(connectWallet(), /Sepolia/);
  assert.ok(!calls.includes('eth_requestAccounts'));
});

test('declining the switch stops connection', async t => {
  const calls = wallet(t, () => { throw Object.assign(Error(), { code: 4001 }); });
  await assert.rejects(connectWallet(), /cancelled/i);
  assert.ok(!calls.includes('eth_requestAccounts'));
});
