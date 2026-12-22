import Image from 'next/image';
import { useState } from 'react';

const paths = {
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  ingest: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  extract: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0M12 14v3',
  audit: 'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10',
  specs: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6',
  wallet: 'M21 9V6H5a2 2 0 0 1 0-4h12v4M3 4v15q0 2 2 2h16v-5M22 10h-5a3 3 0 0 0 0 6h5z',
  image: 'M3 3h18v18H3zM3 17l6-6 6 6 3-3 3 3M15 8h1',
  chip: 'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  eye: 'M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  hide: 'M3 3l18 18M3 9l-1 3q6 8 13 6M8 6q8-3 14 6l-3 4',
  copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  down: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  keypad: 'M3 4h18v16H3zM7 9h.5m4 0h1m4 0h.5M7 12h.5m4 0h1m4 0h.5M9 16h6',
};
export function Icon({ name, size = 19 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function Brand() {
  return (
    <div className="brand">
      <Icon name="specs" size={30} />
      Triple Shield
    </div>
  );
}
export function Shield() {
  return (
    <svg className="shield" aria-hidden="true" viewBox="0 0 240 200">
      <defs>
        <linearGradient id="jade" x2="0.8" y2="1">
          <stop stopColor="#abffde" />
          <stop offset=".52" stopColor="#43dfb4" />
          <stop offset="1" stopColor="#147e77" />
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
          fill="#144d49"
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
  return (
    <div>
      <label
        className="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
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
        {src ? <Preview src={src} alt="Selected PNG" /> : <Icon name="image" size={30} />}
        <strong>{src ? 'Replace PNG' : 'Choose or drop a PNG'}</strong>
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
