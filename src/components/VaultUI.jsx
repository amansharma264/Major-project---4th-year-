import Image from 'next/image';
import { useState } from 'react';

import {
  LayoutDashboard,
  LockKeyhole,
  LockKeyholeOpen,
  Blocks,
  ShieldCheck,
  Wallet,
  FileImage,
  Cpu,
  Eye,
  EyeOff,
  Copy,
  ArrowRight,
  Download,
  Clock,
  Keyboard,
  PanelLeftClose,
  PanelLeftOpen,
  CircleCheck,
  CircleAlert,
  UploadCloud,
  Check,
  KeyRound,
  Activity,
  FlaskConical,
  Files,
} from 'lucide-react';
const icons = {
  security: Activity,
  lab: FlaskConical,
  files: Files,
  manager: KeyRound,
  overview: LayoutDashboard,
  ingest: LockKeyhole,
  extract: LockKeyholeOpen,
  audit: Blocks,
  specs: ShieldCheck,
  wallet: Wallet,
  image: FileImage,
  chip: Cpu,
  eye: Eye,
  hide: EyeOff,
  copy: Copy,
  arrow: ArrowRight,
  down: Download,
  clock: Clock,
  keypad: Keyboard,
  collapse: PanelLeftClose,
  expand: PanelLeftOpen,
  success: CircleCheck,
  error: CircleAlert,
  upload: UploadCloud,
  check: Check,
  key: KeyRound,
};
export function Icon({ name, size = 19 }) {
  const Symbol = icons[name];
  return <Symbol aria-hidden="true" size={size} strokeWidth={1.7} />;
}
export function Brand() {
  return (
    <div className="brand">
      <Icon name="specs" size={30} />
      <span>Triple Shield</span>
    </div>
  );
}
export function Shield() {
  return (
    <svg className="shield" aria-hidden="true" viewBox="0 0 240 200">
      <defs>
        <linearGradient id="jade" x2="0.8" y2="1">
          <stop stopColor="var(--crest-light)" />
          <stop offset=".52" stopColor="var(--crest-mid)" />
          <stop offset="1" stopColor="var(--crest-dark)" />
        </linearGradient>
        <path id="crest" d="M120 14Q155 35 190 40V90Q190 149 120 185Q50 149 50 90V40Q85 35 120 14Z" />
      </defs>
      {[1.26, 1.13, 1, 0.87, 0.74].map((scale, i) => (
        <use
          key={scale}
          href="#crest"
          transform={`translate(120 100) scale(${scale}) translate(-120 -100)`}
          stroke="url(#jade)"
          strokeWidth={i === 2 ? 4 : 1.5}
          opacity={i < 2 ? 0.16 + i * 0.12 : 1}
          fill="var(--crest-fill)"
          fillOpacity=".35"
        />
      ))}
      <path d="M120 37Q150 53 172 56V90Q172 136 120 163Z" fill="url(#jade)" opacity=".23" />
      <path fill="url(#jade)" d="M120 73a17 17 0 0 0-8 32l-5 23h26l-5-23a17 17 0 0 0-8-32" />
    </svg>
  );
}
export function Status({ online }) {
  return (
    <span className={online ? 'status ok' : 'status pending'}>
      ESP32 {online ? 'online' : 'offline'}
    </span>
  );
}
export function Secret({ label, value, onChange, copy, placeholder }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="field">
      <input
        aria-label={label}
        type={visible ? 'text' : 'password'}
        autoComplete="off"
        value={value}
        readOnly={!onChange}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder || label}
      />
      <button aria-label={`${visible ? 'Hide' : 'Show'} ${label}`} onClick={() => setVisible(!visible)}>
        <Icon name={visible ? 'hide' : 'eye'} />
      </button>
      {copy && value && (
        <button aria-label={`Copy ${label}`} onClick={() => copy(value, label)}>
          <Icon name="copy" />
        </button>
      )}
    </div>
  );
}
export function Data({ label, value, copy }) {
  return (
    <div className="data">
      <div className="row">
        <strong>{label}</strong>
        <button aria-label={`Copy ${label}`} onClick={() => copy(value, label)}>
          <Icon name="copy" />
        </button>
      </div>
      <code>{value}</code>
    </div>
  );
}
export function Preview({ src, alt }) {
  return (
    <div className="preview">
      <Image src={src} alt={alt} fill unoptimized style={{ objectFit: 'contain' }} />
    </div>
  );
}
export function Upload({ src, onFile, clear, children }) {
  const [dragging, setDragging] = useState(false);
  return (
    <div>
      <label
        className={dragging ? 'drop dragging' : 'drop'}
        onDragEnter={() => setDragging(true)}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          onFile(e.dataTransfer.files[0]);
        }}
      >
        <input
          className="sr-only"
          type="file"
          accept="image/png"
          onChange={(e) => {
            onFile(e.target.files[0]);
            e.target.value = '';
          }}
        />
        {src ? <Preview src={src} alt="Selected PNG" /> : <Icon name="upload" size={28} />}
        <strong>{dragging ? 'Drop PNG here' : src ? 'Replace PNG' : 'Choose or drop a PNG'}</strong>
        {!src && <small>Lossless PNG images only</small>}
      </label>
      {src && (
        <div className="row meta">
          <span>{children}</span>
          <button className="link" onClick={clear}>
            Remove
          </button>
        </div>
      )}
    </div>
  );
}
