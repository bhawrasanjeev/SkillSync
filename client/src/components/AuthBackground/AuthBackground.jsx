import './AuthBackground.css';

const SKILL_BUBBLES = [
  { id: 'html', label: 'HTML', cx: 105, cy: 200, size: 100, state: 'done', fontSize: 15, delay: '0s', dur: '7.5s' },
  { id: 'css', label: 'CSS', cx: 330, cy: 170, size: 90, state: 'done', fontSize: 15, delay: '0.8s', dur: '6.8s' },
  { id: 'js', label: 'JavaScript', cx: 215, cy: 380, size: 124, state: 'active', fontSize: 16, delay: '0.3s', dur: '8.2s' },
  { id: 'react', label: 'React', cx: 130, cy: 590, size: 92, state: 'next', fontSize: 15, delay: '1.2s', dur: '7.1s' },
  { id: 'node', label: 'Node.js', cx: 1130, cy: 190, size: 100, state: 'next', fontSize: 15, delay: '0.5s', dur: '8.6s' },
  { id: 'mongo', label: 'MongoDB', cx: 1340, cy: 230, size: 96, state: 'next', fontSize: 14, delay: '1.4s', dur: '6.4s' },
  { id: 'rest', label: 'REST API', cx: 1235, cy: 400, size: 118, state: 'next', fontSize: 15, delay: '0.2s', dur: '7.9s' },
  { id: 'deploy', label: 'Deploy', cx: 1330, cy: 600, size: 88, state: 'next', fontSize: 15, delay: '1.0s', dur: '8.9s' },
];

const SMALL_GLASS_BUBBLES = [
  { id: 'g1', cx: 395, cy: 330, size: 26, delay: '0.4s', dur: '6.2s' },
  { id: 'g2', cx: 60, cy: 330, size: 18, delay: '1.1s', dur: '7.4s' },
  { id: 'g3', cx: 420, cy: 520, size: 34, delay: '0.7s', dur: '8.5s' },
  { id: 'g4', cx: 40, cy: 470, size: 22, delay: '1.5s', dur: '6.9s' },
  { id: 'g5', cx: 300, cy: 700, size: 28, delay: '0.2s', dur: '7.8s' },
  { id: 'g6', cx: 1050, cy: 330, size: 22, delay: '1.3s', dur: '6.6s' },
  { id: 'g7', cx: 1420, cy: 360, size: 26, delay: '0.6s', dur: '8.1s' },
  { id: 'g8', cx: 1100, cy: 560, size: 32, delay: '0.9s', dur: '7.2s' },
  { id: 'g9', cx: 1180, cy: 700, size: 20, delay: '1.7s', dur: '8.7s' },
  { id: 'g10', cx: 1415, cy: 500, size: 18, delay: '0.3s', dur: '6.1s' },
  { id: 'g11', cx: 250, cy: 90, size: 18, delay: '1.0s', dur: '7.6s' },
  { id: 'g12', cx: 1250, cy: 90, size: 24, delay: '0.5s', dur: '8.4s' },
];

/**
 * Purely decorative layered backdrop for auth screens (blur blobs, masked dot grid,
 * and centered 1440x828 skill-graph bubbles visible >= 1100px).
 */
export function AuthBackground() {
  return (
    <div className="ss-auth-bg" aria-hidden="true">
      {/* Layer 1: Blur blobs */}
      <div className="ss-auth-bg__blob ss-auth-bg__blob--1" />
      <div className="ss-auth-bg__blob ss-auth-bg__blob--2" />
      <div className="ss-auth-bg__blob ss-auth-bg__blob--3" />
      <div className="ss-auth-bg__blob ss-auth-bg__blob--4" />

      {/* Layer 2: Masked dot grid */}
      <div className="ss-auth-bg__dots" />

      {/* Layer 3: Centered infographic node graph & bubbles (>= 1100px) */}
      <div className="ss-auth-bg__graph-wrap">
        <svg
          width="1440"
          height="828"
          viewBox="0 0 1440 828"
          fill="none"
          className="ss-auth-bg__svg"
        >
          <path
            d="M105 200 C105 290 215 290 215 380"
            stroke="#4E7A5A"
            strokeOpacity="0.6"
            strokeWidth="3"
            strokeDasharray="1 9"
            strokeLinecap="round"
          />
          <path
            d="M330 170 C330 280 215 270 215 380"
            stroke="#4E7A5A"
            strokeOpacity="0.6"
            strokeWidth="3"
            strokeDasharray="1 9"
            strokeLinecap="round"
          />
          <path
            d="M215 380 C215 480 130 480 130 590"
            stroke="#4E7A5A"
            strokeOpacity="0.6"
            strokeWidth="3"
            strokeDasharray="1 9"
            strokeLinecap="round"
          />
          <path
            d="M1130 190 C1130 300 1235 290 1235 400"
            stroke="#4E7A5A"
            strokeOpacity="0.6"
            strokeWidth="3"
            strokeDasharray="1 9"
            strokeLinecap="round"
          />
          <path
            d="M1340 230 C1340 320 1235 310 1235 400"
            stroke="#4E7A5A"
            strokeOpacity="0.6"
            strokeWidth="3"
            strokeDasharray="1 9"
            strokeLinecap="round"
          />
          <path
            d="M1235 400 C1235 500 1330 490 1330 600"
            stroke="#4E7A5A"
            strokeOpacity="0.6"
            strokeWidth="3"
            strokeDasharray="1 9"
            strokeLinecap="round"
          />
        </svg>

        {SKILL_BUBBLES.map((b) => (
          <div
            key={b.id}
            className={`ss-auth-bubble ss-auth-bubble--${b.state}`}
            style={{
              left: `${b.cx - b.size / 2}px`,
              top: `${b.cy - b.size / 2}px`,
              width: `${b.size}px`,
              height: `${b.size}px`,
              fontSize: `${b.fontSize}px`,
              animationDelay: b.delay,
              animationDuration: b.dur,
            }}
          >
            <span>{b.label}</span>
            {b.state === 'done' ? (
              <span className="ss-auth-bubble__check">
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                  <path
                    d="M3.5 8.5L6.5 11.5L12.5 4.5"
                    stroke="#FFFFFF"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            ) : null}
          </div>
        ))}

        {SMALL_GLASS_BUBBLES.map((gb) => (
          <div
            key={gb.id}
            className="ss-auth-glass-dot"
            style={{
              left: `${gb.cx - gb.size / 2}px`,
              top: `${gb.cy - gb.size / 2}px`,
              width: `${gb.size}px`,
              height: `${gb.size}px`,
              animationDelay: gb.delay,
              animationDuration: gb.dur,
            }}
          />
        ))}
      </div>
    </div>
  );
}
