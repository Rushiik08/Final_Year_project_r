/**
 * Comprehensive Campus Twin building data for I²IT Pune Academic Block
 * Structured according to Campus Twin 2D+3D specification.
 */

export const roomTypes = {
  reception: { label: "Reception", color: "#2563eb", icon: "🛎️" },
  security: { label: "Security", color: "#475569", icon: "🛡️" },
  lounge: { label: "Visitor Lounge", color: "#7c3aed", icon: "🛋️" },
  cafeteria: { label: "Cafeteria", color: "#f59e0b", icon: "🍽️" },
  pantry: { label: "Pantry", color: "#d97706", icon: "☕" },
  workspace: { label: "Laboratory", color: "#059669", icon: "💻" },
  meeting: { label: "Meeting Room", color: "#6366f1", icon: "👥" },
  training: { label: "Classroom / Hall", color: "#0284c7", icon: "🎓" },
  restroom: { label: "Restrooms", color: "#0891b2", icon: "🚻" },
  lift: { label: "Lifts", color: "#4b5563", icon: "🛗" },
  stairs: { label: "Stairs / Fire Exit", color: "#dc2626", icon: "🚪" },
  firstaid: { label: "First Aid / Medical", color: "#e11d48", icon: "⛑️" },
  office: { label: "Office / Admin", color: "#4f46e5", icon: "🏢" },
  wellness: { label: "Wellness", color: "#0d9488", icon: "🧘" },
  other: { label: "Facility", color: "#6b7280", icon: "📍" },
};

const commonFloorCore = (levelShort) => [
  {
    id: `${levelShort}-lift`,
    name: "Lift Lobby",
    type: "lift",
    x: 0,
    z: 0,
    w: 6,
    d: 4,
    area: 24,
    info: "Central elevators serving Ground to 3rd Floor.",
    tags: ["lift", "elevator", "transit"],
  },
  {
    id: `${levelShort}-stairs-a`,
    name: "Staircase A (Fire Exit)",
    type: "stairs",
    x: -27,
    z: -12,
    w: 5,
    d: 5,
    area: 25,
    info: "Emergency exit route. Direct safe descent to Ground Floor assembly point.",
    tags: ["stairs", "fire exit", "emergency"],
  },
  {
    id: `${levelShort}-stairs-b`,
    name: "Staircase B (Fire Exit)",
    type: "stairs",
    x: 27,
    z: 12,
    w: 5,
    d: 5,
    area: 25,
    info: "Emergency exit route. Direct safe descent to east courtyard.",
    tags: ["stairs", "fire exit", "emergency"],
  },
  {
    id: `${levelShort}-restrooms`,
    name: "Restrooms",
    type: "restroom",
    x: 25,
    z: 4,
    w: 8,
    d: 6,
    area: 48,
    info: "Male, Female and accessible washrooms.",
    tags: ["washroom", "restroom", "toilet"],
  },
];

