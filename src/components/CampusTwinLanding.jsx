import { useState } from 'react';
import {
  ArrowRight,
  Bot,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Compass,
  Layers,
  MapPin,
  Play,
  QrCode,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import '../CampusTwinStudio.css';

export default function CampusTwinLanding({ onEnterStudio, onTryGuidedRoute }) {
  const [activeFloorPill, setActiveFloorPill] = useState('F02');

  return (
    <div className="ct-landing-root">
      {/* Top Navbar */}
      <header className="ct-landing-nav">
        <div className="ct-landing-brand">
          <span className="ct-brand-hex">CT</span>
          <span className="ct-brand-title">Campus Twin</span>
        </div>
        <nav className="ct-landing-nav-links">
          <a href="#product">Product</a>
          <a href="#features">Features</a>
          <a href="#use-cases">Use Cases</a>
          <button className="ct-nav-link-btn" onClick={() => onEnterStudio('2-meet-201', 2)}>
            Floor Editor
          </button>
          <button className="ct-nav-link-btn" onClick={() => onEnterStudio('g-reception', 0)}>
            Studio QR
          </button>
        </nav>
        <button
          className="ct-btn ct-btn-dark ct-nav-cta"
          onClick={() => onEnterStudio('2-meet-201', 2)}
        >
          Open Studio <ArrowRight size={15} />
        </button>
      </header>

      {/* Hero Section */}
      <section className="ct-landing-hero">
        <div className="ct-hero-left">
          <span className="ct-pill-tag">
            HUMAN + AGENT CAMPUS TWIN · I²IT PUNE
          </span>
          <h1 className="ct-hero-title">
            Your campus, <br />
            understood. <br />
            <span className="ct-hero-highlight">Ask. Explore. Operate.</span>
          </h1>
          <p className="ct-hero-lede">
            A live 2D + 3D digital twin of your campus that helps people find rooms,
            navigate floors, validate layouts and run safer, smarter academic operations — with AI.
          </p>

          <div className="ct-hero-cta-row">
            <button
              className="ct-btn ct-btn-dark ct-btn-lg"
              onClick={() => onEnterStudio('2-meet-201', 2)}
            >
              Enter Campus Twin <ArrowRight size={17} />
            </button>
            <button
              className="ct-btn ct-btn-light ct-btn-lg"
              onClick={() => onTryGuidedRoute ? onTryGuidedRoute() : onEnterStudio('2-meet-201', 2)}
            >
              <Play size={16} fill="currentColor" /> Try a guided route
            </button>
          </div>

          <ul className="ct-hero-feature-tags">
            <li><Layers size={16} /> Live 2D + 3D Twin</li>
            <li><Bot size={16} /> AI Agent (WebMCP)</li>
            <li><Users size={16} /> Room & People Aware</li>
            <li><ShieldCheck size={16} /> Safer Workflows</li>
            <li><CheckCircle2 size={16} /> Guard-railed Tools</li>
            <li><Building2 size={16} /> Built for Enterprises</li>
          </ul>
        </div>

        {/* Hero Interactive Visual Graphic */}
        <div className="ct-hero-right">
          <div className="ct-isometric-card">
            {/* Top Prompt Card */}
            <button
              className="ct-ask-chip"
              onClick={() => onEnterStudio('2-meet-201', 2)}
            >
              <span className="ct-ask-plus">+</span>
              <div className="ct-ask-inner">
                <small>Ask Campus Twin</small>
                <strong>Take me to Meeting Room 2.01</strong>
              </div>
              <ChevronRight size={18} className="ct-ask-chevron" />
            </button>

            {/* Travel Time Pill */}
            <div className="ct-travel-pill">
              <span className="ct-travel-icon">🚶</span>
              <div>
                <strong>2 min · Floor 2</strong>
                <small>From your current location</small>
              </div>
            </div>

            {/* North Compass */}
            <div className="ct-isometric-compass">
              <Compass size={18} />
              <span>N</span>
            </div>

            {/* Stylized 3D Floor Plan Illustration */}
            <div className="ct-isometric-render-container">
              <div className="ct-isometric-room r-reception">Reception</div>
              <div className="ct-isometric-room r-workstations">Computer Labs</div>
              <div className="ct-isometric-room r-pantry">Pantry</div>
              <div className="ct-isometric-room r-meeting is-target">
                <span className="ct-target-pin">📍</span>
                Meeting Room 2.01
              </div>

              {/* Glowing Wayfinding Route Line */}
              <svg className="ct-iso-route-svg" viewBox="0 0 400 240">
                <path
                  d="M 60 160 Q 140 180 200 130 T 320 80"
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="4"
                  strokeDasharray="6 4"
                  className="ct-animated-path"
                />
                <circle cx="60" cy="160" r="6" fill="#10b981" />
                <circle cx="320" cy="80" r="7" fill="#3b82f6" />
              </svg>
            </div>

            {/* Right Floor Level Selector Pill */}
            <div className="ct-floor-selector-pill">
              {['F03', 'F02', 'F01', 'G'].map((f) => (
                <button
                  key={f}
                  className={activeFloorPill === f ? 'active' : ''}
                  onClick={() => {
                    setActiveFloorPill(f);
                    const lvl = f === 'G' ? 0 : parseInt(f.replace('F0', ''), 10);
                    onEnterStudio(null, lvl);
                  }}
                >
                  {f}
                </button>
              ))}
            </div>

            {/* Bottom Agent Trace Indicator */}
            <div className="ct-agent-trace-card">
              <span className="ct-trace-title">Agent Trace</span>
              <div className="ct-trace-steps">
                {['Perceive', 'Plan', 'Act', 'Observe', 'Respond'].map((step, i) => (
                  <div key={step} className="ct-trace-step-item">
                    <span className="ct-step-dot" />
                    <span className="ct-step-label">{step}</span>
                    {i < 4 && <span className="ct-step-line" />}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Capabilities Grid */}
      <section className="ct-landing-features" id="features">
        <div className="ct-section-header">
          <span className="ct-pill-tag">POWERFUL CAPABILITIES</span>
          <h2>Everything you need for a smarter campus.</h2>
          <p>From indoor navigation to lab operations, Campus Twin brings I²IT to life with AI.</p>
        </div>

        <div className="ct-features-grid">
          <div className="ct-feature-card">
            <Search size={22} className="ct-feat-icon" />
            <h3>AI-Powered Search</h3>
            <p>Ask for any lab, classroom, faculty cabin, or facility in natural language.</p>
          </div>
          <div className="ct-feature-card">
            <Layers size={22} className="ct-feat-icon" />
            <h3>Interactive 2D + 3D Twin</h3>
            <p>Explore your campus floors with accurate, detailed digital twin models.</p>
          </div>
          <div className="ct-feature-card">
            <MapPin size={22} className="ct-feat-icon" />
            <h3>Smart Navigation</h3>
            <p>Get optimal walking routes across floors with step-by-step corridor guidance.</p>
          </div>
          <div className="ct-feature-card">
            <Calendar size={22} className="ct-feat-icon" />
            <h3>Room & Asset Insights</h3>
            <p>Check PC workstations, audiovisual gear, room capacity and timetables.</p>
          </div>
          <div className="ct-feature-card">
            <Users size={22} className="ct-feat-icon" />
            <h3>Student & Visitor Ready</h3>
            <p>Personalized experiences for visiting guests, parents, faculty and students.</p>
          </div>
          <div className="ct-feature-card">
            <QrCode size={22} className="ct-feat-icon" />
            <h3>QR Codes & Mobile Navigation</h3>
            <p>Scan signage at room doors and navigate instantly on any smartphone.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
