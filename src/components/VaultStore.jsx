import { Secret, Upload, Preview, Data, Icon } from './VaultUI';
export default function VaultStore({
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
  return (
    <div className="columns">
      <section className="panel stack">
        <h2>1. Enter your secret</h2>
        <Secret
          label="Secret"
          value={password}
          onChange={setPassword}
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
        <div className="row">
          <h2>2. Master key</h2>
          <button className="link" onClick={generateRandomKey}>
            Generate key
          </button>
        </div>
        <Secret label="Master key" value={secretKey} onChange={setSecretKey} copy={copy} />
        <small>Save this key separately. You’ll need it to recover the secret.</small>
        <h2>3. Carrier image</h2>
        <Upload src={carrierImage} onFile={processImageFile} clear={clearCarrier}>
          {imageMeta && (
            <>
              {imageMeta.name} · {imageMeta.width} × {imageMeta.height} · {imageMeta.size}
              <br />
              Raw capacity: {imageMeta.maxCapacity}
            </>
          )}
        </Upload>
        <button className="btn primary" disabled={isProcessing || pending} onClick={handleHideSecret}>
          <Icon name="ingest" />
          {isProcessing ? 'Encrypting…' : pending ? 'Registration pending…' : 'Encrypt & hide'}
        </button>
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
            <Preview src={stegoImage} alt="Latest encrypted PNG" />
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
