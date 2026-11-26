import { MapPin, ShieldCheck, Sparkles } from 'lucide-react';

// A code-native brand illustration. These are conceptual markers, not complaint data.
export function CityIllustration({ small = false }: { small?: boolean }) {
  return <div className={`city-illustration ${small ? 'city-small' : ''}`}>
    <div className="city-orbit orbit-one" /><div className="city-orbit orbit-two" />
    <div className="city-topline"><span className="tiny-dot" />FARIDABAD / DELHI NCR<span>28.4089° N</span></div>
    <svg viewBox="0 0 640 450" role="img" aria-label="Illustration of a connected city, showing the planned report, route, and resolve workflow">
      <defs>
        <linearGradient id="city-surface" x1="0" y1="0" x2="1" y2="1"><stop stopColor="var(--cream)" /><stop offset="1" stopColor="var(--cream)" /></linearGradient>
        <linearGradient id="city-road"><stop stopColor="var(--olive)" /><stop offset="1" stopColor="var(--olive)" /></linearGradient>
        <radialGradient id="city-glow"><stop stopColor="var(--beige)" stopOpacity=".35" /><stop offset="1" stopColor="var(--beige)" stopOpacity="0" /></radialGradient>
        <pattern id="city-grid" width="62" height="55" patternUnits="userSpaceOnUse"><rect x="6" y="6" width="49" height="41" rx="4" fill="var(--beige)" stroke="var(--earth)" strokeWidth=".5" /></pattern>
        <filter id="soft-glow"><feGaussianBlur stdDeviation="5" /></filter>
      </defs>
      <ellipse cx="320" cy="257" rx="280" ry="182" fill="url(#city-glow)" />
      <g transform="translate(320 105) rotate(30) skewX(-30) scale(1 .82) translate(-240 0)">
        <rect x="0" y="17" width="480" height="320" rx="16" fill="var(--earth)" stroke="var(--secondary)" />
        <rect width="480" height="320" rx="16" fill="url(#city-surface)" stroke="var(--earth)" />
        <rect x="16" y="16" width="448" height="288" rx="9" fill="url(#city-grid)" />
        <path d="M18 159h444M246 17v287M20 50h136v220h305" fill="none" stroke="var(--paper)" strokeWidth="16" />
        <path d="M17 159h230V52h150" fill="none" stroke="var(--olive)" strokeWidth="10" opacity=".5" filter="url(#soft-glow)" />
        <path d="M17 159h230V52h150" fill="none" stroke="url(#city-road)" strokeWidth="3" />
        <path d="M157 280V158h213v110" fill="none" stroke="var(--terracotta)" strokeWidth="2" strokeDasharray="5 6" opacity=".7" />
        <rect x="274" y="188" width="65" height="58" rx="8" fill="var(--olive-wash)" stroke="var(--earth)" />
        <rect x="27" y="185" width="67" height="63" rx="8" fill="var(--olive-wash)" stroke="var(--earth)" />
        {[{ x: 194, y: 86, h: 38 }, { x: 310, y: 74, h: 47 }, { x: 380, y: 182, h: 28 }, { x: 75, y: 94, h: 24 }, { x: 190, y: 224, h: 30 }].map(({ x, y, h }) => <g key={x}>
          <path d={`M${x} ${y}v${-h}h34v${h}z`} fill="var(--beige)" stroke="var(--secondary)" />
          <path d={`M${x + 34} ${y}v${-h}l14 -11v${h}z`} fill="var(--earth)" stroke="var(--secondary)" />
          <path d={`M${x} ${y - h}l14 -11h34l-14 11z`} fill="var(--cream)" stroke="var(--secondary)" />
          <path d={`M${x + 7} ${y - 9}h20m-20 -8h20`} stroke="var(--paper)" strokeWidth="2" opacity=".5" />
        </g>)}
      </g>
      <g transform="translate(208 238)"><circle r="22" fill="var(--olive)" opacity=".08" /><circle r="13" fill="var(--olive)" opacity=".14" /><circle r="5" fill="var(--olive)" /></g>
      <g transform="translate(394 204)"><circle r="22" fill="var(--terracotta)" opacity=".08" /><circle r="12" fill="var(--terracotta)" opacity=".2" /><circle r="5" fill="var(--terracotta)" /></g>
      <g transform="translate(333 317)"><circle r="20" fill="var(--olive)" opacity=".1" /><circle r="11" fill="var(--olive)" opacity=".2" /><circle r="4" fill="var(--olive)" /></g>
    </svg>
    <div className="map-float float-report"><span className="float-icon purple"><MapPin size={17} /></span><div><small>01 / CITIZEN</small><strong>Every concern matters.</strong></div></div>
    <div className="map-float float-route"><span className="float-icon pink"><Sparkles size={17} /></span><div><small>02 / INTELLIGENCE</small><strong>Connect the right people.</strong></div></div>
    <div className="map-float float-resolve"><span className="float-icon green"><ShieldCheck size={17} /></span><div><small>03 / RESOLUTION</small><strong>Close the loop.</strong></div></div>
    <div className="city-caption"><span className="tiny-line" />CONNECTED CITY · CONCEPT ILLUSTRATION</div>
  </div>;
}
