# I²IT Pune Lab Operations Portal

## Slide 1 — The coordination problem

**Lab time and computer resources are difficult to coordinate from disconnected records.**

- Faculty need to know which lab is allocated to which year, division, batch, subject, and time.
- Students need one reliable view of published lab sessions.
- The server-room/lab manager needs a per-lab workstation register with hostnames and assigned IPs.
- Visitors need campus information and wayfinding without access to internal schedules or network records.

## Slide 2 — The proposed solution

**One role-aware workspace for academic lab operations and public campus navigation.**

- Administrator: manage lab inventory, review PCs, and publish/edit/cancel lab allocations.
- Faculty: create and update lab sessions; same-lab time conflicts are blocked.
- Student: read-only published timetable.
- Visitor: separate public entry for college information and campus map navigation.

## Slide 3 — How it works

```mermaid
flowchart LR
  R[Role portal] --> A[React application]
  A --> L[Lab and PC register]
  A --> T[Shared allocation timetable]
  A --> M[Campus map / visitor guide]
  L --> S[Local seeded records]
  T --> S
```

**Current implementation:** React + Vite, local seed modules, and browser `localStorage` for this browser only. The entry screen is a role preview; it is not secure login and has no shared server, database, or institutional identity integration.

**Production direction:** institutional identity provider, server-authorized Node.js REST/WebSocket API, PostgreSQL, audit records, shared deployment, and a verified campus map. Network inventory may be integrated with IT approval. No sensor system is assumed.

## Slide 4 — Demonstration

1. Enter as administrator and open **Lab & PC monitor** to inspect a lab, workstation names, sample private IP assignments, and manually maintained status.
2. Open **Timetable allocations**, create a class session, and show that an overlapping slot in the same lab is rejected.
3. Sign out and enter as faculty or student to show the published timetable; students have no edit controls.
4. Sign out and use **Visitor portal** to find PPCRC or the academic building on the campus map.

## Slide 5 — Pilot impact measures

**Measure these during a verified campus pilot; no impact results have been collected yet.**

- Lab booking conflicts per week.
- Time required to find an available timetable slot.
- Percentage of labs with verified PC hostname/IP inventory.
- Number of allocation corrections reported after publication.
- Student/faculty satisfaction with timetable access.
- Visitor wayfinding completion rate and time.

**Before pilot:** verify lab/floor names, import the official timetable, validate workstation records and IP subnets with IT, and survey/georeference the campus map. Replace local preview roles with institutional authentication and server-side access control.
