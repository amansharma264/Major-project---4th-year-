import { useState } from 'react';
import {
  configureLedger,
  deployLedger,
  ledgerAddress,
  transactions,
  verifyDigest,
  storeHashOnBlockchain,
} from '@/utils/web3';
import { generateSHA256 } from '@/utils/crypto';

export default function Ledger({ input, change, record }) {
  const [address, setAddress] = useState(ledgerAddress);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState('');
  async function run(task) {
    setBusy(true);
    setMessage('Waiting for wallet or network…');
    try {
      setMessage(await task());
    } catch (e) {
      setMessage(e.shortMessage || e.message);
    } finally {
      setBusy(false);
    }
  }
  async function select(file) {
    if (!file || file.type !== 'image/png' || file.size > 32 * 1024 * 1024)
      throw Error('Choose a PNG up to 32 MiB.');
    const url = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(Error('Could not read PNG.'));
      reader.readAsDataURL(file);
    });
    const hash = generateSHA256(url);
    change(hash);
    return `Loaded ${hash}. Verify to query Sepolia.`;
  }
  const digest = input.trim().toLowerCase();
  return (
    <section className="panel stack tools">
      <h2>Ethereum Sepolia</h2>
      <p>
        Only the digest is registered. Registration links it publicly to your wallet. Test ETH is
        required for deployment and writes.
      </p>
      <small>Selected contract: {ledgerAddress() || 'None'}</small>
      {!process.env.NEXT_PUBLIC_CONTRACT_ADDRESS && (
        <details>
          <summary>Set up ledger</summary>
          <label>
            Contract address
            <input value={address} onChange={(e) => setAddress(e.target.value.trim())} />
          </label>
          <div className="row">
            <button
              className="btn"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await configureLedger(address);
                  return 'Contract verified and selected.';
                })
              }
            >
              Use contract
            </button>
            {!ledgerAddress() && (
              <button
                className="btn"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const deployed = await deployLedger();
                    setAddress(deployed);
                    return 'Deployed at ' + deployed;
                  })
                }
              >
                Deploy with MetaMask
              </button>
            )}
          </div>
        </details>
      )}
      <label>
        PNG to check
        <input
          type="file"
          accept="image/png"
          disabled={busy}
          onChange={(e) => run(() => select(e.target.files[0]))}
        />
      </label>
      <small>Digest: {digest || 'Choose a file or enter a digest above.'}</small>
      <div className="row">
        <button
          className="btn primary"
          disabled={busy || !digest}
          onClick={() =>
            run(async () => {
              const result = await verifyDigest(digest);
              setChecked(digest);
              record('Sepolia lookup');
              return result
                ? `Registered by ${result.owner} · ${result.date}`
                : 'No record in this contract. This alone does not prove modification.';
            })
          }
        >
          Verify on Sepolia
        </button>
        <button
          className="btn"
          disabled={busy || !digest}
          onClick={() =>
            run(async () => {
              await storeHashOnBlockchain(digest);
              record('Registration confirmed');
              return 'Transaction confirmed.';
            })
          }
        >
          Register digest
        </button>
      </div>
      <p role="status">
        {message}
        {checked && message.startsWith('Registered by') && ` · ${checked}`}
      </p>
      <details>
        <summary>Confirmed transactions on this browser</summary>
        {transactions().map((t) => (
          <p key={t.hash}>
            {t.address} ·{' '}
            <a href={'https://sepolia.etherscan.io/tx/' + t.hash} target="_blank" rel="noreferrer">
              {t.hash}
            </a>
          </p>
        ))}
      </details>
    </section>
  );
}
