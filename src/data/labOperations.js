function makeWorkstations(labCode, subnet, count) {
  return Array.from({ length: count }, (_, index) => ({
    id: `${labCode}-PC-${String(index + 1).padStart(2, "0")}`,
    hostname: `I2IT-${labCode}-PC${String(index + 1).padStart(2, "0")}`,
    ip: `10.12.${subnet}.${101 + index}`,
    seat: index + 1,
    status: index === 7 ? "Needs check" : index % 5 === 0 ? "In use" : "Available",
  }));
}

export const labs = [
  { id: "CSE-L1", name: "CSE Lab 1", department: "Computer Engineering", building: "Academic Building", floor: "1st Floor", subnet: "10.12.1.0/24", workstations: makeWorkstations("CSE-L1", 1, 30) },
  { id: "CSE-L2", name: "CSE Lab 2", department: "Computer Engineering", building: "Academic Building", floor: "1st Floor", subnet: "10.12.2.0/24", workstations: makeWorkstations("CSE-L2", 2, 28) },
  { id: "IT-L1", name: "IT Lab 1", department: "Information Technology", building: "Academic Building", floor: "1st Floor", subnet: "10.12.3.0/24", workstations: makeWorkstations("IT-L1", 3, 24) },
  { id: "ETC-L1", name: "E&TC Lab 1", department: "Electronics & Telecommunication", building: "Academic Building", floor: "2nd Floor", subnet: "10.12.4.0/24", workstations: makeWorkstations("ETC-L1", 4, 28) },
  { id: "ETC-L2", name: "E&TC Lab 2", department: "Electronics & Telecommunication", building: "Academic Building", floor: "2nd Floor", subnet: "10.12.5.0/24", workstations: makeWorkstations("ETC-L2", 5, 24) },
  { id: "PPCRC-RL", name: "Robotics Lab", department: "Research Centre", building: "PPCRC", floor: "Ground Floor", subnet: "10.12.6.0/24", workstations: makeWorkstations("PPCRC-RL", 6, 20) },
  { id: "PPCRC-IL", name: "Innovation Lab", department: "Research Centre", building: "PPCRC", floor: "Ground Floor", subnet: "10.12.7.0/24", workstations: makeWorkstations("PPCRC-IL", 7, 18) },
];

/**
 * Verified mapping between operational lab IDs and spatial views.
 * Labs without a 3D room in campusTwinData.js keep twinRoomId: null so UI
 * never misroutes to an unrelated lab.
 */
export const labLocationMap = {
  "CSE-L1": { twinRoomId: "1-cse-lab-1", floorLevel: 1, mapPlaceId: "academic" },
  "CSE-L2": { twinRoomId: "1-cse-lab-2", floorLevel: 1, mapPlaceId: "academic" },
  "IT-L1": { twinRoomId: "1-it-lab-1", floorLevel: 1, mapPlaceId: "academic" },
  "ETC-L1": { twinRoomId: "2-etc-lab-1", floorLevel: 2, mapPlaceId: "academic" },
  "ETC-L2": { twinRoomId: "2-etc-lab-2", floorLevel: 2, mapPlaceId: "academic" },
  "PPCRC-RL": { twinRoomId: null, floorLevel: null, mapPlaceId: "ppcrc" },
  "PPCRC-IL": { twinRoomId: null, floorLevel: null, mapPlaceId: "ppcrc" },
};

export const sampleAllocationSeeds = [
  { id: "LA-2601", labId: "CSE-L1", dayOffset: 0, start: "08:00", end: "10:00", year: "First Year", division: "A", batch: "Batch 1", subject: "Programming Fundamentals", faculty: "Prof. S. Kulkarni", status: "Published" },
  { id: "LA-2602", labId: "CSE-L1", dayOffset: 0, start: "10:15", end: "12:15", year: "Second Year", division: "A", batch: "Batch 2", subject: "Data Structures", faculty: "Prof. P. Desai", status: "Published" },
  { id: "LA-2603", labId: "CSE-L2", dayOffset: 0, start: "09:00", end: "11:00", year: "Third Year", division: "B", batch: "Batch 1", subject: "Operating Systems", faculty: "Prof. A. Patil", status: "Published" },
  { id: "LA-2604", labId: "IT-L1", dayOffset: 0, start: "11:00", end: "13:00", year: "Fourth Year", division: "A", batch: "All batches", subject: "Cloud Computing Project", faculty: "Prof. M. Shah", status: "Published" },
  { id: "LA-2605", labId: "ETC-L1", dayOffset: 0, start: "08:30", end: "10:30", year: "Second Year", division: "B", batch: "Batch 1", subject: "Digital Electronics", faculty: "Prof. R. Joshi", status: "Published" },
  { id: "LA-2606", labId: "ETC-L2", dayOffset: 0, start: "13:00", end: "15:00", year: "Third Year", division: "A", batch: "Batch 2", subject: "Embedded Systems", faculty: "Prof. N. More", status: "Published" },
  { id: "LA-2607", labId: "PPCRC-RL", dayOffset: 0, start: "14:00", end: "16:00", year: "Fourth Year", division: "A", batch: "Batch 1", subject: "Robotics Project", faculty: "Prof. V. Nair", status: "Published" },
  { id: "LA-2610", labId: "CSE-L1", dayOffset: 3, start: "09:00", end: "11:00", year: "First Year", division: "B", batch: "All batches", subject: "C Programming", faculty: "Prof. S. Kulkarni", status: "Published" },
];

export const academicYears = ["First Year", "Second Year", "Third Year", "Fourth Year"];
