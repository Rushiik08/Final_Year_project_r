/**
 * Centralized Academic Master Data for Timetable & Lab Allocation Management.
 * Uses sample demonstration entities only — not verified institutional records.
 * Distinction: "Academic Session" (e.g., 2026-2027) vs "Academic Year Level" (First Year..Fourth Year).
 */

export const ACADEMIC_YEAR_LEVELS = [
  "First Year",
  "Second Year",
  "Third Year",
  "Fourth Year",
];

export const SESSION_TYPES = [
  "Practical",
  "Project work",
  "Workshop",
  "Training",
  "Laboratory examination",
  "Other",
];

export const ALLOCATION_STATUSES = [
  "Draft",
  "Published",
  "Completed",
  "Cancelled",
];

export const WEEKDAYS = [
  { day: 1, short: "Mon", label: "Monday" },
  { day: 2, short: "Tue", label: "Tuesday" },
  { day: 3, short: "Wed", label: "Wednesday" },
  { day: 4, short: "Thu", label: "Thursday" },
  { day: 5, short: "Fri", label: "Friday" },
  { day: 6, short: "Sat", label: "Saturday" },
  { day: 0, short: "Sun", label: "Sunday" },
];

export function createDefaultAcademicConfig() {
  return {
    sessions: [
      {
        id: "ACAD-2026-27",
        label: "2026–2027",
        startDate: "2026-01-01",
        endDate: "2027-06-30",
        status: "Active",
      },
      {
        id: "ACAD-2025-26",
        label: "2025–2026",
        startDate: "2025-07-01",
        endDate: "2026-05-31",
        status: "Inactive",
      },
    ],
    semesters: [
      {
        id: "SEM-II",
        name: "Semester II",
        academicSessionId: "ACAD-2026-27",
        yearLevel: "First Year",
        startDate: "2026-01-01",
        endDate: "2027-06-30",
        status: "Active",
      },
      {
        id: "SEM-IV",
        name: "Semester IV",
        academicSessionId: "ACAD-2026-27",
        yearLevel: "Second Year",
        startDate: "2026-01-01",
        endDate: "2027-06-30",
        status: "Active",
      },
      {
        id: "SEM-VI",
        name: "Semester VI",
        academicSessionId: "ACAD-2026-27",
        yearLevel: "Third Year",
        startDate: "2026-01-01",
        endDate: "2027-06-30",
        status: "Active",
      },
      {
        id: "SEM-VIII",
        name: "Semester VIII",
        academicSessionId: "ACAD-2026-27",
        yearLevel: "Fourth Year",
        startDate: "2026-01-01",
        endDate: "2027-06-30",
        status: "Active",
      },
    ],
    departments: [
      {
        id: "DEPT-COMP",
        code: "COMP",
        name: "Computer Engineering",
        programme: "B.E. Computer Engineering",
        status: "Active",
      },
      {
        id: "DEPT-IT",
        code: "IT",
        name: "Information Technology",
        programme: "B.E. Information Technology",
        status: "Active",
      },
      {
        id: "DEPT-ETC",
        code: "E&TC",
        name: "Electronics & Telecommunication",
        programme: "B.E. E&TC Engineering",
        status: "Active",
      },
      {
        id: "DEPT-RC",
        code: "PPCRC",
        name: "Research Centre",
        programme: "R&D and Project Innovation",
        status: "Active",
      },
    ],
    divisions: [
      { id: "DIV-A", name: "A", status: "Active" },
      { id: "DIV-B", name: "B", status: "Active" },
    ],
    batches: [
      { id: "BAT-1", name: "Batch 1", status: "Active" },
      { id: "BAT-2", name: "Batch 2", status: "Active" },
      { id: "BAT-3", name: "Batch 3", status: "Active" },
      { id: "BAT-A1", name: "A1", status: "Active" },
      { id: "BAT-A2", name: "A2", status: "Active" },
    ],
    subjects: [
      {
        id: "SUB-CS101",
        code: "CSL101",
        name: "Programming Fundamentals",
        departmentId: "DEPT-COMP",
        year: "First Year",
        semesterId: "SEM-II",
        requiresComputers: true,
        assignedFacultyIds: ["USR-FAC-01"],
        status: "Active",
      },
      {
        id: "SUB-CS102",
        code: "CSL102",
        name: "C Programming",
        departmentId: "DEPT-COMP",
        year: "First Year",
        semesterId: "SEM-II",
        requiresComputers: true,
        assignedFacultyIds: ["USR-FAC-01"],
        status: "Active",
      },
      {
        id: "SUB-CS201",
        code: "CSL201",
        name: "Data Structures",
        departmentId: "DEPT-COMP",
        year: "Second Year",
        semesterId: "SEM-IV",
        requiresComputers: true,
        assignedFacultyIds: ["USR-FAC-01"],
        status: "Active",
      },
      {
        id: "SUB-CS301",
        code: "CSL301",
        name: "Operating Systems",
        departmentId: "DEPT-COMP",
        year: "Third Year",
        semesterId: "SEM-VI",
        requiresComputers: true,
        assignedFacultyIds: ["USR-FAC-01"],
        status: "Active",
      },
      {
        id: "SUB-CS401",
        code: "CSL401",
        name: "Project",
        departmentId: "DEPT-COMP",
        year: "Fourth Year",
        semesterId: "SEM-VIII",
        requiresComputers: true,
        assignedFacultyIds: ["USR-FAC-01"],
        status: "Active",
      },
      {
        id: "SUB-IT401",
        code: "ITL401",
        name: "Cloud Computing Project",
        departmentId: "DEPT-IT",
        year: "Fourth Year",
        semesterId: "SEM-VIII",
        requiresComputers: true,
        assignedFacultyIds: [],
        status: "Active",
      },
      {
        id: "SUB-ET201",
        code: "ETL201",
        name: "Digital Electronics",
        departmentId: "DEPT-ETC",
        year: "Second Year",
        semesterId: "SEM-IV",
        requiresComputers: true,
        assignedFacultyIds: ["USR-FAC-02"],
        status: "Active",
      },
      {
        id: "SUB-ET301",
        code: "ETL301",
        name: "Embedded Systems",
        departmentId: "DEPT-ETC",
        year: "Third Year",
        semesterId: "SEM-VI",
        requiresComputers: true,
        assignedFacultyIds: ["USR-FAC-02"],
        status: "Active",
      },
      {
        id: "SUB-RC401",
        code: "RCL401",
        name: "Robotics Project",
        departmentId: "DEPT-RC",
        year: "Fourth Year",
        semesterId: "SEM-VIII",
        requiresComputers: false,
        assignedFacultyIds: [],
        status: "Active",
      },
    ],
    workingDays: [1, 2, 3, 4, 5, 6],
    workingHours: { start: "08:00", end: "19:00" },
    holidays: [
      { id: "HOL-IND", date: "2026-08-15", name: "Independence Day", status: "Active" },
      { id: "HOL-REP", date: "2027-01-26", name: "Republic Day", status: "Active" },
    ],
    timeSlots: [
      { id: "SLT-1", label: "Slot 1 (08:00–10:00)", start: "08:00", end: "10:00", status: "Active" },
      { id: "SLT-2", label: "Slot 2 (10:15–12:15)", start: "10:15", end: "12:15", status: "Active" },
      { id: "SLT-3", label: "Slot 3 (13:00–15:00)", start: "13:00", end: "15:00", status: "Active" },
      { id: "SLT-4", label: "Slot 4 (15:15–17:15)", start: "15:15", end: "17:15", status: "Active" },
      { id: "SLT-5", label: "Slot 5 (17:15–19:00)", start: "17:15", end: "19:00", status: "Active" },
    ],
  };
}

