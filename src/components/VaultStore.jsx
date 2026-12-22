import { Secret, Upload, Preview, Data, Icon } from './VaultUI';
import { useState } from 'react';
import UsbAction from './UsbAction';
import { groups, randomPassword } from '@/utils/crypto';

function Generator({ apply }) {
  const [length, setLength] = useState(20);
  const [enabled, setEnabled] = useState(Object.keys(groups));
  return (
    <details className="generator">
      <summary>Generate a password</summary>
      <label>
        Length: {length}
        <input
          type="range"
          min="12"
          max="64"
          value={length}
          onChange={(e) => setLength(Number(e.target.value))}
        />
      </label>
      <div className="row">
        {Object.keys(groups).map((name) => (
          <label key={name}>
            <input
              type="checkbox"
              checked={enabled.includes(name)}
              onChange={(e) =>
                setEnabled(e.target.checked ? [...enabled, name] : enabled.filter((k) => k !== name))
              }
            />{' '}
            {name}
          </label>
        ))}
      </div>
      <button
        disabled={!enabled.length}
        className="link"
        onClick={() =>
          apply(
            randomPassword(
              length,
              enabled.map((k) => groups[k]),
            ),
          )
        }
      >
        Use generated password
      </button>
    </details>
  );
}
export default function VaultStore({
  sameCarrier,
  password,
  setPassword,
  strength,
  generateRandomKey,
  secretKey,
  setSecretKey,
  copy,
  carrierImage,
  processImageFile,
  clearCarrier,
  imageMeta,
  isProcessing,
  pending,
  handleHideSecret,
  stegoImage,
  record,
  showToast,
  encryptedText,
  imageHash,
  blockchainStatus,
  handleRegisterOnBlockchain,
  blockchainTxHash,
}) {
  const [nonce, setNonce] = useState('');
  return (
    <div className="columns">
      <section className="panel stack">
        <ol className="steps" aria-label="Required inputs">
          {['Secret', 'Key', 'PNG'].map((label, i) => {
            const ready = Boolean([password, secretKey, carrierImage][i]);
            return (
              <li key={label} className={ready ? 'ready' : ''}>
                <span>{ready ? <Icon name="check" size={14} /> : i + 1}</span>
                {label}
                <span className="sr-only">{ready ? ' complete' : ' required'}</span>
              </li>
            );
          })}
        </ol>
        <h2>Enter your secret</h2>
        <Secret
          label="Secret"
          value={password}
          onChange={setPassword}
          copy={copy}
          placeholder="Password or private text"
        />
        {password && (
          <div className="strength">
            <div>
              <div className={strength.color} style={{ width: strength.score + '%' }} />
            </div>
            <span className={strength.text}>{strength.label}</span>
          </div>
        )}
        <Generator apply={setPassword} />
        <div className="row">
          <h2>Master key</h2>
          <button className="link" onClick={generateRandomKey}>
            Generate key
          </button>
        </div>
        <Secret label="Master key" value={secretKey} onChange={setSecretKey} copy={copy} />
        <small>Save this key separately. You’ll need it to recover the secret.</small>
        <h2>Carrier image</h2>
        <Upload src={carrierImage} onFile={processImageFile} clear={clearCarrier}>
          {imageMeta && (
            <>
              {imageMeta.name} · {imageMeta.width} × {imageMeta.height} · {imageMeta.size}
              <br />
              Raw capacity: {imageMeta.maxCapacity}
            </>
          )}
        </Upload>
        <label>
          <input
            type="checkbox"
            checked={!!nonce}
            disabled={isProcessing || pending}
            onChange={(e) => setNonce(e.target.checked ? crypto.randomUUID().replaceAll('-', '') : '')}
          />{' '}
          Require paired board to recover this PNG
        </label>
        {nonce ? (
          <>
            <small>
              Keep the pairing key backed up. Press C for creation and again during recovery.
            </small>
            {password && secretKey && carrierImage && !pending ? (
              <UsbAction
                key={nonce}
                nonce={nonce}
                onKey={async (proof) => {
                  await handleHideSecret(nonce, proof);
                  setNonce(crypto.randomUUID().replaceAll('-', ''));
                }}
              />
            ) : (
              <p>Enter both fields and choose a PNG first.</p>
            )}
          </>
        ) : (
          <button
            className="btn primary submit"
            aria-busy={isProcessing}
            disabled={isProcessing || pending}
            onClick={() => handleHideSecret()}
          >
            <Icon name="ingest" />
            {isProcessing ? 'Encrypting…' : pending ? 'Registration pending…' : 'Encrypt & hide'}
          </button>
        )}
      </section>
      <section className="panel stack">
        <h2>Latest encrypted PNG</h2>
        {!stegoImage ? (
          <div className="empty">
            <Icon name="image" size={42} />
            <p>Your image and digest will appear here after encryption.</p>
          </div>
        ) : (
          <>
            <div className="comparison">
              {sameCarrier && (
                <figure>
                  <Preview src={carrierImage} alt="Original carrier" />
                  <figcaption>Before</figcaption>
                </figure>
              )}
              <figure>
                <Preview src={stegoImage} alt="Latest encrypted PNG" />
                <figcaption>{sameCarrier ? 'After · Encrypted' : 'Last encrypted PNG'}</figcaption>
              </figure>
            </div>
            <small>Changes to the inputs only apply when you select Encrypt &amp; hide again.</small>
            <a
              className="btn primary"
              download="stego-vault-image.png"
              href={stegoImage}
              onClick={() => {
                record('PNG download started');
                showToast('Download started. Keep the original PNG.');
              }}
            >
              <Icon name="down" />
              Download PNG
            </a>
            <Data label="Ciphertext" value={encryptedText} copy={copy} />
            <Data label="SHA-256 digest" value={imageHash} copy={copy} />
            <button
              className="btn"
              disabled={pending || blockchainStatus === 'success' || isProcessing}
              onClick={handleRegisterOnBlockchain}
            >
              <Icon name="audit" />
              {pending
                ? 'Waiting for confirmation…'
                : blockchainStatus === 'success'
                  ? 'Registered'
                  : 'Register on Ethereum'}
            </button>
            {blockchainStatus === 'error' && (
              <small className="pending">
                Registration failed. Check MetaMask and contract configuration.
              </small>
            )}
            {blockchainTxHash && <Data label="Transaction hash" value={blockchainTxHash} copy={copy} />}
          </>
        )}
      </section>
    </div>
  );
}
