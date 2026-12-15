import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Layers,
  MapPin,
  Navigation,
  PanelBottomOpen,
  QrCode,
  RotateCcw,
  Search,
  Send,
  Share2,
  Sparkles,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  calculateIndicativeRoute,
  campusTwinBuilding,
  findRoomById,
  getAllRooms,
  roomTypes,
} from '../data/campusTwinData.js';
import { createCampusTwin3D } from '../three/campusTwin3D.js';
import CampusTwinFloorPlan from './CampusTwinFloorPlan.jsx';
import '../CampusTwinStudio.css';

export default function CampusTwinStudio({
  _role = 'visitor',
  initialRoomId = '2-meet-201',
  initialFloorLevel = 2,
  onNavigateHome,
}) {
  const canvasRef = useRef(null);
  const managerRef = useRef(null);
  const searchInputRef = useRef(null);

  // Core navigation state
  const [level, setLevel] = useState(initialFloorLevel);
  const [selectedRoomId, setSelectedRoomId] = useState(initialRoomId);
  const [userOriginId, setUserOriginId] = useState('g-reception');
  const [viewMode, setViewMode] = useState('3d'); // '3d' | 'plan' | 'walk'
  const [cameraBearing, setCameraBearing] = useState(0);

  // Filters & Search
  const [filterType, setFilterType] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  // Navigation & Route
  const [route, setRoute] = useState(null);
  const [emergencyActive, setEmergencyActive] = useState(false);

  // Right sidebar drawer state
  const [activeTab, setActiveTab] = useState('agent');
  const [chatMessages, setChatMessages] = useState([
    {
      sender: 'agent',
      text: 'Hello! I am your Campus Twin AI assistant. Ask me to find any lab, classroom, meeting room, or amenity.',
      trace: ['Perceive', 'Plan', 'Act', 'Observe', 'Respond'],
    },
  ]);
  const [chatInput, setChatInput] = useState('');

  // Modals & mobile inspector drawer
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const initialMountRef = useRef({ initialRoomId, initialFloorLevel, userOriginId });

  const allRooms = useMemo(() => getAllRooms(), []);
  const activeFloor = useMemo(
    () => campusTwinBuilding.floors.find((f) => f.level === level) || campusTwinBuilding.floors[0],
    [level]
  );
  const selectedRoom = useMemo(() => findRoomById(selectedRoomId), [selectedRoomId]);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3000);
  };

  // 3D Scene Initialization
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    managerRef.current = createCampusTwin3D(canvas, {
      onRoomSelect: (roomId, roomLevel) => {
        setSelectedRoomId(roomId);
        if (typeof roomLevel === 'number') setLevel(roomLevel);
      },
      onCameraRotate: (bearing) => {
        setCameraBearing(bearing);
      },
    });

    const init = initialMountRef.current;
    // Set initial values
    managerRef.current.setLevel(init.initialFloorLevel);
    if (init.initialRoomId) {
      managerRef.current.selectRoom(init.initialRoomId, init.initialFloorLevel);
    }
    managerRef.current.setUserOrigin(init.userOriginId);

    const handleResize = () => {
      if (!canvas || !managerRef.current) return;
      managerRef.current.resize(canvas.clientWidth, canvas.clientHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      managerRef.current?.dispose();
      managerRef.current = null;
    };
  }, []);

  // Sync Level changes
  const handleSelectLevel = (newLevel) => {
    setLevel(newLevel);
    managerRef.current?.setLevel(newLevel);
  };

  // Sync Room selection
  const handleSelectRoom = (roomId) => {
    setSelectedRoomId(roomId);
    const r = findRoomById(roomId);
    if (r) {
      setLevel(r.level);
      managerRef.current?.selectRoom(roomId, r.level);
    }
  };

  // Set Origin Location
  const handleSetUserOrigin = () => {
    if (!selectedRoomId) return;
    setUserOriginId(selectedRoomId);
    managerRef.current?.setUserOrigin(selectedRoomId);
    showToast(`Current location set to ${selectedRoom?.name || 'room'}`);
  };

  // Trigger Indicative Route
  const handleGenerateRoute = (fromId, toId) => {
    const from = fromId || userOriginId;
    const to = toId || selectedRoomId;
    if (!to) return;

    const calculated = calculateIndicativeRoute(from, to);
    if (calculated) {
      setRoute(calculated);
      managerRef.current?.setRoute(calculated);
      showToast(`Showing route to ${calculated.to.name}`);
    }
  };

  const handleClearRoute = () => {
    setRoute(null);
    managerRef.current?.clearRoute();
  };

  // Toggle View Modes
  const handleSetViewMode = (mode) => {
    setViewMode(mode);
    managerRef.current?.setViewMode(mode);
  };

  // Emergency Mode Toggle
  const handleToggleEmergency = () => {
    const nextState = !emergencyActive;
    setEmergencyActive(nextState);
    if (nextState) {
      // Find nearest stairs on current floor
      const nearestStairs = activeFloor.rooms.find((r) => r.type === 'stairs');
      if (nearestStairs) {
        handleGenerateRoute(userOriginId, nearestStairs.id);
      }
      showToast('Emergency evacuation route initiated!');
    } else {
      handleClearRoute();
    }
  };

  // Search filter
  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase();
    return allRooms.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.type.toLowerCase().includes(q) ||
        r.tags?.some((t) => t.toLowerCase().includes(q))
    ).slice(0, 7);
  }, [searchQuery, allRooms]);

  // Keyboard shortcut '/' for search
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === '/' && document.activeElement !== searchInputRef.current) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Filtered rooms on this floor
  const filteredSpacesOnFloor = useMemo(() => {
    if (filterType === 'all') return activeFloor.rooms;
    if (filterType === 'restroom') return activeFloor.rooms.filter((r) => r.type === 'restroom');
    if (filterType === 'pantry') return activeFloor.rooms.filter((r) => r.type === 'pantry' || r.type === 'cafeteria');
    if (filterType === 'workspace') return activeFloor.rooms.filter((r) => r.type === 'workspace');
    if (filterType === 'office') return activeFloor.rooms.filter((r) => r.type === 'office' || r.type === 'reception');
    if (filterType === 'firstaid') return activeFloor.rooms.filter((r) => r.type === 'firstaid');
    return activeFloor.rooms;
  }, [activeFloor, filterType]);

  // AI Assistant Chat submit
  const handleSendChat = (e) => {
    e?.preventDefault();
    if (!chatInput.trim()) return;
    const query = chatInput.trim();
    setChatInput('');

    // Add user message
    const userMsg = { sender: 'user', text: query };
    setChatMessages((prev) => [...prev, userMsg]);

    // Local pattern matching for agent reply
    setTimeout(() => {
      let targetRoom = null;
      let replyText = '';

      const q = query.toLowerCase();
      if (q.includes('meeting') || q.includes('2.01') || q.includes('conference')) {
        targetRoom = findRoomById('2-meet-201');
        replyText = 'Navigating to Meeting Room 2.01 on Floor 2. Generating indicative walking route...';
      } else if (q.includes('cse') || q.includes('lab 1')) {
        targetRoom = findRoomById('1-cse-lab-1');
        replyText = 'Found CSE Lab 1 on Floor 1 (Computer Engineering). Displaying route now.';
      } else if (q.includes('restroom') || q.includes('toilet') || q.includes('washroom')) {
        targetRoom = activeFloor.rooms.find((r) => r.type === 'restroom');
        replyText = `Found the restrooms on ${activeFloor.name}. Route displayed on floor map.`;
      } else if (q.includes('pantry') || q.includes('coffee') || q.includes('tea') || q.includes('water')) {
        targetRoom = activeFloor.rooms.find((r) => r.type === 'pantry') || findRoomById('g-cafeteria');
        replyText = `Found ${targetRoom?.name}. Step-by-step corridor path has been plotted.`;
      } else if (q.includes('tpo') || q.includes('placement')) {
        targetRoom = findRoomById('2-tpo-office');
        replyText = 'Found TPO Office (Training & Placement Cell) on Floor 2.';
      } else if (q.includes('reception') || q.includes('entrance')) {
        targetRoom = findRoomById('g-reception');
        replyText = 'Taking you to Reception & Information Desk at the campus entrance (Ground Floor).';
      } else if (q.includes('emergency') || q.includes('fire') || q.includes('exit')) {
        targetRoom = activeFloor.rooms.find((r) => r.type === 'stairs');
        replyText = 'Emergency protocol activated: Displaying egress route to external Staircase A.';
      } else {
        targetRoom = activeFloor.rooms[0];
        replyText = `Here is ${targetRoom.name} on ${activeFloor.name}. You can explore any space or ask for guided navigation.`;
      }

      if (targetRoom) {
        handleSelectRoom(targetRoom.id);
        handleGenerateRoute(userOriginId, targetRoom.id);
      }

      setChatMessages((prev) => [
        ...prev,
        {
          sender: 'agent',
          text: replyText,
          trace: ['Perceive: ' + query, 'Plan: Route generation', 'Act: Camera fly-to', 'Observe: Reached waypoint', 'Respond: Complete'],
        },
      ]);
    }, 400);
  };

  return (
    <div className={`ct-studio-container ${emergencyActive ? 'is-emergency' : ''}`}>
      {/* Top Bar */}
      <header className="ct-topbar">
        <div className="ct-brand-area">
          <button className="ct-brand-button" onClick={onNavigateHome} title="Campus Twin Home">
            <span className="ct-brand-hex">CT</span>
            <span className="ct-brand-name">Campus Twin</span>
          </button>
          <span className="ct-site-name">I²IT Pune · Academic Block</span>
        </div>

        {/* Search input with live suggestion drop */}
        <div className="ct-search-wrap">
          <Search size={16} className="ct-search-icon" />
          <input
            ref={searchInputRef}
            type="search"
            placeholder="Search rooms, people or facilities..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchOpen(true);
            }}
            onFocus={() => setSearchOpen(true)}
          />
          <kbd className="ct-search-kbd">/</kbd>

          {searchOpen && searchResults.length > 0 && (
            <div className="ct-search-dropdown">
              {searchResults.map((r) => (
                <button
                  key={r.id}
                  className="ct-search-item"
                  onClick={() => {
                    handleSelectRoom(r.id);
                    setSearchQuery('');
                    setSearchOpen(false);
                  }}
                >
                  <span className="ct-search-icon-cell">
                    {roomTypes[r.type]?.icon || '📍'}
                  </span>
                  <div className="ct-search-info">
                    <strong>{r.name}</strong>
                    <span>{r.floorName} · {roomTypes[r.type]?.label || r.type}</span>
                  </div>
                  <ArrowRight size={14} className="ct-search-arrow" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Facility Filter Pills */}
        <div className="ct-filters">
          <div className="ct-filter-chips">
            {[
              { id: 'all', label: 'All' },
              { id: 'restroom', label: 'Restroom' },
              { id: 'pantry', label: 'Pantry' },
              { id: 'workspace', label: 'Labs' },
              { id: 'office', label: 'Offices' },
              { id: 'firstaid', label: 'First Aid' },
            ].map((f) => (
              <button
                key={f.id}
                className={`ct-chip ${filterType === f.id ? 'active' : ''}`}
                onClick={() => setFilterType(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={`ct-btn-emergency ${emergencyActive ? 'active' : ''}`}
            onClick={handleToggleEmergency}
          >
            <AlertTriangle size={15} />
            Emergency
          </button>
        </div>
      </header>

      {/* Main Workspace Layout: Left Rail + Center Stage + Right Context Inspector */}
      <div className="ct-workspace">
        {/* Left Rail (Floor Stack) */}
        <aside className="ct-level-rail">
          <ol className="ct-level-list">
            {[
              { level: 3, short: '3', label: 'Floor 3' },
              { level: 2, short: '2', label: 'Floor 2' },
              { level: 1, short: '1', label: 'Floor 1' },
              { level: 0, short: 'G', label: 'Ground Floor' },
            ].map((fl) => (
              <li key={fl.level}>
                <button
                  className={level === fl.level ? 'active' : ''}
                  onClick={() => handleSelectLevel(fl.level)}
                  title={fl.label}
                >
                  <span className="ct-lvl-num">{fl.short}</span>
                  <span className="ct-lvl-label">{fl.label}</span>
                </button>
              </li>
            ))}
          </ol>
        </aside>

        {/* Center Stage: 3D Canvas / 2D Overlay / Controls */}
        <main className="ct-stage">
          {/* Hero Typography overlay */}
          <div className="ct-hero-copy">
            <h1>FIND<br />YOUR SPACE</h1>
            <p>Explore floors, search rooms and find facilities across the building.</p>
          </div>

          {/* Three.js 3D Viewport */}
          <div className="ct-viewport-3d">
            <canvas ref={canvasRef} />
          </div>

          {/* Emergency Alert Banner */}
          {emergencyActive && (
            <div className="ct-emergency-banner">
              <AlertTriangle size={18} className="ct-emergency-icon" />
              <div>
                <strong>EMERGENCY EVACUATION MODE</strong>
                <p>Showing nearest indicative fire egress path to external Staircase A. Follow on-site wardens.</p>
              </div>
              <button onClick={() => setEmergencyActive(false)} className="ct-banner-dismiss">
                Dismiss
              </button>
            </div>
          )}

          {/* Floating Route Guidance HUD Card */}
          {route && (
            <div className="ct-route-hud-card">
              <header className="ct-route-hud-header">
                <span className="ct-route-tag">
                  <Navigation size={13} />
                  INDICATIVE ROUTE · {route.estTime}
                </span>
                <button
                  className="ct-route-close"
                  onClick={handleClearRoute}
                  aria-label="Clear route"
                >
                  <X size={15} />
                </button>
              </header>
              <h4>Route to {route.to.name}</h4>
              <p className="ct-route-meta">
                Est. distance {route.distanceMeters}m · Level {route.to.floorShort} ({route.to.floorName})
              </p>
              <ol className="ct-route-steps-list">
                {route.steps.map((st, i) => (
                  <li key={i}>
                    <strong>{st.title}</strong>
                    <span>{st.detail}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* View Toggle: 3D | 2D | Walk */}
          <div className="ct-view-toggle">
            <button
              className={viewMode === '3d' ? 'active' : ''}
              onClick={() => handleSetViewMode('3d')}
            >
              3D
            </button>
            <button
              className={viewMode === 'plan' ? 'active' : ''}
              onClick={() => handleSetViewMode('plan')}
            >
              2D
            </button>
            <button
              className={viewMode === 'walk' ? 'active' : ''}
              onClick={() => handleSetViewMode('walk')}
            >
              Walk
            </button>
          </div>

          {/* Model Controls: Zoom In, Zoom Out, Reset, Overview */}
          <div className="ct-model-tools">
            <button
              className="ct-tool-btn"
              onClick={() => managerRef.current?.zoomIn()}
              title="Zoom In"
            >
              <ZoomIn size={16} />
            </button>
            <button
              className="ct-tool-btn"
              onClick={() => managerRef.current?.zoomOut()}
              title="Zoom Out"
            >
              <ZoomOut size={16} />
            </button>
            <button
              className="ct-tool-btn"
              onClick={() => managerRef.current?.resetCamera()}
              title="Reset View"
            >
              <RotateCcw size={16} />
            </button>
            <button
              className="ct-tool-btn"
              onClick={() => managerRef.current?.overviewAllFloors()}
              title="Overview All Floors"
            >
              <Layers size={16} />
            </button>
          </div>

          {/* Dynamic Compass Rose */}
          <div
            className="ct-compass-rose"
            style={{ transform: `rotate(${-cameraBearing}rad)` }}
            title="Compass: North"
          >
            <span className="ct-compass-north">N</span>
            <span className="ct-compass-east">E</span>
            <span className="ct-compass-south">S</span>
            <span className="ct-compass-west">W</span>
          </div>

          {/* Bottom Disclaimer */}
          <div className="ct-disclaimer-pill">
            <span className="ct-disclaimer-i">i</span>
            <span>This is an interactive campus digital twin for demonstration. Room availability and routing are simulated.</span>
          </div>

          {/* Mobile Drawer Trigger (shown <= 860px) */}
          <button
            type="button"
            className="ct-mobile-inspector-btn"
            onClick={() => setMobileDrawerOpen(true)}
            aria-expanded={mobileDrawerOpen}
          >
            <PanelBottomOpen size={16} />
            <span>
              <strong>{selectedRoom ? selectedRoom.name : activeFloor.name}</strong>
              <small>2D plan · Rooms · Route · Assistant</small>
            </span>
          </button>
        </main>

        {mobileDrawerOpen && (
          <div
            className="ct-mobile-backdrop"
            onClick={() => setMobileDrawerOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Right Sidebar / Mobile Collapsible Drawer: Context Panel & Space Inspector */}
        <aside className={`ct-context-panel ${mobileDrawerOpen ? 'is-mobile-open' : ''}`}>
          <div className="ct-mobile-drawer-bar">
            <span>{activeFloor.name} · Space Inspector & Assistant</span>
            <button
              type="button"
              className="ct-mobile-drawer-close"
              onClick={() => setMobileDrawerOpen(false)}
              aria-label="Close space panel"
            >
              <X size={16} />
              Close
            </button>
          </div>
          {/* Header with floor title & QR link */}
          <div className="ct-context-head">
            <div>
              <h2>{activeFloor.name}</h2>
              <p className="ct-floor-blurb">{activeFloor.blurb}</p>
            </div>
            <button className="ct-qr-preview-button" onClick={() => setQrModalOpen(true)}>
              <QrCode size={22} className="ct-qr-icon" />
              <div>
                <strong>Studio QR code</strong>
                <small>Open Campus Twin ›</small>
              </div>
            </button>
          </div>

          {/* 2-Column or Stacked Inspector Layout */}
          <div className="ct-context-body">
            {/* Left section of context panel: 2D Mini-map + Spaces grid */}
            <div className="ct-context-spaces-col">
              {/* 2D Mini-map Preview */}
              <div className="ct-plan-card">
                <CampusTwinFloorPlan
                  floor={activeFloor}
                  selectedRoomId={selectedRoomId}
                  userOriginId={userOriginId}
                  route={route}
                  onSelectRoom={handleSelectRoom}
                />
              </div>

              {/* Spaces Grid header */}
              <div className="ct-spaces-head">
                <h3>Spaces on this floor ({filteredSpacesOnFloor.length})</h3>
                <span className="ct-spaces-viewall">Interactive</span>
              </div>

              {/* Spaces Grid */}
              <div className="ct-spaces-grid">
                {filteredSpacesOnFloor.map((rm) => {
                  const isCur = rm.id === selectedRoomId;
                  const typeData = roomTypes[rm.type] || roomTypes.other;
                  return (
                    <button
                      key={rm.id}
                      className={`ct-space-card ${isCur ? 'active' : ''}`}
                      onClick={() => handleSelectRoom(rm.id)}
                    >
                      <span className="ct-space-card-icon">{typeData.icon}</span>
                      <strong>{rm.name}</strong>
                      <span>{rm.area ? `${rm.area} m² est.` : 'Enclosed space'}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right section of context panel: Selected Space Details & Actions */}
            <div className="ct-context-detail-col">
              {selectedRoom ? (
                <div className="ct-selected-detail">
                  {/* Visual Render Header Box */}
                  <div
                    className="ct-detail-preview-box"
                    data-type={selectedRoom.type}
                  >
                    <span className="ct-detail-badge">
                      {roomTypes[selectedRoom.type]?.label || 'Facility'} · {selectedRoom.floorName}
                    </span>
                  </div>

                  {/* Room Details */}
                  <span className="ct-detail-kicker">
                    {roomTypes[selectedRoom.type]?.label || 'CAMPUS FACILITY'}
                  </span>
                  <h2>{selectedRoom.name}</h2>
                  <div className="ct-detail-meta-row">
                    <span>Level {selectedRoom.floorShort}</span>
                    <span>·</span>
                    <span>{selectedRoom.area || 48} m² est.</span>
                    {selectedRoom.capacity && (
                      <>
                        <span>·</span>
                        <span>{selectedRoom.capacity}</span>
                      </>
                    )}
                  </div>
                  <p className="ct-detail-desc">{selectedRoom.info}</p>

                  {/* Action Buttons */}
                  <div className="ct-detail-actions">
                    <button
                      className="ct-btn ct-btn-outline"
                      onClick={handleSetUserOrigin}
                    >
                      <MapPin size={15} />
                      Set as my location
                    </button>
                    <button
                      className="ct-btn ct-btn-primary"
                      onClick={() => {
                        handleGenerateRoute(userOriginId, selectedRoom.id);
                        setMobileDrawerOpen(false);
                      }}
                    >
                      <Navigation size={15} />
                      Show indicative route
                    </button>
                    <button
                      className="ct-btn ct-btn-secondary"
                      onClick={() => setShareModalOpen(true)}
                    >
                      <Share2 size={15} />
                      Share room link
                    </button>
                    <button
                      className="ct-btn ct-btn-secondary"
                      onClick={() => handleSetViewMode(viewMode === 'plan' ? '3d' : 'plan')}
                    >
                      <Layers size={15} />
                      {viewMode === 'plan' ? 'Switch to 3D Orbit' : 'View on floor plan'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="ct-no-selection">
                  <p>Select any room on the floor or in the 3D model to inspect amenities and routes.</p>
                </div>
              )}

              {/* Foldable "Ask the Campus" AI Copilot drawer */}
              <div className="ct-copilot-fold">
                <div className="ct-copilot-header">
                  <Sparkles size={16} className="ct-sparkle-icon" />
                  <strong>Ask the building (AI Agent)</strong>
                </div>

                <div className="ct-copilot-tabs">
                  {['agent', 'notes', 'checks', 'activity'].map((t) => (
                    <button
                      key={t}
                      className={activeTab === t ? 'active' : ''}
                      onClick={() => setActiveTab(t)}
                    >
                      {t.charAt(0).toUpperCase() + t.slice(1)}
                    </button>
                  ))}
                </div>

                {activeTab === 'agent' && (
                  <div className="ct-chat-panel">
                    <div className="ct-chat-messages">
                      {chatMessages.map((msg, i) => (
                        <div key={i} className={`ct-chat-bubble ${msg.sender}`}>
                          <p>{msg.text}</p>
                          {msg.trace && (
                            <div className="ct-agent-trace-bar">
                              <small>Agent Trace:</small>
                              <div className="ct-trace-nodes">
                                {msg.trace.map((tr, ti) => (
                                  <span key={ti} className="ct-trace-node">
                                    {tr}
                                  </span>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    <form className="ct-chat-form" onSubmit={handleSendChat}>
                      <input
                        type="text"
                        placeholder="Ask about rooms or facilities..."
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                      />
                      <button type="submit" aria-label="Send message">
                        <Send size={15} />
                      </button>
                    </form>

                    <div className="ct-quick-prompts">
                      <button onClick={() => { setChatInput('Take me to Meeting Room 2.01'); }}>
                        "Take me to Meeting Room 2.01"
                      </button>
                      <button onClick={() => { setChatInput('Where is CSE Lab 1?'); }}>
                        "Where is CSE Lab 1?"
                      </button>
                      <button onClick={() => { setChatInput('Find nearest washroom'); }}>
                        "Nearest washroom"
                      </button>
                    </div>
                  </div>
                )}

                {activeTab === 'notes' && (
                  <div className="ct-tab-notes">
                    <p>Rooms, dimensions and capacities are based on the I²IT Pune Academic Block layout model.</p>
                    <ul>
                      <li>Ground Floor: Reception, Cafeteria, Seminar Hall, Workshops</li>
                      <li>Floor 1: CSE Labs, IT Labs, Faculty Cabins</li>
                      <li>Floor 2: E&TC Labs, TPO Placement Cell, Meeting Suites</li>
                      <li>Floor 3: Capstone Labs, Research Cell, Executive Board Room</li>
                    </ul>
                  </div>
                )}

                {activeTab === 'checks' && (
                  <div className="ct-tab-checks">
                    <div className="ct-check-item pass">
                      <Check size={14} />
                      <span>Circulation corridors clearance: 2.4m standard compliant</span>
                    </div>
                    <div className="ct-check-item pass">
                      <Check size={14} />
                      <span>Fire exit staircases A & B accessible from all levels</span>
                    </div>
                    <div className="ct-check-item pass">
                      <Check size={14} />
                      <span>Emergency evacuation lighting & signage mapped</span>
                    </div>
                  </div>
                )}

                {activeTab === 'activity' && (
                  <div className="ct-tab-activity">
                    <small>Recent Wayfinding Activity:</small>
                    <p>• Navigated from Reception to Meeting Room 2.01</p>
                    <p>• Explored Floor 1 Computer Engineering laboratories</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* QR Code Modal */}
      {qrModalOpen && (
        <div className="ct-modal-backdrop" onClick={() => setQrModalOpen(false)}>
          <div className="ct-modal ct-qr-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ct-modal-head">
              <h3>Campus Twin · Studio QR</h3>
              <button className="ct-close-btn" onClick={() => setQrModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="ct-qr-stage">
              <div className="ct-qr-box">
                <QrCode size={180} />
              </div>
              <h4>Scan to explore I²IT Pune on your phone</h4>
              <p>Instant mobile wayfinding, floor-by-floor exploration and room finding without installing an app.</p>
              <button
                className="ct-btn ct-btn-primary"
                onClick={() => {
                  navigator.clipboard?.writeText(window.location.href);
                  showToast('Studio URL copied to clipboard!');
                  setQrModalOpen(false);
                }}
              >
                <Copy size={15} />
                Copy Mobile Link
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Share Room Modal */}
      {shareModalOpen && (
        <div className="ct-modal-backdrop" onClick={() => setShareModalOpen(false)}>
          <div className="ct-modal ct-share-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ct-modal-head">
              <h3>Share Room Link</h3>
              <button className="ct-close-btn" onClick={() => setShareModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <p>Direct link to {selectedRoom?.name}:</p>
            <div className="ct-share-input-row">
              <input
                type="text"
                readOnly
                value={`${window.location.origin}/#room=${selectedRoom?.id}`}
              />
              <button
                className="ct-btn ct-btn-primary"
                onClick={() => {
                  navigator.clipboard?.writeText(`${window.location.origin}/#room=${selectedRoom?.id}`);
                  showToast('Room link copied!');
                  setShareModalOpen(false);
                }}
              >
                <Copy size={15} />
                Copy
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && <div className="ct-toast">{toastMessage}</div>}
    </div>
  );
}
