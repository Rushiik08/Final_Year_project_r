import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Link2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { getLabStats } from "../utils/inventory.js";
import { analyzeDeviceImpact } from "../utils/serverRoom.js";

function getTier(node) {
  if (node.nodeKind === "lab") return 3;
  if (node.nodeKind === "server") return 2;
  if (
    node.type === "Firewall" ||
    node.type === "Router" ||
    node.type === "Core switch"
  ) {
    return 0;
  }
  if (node.type === "Distribution switch") return 1;
  return 2;
}

function statusStroke(status) {
  if (status === "Operational" || status === "Active" || status === "Configured") {
    return "#087e70";
  }
  if (status === "Needs check" || status === "Under maintenance" || status === "Maintenance") {
    return "#c98b2c";
  }
  if (status === "Offline" || status === "Disabled") return "#c94a3f";
  return "#6b7280";
}

export default function NetworkTopologyView({
  infraState,
  labs,
  allocations,
  onAddInfraLink,
  onEditInfraLink,
  onDeleteInfraLink,
  onAddLabLink,
  onEditLabLink,
  onDeleteLabLink,
  onOpenLabInventory,
}) {
  const { servers, networkDevices, infraConnections, labConnections, networks } =
    infraState;

  const [deptFilter, setDeptFilter] = useState("All departments");
  const [typeFilter, setTypeFilter] = useState("All");
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [selectedLink, setSelectedLink] = useState(null); // { kind: 'infra' | 'lab', data }
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef(null);

  const departments = useMemo(
    () => Array.from(new Set(labs.map((l) => l.department).filter(Boolean))),
    [labs],
  );

  const { nodes, edges, width, height } = useMemo(() => {
    const activeDevices = networkDevices
      .filter((d) => d.status !== "Decommissioned")
      .map((d) => ({ ...d, nodeKind: "device" }));
    const activeServers = servers
      .filter((s) => s.status !== "Decommissioned")
      .map((s) => ({ ...s, nodeKind: "server" }));

    const filteredLabs = labs
      .filter(
        (l) => deptFilter === "All departments" || l.department === deptFilter,
      )
      .map((l) => ({
        ...l,
        nodeKind: "lab",
        type: "Laboratory",
        stats: getLabStats(l),
      }));

    let combined = [...activeDevices, ...activeServers, ...filteredLabs];

    if (typeFilter === "Core & Routing") {
      combined = combined.filter(
        (n) =>
          n.nodeKind === "device" &&
          (n.type === "Firewall" ||
            n.type === "Router" ||
            n.type === "Core switch" ||
            n.type === "Distribution switch"),
      );
    } else if (typeFilter === "Access Switches & APs") {
      combined = combined.filter(
        (n) =>
          n.nodeKind === "device" &&
          n.type !== "Firewall" &&
          n.type !== "Router" &&
          n.type !== "Core switch" &&
          n.type !== "Distribution switch",
      );
    } else if (typeFilter === "Servers") {
      combined = combined.filter((n) => n.nodeKind === "server");
    } else if (typeFilter === "Laboratories") {
      combined = combined.filter((n) => n.nodeKind === "lab");
    }

    const tiers = [[], [], [], []];
    combined.forEach((n) => {
      tiers[getTier(n)].push(n);
    });

    const maxCols = Math.max(1, ...tiers.map((t) => t.length));
    const cardW = 178;
    const colGap = 28;
    const svgW = Math.max(960, maxCols * (cardW + colGap) + 96);
    const tierY = [64, 202, 344, 492];
    const positionedNodes = [];

    tiers.forEach((tierNodes, tierIndex) => {
      const totalWidth =
        tierNodes.length * cardW + Math.max(0, tierNodes.length - 1) * colGap;
      const startX = Math.max(24, (svgW - totalWidth) / 2);
      tierNodes.forEach((node, idx) => {
        positionedNodes.push({
          ...node,
          tierIndex,
          x: startX + idx * (cardW + colGap),
          y: tierY[tierIndex],
          w: cardW,
          h: 76,
          cx: startX + idx * (cardW + colGap) + cardW / 2,
          cy: tierY[tierIndex] + 38,
        });
      });
    });

    const nodeById = new Map(positionedNodes.map((n) => [n.id, n]));
    const builtEdges = [];

    infraConnections.forEach((ic) => {
      const src = nodeById.get(ic.sourceId);
      const tgt = nodeById.get(ic.targetId);
      if (src && tgt) {
        builtEdges.push({
          id: ic.id,
          kind: "infra",
          data: ic,
          src,
          tgt,
          label: `${ic.connectionType}${ic.sourcePort ? ` · ${ic.sourcePort}` : ""}`,
        });
      }
    });

    labConnections.forEach((lc) => {
      const src = nodeById.get(lc.switchId);
      const tgt = nodeById.get(lc.labId);
      if (src && tgt) {
        builtEdges.push({
          id: lc.id,
          kind: "lab",
          data: lc,
          src,
          tgt,
          label: `${lc.vlanRef || lc.networkId}${lc.switchPort ? ` · ${lc.switchPort}` : ""}`,
        });
      }
    });

    return {
      nodes: positionedNodes,
      edges: builtEdges,
      width: svgW,
      height: 610,
    };
  }, [
    networkDevices,
    servers,
    labs,
    infraConnections,
    labConnections,
    deptFilter,
    typeFilter,
  ]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) || null,
    [nodes, selectedNodeId],
  );

  const selectedImpact = useMemo(() => {
    if (!selectedNode || selectedNode.nodeKind === "lab") return null;
    if (
      selectedNode.status !== "Offline" &&
      selectedNode.status !== "Under maintenance"
    ) {
      return null;
    }
    return analyzeDeviceImpact(selectedNode.id, {
      ...infraState,
      labs,
      allocations,
    });
  }, [selectedNode, infraState, labs, allocations]);

  const onPointerDown = (e) => {
    if (e.target.closest("[data-topo-interactive='true']")) return;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const onPointerMove = (e) => {
    if (!dragRef.current) return;
    const dx = (e.clientX - dragRef.current.startX) / zoom;
    const dy = (e.clientY - dragRef.current.startY) / zoom;
    setPan({ x: dragRef.current.origX + dx, y: dragRef.current.origY + dy });
  };

  const onPointerUp = () => {
    dragRef.current = null;
  };

  return (
    <div className="topology-shell">
      <div className="topology-toolbar">
        <div className="topology-filters">
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            aria-label="Filter topology by department"
          >
            <option>All departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter topology by device type"
          >
            <option value="All">All infrastructure & labs</option>
            <option value="Core & Routing">Core, Firewall & Distribution</option>
            <option value="Access Switches & APs">Access Switches & APs</option>
            <option value="Servers">Servers</option>
            <option value="Laboratories">Laboratories</option>
          </select>
        </div>

        <div className="topology-actions">
          <button type="button" className="primary-button" onClick={onAddInfraLink}>
            <Plus size={14} />
            Add Device Link
          </button>
          <button type="button" className="outline-button" onClick={onAddLabLink}>
            <Link2 size={14} />
            Connect Lab
          </button>
          <div className="topology-zoom-group">
            <button
              type="button"
              className="icon-button"
              title="Zoom in"
              aria-label="Zoom in"
              onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.15).toFixed(2)))}
            >
              <ZoomIn size={15} />
            </button>
            <button
              type="button"
              className="icon-button"
              title="Zoom out"
              aria-label="Zoom out"
              onClick={() => setZoom((z) => Math.max(0.55, +(z - 0.15).toFixed(2)))}
            >
              <ZoomOut size={15} />
            </button>
            <button
              type="button"
              className="icon-button"
              title="Reset topology view"
              aria-label="Reset view"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
            >
              <RotateCcw size={15} />
            </button>
          </div>
        </div>
      </div>

      <div className="topology-banner-note">
        <span>
          Manually configured logical infrastructure ({nodes.length} nodes, {edges.length} links) — drag background to pan, click nodes or links to inspect/edit. Does not represent live telemetry.
        </span>
      </div>

      <div className="topology-grid">
        <div
          className="topology-canvas-wrap"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerUp}
        >
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="topology-svg"
            role="img"
            aria-label="Manually configured campus logical network topology"
          >
            <g transform={`scale(${zoom}) translate(${pan.x}, ${pan.y})`}>
              {/* Tier guides & labels */}
              {[
                { label: "CORE & SECURITY", y: 46 },
                { label: "DISTRIBUTION", y: 184 },
                { label: "ACCESS SWITCHES & SERVERS", y: 326 },
                { label: "LABORATORIES & PC SUMMARIES", y: 474 },
              ].map((tier) => (
                <g key={tier.label}>
                  <line
                    x1="16"
                    y1={tier.y + 6}
                    x2={width - 16}
                    y2={tier.y + 6}
                    stroke="#d9e2df"
                    strokeDasharray="4 4"
                    strokeWidth="1"
                  />
                  <text
                    x="16"
                    y={tier.y}
                    fill="#697973"
                    fontSize="10"
                    fontWeight="700"
                    letterSpacing="1"
                  >
                    {tier.label}
                  </text>
                </g>
              ))}

              {/* Edges */}
              {edges.map((edge) => {
                const isSelected =
                  selectedLink?.data?.id === edge.id &&
                  selectedLink?.kind === edge.kind;
                const stroke = isSelected
                  ? "#2563eb"
                  : statusStroke(edge.data.status);
                const dashed =
                  edge.data.status === "Maintenance" ||
                  edge.data.status === "Disabled" ||
                  edge.kind === "lab";
                const sameTier = edge.src.tierIndex === edge.tgt.tierIndex;
                const downward = edge.src.y < edge.tgt.y;
                const pathD = sameTier
                  ? `M ${edge.src.cx} ${edge.src.y + edge.src.h} Q ${(edge.src.cx + edge.tgt.cx) / 2} ${edge.src.y + edge.src.h + 44} ${edge.tgt.cx} ${edge.tgt.y + edge.tgt.h}`
                  : downward
                    ? `M ${edge.src.cx} ${edge.src.y + edge.src.h} C ${edge.src.cx} ${(edge.src.y + edge.src.h + edge.tgt.y) / 2}, ${edge.tgt.cx} ${(edge.src.y + edge.src.h + edge.tgt.y) / 2}, ${edge.tgt.cx} ${edge.tgt.y}`
                    : `M ${edge.src.cx} ${edge.src.y} C ${edge.src.cx} ${(edge.src.y + edge.tgt.y + edge.tgt.h) / 2}, ${edge.tgt.cx} ${(edge.src.y + edge.tgt.y + edge.tgt.h) / 2}, ${edge.tgt.cx} ${edge.tgt.y + edge.tgt.h}`;
                return (
                  <g
                    key={`${edge.kind}-${edge.id}`}
                    data-topo-interactive="true"
                    style={{ cursor: "pointer" }}
                    onClick={() => {
                      setSelectedLink({ kind: edge.kind, data: edge.data });
                      setSelectedNodeId(null);
                    }}
                  >
                    <title>{edge.label}</title>
                    <path
                      d={pathD}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={isSelected ? 3.2 : 2}
                      strokeDasharray={dashed ? "6 4" : undefined}
                      opacity={edge.data.status === "Disabled" ? 0.4 : 0.85}
                    />
                    <path
                      d={pathD}
                      fill="none"
                      stroke="transparent"
                      strokeWidth="12"
                    />
                  </g>
                );
              })}

              {/* Nodes */}
              {nodes.map((node) => {
                const isSelected = node.id === selectedNodeId;
                const stroke = isSelected ? "#2563eb" : statusStroke(node.status);
                const unconfiguredLab =
                  node.nodeKind === "lab" &&
                  !labConnections.some(
                    (lc) => lc.labId === node.id && lc.status !== "Disabled",
                  );
                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.x}, ${node.y})`}
                    data-topo-interactive="true"
                    style={{ cursor: "pointer" }}
                    onClick={() => {
                      setSelectedNodeId(node.id);
                      setSelectedLink(null);
                    }}
                  >
                    <rect
                      width={node.w}
                      height={node.h}
                      rx="6"
                      fill={isSelected ? "#eef5ff" : "#ffffff"}
                      stroke={stroke}
                      strokeWidth={isSelected ? 2.5 : 1.5}
                    />
                    <rect
                      x="0"
                      y="0"
                      width="6"
                      height={node.h}
                      rx="3"
                      fill={stroke}
                    />
                    <text
                      x="14"
                      y="19"
                      fill="#087e70"
                      fontSize="9"
                      fontWeight="700"
                    >
                      {node.nodeKind === "lab"
                        ? "LAB"
                        : node.nodeKind === "server"
                          ? "SERVER"
                          : node.type.toUpperCase()}
                    </text>
                    <text
                      x="14"
                      y="36"
                      fill="#13201c"
                      fontSize="11.5"
                      fontWeight="700"
                    >
                      {node.name.length > 21
                        ? `${node.name.slice(0, 19)}…`
                        : node.name}
                    </text>
                    <text x="14" y="52" fill="#53635e" fontSize="10">
                      {node.nodeKind === "lab"
                        ? `${node.stats.registered} PCs (${node.stats.available} free)`
                        : node.ip || "IP unassigned"}
                    </text>
                    <text
                      x="14"
                      y="66"
                      fill={unconfiguredLab ? "#b4493e" : "#778681"}
                      fontSize="9.5"
                    >
                      {node.nodeKind === "lab"
                        ? unconfiguredLab
                          ? "Uplink: Not configured"
                          : node.subnet || "No subnet"
                        : node.status}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
        </div>

        <aside className="panel topology-inspector">
          {selectedNode ? (
            <div className="topo-detail-card">
              <span className="eyebrow">
                {selectedNode.nodeKind === "lab"
                  ? "Laboratory node"
                  : selectedNode.nodeKind === "server"
                    ? "Server node"
                    : "Network device node"}
              </span>
              <h3>{selectedNode.name}</h3>
              <p className="topo-sub">
                {selectedNode.id} · {selectedNode.type} · Status:{" "}
                <strong>{selectedNode.status}</strong>
              </p>

              {selectedNode.nodeKind === "lab" ? (
                <>
                  <div className="topo-kv-list">
                    <div>
                      <span>Department</span>
                      <strong>{selectedNode.department}</strong>
                    </div>
                    <div>
                      <span>Registered PCs</span>
                      <strong>
                        {selectedNode.stats.registered} / {selectedNode.capacity} seats
                      </strong>
                    </div>
                    <div>
                      <span>Available / Attention</span>
                      <strong>
                        {selectedNode.stats.available} avail ·{" "}
                        {selectedNode.stats.needsCheck +
                          selectedNode.stats.underMaintenance}{" "}
                        review
                      </strong>
                    </div>
                    <div>
                      <span>Lab subnet</span>
                      <code>{selectedNode.subnet || "Not configured"}</code>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() => onOpenLabInventory(selectedNode.id)}
                  >
                    Open Lab Inventory <ArrowRight size={14} />
                  </button>
                </>
              ) : (
                <div className="topo-kv-list">
                  <div>
                    <span>IP address</span>
                    <code>{selectedNode.ip || "Unassigned"}</code>
                  </div>
                  <div>
                    <span>Network</span>
                    <strong>
                      {networks.find((n) => n.id === selectedNode.networkId)?.name ||
                        "Unassigned"}
                    </strong>
                  </div>
                  {selectedNode.rackId && (
                    <div>
                      <span>Rack / Unit</span>
                      <strong>
                        {selectedNode.rackId} · U{selectedNode.rackStartUnit}
                      </strong>
                    </div>
                  )}
                  {selectedNode.model && (
                    <div>
                      <span>Hardware</span>
                      <strong>
                        {selectedNode.manufacturer} {selectedNode.model}
                      </strong>
                    </div>
                  )}
                </div>
              )}

              {selectedImpact && (
                <div className="lab-deactivation-warning">
                  <div className="warning-head">
                    <AlertTriangle size={15} />
                    <strong>Potential Impact Warning</strong>
                  </div>
                  <span>
                    {selectedImpact.affectedLabs.length} lab(s) ·{" "}
                    {selectedImpact.affectedPcCount} PC(s) ·{" "}
                    {selectedImpact.upcomingSessions.length} upcoming session(s)
                  </span>
                </div>
              )}
            </div>
          ) : selectedLink ? (
            <div className="topo-detail-card">
              <span className="eyebrow">
                {selectedLink.kind === "lab"
                  ? "Laboratory uplink"
                  : "Infrastructure link"}
              </span>
              <h3>Connection {selectedLink.data.id}</h3>
              <div className="topo-kv-list">
                <div>
                  <span>Type</span>
                  <strong>{selectedLink.data.connectionType}</strong>
                </div>
                <div>
                  <span>Status</span>
                  <strong>{selectedLink.data.status}</strong>
                </div>
                {selectedLink.kind === "infra" ? (
                  <>
                    <div>
                      <span>Source</span>
                      <strong>
                        {selectedLink.data.sourceId}{" "}
                        {selectedLink.data.sourcePort
                          ? `(${selectedLink.data.sourcePort})`
                          : ""}
                      </strong>
                    </div>
                    <div>
                      <span>Target</span>
                      <strong>
                        {selectedLink.data.targetId}{" "}
                        {selectedLink.data.targetPort
                          ? `(${selectedLink.data.targetPort})`
                          : ""}
                      </strong>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <span>Laboratory</span>
                      <strong>{selectedLink.data.labId}</strong>
                    </div>
                    <div>
                      <span>Switch / Port</span>
                      <strong>
                        {selectedLink.data.switchId}{" "}
                        {selectedLink.data.switchPort
                          ? `(${selectedLink.data.switchPort})`
                          : ""}
                      </strong>
                    </div>
                  </>
                )}
              </div>
              <div className="topo-link-actions">
                <button
                  type="button"
                  className="outline-button"
                  onClick={() =>
                    selectedLink.kind === "infra"
                      ? onEditInfraLink(selectedLink.data)
                      : onEditLabLink(selectedLink.data)
                  }
                >
                  <Pencil size={13} />
                  Edit link
                </button>
                <button
                  type="button"
                  className="danger-button"
                  onClick={() => {
                    if (selectedLink.kind === "infra") {
                      onDeleteInfraLink(selectedLink.data);
                    } else {
                      onDeleteLabLink(selectedLink.data);
                    }
                    setSelectedLink(null);
                  }}
                >
                  <Trash2 size={13} />
                  Remove
                </button>
              </div>
            </div>
          ) : (
            <div className="empty-state">
              <Link2 size={20} />
              <strong>Inspect topology node or link</strong>
              <span>
                Click any server, switch, laboratory, or connection line to view details, edit uplinks, or jump to lab inventory.
              </span>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