export function migrateAcademicConfig(raw) {
  const defaults = createDefaultAcademicConfig();
  if (!raw || typeof raw !== "object") return defaults;
  return {
    sessions: Array.isArray(raw.sessions) && raw.sessions.length ? raw.sessions : defaults.sessions,
    semesters: Array.isArray(raw.semesters) && raw.semesters.length ? raw.semesters : defaults.semesters,
    departments: Array.isArray(raw.departments) && raw.departments.length ? raw.departments : defaults.departments,
    divisions: Array.isArray(raw.divisions) && raw.divisions.length ? raw.divisions : defaults.divisions,
    batches: Array.isArray(raw.batches) && raw.batches.length ? raw.batches : defaults.batches,
    subjects: Array.isArray(raw.subjects) && raw.subjects.length ? raw.subjects : defaults.subjects,
    workingDays: Array.isArray(raw.workingDays) ? raw.workingDays : defaults.workingDays,
    workingHours:
      raw.workingHours && typeof raw.workingHours === "object"
        ? raw.workingHours
        : defaults.workingHours,
    holidays: Array.isArray(raw.holidays) ? raw.holidays : defaults.holidays,
    timeSlots: Array.isArray(raw.timeSlots) && raw.timeSlots.length ? raw.timeSlots : defaults.timeSlots,
  };
}
