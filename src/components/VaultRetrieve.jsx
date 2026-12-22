import { Secret, Upload, Data, Icon } from './VaultUI';
import UsbAction from './UsbAction';
export default function VaultRetrieve({
  extractCarrierImage,
  handleExtractSecret,
  clearResult,
  extractKey,
  setExtractKey,
  extractedCipher,
  setExtractedSecret,
  setExtractionStatus,
  decrypt,
  extractionStatus,
  extractedSecret,
  copy,
}) {
  const nonce = /^TSH1:([a-f0-9]{32}):TS2:/.exec(extractedCipher)?.[1];
  return (
    <div className="columns">
      <section className="panel stack">
        <h2>Encrypted image</h2>
        <Upload src={extractCarrierImage} onFile={handleExtractSecret} clear={clearResult}>
          Original PNG
        </Upload>
        <h2>Master key</h2>
        <Secret
          label="Master key"
          value={extractKey}
          onChange={(value) => {
            setExtractKey(value);
            if (extractedCipher) {
              setExtractedSecret('');
              setExtractionStatus('idle');
            }
          }}
        />
        {nonce ? (
          <>
            {extractKey ? (
              <UsbAction key={nonce} nonce={nonce} onKey={(proof) => decrypt(extractedCipher, proof)} />
            ) : (
              <p>Enter the master key, then approve via USB.</p>
            )}
          </>
        ) : (
          <button
            className="btn primary submit"
            disabled={extractionStatus === 'working'}
            onClick={() => decrypt(extractedCipher)}
          >
            <Icon name="key" />
            {extractionStatus === 'working' ? 'Decrypting…' : 'Decrypt'}
          </button>
        )}
      </section>
      <section className="panel stack">
        <div className="row">
          <h2>Recovered secret</h2>
          {extractCarrierImage && (
            <button
              className="link"
              onClick={() => {
                clearResult();
                setExtractKey('');
              }}
            >
              Clear result
            </button>
          )}
        </div>
        {extractionStatus === 'success' ? (
          <>
            <div role="status" className="notice ok">
              <Icon name="success" />
              Secret recovered
            </div>
            <Secret label="Recovered secret" value={extractedSecret} copy={copy} />
          </>
        ) : extractionStatus === 'error' ? (
          <p className="notice error" role="alert">
            <Icon name="error" />
            {extractedSecret}
          </p>
        ) : (
          <p>
            {nonce
              ? 'Press C on the paired board when prompted.'
              : extractedCipher
                ? 'Enter your key and select Decrypt.'
                : 'Upload the original PNG to extract its hidden message.'}
          </p>
        )}
        {extractedCipher && <Data label="Ciphertext" value={extractedCipher} copy={copy} />}
      </section>
    </div>
  );
}
