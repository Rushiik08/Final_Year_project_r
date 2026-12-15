import { campusData } from "./campusData.js";

const occupancySeed = [0.58, 0.76, 0.34, 0.88, 0.19, 0.67, 0.42, 0.93, 0.51];
const capacities = [36, 48, 24, 60, 18, 42, 30, 54, 24];

export function createCampusRooms() {
  let roomIndex = 0;
  return campusData.buildings.flatMap((building) =>
    building.floors.flatMap((floor) =>
      floor.rooms.map((room) => {
        const index = roomIndex++;
        const capacity = capacities[index % capacities.length];
        const ratio = occupancySeed[index % occupancySeed.length];
        const occupancy = index % 7 === 0 ? 0 : Math.round(capacity * ratio);
        return {
          ...room,
          buildingId: building.id,
          buildingName: building.name,
          floorId: floor.id,
          floorLabel: floor.label,
          fullId: `${building.id}-${floor.id}-${room.id}`,
          capacity,
          occupancy,
          temperature: 22.1 + ((index * 7) % 41) / 10,
          humidity: 42 + ((index * 13) % 23),
          co2: 480 + ((index * 137) % 760),
          energy: 1.2 + ((index * 19) % 34) / 10,
          acOn: index % 4 !== 0,
          status:
            index === 11
              ? "Maintenance"
              : occupancy === 0
                ? "Available"
                : "In use",
          nextBooking: index % 5 === 0 ? "14:00–15:00" : null,
        };
      }),
    ),
  );
}

export const initialTickets = [
  {
    id: "MT-248",
    title: "Abnormal HVAC draw",
    location: "CSE Lab 2 · Academic Building",
    severity: "High",
    status: "In progress",
    age: "18 min ago",
  },
  {
    id: "MT-247",
    title: "CO₂ above comfort threshold",
    location: "Reading Hall · Library",
    severity: "Medium",
    status: "Open",
    age: "42 min ago",
  },
  {
    id: "MT-246",
    title: "Lighting circuit not responding",
    location: "Classroom A201 · Academic Building",
    severity: "Low",
    status: "Open",
    age: "2 hr ago",
  },
  {
    id: "MT-245",
    title: "Water pressure variance",
    location: "PPCRC · Ground Floor",
    severity: "Medium",
    status: "Scheduled",
    age: "Yesterday",
  },
];

export const initialBookings = [
  {
    id: "BK-1042",
    room: "Seminar Hall 1",
    location: "Academic Building · Ground Floor",
    date: "Today",
    time: "14:00–15:30",
    requestedBy: "Computer Engineering",
  },
  {
    id: "BK-1041",
    room: "Discussion Room 1",
    location: "Library · 1st Floor",
    date: "Today",
    time: "15:00–16:00",
    requestedBy: "Student Council",
  },
  {
    id: "BK-1040",
    room: "Conference Room",
    location: "Academic Building · 3rd Floor",
    date: "Today",
    time: "16:00–17:00",
    requestedBy: "Research Cell",
  },
];

export const buildingEnergy = [
  { building: "Academic Building", today: 486, yesterday: 512, share: 52 },
  { building: "PPCRC", today: 218, yesterday: 204, share: 23 },
  { building: "Library", today: 236, yesterday: 251, share: 25 },
];

export function makeTrend(range) {
  const points = range === "24h" ? 24 : range === "7d" ? 7 : 30;
  return Array.from({ length: points }, (_, index) => {
    const wave = Math.sin((index / points) * Math.PI * 2 - 1.1);
    return {
      label:
        range === "24h"
          ? `${String(index).padStart(2, "0")}:00`
          : range === "7d"
            ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][index]
            : `${index + 1}`,
      energy: Math.round(
        22 +
          wave * 8 +
          (range === "24h" ? (index > 7 && index < 19 ? 17 : 0) : 13) +
          (index % 4) * 1.8,
      ),
      occupancy: Math.max(12, Math.round(48 + wave * 26 + (index % 3) * 3)),
    };
  });
}

export const operationalAlerts = [
  {
    title: "AC running in an unoccupied room",
    location: "IT Lab 1 · Academic Building",
    severity: "Medium",
    time: "4 min ago",
  },
  {
    title: "CO₂ level needs attention",
    location: "Reading Hall · Library",
    severity: "High",
    time: "12 min ago",
  },
  {
    title: "Power draw is 18% above baseline",
    location: "PPCRC · Ground Floor",
    severity: "Low",
    time: "26 min ago",
  },
];
