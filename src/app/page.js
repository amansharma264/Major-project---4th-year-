'use client';

import { useState, useRef, useEffect } from 'react';
import { encryptData, decryptData, generateSHA256, randomPassword } from '@/utils/crypto';
import { hideDataInCanvas, extractDataFromCanvas } from '@/utils/stego';
import { connectWallet, storeHashOnBlockchain } from '@/utils/web3';
import HardwareLogin from '@/components/HardwareLogin';
import CloudLogin from '@/components/CloudLogin';
import { Dashboard, Overview, Specs, Audit } from '@/components/Dashboard';
import VaultStore from '@/components/VaultStore';
import VaultRetrieve from '@/components/VaultRetrieve';
import { SecurityCenter } from '@/components/SecurityCenter';
import Lab from '@/components/Lab';
import FileSecurity from '@/components/FileSecurity';
import Manager from '@/components/Manager';
import Ledger from '@/components/Ledger';

export default function Home() {
  // Authentication & Hardware Security Gateway
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [mode, setMode] = useState(null);
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    const lockOnMount = async () => {
      try {
        const res = await fetch('/api/auth/logout', { method: 'POST' });
        if (res.ok) setMode(await res.json());
      } catch {
      } finally {
        setIsCheckingAuth(false);
      }
    };
    lockOnMount();
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  if (isCheckingAuth)
    return (
      <main className="gateway" role="status">
        Connecting to vault…
      </main>
    );
  if (!mode)
    return (
      <main className="gateway">
        <p>Vault unavailable. Check the server or use the configured production address.</p>
        <button className="btn" onClick={() => location.reload()}>
          Retry
        </button>
      </main>
    );
  if (mode.cloud && !armed) return <CloudLogin account={mode.account} onReady={() => setArmed(true)} />;
  if (!isAuthenticated)
    return <HardwareLogin cloud={mode.cloud} onAuthenticated={() => setIsAuthenticated(true)} />;
  return (
    <Vault
      cloud={mode.cloud}
      onLock={() => {
        setArmed(false);
        setIsCheckingAuth(true);
        setIsAuthenticated(false);
        fetch('/api/auth/logout', { method: 'POST' })
          .catch(() => {})
          .finally(() => setIsCheckingAuth(false));
      }}
    />
  );
}

function expireCopy(digest) {
  setTimeout(async () => {
    try {
      if (!document.hasFocus()) return;
      const permission = await navigator.permissions.query({ name: 'clipboard-read' });
      if (
        permission.state === 'granted' &&
        generateSHA256(await navigator.clipboard.readText()) === digest
      )
        await navigator.clipboard.writeText('');
    } catch {
      /* Clipboard reads or background writes may be unavailable. */
    }
  }, 30000);
}

function eventEntry(text) {
  return {
    text,
    at: Date.now(),
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  };
}

