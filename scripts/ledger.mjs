import { readFileSync, writeFileSync } from 'node:fs';
import solc from 'solc';
import { keccak256 } from 'ethers';
const file = 'PasswordLedger.sol';
const input = {
  language: 'Solidity',
  sources: { [file]: { content: readFileSync(`contracts/${file}`, 'utf8') } },
  settings: {
    evmVersion: 'shanghai',
    metadata: { bytecodeHash: 'none' },
    outputSelection: { '*': { '*': ['evm.bytecode.object', 'evm.deployedBytecode.object'] } },
  },
};
const output = JSON.parse(solc.compile(JSON.stringify(input)));
for (const e of output.errors || []) if (e.severity === 'error') throw Error(e.formattedMessage);
const { bytecode, deployedBytecode } = output.contracts[file].PasswordLedger.evm;
writeFileSync(
  'public/ledger.json',
  JSON.stringify({
    bytecode: '0x' + bytecode.object,
    runtime: keccak256('0x' + deployedBytecode.object),
  }),
);
