# I²IT Pune Lab Operations Portal

A role-based campus workspace centered on computer-lab allocations, PC inventory, and visitor wayfinding. The campus map is the primary spatial view; 3D is not the operational workflow.

## Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. If the default port is occupied, Vite selects another one.

```bash
npm run build
npm run preview
```

## Role access

- **Administrator:** lab and workstation register, sample private IP assignments, publish/edit/cancel timetable allocations, and review all allocations.
- **Faculty:** publish and update lab allocations by date, time, year, division, batch, subject, and faculty member.
- **Student:** read-only published timetable and campus information.
- **Visitor:** public college information and map navigation only. Timetables, student/class records, and workstation addresses are not shown.

The entry screen is a local role preview, not institutional authentication. It has no passwords, server sessions, JWT, or authorization enforcement. Do not expose this build as a secure production service.

## Screenshots

![Separate role access portal](public/role-access.png)

![Administrator lab and PC monitor](public/lab-monitor.png)

## Workflows and sample data

- Seeded labs cover Computer Engineering, Information Technology, Electronics & Telecommunication, and PPCRC research spaces.
- The lab monitor lists sample workstation hostnames, private IP addresses, seats, and manually editable inventory statuses.
- Timetable sessions are shared across staff and student views. A per-lab overlap check blocks conflicting time ranges.
- Changes are stored in browser `localStorage`; they are not shared between browsers or users and are not backed up.
- The campus-map image can be uploaded from the map screen and is stored locally in the browser. Pins were manually estimated from the supplied screenshot, not surveyed or georeferenced.

PC hostnames, IP ranges, room assignments, faculty, timetable entries, and statuses are illustrative seed records. Verify them with I²IT before using them operationally. PC status is manual inventory; there is no ping/agent feed. This app does not claim live occupancy, energy, water, HVAC, or air-quality readings.

## Architecture

### Current build

```mermaid
flowchart LR
	A[Admin / Faculty / Student / Visitor] --> B[React role portal]
	B --> C[Lab timetable and PC register]
	B --> D[Campus map and public information]
	C --> E[Seed modules]
	C --> F[Browser localStorage]
	D --> F
```

The current repository is a frontend demonstration. It has no API server, database, shared accounts, institutional SSO, WebSocket, network discovery, or real-time device connection.

### Production direction

```mermaid
flowchart LR
	U[Admin / Faculty / Student / Visitor] --> W[React web client]
	W -->|OIDC session + REST| API[Node.js API]
	W <-->|WebSocket updates| API
	API --> DB[(PostgreSQL)]
	API --> AUTH[Institutional identity provider]
	API --> AUDIT[Allocation and inventory audit log]
	API --> NET[Approved lab network inventory integration]
	MAP[Surveyed campus map and coordinates] --> W
```

For production, add server-side role authorization, institutional identity, persistent shared storage, audit history, verified network inventory, backups, API documentation, and deployment/monitoring. Add sensor integrations only if the institute chooses to procure and connect them.

## Data entry and verification

- Lab and workstation seed records: [`src/data/labOperations.js`](src/data/labOperations.js)
- Public map locations: [`src/data/campusMap.js`](src/data/campusMap.js)
- Existing building/floor directory: [`src/data/campusData.js`](src/data/campusData.js)
- Campus research notes: [`research/campus-research.md`](research/campus-research.md)
- Short presentation outline: [`PRESENTATION.md`](PRESENTATION.md)

Before a campus pilot, replace sample workstation names/IPs, verify physical lab names and floor assignments, import the approved timetable, and survey/georeference the supplied campus map.
