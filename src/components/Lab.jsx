import { useState, useRef } from 'react';
import { download, pngCanvas } from '@/utils/files';
import { measure } from '@/utils/metrics';

export default function Lab({ timings }) {
  const [report, setReport] = useState(null);
  const [mode, setMode] = useState('Compare');
  const [split, setSplit] = useState(50);
  const [message, setMessage] = useState('');
  const view = useRef(null),
    overlay = useRef(null);
  const images = useRef([]);
  function paint(mode) {
    const [a, b] = images.current;
    if (!a || !view.current) return;
    const { width: w, height: h } = a;
    for (const canvas of [view.current, overlay.current]) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = view.current.getContext('2d');
    ctx.drawImage(a, 0, 0);
    overlay.current.getContext('2d').drawImage(b, 0, 0);
    if (mode === 'Compare') return;
    const frame = ctx.getImageData(0, 0, w, h),
      p = frame.data,
      q = b.getContext('2d').getImageData(0, 0, w, h).data;
    for (let i = 0; i < p.length; i += 4) {
      const on =
        mode === 'Red LSB' ? q[i] & 1 : p[i] !== q[i] || p[i + 1] !== q[i + 1] || p[i + 2] !== q[i + 2];
      p[i] = p[i + 1] = p[i + 2] = on ? 255 : 0;
      p[i + 3] = 255;
    }
    ctx.putImageData(frame, 0, 0);
  }
  async function analyze(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setMessage('Analyzing…');
    setReport(null);
    try {
      const [a, b] = await Promise.all(['original', 'output'].map((name) => pngCanvas(form.get(name))));
      if (a.width !== b.width || a.height !== b.height) throw Error('Dimensions must match.');
      const pixels = (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      const start = performance.now();
      const result = measure(pixels(a), pixels(b), a.width, a.height);
      images.current = [a, b];
      setMode('Compare');
      paint('Compare');
      setReport({ ...result, analysisMs: performance.now() - start, latestSessionTimingsMs: timings });
      setMessage('');
    } catch (error) {
      setMessage(error.message);
    }
  }
  return (
    <div className="tools stack">
      <form className="panel stack" onSubmit={analyze}>
        <div className="columns">
          {['original', 'output'].map((name) => (
            <label key={name}>
              {name === 'original' ? 'Original carrier' : 'Stego PNG'}
              <input type="file" name={name} accept="image/png" required />
            </label>
          ))}
        </div>
        <button className="btn primary" disabled={message === 'Analyzing…'}>
          Analyze PNGs
        </button>
        <p role="status">{message}</p>
      </form>
      <div hidden={!report}>
        <div className="columns">
          <section className="panel stack">
            <select
              aria-label="View"
              value={mode}
              onChange={(e) => {
                setMode(e.target.value);
                paint(e.target.value);
              }}
            >
              {['Compare', 'Changed pixels', 'Red LSB'].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            <div style={{ position: 'relative' }}>
              <canvas style={{ width: '100%' }} ref={view} />
              <canvas
                ref={overlay}
                hidden={mode !== 'Compare'}
                style={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  clipPath: `inset(0 0 0 ${split}%)`,
                }}
              />
            </div>
            {mode === 'Compare' && (
              <label>
                Original / stego · {split}%
                <input type="range" value={split} onChange={(e) => setSplit(e.target.value)} />
              </label>
            )}
          </section>
          {report && (
            <section className="panel stack">
              <h2>
                {report.width} × {report.height} pixels
              </h2>
              {Object.entries({
                'Changed RGB pixels': report.changed,
                'Payload bytes before encryption overhead': report.capacity,
                MSE: report.mse.toPrecision(6),
                'PSNR (dB)': Number.isFinite(report.psnr) ? report.psnr.toFixed(3) : '∞',
                SSIM: report.ssim.toFixed(9),
                'Analysis (ms)': report.analysisMs.toFixed(2),
                ...timings,
              }).map(([k, v]) => (
                <div key={k} className="row">
                  <small>{k}</small>
                  <strong>{v}</strong>
                </div>
              ))}
              <p>
                RGB errors exclude alpha. SSIM uses 8×8 luminance tiles. Vault timings are the latest in
                this session.
              </p>
              <h2>RGB histograms</h2>
              <small>Dashed: original · Solid: output · Log counts</small>
              <svg viewBox="0 0 256 96" role="img" aria-label="RGB histograms">
                {report.histograms.map((bins, k) => (
                  <polyline
                    key={k}
                    fill="none"
                    stroke={['#ed6666', '#34bf87', '#619cff'][k % 3]}
                    strokeDasharray={k < 3 ? '2 3' : undefined}
                    points={bins
                      .map(
                        (n, x) =>
                          `${x},${95 - (93 * Math.log1p(n)) / Math.log1p(report.width * report.height)}`,
                      )
                      .join(' ')}
                  />
                ))}
              </svg>
              <button
                className="btn"
                onClick={() => download('analysis.json', JSON.stringify(report, null, 2))}
              >
                Download report
              </button>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
