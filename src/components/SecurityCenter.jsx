import { download } from '@/utils/files';

export function SecurityCenter({ hardware, activity, signal }) {
  const entries = [
    ...activity,
    ...(hardware.history || []).map(({ time, text }) => ({ text, at: Date.parse(time) })),
  ].sort((a, b) => b.at - a.at);
  const report = entries.map(({ at, text }) => ({ time: new Date(at).toISOString(), text }));
  return (
    <div className="columns tools">
      <section className="panel stack">
        <h2>Wi-Fi signal · dBm</h2>
        <p>
          {hardware.deviceConnected ? 'Connected' : 'No recent heartbeat'} · {signal.at(-1) ?? '—'} dBm
        </p>
        <svg role="img" aria-label="Last 60 samples, from −100 to zero dBm" viewBox="0 0 300 105">
          {[25, 50, 75, 100].map((i) => (
            <path key={i} d={`M0 ${i}h300`} stroke="var(--line)" />
          ))}
          {signal.map((value, i) => (
            <rect
              key={i}
              x={(60 - signal.length + i) * 5}
              y={value === null ? 98 : -value}
              height={value === null ? 2 : Math.max(0, 100 + value)}
              width="4"
              fill={value === null ? 'var(--danger)' : 'var(--jade)'}
            />
          ))}
        </svg>
        <small>Three seconds per sample. Red marks missing readings. Setup pauses heartbeats.</small>
        <h2>Emergency controls</h2>
        <p>
          On firmware 3, hold D for 1.2 seconds outside setup. The server ends all sessions when the
          signed command arrives. Set a heartbeat timeout in Overview for network outages.
        </p>
      </section>
      <section className="panel stack">
        <div className="row">
          <h2>Security history</h2>
          <button
            className="link"
            onClick={() => download('history.json', JSON.stringify(report, null, 2))}
          >
            Export JSON
          </button>
        </div>
        <small>
          Browser actions since unlock and device events since server start. Up to 100 of each.
        </small>
        {report.map(({ text, time }, i) => (
          <div key={i} className="row">
            <span>{text}</span>
            <small>{new Date(time).toLocaleString()}</small>
          </div>
        ))}
      </section>
    </div>
  );
}