export const campusTwinBuilding = {
  id: "i2it-academic-block",
  name: "I²IT Pune – Academic Block",
  campus: "Hope Foundation's International Institute of Information Technology",
  subtitle: "Human + Agent Campus Digital Twin (2D + 3D)",
  location: "P-14, Rajiv Gandhi Infotech Park, MIDC Phase 1, Hinjawadi, Pune 411057",
  footprint: { width: 62, depth: 32 },
  floorSpacing: 7.5,
  defaultOriginId: "g-reception",
  floors: [
    {
      level: 0,
      short: "G",
      name: "Ground Floor",
      blurb: "Campus entrance, administrative offices, workshops & public facilities.",
      rooms: [
        {
          id: "g-reception",
          name: "Reception & Information Desk",
          type: "reception",
          x: 0,
          z: 10,
          w: 14,
          d: 8,
          area: 112,
          hours: "08:00 – 19:30",
          capacity: "Front desk · 4 staff",
          info: "Visitor registration, identity badges, campus map guidance and courier desk.",
          tags: ["visitor", "badge", "front desk", "reception", "entry"],
        },
        {
          id: "g-admission",
          name: "Admission & Student Affairs",
          type: "office",
          x: -12,
          z: 10,
          w: 8,
          d: 8,
          area: 64,
          hours: "09:00 – 17:30",
          capacity: "10 people",
          info: "Admissions counseling, document verification, enrollment and student support.",
          tags: ["admission", "student", "counseling", "office"],
        },
        {
          id: "g-lounge",
          name: "Visitor Lounge",
          type: "lounge",
          x: 13,
          z: 10,
          w: 10,
          d: 8,
          area: 80,
          capacity: "20 guests",
          info: "Comfortable air-conditioned reception lounge for visiting parents, guests and corporate visitors.",
          tags: ["lounge", "waiting", "visitor", "sofa"],
        },
        {
          id: "g-cafeteria",
          name: "Central Cafeteria",
          type: "cafeteria",
          x: -15,
          z: -7,
          w: 18,
          d: 12,
          area: 216,
          hours: "08:00 – 20:30",
          capacity: "120 seats",
          info: "Student and staff dining, fresh meals, hot beverages, and snack counters.",
          tags: ["canteen", "cafeteria", "food", "tea", "lunch"],
        },
        {
          id: "g-seminar-1",
          name: "Seminar Hall 1",
          type: "training",
          x: 14,
          z: -7,
          w: 16,
          d: 12,
          area: 192,
          capacity: "120 seats",
          info: "Equipped with dual HD projectors, surround audio, lectern mic and stage lighting.",
          tags: ["seminar", "hall", "auditorium", "presentation", "guest lecture"],
        },
        {
          id: "g-workshop",
          name: "Mechanical Workshop",
          type: "workspace",
          x: -24,
          z: 6,
          w: 7,
          d: 7,
          area: 49,
          capacity: "35 students",
          info: "Carpentry, fitting, welding, and machine tools for first-year engineering practice.",
          tags: ["workshop", "mechanical", "lab"],
        },
        {
          id: "g-firstaid",
          name: "First Aid & Medical Station",
          type: "firstaid",
          x: 24,
          z: -6,
          w: 7,
          d: 6,
          area: 42,
          capacity: "Medical room · 2 beds",
          info: "Emergency medication, stretcher, oxygen cylinder, and visiting campus physician.",
          tags: ["medical", "firstaid", "doctor", "health", "emergency"],
        },
        ...commonFloorCore("g"),
      ],
    },
    {
      level: 1,
      short: "1",
      name: "Floor 1",
      blurb: "Computer Engineering, IT department labs, smart classrooms & faculty cabins.",
      rooms: [
        {
          id: "1-cse-lab-1",
          name: "CSE Lab 1",
          type: "workspace",
          x: -16,
          z: 8,
          w: 20,
          d: 10,
          area: 200,
          capacity: "30 workstations",
          info: "High-performance Core i7 workstations, dual displays, Gigabit LAN and high-speed internet.",
          tags: ["cse", "lab", "computer", "coding", "programming"],
        },
        {
          id: "1-cse-lab-2",
          name: "CSE Lab 2",
          type: "workspace",
          x: 12,
          z: 8,
          w: 16,
          d: 10,
          area: 160,
          capacity: "28 workstations",
          info: "Linux systems, compiler design, networks and operating system experiments.",
          tags: ["cse", "lab", "linux", "os"],
        },
        {
          id: "1-it-lab-1",
          name: "IT Lab 1",
          type: "workspace",
          x: 12,
          z: -8,
          w: 16,
          d: 10,
          area: 160,
          capacity: "24 workstations",
          info: "Database systems, web technology, cloud computing and machine learning labs.",
          tags: ["it", "lab", "database", "cloud"],
        },
        {
          id: "1-faculty-cse",
          name: "Faculty Cabin – Computer Engg",
          type: "office",
          x: -18,
          z: -5,
          w: 8,
          d: 6,
          area: 48,
          capacity: "8 faculty desks",
          info: "Staff workstations, student counseling and academic mentorship desk.",
          tags: ["faculty", "cabin", "professors", "cse"],
        },
        {
          id: "1-class-a101",
          name: "Classroom A101",
          type: "training",
          x: -9,
          z: -5,
          w: 8,
          d: 6,
          area: 48,
          capacity: "70 students",
          info: "Smart classroom with interactive digital board and acoustic panels.",
          tags: ["classroom", "lecture", "a101"],
        },
        {
          id: "1-class-a102",
          name: "Classroom A102",
          type: "training",
          x: 25,
          z: -6,
          w: 8,
          d: 6,
          area: 48,
          capacity: "70 students",
          info: "Lecture theater with stepped seating and ceiling microphones.",
          tags: ["classroom", "lecture", "a102"],
        },
        {
          id: "1-pantry",
          name: "Floor 1 Pantry",
          type: "pantry",
          x: -13,
          z: -12,
          w: 14,
          d: 5,
          area: 70,
          info: "RO water dispenser, electric kettle, microwave and cafeteria express snacks.",
          tags: ["pantry", "coffee", "tea", "water"],
        },
        ...commonFloorCore("1"),
      ],
    },
    {
      level: 2,
      short: "2",
      name: "Floor 2",
      blurb: "Electronics & Telecommunication Labs, TPO Training & Placement, meeting suites.",
      rooms: [
        {
          id: "2-etc-lab-1",
          name: "E&TC Lab 1",
          type: "workspace",
          x: -16,
          z: 8,
          w: 20,
          d: 10,
          area: 200,
          capacity: "28 workstations",
          info: "Digital electronics, microcontrollers, ARM cortex kits and test oscilloscopes.",
          tags: ["etc", "electronics", "lab", "microcontroller"],
        },
        {
          id: "2-etc-lab-2",
          name: "E&TC Lab 2",
          type: "workspace",
          x: 12,
          z: 8,
          w: 16,
          d: 10,
          area: 160,
          capacity: "24 workstations",
          info: "Communication engineering, RF systems, antenna design and DSP hardware kits.",
          tags: ["etc", "rf", "communication", "lab"],
        },
        {
          id: "2-tpo-office",
          name: "TPO Office (Placement Cell)",
          type: "office",
          x: -18,
          z: -5,
          w: 8,
          d: 6,
          area: 48,
          capacity: "Corporate placement desk",
          info: "Campus placement coordinator, corporate liaison, aptitude training cell.",
          tags: ["tpo", "placement", "jobs", "internships", "recruitment"],
        },
        {
          id: "2-meet-201",
          name: "Meeting Room 2.01",
          type: "meeting",
          x: 12,
          z: -8,
          w: 16,
          d: 10,
          area: 160,
          capacity: "8 people",
          info: "Screen + Teams Room kit. 48 m² est. High-definition video conference suite.",
          tags: ["meeting", "teams", "conference", "2.01"],
        },
        {
          id: "2-meet-202",
          name: "Meeting Room 2.02",
          type: "meeting",
          x: -9,
          z: -5,
          w: 8,
          d: 6,
          area: 48,
          capacity: "6 people",
          info: "Huddle space with wireless presentation display.",
          tags: ["meeting", "huddle", "2.02"],
        },
        {
          id: "2-class-a201",
          name: "Classroom A201",
          type: "training",
          x: 25,
          z: -6,
          w: 8,
          d: 6,
          area: 48,
          capacity: "65 students",
          info: "Airy classroom overlooking the main quadrangle.",
          tags: ["classroom", "a201"],
        },
        {
          id: "2-pantry",
          name: "Floor 2 Pantry",
          type: "pantry",
          x: -13,
          z: -12,
          w: 14,
          d: 5,
          area: 70,
          info: "Tea, coffee and filtered drinking water.",
          tags: ["pantry", "tea", "coffee"],
        },
        ...commonFloorCore("2"),
      ],
    },
    {
      level: 3,
      short: "3",
      name: "Floor 3",
      blurb: "Capstone Project Lab, R&D Research Cell, Executive Board Room & Seminar Hall.",
      rooms: [
        {
          id: "3-project-lab",
          name: "Project Lab (B.E. Final Year)",
          type: "workspace",
          x: -16,
          z: 8,
          w: 20,
          d: 10,
          area: 200,
          capacity: "35 students",
          info: "Hardware testbenches, 3D printing station, IoT development kits and high compute.",
          tags: ["project", "capstone", "final year", "iot"],
        },
        {
          id: "3-research-cell",
          name: "Research Cell & Incubation",
          type: "workspace",
          x: 12,
          z: 8,
          w: 16,
          d: 10,
          area: 160,
          capacity: "20 researchers",
          info: "Faculty research, sponsored industry projects, patents and student startups.",
          tags: ["research", "incubation", "phd", "patents"],
        },
        {
          id: "3-boardroom",
          name: "Executive Board Room",
          type: "meeting",
          x: -18,
          z: -5,
          w: 8,
          d: 6,
          area: 48,
          capacity: "22 people",
          info: "Executive leather seating, motorized conference display, 360° AI tracking webcam.",
          tags: ["boardroom", "executive", "meeting"],
        },
        {
          id: "3-conference",
          name: "Conference Room 3.01",
          type: "meeting",
          x: -9,
          z: -5,
          w: 8,
          d: 6,
          area: 48,
          capacity: "14 people",
          info: "Screen + Teams Room kit. Polycom audio system and digital whiteboard.",
          tags: ["conference", "meeting", "3.01"],
        },
        {
          id: "3-class-a301",
          name: "Classroom A301",
          type: "training",
          x: 12,
          z: -8,
          w: 16,
          d: 10,
          area: 160,
          capacity: "75 students",
          info: "Advanced multimedia engineering lecture hall.",
          tags: ["classroom", "a301"],
        },
        {
          id: "3-wellness",
          name: "Wellness & Quiet Room",
          type: "wellness",
          x: 25,
          z: -6,
          w: 8,
          d: 6,
          area: 48,
          info: "Quiet space for mental reset, gentle lighting, comfortable meditation seating.",
          tags: ["wellness", "quiet", "rest"],
        },
        {
          id: "3-pantry",
          name: "Floor 3 Pantry",
          type: "pantry",
          x: -13,
          z: -12,
          w: 14,
          d: 5,
          area: 70,
          info: "Coffee machine, beverage cooler and snacks.",
          tags: ["pantry"],
        },
        ...commonFloorCore("3"),
      ],
    },
  ],
  workflows: [
    {
      id: "visitor-tour",
      name: "Visitor Welcome Tour",
      description: "Check in at Reception, relax in the Visitor Lounge, inspect Seminar Hall 1, then cafeteria refreshments.",
      badge: "Visitor Favorite",
      stops: ["g-reception", "g-lounge", "g-seminar-1", "g-cafeteria"],
    },
    {
      id: "student-lab-day",
      name: "Student Lab Session & Lecture",
      description: "Arrival at Reception, take lift to CSE Lab 1 (Floor 1), lecture in Classroom A101, then relax at the Cafeteria.",
      badge: "Student Daily",
      stops: ["g-reception", "1-cse-lab-1", "1-class-a101", "g-cafeteria"],
    },
    {
      id: "placement-drive",
      name: "Campus Placement & Corporate Drive",
      description: "Visitor badge at Reception, report to TPO Placement Cell (Floor 2), interview in Meeting Room 2.01.",
      badge: "Placement Drive",
      stops: ["g-reception", "2-tpo-office", "2-meet-201"],
    },
    {
      id: "emergency-evac",
      name: "Emergency Evacuation Route",
      description: "Immediate indicative egress route leading to nearest external fire escape stairs and assembly zone.",
      badge: "Safety / Emergency",
      stops: ["2-meet-201", "2-stairs-a", "g-stairs-a"],
    },
  ],
};