// Unmount the workspace on lock so drafts and recovered secrets stay session-local.
function Vault({ onLock, cloud }) {
  const [hardware, setHardware] = useState({});
  const [minutes, setMinutes] = useState(5);
  const [grace, setGrace] = useState(0);
  const [clearClipboard, setClearClipboard] = useState(false);
  const [signal, setSignal] = useState([]);
  const [timings, setTimings] = useState({});
  const recovery = useRef(0);
  const [activity, setActivity] = useState(() => [eventEntry('Vault unlocked')]);
  function record(text) {
    const entry = eventEntry(text);
    setActivity((previous) => [entry, ...previous].slice(0, 100));
  }
  const timer = useRef(null);
  const carrier = useRef(null);
  const source = useRef(null);

  // Navigation
  const [activeTab, setActiveTab] = useState('overview');

  // Input & Vault Ingestion States
  const [password, setPassword] = useState('');
  const [secretKey, setSecretKey] = useState('');
  const [carrierImage, setCarrierImage] = useState(null);
  const [imageMeta, setImageMeta] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);

  // Ingestion Output States
  const [encryptedText, setEncryptedText] = useState('');
  const [stegoImage, setStegoImage] = useState(null);
  const [outputSource, setOutputSource] = useState(null);
  const [imageHash, setImageHash] = useState('');

  // Web3 & Blockchain Audit States
  const [walletAddress, setWalletAddress] = useState('');
  const [isConnectingWallet, setIsConnectingWallet] = useState(false);
  const [blockchainTxHash, setBlockchainTxHash] = useState('');
  const [blockchainStatus, setBlockchainStatus] = useState('idle'); // 'idle' | 'pending' | 'success' | 'error'
  const [auditHashInput, setAuditHashInput] = useState('');
  const [auditResult, setAuditResult] = useState(null);

  // Extraction States
  const [extractCarrierImage, setExtractCarrierImage] = useState(null);
  const [extractKey, setExtractKey] = useState('');
  const [extractedCipher, setExtractedCipher] = useState('');
  const [extractedSecret, setExtractedSecret] = useState('');
  const [extractionStatus, setExtractionStatus] = useState('idle'); // 'idle' | 'success' | 'error'

  const canvasRef = useRef(null);
  const extractCanvasRef = useRef(null);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      release(carrier);
      release(source);
    },
    [],
  );

  // Track Hardware Online Status while authenticated
  useEffect(() => {
    let disposed = false;
    let lastSeen = Date.now();
    const checkHw = async () => {
      if (grace && Date.now() - lastSeen > grace * 1000) {
        onLock();
        return;
      }
      try {
        const res = await fetch('/api/auth/status', { cache: 'no-store' });
        if (cloud && !res.ok && !disposed) {
          onLock();
          return;
        }
        if (res.ok) {
          const data = await res.json();
          if (disposed) return;
          if (!data.authenticated) {
            onLock();
            return;
          }
          setHardware(data.hardware);
          if (data.hardware.deviceConnected) lastSeen = Date.now();
          const db = data.hardware.diagnostics?.rssi;
          setSignal((old) => [
            ...old.slice(-59),
            data.hardware.deviceConnected && Number.isFinite(db) ? db : null,
          ]);
        }
      } catch {
        if (cloud && !disposed) {
          onLock();
          return;
        }
        if (!disposed) setHardware({});
      }
    };
    checkHw();
    const interval = setInterval(checkHw, 3000);
    return () => {
      disposed = true;
      clearInterval(interval);
    };
  }, [onLock, grace, cloud]);

  useEffect(() => {
    const duration = minutes * 60000;
    let deadline = Date.now() + duration;
    let timer;
    const check = () => {
      clearTimeout(timer);
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        onLock();
      } else timer = setTimeout(check, remaining);
    };
    let lastSent = 0;
    const touch = () => {
      const now = Date.now();
      if (now >= deadline) {
        check();
        return;
      }
      deadline = now + duration;
      if (now - lastSent < 3000) return;
      lastSent = now;
      fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ minutes, grace }),
      }).catch(() => {});
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'input'];
    events.forEach((name) => window.addEventListener(name, touch));
    document.addEventListener('visibilitychange', check);
    touch();
    check();
    return () => {
      clearTimeout(timer);
      events.forEach((name) => window.removeEventListener(name, touch));
      document.removeEventListener('visibilitychange', check);
    };
  }, [minutes, grace, onLock]);

  // Handle Logout & Lock
  const handleLogout = onLock;

  // Toast Notification Helper
  const showToast = (msg, type = 'info') => {
    setToastMessage({ msg, type, page: activeTab });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToastMessage(null), 4000);
  };

  // Helper: Copy to Clipboard
  const copyToClipboard = async (text, label) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      if (clearClipboard) expireCopy(generateSHA256(text));
      showToast(`${label} copied to clipboard!`, 'success');
    } catch {
      showToast('Clipboard unavailable. Select and copy the text manually.', 'warning');
    }
  };

  // Helper: Generate Random AES Key
  const generateRandomKey = () => {
    setSecretKey(randomPassword());
    showToast('Generated a new 24-character key.', 'info');
  };

  // Password Strength Indicator
  const getPasswordStrength = (pwd) => {
    if (!pwd) return { score: 0, label: 'None', color: 'bg-slate-700' };
    let score = 0;
    if (pwd.length >= 8) score++;
    if (pwd.length >= 12) score++;
    if (/[A-Z]/.test(pwd)) score++;
    if (/[0-9]/.test(pwd)) score++;
    if (/[^A-Za-z0-9]/.test(pwd)) score++;

    if (score <= 2) return { score: 33, label: 'Weak', color: 'bg-red-500', text: 'text-red-400' };
    if (score <= 4) return { score: 66, label: 'Medium', color: 'bg-amber-500', text: 'text-amber-400' };
    return { score: 100, label: 'Strong', color: 'bg-emerald-500', text: 'text-emerald-400' };
  };

  function release(ref) {
    if (ref.current) URL.revokeObjectURL(ref.current);
    ref.current = null;
  }
  function clearResult() {
    recovery.current++;
    release(source);
    setExtractCarrierImage(null);
    setExtractedCipher('');
    setExtractedSecret('');
    setExtractionStatus('idle');
  }
  function clearCarrier() {
    release(carrier);
    setImageMeta(null);
    setCarrierImage(null);
  }
  function loadPng(file, ref, ready) {
    if (!file) return;
    if (file.type !== 'image/png') {
      showToast('Please select a PNG image for lossless LSB steganography.', 'warning');
      return;
    }
    if (ref === carrier) clearCarrier();
    else clearResult();
    const url = URL.createObjectURL(file);
    ref.current = url;
    const img = new Image();
    img.onerror = () => {
      if (ref.current === url) {
        release(ref);
        showToast('Could not read this PNG. Choose another file.', 'error');
      }
    };
    img.onload = () => {
      if (ref.current !== url) return;
      try {
        ready(img, url);
      } catch {
        img.onerror();
      }
    };
    img.src = url;
  }
  const processImageFile = (file) => {
    loadPng(file, carrier, (img, url) => {
      const canvas = canvasRef.current;
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);

      // Max storage capacity calculation in bytes (1 bit per red channel pixel - 8 bits per char)
      const totalPixels = img.width * img.height;
      const capacityBytes = Math.floor(totalPixels / 8);
      setCarrierImage(url);
      setImageMeta({
        name: file.name,
        width: img.width,
        height: img.height,
        size: (file.size / 1024).toFixed(1) + ' KB',
        maxCapacity: capacityBytes + ' bytes',
      });
    });
  };

  // Step 1 & 2: Encrypt + Steganography
  const handleHideSecret = async (nonce, proof) => {
    if (!password || !secretKey || !carrierImage) {
      showToast('Enter a secret and master key, then choose a PNG.', 'warning');
      return;
    }

    setIsProcessing(true);
    const selected = carrier.current;
    // Give the browser a paint before synchronous canvas work.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    try {
      // Layer 1: AES-256 Encryption
      const start = performance.now();
      const encrypted = nonce
        ? `TSH1:${nonce}:` +
          (await encryptData(password, JSON.stringify(['TSH1', secretKey, nonce, proof])))
        : await encryptData(password, secretKey);
      if (nonce) record('USB file key approved');
      const elapsed = (performance.now() - start).toFixed(2);
      setTimings((old) => ({ ...old, 'Encryption (ms)': elapsed }));

      // Layer 2: LSB Steganography
      const canvas = canvasRef.current;
      if (!canvas || selected !== carrier.current) return;
      const stegoDataUrl = hideDataInCanvas(canvas, encrypted);
      setEncryptedText(encrypted);
      setStegoImage(stegoDataUrl);
      setOutputSource(selected);

      // Layer 1/3: SHA-256 Hash Digest
      const hash = generateSHA256(stegoDataUrl);
      setImageHash(hash);
      setAuditHashInput(hash);

      setAuditResult(null);
      setBlockchainStatus('idle');
      setBlockchainTxHash('');
      record('Encrypted PNG generated');
      showToast('Encrypted PNG ready to download.', 'success');
    } catch (err) {
      showToast(err.message || 'Error processing steganography pipeline.', 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  // Connect Web3 Wallet
  const handleConnectWallet = async () => {
    setIsConnectingWallet(true);
    try {
      const { signer } = await connectWallet();
      const address = await signer.getAddress();
      setWalletAddress(address);
      record('Wallet connected');
      showToast(
        `Connected Web3 Wallet: ${address.substring(0, 6)}...${address.substring(address.length - 4)}`,
        'success',
      );
    } catch (err) {
      showToast(err.message || 'Failed to connect wallet.', 'error');
    } finally {
      setIsConnectingWallet(false);
    }
  };

  // Register Hash on Blockchain (Layer 3)
  const handleRegisterOnBlockchain = async () => {
    if (!imageHash) {
      showToast('No SHA-256 hash available. Encrypt & hide a payload first.', 'warning');
      return;
    }
    setBlockchainStatus('pending');
    try {
      const txHash = await storeHashOnBlockchain(imageHash);
      setBlockchainTxHash(txHash);
      setBlockchainStatus('success');
      record('Registration confirmed');
      showToast('Successfully registered image digest on Blockchain Ledger!', 'success');
    } catch (err) {
      setBlockchainStatus('error');
      showToast(err.message || 'Blockchain transaction failed or rejected.', 'error');
    }
  };

  // Step 2 & 1: Extract + Decrypt
  const handleExtractSecret = (file) => {
    loadPng(file, source, (img, url) => {
      const canvas = extractCanvasRef.current;
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);

      // Extract Ciphertext
      const start = performance.now();
      const cipher = extractDataFromCanvas(canvas);
      const elapsed = (performance.now() - start).toFixed(2);
      setTimings((old) => ({ ...old, 'Extraction (ms)': elapsed }));
      setExtractCarrierImage(url);
      if (cipher) {
        setExtractedCipher(cipher);
        if (extractKey && !cipher.startsWith('TSH1:')) {
          decrypt(cipher);
        }
      } else {
        setExtractedCipher('');
        setExtractedSecret('No LSB hidden payload detected in carrier image.');
        setExtractionStatus('error');
      }
    });
  };

  const decrypt = async (extractedCipher, proof) => {
    if (!extractedCipher) {
      showToast('Upload a valid stego-image first.', 'warning');
      return;
    }
    if (!extractKey) {
      showToast('Please enter the AES Master Key.', 'warning');
      return;
    }
    const attempt = ++recovery.current;
    setExtractionStatus('working');
    const bound = /^TSH1:([a-f0-9]{32}):(TS2:.+)$/.exec(extractedCipher);
    const decrypted = bound
      ? await decryptData(bound[2], JSON.stringify(['TSH1', extractKey, bound[1], proof]))
      : await decryptData(extractedCipher, extractKey);
    if (attempt !== recovery.current) return;
    if (decrypted) {
      if (bound) record('USB recovery approved');
      setExtractedSecret(decrypted);
      setExtractionStatus('success');
      record('Secret recovered');
      showToast('Payload decrypted successfully!', 'success');
    } else {
      setExtractedSecret('Invalid Master Key / Decryption Failed.');
      setExtractionStatus('error');
    }
  };

  const strength = getPasswordStrength(password);
  const pending = blockchainStatus === 'pending';
  const copy = copyToClipboard;
  function compare() {
    const value = auditHashInput.trim().toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(value))
      return setAuditResult('Enter a valid 64-character SHA-256 digest.');
    if (!imageHash) return setAuditResult('Generate a PNG in Vault store first.');
    setAuditResult(value === imageHash ? 'Local match' : 'No local match');
    record('Digest compared locally');
  }
  return (
    <Dashboard
      active={activeTab}
      go={setActiveTab}
      online={hardware.deviceConnected}
      wallet={walletAddress}
      connecting={isConnectingWallet}
      connect={handleConnectWallet}
      lock={handleLogout}
      copy={copy}
    >
      <canvas ref={canvasRef} hidden />
      <canvas ref={extractCanvasRef} hidden />
      {toastMessage?.page === activeTab && (
        <div role="status" className={'toast ' + toastMessage.type}>
          {toastMessage.msg}
        </div>
      )}
      {activeTab === 'overview' && (
        <Overview
          hardware={hardware}
          minutes={minutes}
          grace={grace}
          clearClipboard={clearClipboard}
          setClearClipboard={setClearClipboard}
          setGrace={setGrace}
          setMinutes={setMinutes}
          go={setActiveTab}
          activity={activity.slice(0, 8)}
          wallet={walletAddress}
          status={blockchainStatus}
        />
      )}
      {activeTab === 'ingest' && (
        <VaultStore
          sameCarrier={carrierImage && carrierImage === outputSource}
          password={password}
          setPassword={setPassword}
          strength={strength}
          generateRandomKey={generateRandomKey}
          secretKey={secretKey}
          setSecretKey={setSecretKey}
          copy={copy}
          carrierImage={carrierImage}
          processImageFile={processImageFile}
          clearCarrier={clearCarrier}
          imageMeta={imageMeta}
          isProcessing={isProcessing}
          pending={pending}
          handleHideSecret={handleHideSecret}
          stegoImage={stegoImage}
          record={record}
          showToast={showToast}
          encryptedText={encryptedText}
          imageHash={imageHash}
          blockchainStatus={blockchainStatus}
          handleRegisterOnBlockchain={handleRegisterOnBlockchain}
          blockchainTxHash={blockchainTxHash}
        />
      )}
      {activeTab === 'extract' && (
        <VaultRetrieve
          extractCarrierImage={extractCarrierImage}
          handleExtractSecret={handleExtractSecret}
          clearResult={clearResult}
          extractKey={extractKey}
          setExtractKey={(value) => {
            recovery.current++;
            setExtractKey(value);
          }}
          extractedCipher={extractedCipher}
          setExtractedSecret={setExtractedSecret}
          setExtractionStatus={setExtractionStatus}
          decrypt={decrypt}
          extractionStatus={extractionStatus}
          extractedSecret={extractedSecret}
          copy={copy}
        />
      )}
      {activeTab === 'audit' && (
        <Audit
          hash={imageHash}
          wallet={walletAddress}
          tx={blockchainTxHash}
          status={blockchainStatus}
          copy={copy}
          input={auditHashInput}
          change={(value) => {
            setAuditHashInput(value);
            setAuditResult(null);
          }}
          result={auditResult}
          compare={compare}
        />
      )}
      {activeTab === 'audit' && (
        <Ledger
          input={auditHashInput}
          change={(value) => {
            setAuditHashInput(value);
            setAuditResult(null);
          }}
          record={record}
        />
      )}
      {activeTab === 'specs' && <Specs />}
      {activeTab === 'lab' && <Lab timings={timings} />}
      {activeTab === 'files' && <FileSecurity record={record} />}
      {activeTab === 'manager' && <Manager record={record} copy={copy} backups={hardware.backups} />}
      {activeTab === 'security' && (
        <SecurityCenter hardware={hardware} activity={activity} signal={signal} />
      )}
    </Dashboard>
  );
}
