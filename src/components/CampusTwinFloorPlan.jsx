import { useState } from 'react';
import { roomTypes } from '../data/campusTwinData.js';

export default function CampusTwinFloorPlan({
  floor,
  selectedRoomId,
  userOriginId,
  route,
  onSelectRoom,
}) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  if (!floor) return null;

  // Coordinate conversion: 3D world (x: -31 to 31, z: -16 to 16) -> SVG viewport (0 to 620, 0 to 320)
  const scale = 10;
  const toSvgX = (x) => (x + 31) * scale;
  const toSvgY = (z) => (z + 16) * scale;

  return (
    <div className="campus-floorplan-container">
      <div className="floorplan-svg-wrap">
        <svg
          viewBox="0 0 620 320"
          className="plan-svg"
          style={{
            transform: `scale(${zoom}) translate(${pan.x}px, ${pan.y}px)`,
            transition: 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          {/* Subtle architectural background grid */}
          <defs>
            <pattern id="smallGrid" width="10" height="10" patternUnits="userSpaceOnUse">
              <path d="M 10 0 L 0 0 0 10" fill="none" stroke="#e5e3db" strokeWidth="0.5" />
            </pattern>
            <pattern id="grid" width="50" height="50" patternUnits="userSpaceOnUse">
              <rect width="50" height="50" fill="url(#smallGrid)" />
              <path d="M 50 0 L 0 0 0 50" fill="none" stroke="#d5d2c7" strokeWidth="1" />
            </pattern>
          </defs>

          <rect width="620" height="320" fill="#f8f7f3" />
          <rect width="620" height="320" fill="url(#grid)" />

          {/* Building perimeter slab boundary */}
          <rect
            x="5"
            y="5"
            width="610"
            height="310"
            rx="6"
            fill="#ffffff"
            stroke="#1e293b"
            strokeWidth="3.5"
          />

          {/* Central circulation spine / corridor */}
          <line
            x1="15"
            y1="160"
            x2="605"
            y2="160"
            stroke="#94a3b8"
            strokeWidth="2"
            strokeDasharray="6 4"
          />
          <text x="310" y="164" fill="#64748b" fontSize="10" fontWeight="600" textAnchor="middle" letterSpacing="2">
            MAIN CORRIDOR SPINE
          </text>

          {/* Rooms on this floor */}
          {floor.rooms.map((room) => {
            const rx = toSvgX(room.x - room.w / 2);
            const ry = toSvgY(room.z - room.d / 2);
            const rw = room.w * scale;
            const rh = room.d * scale;

            const isSelected = room.id === selectedRoomId;
            const isOrigin = room.id === userOriginId;
            const typeInfo = roomTypes[room.type] || roomTypes.other;

            return (
              <g
                key={room.id}
                className={`plan-room-group ${isSelected ? 'is-selected' : ''}`}
                onClick={() => onSelectRoom(room.id)}
                style={{ cursor: 'pointer' }}
              >
                {/* Room Fill */}
                <rect
                  x={rx}
                  y={ry}
                  width={rw}
                  height={rh}
                  rx="4"
                  fill={isSelected ? '#e0e7ff' : typeInfo.color}
                  fillOpacity={isSelected ? 0.95 : 0.18}
                  stroke={isSelected ? '#4338ca' : '#334155'}
                  strokeWidth={isSelected ? 2.5 : 1.2}
                />

                {/* Selection Accent Glow */}
                {isSelected && (
                  <rect
                    x={rx - 3}
                    y={ry - 3}
                    width={rw + 6}
                    height={rh + 6}
                    rx="6"
                    fill="none"
                    stroke="#6366f1"
                    strokeWidth="1.5"
                    strokeDasharray="4 3"
                  />
                )}

                {/* Room Label */}
                <text
                  x={rx + rw / 2}
                  y={ry + rh / 2 - 4}
                  fill="#0f172a"
                  fontSize="10"
                  fontWeight="650"
                  textAnchor="middle"
                >
                  {room.name.length > 22 ? room.name.slice(0, 20) + '…' : room.name}
                </text>

                {/* Area in m² */}
                <text
                  x={rx + rw / 2}
                  y={ry + rh / 2 + 10}
                  fill="#64748b"
                  fontSize="8.5"
                  fontWeight="500"
                  textAnchor="middle"
                >
                  {room.area ? `${room.area} m²` : `${Math.round(room.w * room.d)} m² est.`}
                </text>

                {/* Origin indicator icon */}
                {isOrigin && (
                  <circle
                    cx={rx + 12}
                    cy={ry + 12}
                    r="5"
                    fill="#10b981"
                    stroke="#ffffff"
                    strokeWidth="1.5"
                  />
                )}
              </g>
            );
          })}

          {/* Indicative Route on floor plan (if same level or waypoint touches this level) */}
          {route && route.waypoints && (
            <g className="plan-route-layer">
              {route.waypoints.map((wp, idx) => {
                if (idx === 0) return null;
                const prev = route.waypoints[idx - 1];
                if (prev.y === floor.level && wp.y === floor.level) {
                  return (
                    <line
                      key={`route-${idx}`}
                      x1={toSvgX(prev.x)}
                      y1={toSvgY(prev.z)}
                      x2={toSvgX(wp.x)}
                      y2={toSvgY(wp.z)}
                      stroke="#2563eb"
                      strokeWidth="3.5"
                      strokeDasharray="6 4"
                      strokeLinecap="round"
                    />
                  );
                }
                return null;
              })}
            </g>
          )}

          {/* North Arrow Symbol */}
          <g transform="translate(585, 30)">
            <circle cx="0" cy="0" r="14" fill="#ffffff" stroke="#0f172a" strokeWidth="1.2" />
            <path d="M 0 -10 L 4 2 L 0 0 L -4 2 Z" fill="#ef4444" />
            <path d="M 0 0 L 4 2 L 0 10 L -4 2 Z" fill="#94a3b8" />
            <text x="0" y="-12" fill="#ef4444" fontSize="8" fontWeight="800" textAnchor="middle">
              N
            </text>
          </g>
        </svg>
      </div>

      {/* Mini-map controls */}
      <div className="plan-tools">
        <button
          type="button"
          className="icon-btn"
          aria-label="Zoom in"
          onClick={() => setZoom((z) => Math.min(2.5, z + 0.25))}
        >
          +
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Zoom out"
          onClick={() => setZoom((z) => Math.max(0.8, z - 0.25))}
        >
          −
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Fit to screen"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
        >
          ⤢
        </button>
      </div>
    </div>
  );
}