export function getAllRooms() {
  const list = [];
  campusTwinBuilding.floors.forEach((f) => {
    f.rooms.forEach((r) => {
      list.push({
        ...r,
        level: f.level,
        floorShort: f.short,
        floorName: f.name,
      });
    });
  });
  return list;
}

export function findRoomById(id) {
  if (!id) return null;
  for (const f of campusTwinBuilding.floors) {
    const found = f.rooms.find((r) => r.id === id);
    if (found) {
      return {
        ...found,
        level: f.level,
        floorShort: f.short,
        floorName: f.name,
      };
    }
  }
  return null;
}

export function calculateIndicativeRoute(fromId, toId) {
  const from = findRoomById(fromId) || findRoomById(campusTwinBuilding.defaultOriginId);
  const to = findRoomById(toId);
  if (!from || !to) return null;

  const steps = [];
  const waypoints = [];

  // Start waypoint
  waypoints.push({ x: from.x, y: from.level, z: from.z, label: `Start at ${from.name}` });
  steps.push({
    title: `Start at ${from.name}`,
    detail: `Level ${from.floorShort} (${from.floorName}). Step out into the corridor.`,
    icon: "pin",
  });

  // If different floors, navigate via lift or stairs
  if (from.level !== to.level) {
    // Walk to corridor
    waypoints.push({ x: 0, y: from.level, z: from.z > 0 ? 3 : -3 });
    // Move to central lift lobby
    waypoints.push({ x: 0, y: from.level, z: 0 });
    steps.push({
      title: `Proceed to Lift Lobby (${from.floorShort})`,
      detail: "Head towards the central elevator core or Staircase A.",
      icon: "lift",
    });

    // Elevate to target level
    waypoints.push({ x: 0, y: to.level, z: 0 });
    steps.push({
      title: `Take Lift to ${to.floorName}`,
      detail: `Ascend from Level ${from.floorShort} to Level ${to.floorShort}. Exit facing the main hallway.`,
      icon: "arrow-up",
    });

    // Corridor on target floor
    waypoints.push({ x: 0, y: to.level, z: to.z > 0 ? 3 : -3 });
    waypoints.push({ x: to.x, y: to.level, z: to.z > 0 ? 3 : -3 });
  } else {
    // Same floor corridor traversal
    waypoints.push({ x: from.x, y: from.level, z: 0 });
    waypoints.push({ x: to.x, y: to.level, z: 0 });
    steps.push({
      title: "Follow Corridor East/West",
      detail: `Walk along the central corridor on ${from.floorName}.`,
      icon: "walk",
    });
  }

  // Final destination waypoint
  waypoints.push({ x: to.x, y: to.level, z: to.z, label: `Arrive at ${to.name}` });
  steps.push({
    title: `Arrive at ${to.name}`,
    detail: `Located on Level ${to.floorShort} (${to.floorName}). Entrance marked with sign.`,
    icon: "check",
  });

  // Calculate approximate distance
  let distanceMeters = 0;
  for (let i = 1; i < waypoints.length; i++) {
    const dx = waypoints[i].x - waypoints[i - 1].x;
    const dy = (waypoints[i].y - waypoints[i - 1].y) * 4;
    const dz = waypoints[i].z - waypoints[i - 1].z;
    distanceMeters += Math.sqrt(dx * dx + dy * dy + dz * dz) * 1.4;
  }
  const estMins = Math.max(1, Math.round(distanceMeters / 45));

  return {
    from,
    to,
    distanceMeters: Math.round(distanceMeters),
    estTime: `${estMins} min`,
    steps,
    waypoints,
  };
}
