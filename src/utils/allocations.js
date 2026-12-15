import { createDefaultAcademicConfig } from "../data/academicConfig.js";
import { demoProfiles } from "../data/demoProfiles.js";
import { sampleAllocationSeeds } from "../data/labOperations.js";
import { addDaysToLocalDate, getLocalDateString } from "./date.js";
import { escapeCsvCell, isLabBookable } from "./inventory.js";
import { getAllInfraImpactAlerts } from "./serverRoom.js";

let seqCounter = 0;
function nextSeq() {
  seqCounter = (seqCounter + 1) % 10000;
  return seqCounter;
}

export function normalizeText(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function isCancelledAllocation(allocation) {
  return allocation?.status === "Cancelled";
}

export function isDraftAllocation(allocation) {
  return allocation?.status === "Draft";
}

export function isCompletedAllocation(allocation) {
  return allocation?.status === "Completed";
}

export function isPublishedAllocation(allocation) {
  return !allocation?.status || allocation.status === "Published";
}

/**
 * Only Published and Completed allocations hold active physical lab reservations.
 * Drafts and Cancelled sessions do not block laboratory/faculty/batch bookings.
 */
export function isActiveReservationAllocation(allocation) {
  return isPublishedAllocation(allocation) || isCompletedAllocation(allocation);
}

export function isValidDateString(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ""))) return false;
  const dt = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return false;
  return getLocalDateString(dt) === dateStr;
}

export function toMinutes(timeStr) {
  if (!/^\d{2}:\d{2}$/.test(String(timeStr || ""))) return -1;
  const [h, m] = timeStr.split(":").map(Number);
  if (h < 0 || h > 23 || m < 0 || m > 59) return -1;
  return h * 60 + m;
}

export function getDayOfWeek(dateStr) {
  if (!isValidDateString(dateStr)) return -1;
  return new Date(`${dateStr}T12:00:00`).getDay();
}

export function getWeekDatesFromDate(dateStr, workingDays = [1, 2, 3, 4, 5, 6]) {
  const base = isValidDateString(dateStr) ? dateStr : getLocalDateString();
  const d = new Date(`${base}T12:00:00`);
  const day = d.getDay(); // 0=Sun..6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  const monday = addDaysToLocalDate(base, diffToMon);
  const allDays = Array.from({ length: 7 }, (_, i) => addDaysToLocalDate(monday, i));
  const allowedSet = new Set(Array.isArray(workingDays) && workingDays.length ? workingDays : [1, 2, 3, 4, 5, 6]);
  return allDays.filter((ds) => allowedSet.has(getDayOfWeek(ds)));
}

export function getActiveAllocationsForLab(
  labId,
  allocations,
  fromDate = getLocalDateString(),
) {
  return allocations
    .filter(
      (item) =>
        item.labId === labId &&
        isActiveReservationAllocation(item) &&
        item.date >= fromDate,
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
}

/* ---------- Migration & Academic Entity Resolution ---------- */

export function migrateAllocationsData(
  rawAllocations,
  academicConfig = createDefaultAcademicConfig(),
  labs = [],
  facultyProfiles = demoProfiles.faculty,
) {
  const source = Array.isArray(rawAllocations) ? rawAllocations : [];
  const defaultSession =
    academicConfig.sessions.find((s) => s.status === "Active") ||
    academicConfig.sessions[0] ||
    null;

  return source.map((item) => {
    const lab = labs.find((l) => l.id === item.labId) || null;
    const dept =
      academicConfig.departments.find((d) => d.id === item.departmentId) ||
      academicConfig.departments.find(
        (d) => normalizeText(d.name) === normalizeText(item.department || lab?.department),
      ) ||
      null;

    const semester =
      academicConfig.semesters.find((s) => s.id === item.semesterId) ||
      academicConfig.semesters.find(
        (s) => normalizeText(s.yearLevel) === normalizeText(item.year) && s.status === "Active",
      ) ||
      null;

    const division =
      academicConfig.divisions.find((d) => d.id === item.divisionId) ||
      academicConfig.divisions.find(
        (d) => normalizeText(d.name) === normalizeText(item.division),
      ) ||
      null;

    const batchName = String(item.batch || "All batches").trim();
    const isAllBatches = normalizeText(batchName) === "all batches";
    const batchObj = isAllBatches
      ? null
      : academicConfig.batches.find((b) => b.id === item.batchId) ||
        academicConfig.batches.find(
          (b) => normalizeText(b.name) === normalizeText(batchName),
        ) ||
        null;

    const subjectObj =
      academicConfig.subjects.find((s) => s.id === item.subjectId) ||
      academicConfig.subjects.find(
        (s) => normalizeText(s.name) === normalizeText(item.subject),
      ) ||
      null;

    const facultyObj =
      facultyProfiles.find((f) => f.id === item.facultyId) ||
      facultyProfiles.find(
        (f) => normalizeText(f.name) === normalizeText(item.faculty),
      ) ||
      null;

    const status = ["Draft", "Published", "Completed", "Cancelled"].includes(
      item.status,
    )
      ? item.status
      : "Published";

    const hasIncompleteMapping =
      !lab || !dept || !semester || !item.subject || !item.faculty;

    const now = item.createdAt || new Date().toISOString();
    return {
      id: item.id || `LA-${Date.now().toString().slice(-5)}-${nextSeq()}`,
      academicSessionId: item.academicSessionId || defaultSession?.id || "",
      semesterId: semester?.id || item.semesterId || "",
      departmentId: dept?.id || item.departmentId || "",
      department: dept?.name || item.department || lab?.department || "",
      year: item.year || semester?.yearLevel || "First Year",
      divisionId: division?.id || item.divisionId || "",
      division: division?.name || item.division || "A",
      batchId: isAllBatches ? "ALL" : batchObj?.id || item.batchId || "",
      batch: isAllBatches ? "All batches" : batchObj?.name || batchName,
      subjectId: subjectObj?.id || item.subjectId || "",
      subject: item.subject || subjectObj?.name || "",
      facultyId: facultyObj?.id || item.facultyId || "",
      faculty: item.faculty || facultyObj?.name || "",
      labId: item.labId || "",
      date: item.date || getLocalDateString(),
      start: item.start || "09:00",
      end: item.end || "11:00",
      expectedStudents:
        Number.isFinite(Number(item.expectedStudents)) && Number(item.expectedStudents) > 0
          ? Number(item.expectedStudents)
          : 20,
      sessionType: item.sessionType || "Practical",
      requiresComputers:
        item.requiresComputers !== undefined
          ? Boolean(item.requiresComputers)
          : subjectObj
            ? Boolean(subjectObj.requiresComputers)
            : true,
      status,
      recurrenceSeriesId: item.recurrenceSeriesId || "",
      createdByUserId: item.createdByUserId || "LEGACY-SEED",
      createdAt: now,
      updatedAt: item.updatedAt || now,
      cancellationReason: item.cancellationReason || "",
      reschedulingReason: item.reschedulingReason || "",
      remarks: item.remarks || "",
      changeHistory: Array.isArray(item.changeHistory) ? item.changeHistory : [],
      mappingStatus:
        item.mappingStatus || (hasIncompleteMapping ? "Needs review" : "Verified"),
    };
  });
}

export function createInitialAllocations(
  baseDate = getLocalDateString(),
  academicConfig = createDefaultAcademicConfig(),
  labs = [],
) {
  const datedSeeds = sampleAllocationSeeds.map(({ dayOffset = 0, ...seed }) => ({
    ...seed,
    date: dayOffset === 0 ? baseDate : addDaysToLocalDate(baseDate, dayOffset),
  }));
  return migrateAllocationsData(datedSeeds, academicConfig, labs, demoProfiles.faculty);
}

/* ---------- Workstation Usability & Laboratory Availability ---------- */

export function isWorkstationUsableForSession(pc) {
  if (!pc) return false;
  // "In use" manual status reflects current desk status, NOT a future booking lock.
  return pc.status === "Available" || pc.status === "In use";
}

export function getLabWorkstationCounts(lab) {
  const activePcs = (lab?.workstations || []).filter(
    (pc) => pc.status !== "Decommissioned",
  );
  const usableCount = activePcs.filter(isWorkstationUsableForSession).length;
  const underMaintCount = activePcs.filter(
    (pc) => pc.status === "Under maintenance" || pc.status === "Needs check" || pc.status === "Offline",
  ).length;
  const maxCapacity = Math.max(Number(lab?.capacity) || 0, activePcs.length);
  return {
    maxCapacity,
    registeredCount: activePcs.length,
    usableCount,
    underMaintCount,
  };
}

export function getLabAvailabilitySummary(
  lab,
  {
    date = getLocalDateString(),
    start = "",
    end = "",
    allocations = [],
    infraState = null,
    tickets = [],
    requiredComputers = 0,
    excludeAllocationId = "",
  } = {},
) {
  const counts = getLabWorkstationCounts(lab);
  const overlappingSessions = allocations.filter((item) => {
    if (item.id === excludeAllocationId) return false;
    if (item.labId !== lab.id) return false;
    if (!isActiveReservationAllocation(item)) return false;
    if (item.date !== date) return false;
    if (!start || !end) return true;
    return start < item.end && end > item.start;
  });

  const openLabTickets = tickets.filter(
    (t) =>
      t.labId === lab.id &&
      !["Resolved", "Closed", "Rejected"].includes(t.status),
  );

  const alerts = infraState
    ? getAllInfraImpactAlerts({ ...infraState, labs: [lab], allocations })
    : [];
  const hasInfraImpact = alerts.some((a) =>
    a.affectedLabs.some((al) => al.id === lab.id),
  );

  const maintenanceAdvisory =
    lab.status === "Under maintenance" ||
    openLabTickets.length > 0 ||
    hasInfraImpact;

  let availabilityState = "Available";
  if (lab.status === "Inactive") {
    availabilityState = "Inactive";
  } else if (lab.status === "Under maintenance" || !isLabBookable(lab)) {
    availabilityState = "Under maintenance";
  } else if (start && end && overlappingSessions.length > 0) {
    availabilityState = "Already allocated";
  } else if (
    Number(requiredComputers) > 0 &&
    counts.usableCount < Number(requiredComputers)
  ) {
    availabilityState = "Insufficient usable computers";
  } else if (hasInfraImpact || openLabTickets.length > 0) {
    availabilityState = "Potential infrastructure impact";
  }

  const bookableForSlot =
    isLabBookable(lab) &&
    !(start && end && overlappingSessions.length > 0) &&
    !(
      Number(requiredComputers) > 0 &&
      counts.usableCount < Number(requiredComputers)
    );

  return {
    lab,
    ...counts,
    overlappingSessions,
    openTicketCount: openLabTickets.length,
    hasInfraImpact,
    maintenanceAdvisory,
    availabilityState,
    bookableForSlot,
  };
}

/* ---------- Centralized Conflict & Policy Validation ---------- */

export function validateAllocation(
  entry,
  existingAllocations = [],
  labs = [],
  context = {},
) {
  const {
    academicConfig = null,
    currentUser = null,
    today = getLocalDateString(),
    allowHistoricalAdminEdit = false,
    requireCapacityCheck = true,
  } = context;

  const labId = String(entry.labId || "").trim();
  const date = String(entry.date || "").trim();
  const start = String(entry.start || "").trim();
  const end = String(entry.end || "").trim();
  const year = String(entry.year || "").trim();
  const division = String(entry.division || "").trim();
  const batch = String(entry.batch || "").trim();
  const subject = String(entry.subject || "").trim();
  const faculty = String(entry.faculty || "").trim();

  if (!labId || !date || !start || !end || !year || !division || !batch) {
    return "Complete all required laboratory, date, time, year, division, and batch fields.";
  }

  if (!isValidDateString(date)) {
    return "Enter a valid session date (YYYY-MM-DD).";
  }

  const startMins = toMinutes(start);
  const endMins = toMinutes(end);
  if (startMins < 0 || endMins < 0) {
    return "Enter valid start and end times.";
  }
  if (endMins <= startMins) {
    return "End time must be later than the start time.";
  }

  if (!subject || !faculty) {
    return "Select or enter both a subject and faculty member.";
  }

  // Working hours, working days, holidays & semester range when academicConfig is active
  if (academicConfig) {
    const whStart = toMinutes(academicConfig.workingHours?.start || "08:00");
    const whEnd = toMinutes(academicConfig.workingHours?.end || "19:00");
    if (whStart >= 0 && whEnd > whStart && (startMins < whStart || endMins > whEnd)) {
      return `Session times must fall within configured working hours (${academicConfig.workingHours.start}–${academicConfig.workingHours.end}).`;
    }

    const weekday = getDayOfWeek(date);
    if (
      Array.isArray(academicConfig.workingDays) &&
      academicConfig.workingDays.length > 0 &&
      !academicConfig.workingDays.includes(weekday)
    ) {
      return `${date} is not a configured working day.`;
    }

    const holiday = (academicConfig.holidays || []).find(
      (h) => h.status !== "Inactive" && h.date === date,
    );
    if (holiday) {
      return `${date} is configured as a holiday (${holiday.name}).`;
    }

    if (entry.semesterId) {
      const sem = (academicConfig.semesters || []).find(
        (s) => s.id === entry.semesterId,
      );
      if (sem) {
        if (sem.status === "Inactive") {
          return `${sem.name} is inactive and cannot accept new schedules.`;
        }
        if (
          (sem.startDate && date < sem.startDate) ||
          (sem.endDate && date > sem.endDate)
        ) {
          return `Date ${date} falls outside ${sem.name} bounds (${sem.startDate} to ${sem.endDate}).`;
        }
      }
    }
  }

  // Prevent unintended past-date bookings (Admin can manage historical records explicitly if needed)
  if (date < today && !(currentUser?.role === "admin" && allowHistoricalAdminEdit)) {
    return `Cannot schedule or publish practicals in the past (${date} is before ${today}).`;
  }

  const entryLab = labs.find((item) => item.id === labId);
  if (!entryLab) {
    return "Select a valid laboratory.";
  }
  if (!isLabBookable(entryLab)) {
    return `${entryLab.name} is currently marked as "${entryLab.status}" and cannot be booked.`;
  }

  // Capacity & usable workstation verification
  const expectedStudents = Number(entry.expectedStudents || 0);
  if (requireCapacityCheck && expectedStudents > 0) {
    const counts = getLabWorkstationCounts(entryLab);
    if (expectedStudents > counts.maxCapacity) {
      return `Capacity conflict: ${expectedStudents} students exceeds ${entryLab.name} seating capacity (${counts.maxCapacity}).`;
    }
    const requiresComputers =
      entry.requiresComputers !== undefined ? Boolean(entry.requiresComputers) : true;
    if (requiresComputers && expectedStudents > counts.usableCount) {
      return `Workstation conflict: ${expectedStudents} usable computers required, but ${entryLab.name} currently has only ${counts.usableCount} usable workstation(s).`;
    }
  }

  // When saving an entry as Draft, allow saving without locking, or validate against Published/Completed sessions.
  const entryDepartment = normalizeText(entry.department || entryLab.department);
  const normalizedFaculty = normalizeText(faculty);
  const entryFacultyId = entry.facultyId || "";
  const entryYear = normalizeText(year);
  const entryDivision = normalizeText(division);
  const entryBatch = normalizeText(batch);

  for (const item of existingAllocations) {
    if (item.id === entry.id) continue;
    // Cancelled & Draft allocations do NOT hold conflicting reservations against new bookings.
    if (!isActiveReservationAllocation(item)) continue;
    if (item.date !== date) continue;

    // Back-to-back allowed: strict interval overlap only (e.g. 09:00-11:00 and 11:00-13:00 do NOT overlap).
    const overlaps = startMins < toMinutes(item.end) && endMins > toMinutes(item.start);
    if (!overlaps) continue;

    const itemLab = labs.find((lab) => lab.id === item.labId);
    const itemLabName = itemLab?.name || item.labId;

    if (item.labId === labId) {
      return `Lab conflict: ${itemLabName} is already scheduled from ${item.start}–${item.end} (${item.subject}).`;
    }

    const sameFaculty =
      (entryFacultyId && item.facultyId && entryFacultyId === item.facultyId) ||
      normalizeText(item.faculty) === normalizedFaculty;
    if (sameFaculty) {
      return `Faculty conflict: ${item.faculty} is already assigned to ${itemLabName} from ${item.start}–${item.end} (${item.subject}).`;
    }

    const itemDepartment = normalizeText(item.department || itemLab?.department);
    const sameClassGroup =
      entryDepartment &&
      itemDepartment === entryDepartment &&
      normalizeText(item.year) === entryYear &&
      normalizeText(item.division) === entryDivision;

    const itemBatch = normalizeText(item.batch);
    const batchOverlaps =
      itemBatch === entryBatch ||
      itemBatch === "all batches" ||
      entryBatch === "all batches";

    if (sameClassGroup && batchOverlaps) {
      return `Batch conflict: ${entryLab.department}, ${year} Division ${division} (${item.batch}) already has ${item.subject} from ${item.start}–${item.end}.`;
    }
  }

  return "";
}

/* ---------- Role Visibility, Sanitization & Ownership ---------- */

export function doesAllocationMatchStudent(allocation, studentUser, labs = []) {
  if (!allocation || !studentUser || studentUser.role !== "student") return false;
  // Students only see Published, Completed, or Cancelled notices (never Drafts)
  if (isDraftAllocation(allocation)) return false;

  const lab = labs.find((l) => l.id === allocation.labId);
  const allocDeptId = allocation.departmentId || "";
  const allocDeptName = normalizeText(allocation.department || lab?.department);
  const stuDeptId = studentUser.departmentId || "";
  const stuDeptName = normalizeText(studentUser.department);

  const deptMatch =
    (allocDeptId && stuDeptId && allocDeptId === stuDeptId) ||
    (allocDeptName && stuDeptName && allocDeptName === stuDeptName);
  if (!deptMatch) return false;

  if (normalizeText(allocation.year) !== normalizeText(studentUser.year)) {
    return false;
  }
  if (normalizeText(allocation.division) !== normalizeText(studentUser.division)) {
    return false;
  }

  const allocBatch = normalizeText(allocation.batch);
  const stuBatch = normalizeText(studentUser.batch);
  return allocBatch === "all batches" || allocBatch === stuBatch;
}

export function isAllocationOwnedByFaculty(allocation, facultyUser) {
  if (!allocation || !facultyUser || facultyUser.role !== "faculty") return false;
  if (allocation.facultyId && facultyUser.id) {
    return allocation.facultyId === facultyUser.id;
  }
  return normalizeText(allocation.faculty) === normalizeText(facultyUser.name);
}

export function canUserModifyAllocation(allocation, currentUser) {
  if (!currentUser || currentUser.role === "visitor" || currentUser.role === "student") {
    return false;
  }
  if (currentUser.role === "admin") return true;
  if (currentUser.role === "faculty") {
    if (!allocation) return true; // creating own allocation
    return isAllocationOwnedByFaculty(allocation, currentUser);
  }
  return false;
}

export function sanitizeAllocationForRole(allocation, currentUser, labs = []) {
  if (!allocation || !currentUser || currentUser.role === "visitor") return null;
  if (currentUser.role === "admin") return allocation;

  const lab = labs.find((l) => l.id === allocation.labId);
  const safeBase = {
    id: allocation.id,
    academicSessionId: allocation.academicSessionId,
    semesterId: allocation.semesterId,
    departmentId: allocation.departmentId,
    department: allocation.department || lab?.department || "",
    year: allocation.year,
    division: allocation.division,
    batch: allocation.batch,
    subjectId: allocation.subjectId,
    subject: allocation.subject,
    facultyId: allocation.facultyId,
    faculty: allocation.faculty,
    labId: allocation.labId,
    labName: lab?.name || allocation.labId,
    building: lab?.building || "",
    floor: lab?.floor || "",
    date: allocation.date,
    start: allocation.start,
    end: allocation.end,
    expectedStudents: allocation.expectedStudents,
    sessionType: allocation.sessionType || "Practical",
    status: allocation.status || "Published",
    recurrenceSeriesId: allocation.recurrenceSeriesId || "",
    cancellationReason: allocation.cancellationReason || "",
    reschedulingReason: allocation.reschedulingReason || "",
    remarks: allocation.remarks || "",
  };

  return safeBase;
}

export function getVisibleAllocationsForUser(allocations = [], currentUser, labs = []) {
  if (!currentUser || currentUser.role === "visitor") return [];
  if (currentUser.role === "admin") return allocations;
  if (currentUser.role === "student") {
    return allocations
      .filter((a) => doesAllocationMatchStudent(a, currentUser, labs))
      .map((a) => sanitizeAllocationForRole(a, currentUser, labs))
      .filter(Boolean);
  }
  if (currentUser.role === "faculty") {
    return allocations
      .filter((a) => {
        if (isAllocationOwnedByFaculty(a, currentUser)) return true;
        // Faculty see Published & Completed occupancy of other teachers (never other teachers' private Drafts)
        return isPublishedAllocation(a) || isCompletedAllocation(a);
      })
      .map((a) => sanitizeAllocationForRole(a, currentUser, labs))
      .filter(Boolean);
  }
  if (currentUser.role === "staff") {
    if (!currentUser.permissions?.includes("schedules.view")) return [];
    const assignments = currentUser.resourceAssignments || [];
    const labIds = new Set(assignments.filter((a) => a.resourceType === "Laboratory").map((a) => a.resourceId));
    const depts = new Set(assignments.filter((a) => a.resourceType === "Department").map((a) => a.resourceId));
    return allocations
      .filter((a) => !isDraftAllocation(a) && (assignments.length === 0 || labIds.has(a.labId) || depts.has(a.department)))
      .map((a) => sanitizeAllocationForRole(a, currentUser, labs))
      .filter(Boolean);
  }
  return [];
}

/* ---------- Recurring Series Preview & Batch Mutations ---------- */

export function previewRecurringSeries(
  {
    startDate,
    endDate,
    daysOfWeek = [],
    baseEntry,
  },
  existingAllocations = [],
  labs = [],
  context = {},
) {
  if (!isValidDateString(startDate) || !isValidDateString(endDate)) {
    return {
      ok: false,
      error: "Provide valid start and end dates for the recurring series.",
      validOccurrences: [],
      holidaySkipped: [],
      conflicts: [],
    };
  }
  if (endDate < startDate) {
    return {
      ok: false,
      error: "Series end date must be on or after the start date.",
      validOccurrences: [],
      holidaySkipped: [],
      conflicts: [],
    };
  }
  if (!Array.isArray(daysOfWeek) || daysOfWeek.length === 0) {
    return {
      ok: false,
      error: "Select at least one day of the week.",
      validOccurrences: [],
      holidaySkipped: [],
      conflicts: [],
    };
  }

  const academicConfig = context.academicConfig;
  const holidayMap = new Map(
    (academicConfig?.holidays || [])
      .filter((h) => h.status !== "Inactive")
      .map((h) => [h.date, h.name]),
  );
  const workingSet = new Set(
    Array.isArray(academicConfig?.workingDays) && academicConfig.workingDays.length
      ? academicConfig.workingDays
      : [1, 2, 3, 4, 5, 6],
  );
  const daySet = new Set(daysOfWeek.map(Number));

  const seriesId = `SER-${Date.now().toString(36)}-${nextSeq()}`;
  const validOccurrences = [];
  const holidaySkipped = [];
  const conflicts = [];

  let cursor = startDate;
  let guard = 0;
  while (cursor <= endDate && guard < 220) {
    guard += 1;
    const dow = getDayOfWeek(cursor);
    if (daySet.has(dow)) {
      if (holidayMap.has(cursor)) {
        holidaySkipped.push({ date: cursor, reason: `Holiday: ${holidayMap.get(cursor)}` });
      } else if (!workingSet.has(dow)) {
        holidaySkipped.push({ date: cursor, reason: "Non-working weekday" });
      } else {
        const candidate = {
          ...baseEntry,
          id: `LA-${Date.now().toString().slice(-4)}-${nextSeq()}`,
          date: cursor,
          recurrenceSeriesId: seriesId,
        };
        const err = validateAllocation(
          candidate,
          [...existingAllocations, ...validOccurrences],
          labs,
          context,
        );
        if (err) {
          conflicts.push({ date: cursor, reason: err });
        } else {
          validOccurrences.push(candidate);
        }
      }
    }
    cursor = addDaysToLocalDate(cursor, 1);
  }

  return {
    ok: true,
    seriesId,
    validOccurrences,
    holidaySkipped,
    conflicts,
  };
}

/* ---------- Pure Allocation Builders, Rescheduling & Targeted Notifications ---------- */

export function getMatchingStudentsForAllocation(
  allocation,
  studentProfiles = demoProfiles.student,
  labs = [],
) {
  return studentProfiles.filter((stu) =>
    doesAllocationMatchStudent(allocation, stu, labs),
  );
}

export function buildAllocationNotifications(
  allocation,
  eventType,
  { labs = [], previousAllocation = null, reason = "", advisoryText = "" } = {},
) {
  if (!allocation) return [];
  const labName = labs.find((l) => l.id === allocation.labId)?.name || allocation.labId;
  const students = getMatchingStudentsForAllocation(
    allocation,
    demoProfiles.student,
    labs,
  );
  const facultyUser = demoProfiles.faculty.find(
    (f) =>
      f.id === allocation.facultyId ||
      normalizeText(f.name) === normalizeText(allocation.faculty),
  );

  const notifications = [];
  const seenTargets = new Set();

  const pushTarget = (targetUserId, targetRole, title, message, severity = "info") => {
    const key = `${targetRole}:${targetUserId}:${title}`;
    if (seenTargets.has(key)) return;
    seenTargets.add(key);
    notifications.push({
      id: `NTF-${Date.now().toString(36)}-${nextSeq()}`,
      targetUserId,
      targetRole,
      ticketId: "",
      allocationId: allocation.id,
      title,
      message,
      severity,
      read: false,
      createdAt: new Date().toISOString(),
    });
  };

  let title = "";
  let message = "";
  let severity = "info";

  if (eventType === "published") {
    title = `Practical scheduled · ${allocation.subject}`;
    message = `${labName} on ${allocation.date} (${allocation.start}–${allocation.end}) · ${allocation.faculty}`;
  } else if (eventType === "rescheduled") {
    const labChanged = previousAllocation && previousAllocation.labId !== allocation.labId;
    title = labChanged
      ? `Lab & schedule updated · ${allocation.subject}`
      : `Practical rescheduled · ${allocation.subject}`;
    message = `Moved to ${labName} on ${allocation.date} (${allocation.start}–${allocation.end})${reason ? ` · Reason: ${reason}` : ""}`;
    severity = "warning";
  } else if (eventType === "cancelled") {
    title = `Practical cancelled · ${allocation.subject}`;
    message = `${labName} on ${allocation.date} (${allocation.start}–${allocation.end}) cancelled${reason ? `: ${reason}` : ""}`;
    severity = "warning";
  } else if (eventType === "advisory") {
    title = `Lab operational advisory · ${allocation.subject}`;
    message = advisoryText || `${labName} on ${allocation.date} has an active maintenance advisory.`;
    severity = "warning";
  }

  if (!title) return [];

  if (facultyUser) {
    pushTarget(facultyUser.id, "faculty", title, message, severity);
  }
  for (const stu of students) {
    pushTarget(stu.id, "student", title, message, severity);
  }
  if (eventType === "published" || eventType === "rescheduled" || eventType === "cancelled") {
    pushTarget("", "admin", title, `${message} (${allocation.batch})`, severity);
  }

  return notifications;
}

export function saveAllocationRecord(
  entry,
  existingAllocations = [],
  labs = [],
  currentUser,
  context = {},
) {
  if (!canUserModifyAllocation(entry.id ? existingAllocations.find((a) => a.id === entry.id) : null, currentUser)) {
    return {
      ok: false,
      error: "Demonstration permission: You can only create or modify your own allocations.",
    };
  }

  const desiredStatus = ["Draft", "Published", "Completed"].includes(entry.status)
    ? entry.status
    : "Published";

  // Faculty cannot assign another teacher cleanly on creation/editing
  const enforcedEntry =
    currentUser.role === "faculty"
      ? {
          ...entry,
          facultyId: currentUser.id,
          faculty: currentUser.name,
        }
      : entry;

  // Validate full constraints when publishing, or validate basic time/capacity/lab/non-conflict when Draft
  const err = validateAllocation(
    { ...enforcedEntry, status: desiredStatus },
    existingAllocations,
    labs,
    { ...context, currentUser },
  );
  if (err) return { ok: false, error: err };

  const existing = enforcedEntry.id
    ? existingAllocations.find((a) => a.id === enforcedEntry.id)
    : null;
  const now = new Date().toISOString();
  const [migrated] = migrateAllocationsData(
    [
      {
        ...existing,
        ...enforcedEntry,
        id: existing?.id || enforcedEntry.id || `LA-${Date.now().toString().slice(-5)}-${nextSeq()}`,
        status: desiredStatus,
        createdByUserId: existing?.createdByUserId || currentUser.id,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
        changeHistory: [
          ...(existing?.changeHistory || []),
          {
            id: `ACH-${Date.now().toString(36)}-${nextSeq()}`,
            action: existing ? (desiredStatus === "Published" && existing.status === "Draft" ? "Published" : "Edited") : desiredStatus === "Draft" ? "Draft saved" : "Published",
            actorUserId: currentUser.id,
            actorName: currentUser.name,
            timestamp: now,
            summary: `${enforcedEntry.subject} · ${enforcedEntry.date} ${enforcedEntry.start}–${enforcedEntry.end}`,
          },
        ],
      },
    ],
    context.academicConfig,
    labs,
    context.facultyUsers?.length ? context.facultyUsers : demoProfiles.faculty,
  );

  const notifications =
    desiredStatus === "Published"
      ? buildAllocationNotifications(migrated, "published", { labs })
      : [];

  return { ok: true, allocation: migrated, notifications };
}

export function rescheduleAllocationRecord(
  allocationId,
  updates,
  existingAllocations = [],
  labs = [],
  currentUser,
  context = {},
) {
  const existing = existingAllocations.find((a) => a.id === allocationId);
  if (!existing) return { ok: false, error: "Allocation not found." };
  if (!canUserModifyAllocation(existing, currentUser)) {
    return {
      ok: false,
      error: "Demonstration permission: You can only reschedule your own allocations.",
    };
  }
  if (isCancelledAllocation(existing) || isCompletedAllocation(existing)) {
    return {
      ok: false,
      error: `${existing.status} allocations cannot be rescheduled.`,
    };
  }
  const reason = String(updates.reschedulingReason || "").trim();
  if (!reason) {
    return { ok: false, error: "Provide a rescheduling reason." };
  }

  const candidate = {
    ...existing,
    date: updates.date || existing.date,
    start: updates.start || existing.start,
    end: updates.end || existing.end,
    labId: updates.labId || existing.labId,
  };

  const err = validateAllocation(candidate, existingAllocations, labs, {
    ...context,
    currentUser,
  });
  if (err) return { ok: false, error: err };

  const now = new Date().toISOString();
  const updated = {
    ...candidate,
    reschedulingReason: reason,
    updatedAt: now,
    changeHistory: [
      ...(existing.changeHistory || []),
      {
        id: `ACH-${Date.now().toString(36)}-${nextSeq()}`,
        action: "Rescheduled",
        actorUserId: currentUser.id,
        actorName: currentUser.name,
        timestamp: now,
        summary: `${existing.date} ${existing.start}–${existing.end} (${existing.labId}) → ${candidate.date} ${candidate.start}–${candidate.end} (${candidate.labId})`,
        reason,
      },
    ],
  };

  const notifications =
    isPublishedAllocation(updated)
      ? buildAllocationNotifications(updated, "rescheduled", {
          labs,
          previousAllocation: existing,
          reason,
        })
      : [];

  return { ok: true, allocation: updated, notifications };
}

export function cancelAllocationRecord(
  allocationId,
  cancellationReason,
  existingAllocations = [],
  labs = [],
  currentUser,
  { scope = "single" } = {},
) {
  const target = existingAllocations.find((a) => a.id === allocationId);
  if (!target) return { ok: false, error: "Allocation not found." };
  if (!canUserModifyAllocation(target, currentUser)) {
    return {
      ok: false,
      error: "Demonstration permission: You can only cancel your own allocations.",
    };
  }
  const reason = String(cancellationReason || "").trim();
  if (!reason) {
    return { ok: false, error: "A cancellation reason is required." };
  }

  const now = new Date().toISOString();
  const affected = [];
  const notifications = [];

  const updatedList = existingAllocations.map((item) => {
    const inScope =
      item.id === target.id ||
      (target.recurrenceSeriesId &&
        item.recurrenceSeriesId === target.recurrenceSeriesId &&
        ((scope === "future" && item.date >= target.date) || scope === "series"));

    if (!inScope) return item;
    // Preserve Completed historical sessions and already Cancelled entries
    if (isCompletedAllocation(item) || isCancelledAllocation(item)) return item;
    if (!canUserModifyAllocation(item, currentUser)) return item;

    const cancelled = {
      ...item,
      status: "Cancelled",
      cancellationReason: reason,
      updatedAt: now,
      changeHistory: [
        ...(item.changeHistory || []),
        {
          id: `ACH-${Date.now().toString(36)}-${nextSeq()}`,
          action: "Cancelled",
          actorUserId: currentUser.id,
          actorName: currentUser.name,
          timestamp: now,
          reason,
        },
      ],
    };
    affected.push(cancelled);
    if (isPublishedAllocation(item)) {
      notifications.push(
        ...buildAllocationNotifications(cancelled, "cancelled", { labs, reason }),
      );
    }
    return cancelled;
  });

  if (!affected.length) {
    return { ok: false, error: "No eligible active sessions to cancel." };
  }

  return { ok: true, allocations: updatedList, cancelledItems: affected, notifications };
}

/* ---------- Reports, Analytics & Interval-Safe Utilization ---------- */

function mergeIntervalsMinutes(intervals) {
  if (!intervals.length) return 0;
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  let totalMins = 0;
  let [curStart, curEnd] = sorted[0];
  for (let i = 1; i < sorted.length; i += 1) {
    const [s, e] = sorted[i];
    if (s <= curEnd) {
      curEnd = Math.max(curEnd, e);
    } else {
      totalMins += curEnd - curStart;
      curStart = s;
      curEnd = e;
    }
  }
  totalMins += curEnd - curStart;
  return totalMins;
}

export function computeTimetableAnalytics(
  allocations = [],
  {
    labs = [],
    academicConfig = null,
    tickets = [],
    infraState = null,
    dateFrom = "",
    dateTo = "",
  } = {},
) {
  const filtered = allocations.filter((a) => {
    if (dateFrom && a.date < dateFrom) return false;
    if (dateTo && a.date > dateTo) return false;
    return true;
  });

  const activeNonCancelled = filtered.filter((a) => isActiveReservationAllocation(a));
  const cancelledCount = filtered.filter((a) => isCancelledAllocation(a)).length;
  const rescheduledCount = filtered.filter((a) => Boolean(a.reschedulingReason)).length;
  const draftCount = filtered.filter((a) => isDraftAllocation(a)).length;

  const infraAlerts = infraState
    ? getAllInfraImpactAlerts({ ...infraState, labs, allocations })
    : [];
  const infraAffectedLabIds = new Set(
    infraAlerts.flatMap((a) => a.affectedLabs.map((l) => l.id)),
  );
  const openTicketLabIds = new Set(
    tickets
      .filter((t) => t.labId && !["Resolved", "Closed", "Rejected"].includes(t.status))
      .map((t) => t.labId),
  );
  const nonActiveLabIds = new Set(labs.filter((l) => l.status !== "Active").map((l) => l.id));

  const maintenanceAffectedCount = activeNonCancelled.filter(
    (a) =>
      nonActiveLabIds.has(a.labId) ||
      openTicketLabIds.has(a.labId) ||
      infraAffectedLabIds.has(a.labId),
  ).length;

  const byDepartment = {};
  const byLab = {};
  const byFaculty = {};
  const labDayIntervals = {}; // { `${labId}::${date}`: [[s, e]] }
  const facultyDayIntervals = {};

  for (const a of activeNonCancelled) {
    const dept = a.department || labs.find((l) => l.id === a.labId)?.department || "Unmapped";
    byDepartment[dept] = (byDepartment[dept] || 0) + 1;

    const labName = labs.find((l) => l.id === a.labId)?.name || a.labId;
    byLab[labName] = (byLab[labName] || 0) + 1;
    byFaculty[a.faculty] = (byFaculty[a.faculty] || 0) + 1;

    const s = toMinutes(a.start);
    const e = toMinutes(a.end);
    if (s >= 0 && e > s) {
      const lKey = `${a.labId}::${a.date}`;
      labDayIntervals[lKey] = labDayIntervals[lKey] || [];
      labDayIntervals[lKey].push([s, e]);

      const fKey = `${a.faculty}::${a.date}`;
      facultyDayIntervals[fKey] = facultyDayIntervals[fKey] || [];
      facultyDayIntervals[fKey].push([s, e]);
    }
  }

  const labHoursMap = {};
  let totalScheduledLabMinutes = 0;
  for (const [key, ivs] of Object.entries(labDayIntervals)) {
    const [labId] = key.split("::");
    const mergedMins = mergeIntervalsMinutes(ivs);
    totalScheduledLabMinutes += mergedMins;
    labHoursMap[labId] = (labHoursMap[labId] || 0) + mergedMins / 60;
  }

  const facultyHoursMap = {};
  let totalFacultyMinutes = 0;
  for (const [key, ivs] of Object.entries(facultyDayIntervals)) {
    const [facultyName] = key.split("::");
    const mergedMins = mergeIntervalsMinutes(ivs);
    totalFacultyMinutes += mergedMins;
    facultyHoursMap[facultyName] = (facultyHoursMap[facultyName] || 0) + mergedMins / 60;
  }

  // Utilization computation based on configured operating hours and date window
  const whStart = toMinutes(academicConfig?.workingHours?.start || "");
  const whEnd = toMinutes(academicConfig?.workingHours?.end || "");
  const configuredDailyHours = whStart >= 0 && whEnd > whStart ? (whEnd - whStart) / 60 : 0;

  let workingDaysCount = 0;
  if (dateFrom && dateTo && isValidDateString(dateFrom) && isValidDateString(dateTo) && dateTo >= dateFrom) {
    const workingSet = new Set(academicConfig?.workingDays || [1, 2, 3, 4, 5, 6]);
    const holidaySet = new Set(
      (academicConfig?.holidays || []).filter((h) => h.status !== "Inactive").map((h) => h.date),
    );
    let cur = dateFrom;
    let guard = 0;
    while (cur <= dateTo && guard < 366) {
      guard += 1;
      if (workingSet.has(getDayOfWeek(cur)) && !holidaySet.has(cur)) {
        workingDaysCount += 1;
      }
      cur = addDaysToLocalDate(cur, 1);
    }
  } else {
    // Count distinct scheduled dates in range as minimum denominator only when custom range unset
    const uniqueDates = new Set(activeNonCancelled.map((a) => a.date));
    workingDaysCount = uniqueDates.size;
  }

  const activeLabCount = labs.filter((l) => l.status !== "Inactive").length;
  const totalAvailableLabHours = configuredDailyHours * workingDaysCount * activeLabCount;
  const utilizationPercent =
    configuredDailyHours > 0 && totalAvailableLabHours > 0
      ? Number((((totalScheduledLabMinutes / 60) / totalAvailableLabHours) * 100).toFixed(1))
      : null;

  return {
    totalSessions: activeNonCancelled.length,
    draftCount,
    cancelledCount,
    rescheduledCount,
    maintenanceAffectedCount,
    totalLabHours: Number((totalScheduledLabMinutes / 60).toFixed(2)),
    totalFacultyHours: Number((totalFacultyMinutes / 60).toFixed(2)),
    utilizationPercent,
    utilizationAvailable: utilizationPercent !== null,
    byDepartment: Object.entries(byDepartment).sort((a, b) => b[1] - a[1]),
    byLab: Object.entries(byLab).sort((a, b) => b[1] - a[1]),
    byFaculty: Object.entries(byFaculty).sort((a, b) => b[1] - a[1]),
    labUtilizationRows: labs.map((l) => {
      const scheduledHrs = Number((labHoursMap[l.id] || 0).toFixed(2));
      const capHrs = configuredDailyHours * workingDaysCount;
      return {
        labId: l.id,
        labName: l.name,
        scheduledHours: scheduledHrs,
        utilizationPercent:
          capHrs > 0 ? Number(((scheduledHrs / capHrs) * 100).toFixed(1)) : null,
      };
    }),
    facultyHoursRows: Object.entries(facultyHoursMap)
      .map(([name, hrs]) => ({ faculty: name, hours: Number(hrs.toFixed(2)) }))
      .sort((a, b) => b.hours - a.hours),
  };
}

/* ---------- CSV Import & Export ---------- */

export const TIMETABLE_CSV_TEMPLATE = [
  "Department,AcademicSession,Semester,AcademicYear,Division,Batch,Subject,Faculty,Laboratory,Date,StartTime,EndTime,ExpectedStudents,SessionType,Remarks",
  `Computer Engineering,2026–2027,Semester II,First Year,A,Batch 1,Programming Fundamentals,Prof. S. Kulkarni,CSE Lab 1,${addDaysToLocalDate(getLocalDateString(), 1)},15:15,17:15,25,Practical,Sample practical row`,
].join("\r\n");

function parseCsvLines(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(cell.trim());
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== "")) rows.push(row);
  }
  return rows;
}

export function parseAndValidateTimetableCsv(
  csvText,
  { existingAllocations = [], labs = [], academicConfig = createDefaultAcademicConfig(), currentUser = null } = {},
) {
  const rows = parseCsvLines(String(csvText || ""));
  if (rows.length < 2) {
    return { validRows: [], invalidRows: [{ rowNumber: 1, error: "CSV must include a header row and at least one data row." }] };
  }
  const headers = rows[0].map((h) => normalizeText(h));
  const colIdx = (aliases) => headers.findIndex((h) => aliases.includes(h));

  const idxDept = colIdx(["department"]);
  const idxSess = colIdx(["academicsession", "academic session", "session"]);
  const idxSem = colIdx(["semester"]);
  const idxYear = colIdx(["academicyear", "academic year", "year"]);
  const idxDiv = colIdx(["division"]);
  const idxBatch = colIdx(["batch"]);
  const idxSub = colIdx(["subject"]);
  const idxFac = colIdx(["faculty"]);
  const idxLab = colIdx(["laboratory", "lab"]);
  const idxDate = colIdx(["date"]);
  const idxStart = colIdx(["starttime", "start time", "start"]);
  const idxEnd = colIdx(["endtime", "end time", "end"]);
  const idxCount = colIdx(["expectedstudents", "expected student count", "students"]);
  const idxType = colIdx(["sessiontype", "session type", "type"]);
  const idxRemarks = colIdx(["remarks"]);

  if (idxLab < 0 || idxDate < 0 || idxStart < 0 || idxEnd < 0 || idxSub < 0 || idxFac < 0) {
    return {
      validRows: [],
      invalidRows: [{ rowNumber: 1, error: "Missing required CSV columns (Laboratory, Date, StartTime, EndTime, Subject, Faculty)." }],
    };
  }

  const validRows = [];
  const invalidRows = [];

  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    const rowNumber = i + 1;
    const rawDept = idxDept >= 0 ? r[idxDept] : "";
    const rawSess = idxSess >= 0 ? r[idxSess] : "";
    const rawSem = idxSem >= 0 ? r[idxSem] : "";
    const rawYear = idxYear >= 0 ? r[idxYear] : "";
    const rawDiv = idxDiv >= 0 ? r[idxDiv] : "";
    const rawBatch = idxBatch >= 0 ? r[idxBatch] : "";
    const rawSub = r[idxSub] || "";
    const rawFac = r[idxFac] || "";
    const rawLab = r[idxLab] || "";
    const rawDate = r[idxDate] || "";
    const rawStart = r[idxStart] || "";
    const rawEnd = r[idxEnd] || "";
    const rawCount = idxCount >= 0 ? r[idxCount] : "";
    const rawType = idxType >= 0 ? r[idxType] : "Practical";
    const rawRemarks = idxRemarks >= 0 ? r[idxRemarks] : "";

    const lab = labs.find(
      (l) => l.id === rawLab || normalizeText(l.name) === normalizeText(rawLab),
    );
    if (!lab) {
      invalidRows.push({ rowNumber, raw: r, error: `Unknown laboratory "${rawLab}".` });
      continue;
    }
    const dept = academicConfig.departments.find(
      (d) =>
        d.id === rawDept ||
        normalizeText(d.name) === normalizeText(rawDept || lab.department),
    );
    const sess = academicConfig.sessions.find(
      (s) => s.id === rawSess || normalizeText(s.label) === normalizeText(rawSess),
    ) || academicConfig.sessions.find((s) => s.status === "Active");
    const sem = academicConfig.semesters.find(
      (s) => s.id === rawSem || normalizeText(s.name) === normalizeText(rawSem),
    );
    const sub = academicConfig.subjects.find(
      (s) => s.id === rawSub || normalizeText(s.name) === normalizeText(rawSub),
    );
    const fac = demoProfiles.faculty.find(
      (f) => f.id === rawFac || normalizeText(f.name) === normalizeText(rawFac),
    );

    const candidate = {
      id: `LA-IMP-${Date.now().toString().slice(-4)}-${i}-${nextSeq()}`,
      academicSessionId: sess?.id || "",
      semesterId: sem?.id || "",
      departmentId: dept?.id || "",
      department: dept?.name || rawDept || lab.department,
      year: rawYear || sem?.yearLevel || "",
      division: rawDiv,
      batch: rawBatch,
      subjectId: sub?.id || "",
      subject: sub?.name || rawSub,
      facultyId: fac?.id || "",
      faculty: fac?.name || rawFac,
      labId: lab.id,
      date: rawDate,
      start: rawStart,
      end: rawEnd,
      expectedStudents: Number(rawCount) || 20,
      requiresComputers: sub ? Boolean(sub.requiresComputers) : true,
      sessionType: rawType || "Practical",
      status: "Draft",
      remarks: rawRemarks,
      createdByUserId: currentUser?.id || "USR-ADM-01",
    };

    // Validate against existing active allocations AND earlier valid rows inside the CSV (treated as active slots during intra-CSV conflict checks)!
    const simulatedValid = validRows.map((v) => ({ ...v, status: "Published" }));
    const err = validateAllocation(
      candidate,
      [...existingAllocations, ...simulatedValid],
      labs,
      { academicConfig, currentUser, allowHistoricalAdminEdit: false },
    );
    if (err) {
      invalidRows.push({ rowNumber, raw: r, error: err });
      continue;
    }
    validRows.push(candidate);
  }

  return { validRows, invalidRows };
}

export function applyRecurringSeriesEdit(
  allocationId,
  updates,
  existingAllocations = [],
  labs = [],
  currentUser,
  { scope = "single", academicConfig = null } = {},
) {
  const target = existingAllocations.find((a) => a.id === allocationId);
  if (!target) return { ok: false, error: "Allocation not found." };
  if (!canUserModifyAllocation(target, currentUser)) {
    return { ok: false, error: "Demonstration permission: You can only edit your own allocations." };
  }

  if (scope === "single" || !target.recurrenceSeriesId) {
    const res = saveAllocationRecord(
      { ...target, ...updates, id: target.id },
      existingAllocations,
      labs,
      currentUser,
      { academicConfig },
    );
    if (!res.ok) return res;
    return {
      ok: true,
      allocations: existingAllocations.map((a) =>
        a.id === target.id ? res.allocation : a,
      ),
      updatedItems: [res.allocation],
      notifications: res.notifications,
    };
  }

  // Series / Future update: preserve Completed & Cancelled sessions cleanly
  const now = new Date().toISOString();
  const inScopeIds = new Set(
    existingAllocations
      .filter((a) => {
        if (a.recurrenceSeriesId !== target.recurrenceSeriesId) return false;
        if (isCompletedAllocation(a) || isCancelledAllocation(a)) return false;
        if (scope === "future" && a.date < target.date) return false;
        return canUserModifyAllocation(a, currentUser);
      })
      .map((a) => a.id),
  );

  if (!inScopeIds.size) {
    return { ok: false, error: "No editable future or series sessions found." };
  }

  // Validate every target session first against untouched sessions
  const untouched = existingAllocations.filter((a) => !inScopeIds.has(a.id));
  const updatedBatch = [];
  for (const item of existingAllocations) {
    if (!inScopeIds.has(item.id)) continue;
    const candidate = {
      ...item,
      ...updates,
      id: item.id,
      date: scope === "single" ? updates.date || item.date : item.date,
    };
    const err = validateAllocation(candidate, [...untouched, ...updatedBatch], labs, {
      academicConfig,
      currentUser,
    });
    if (err) {
      return { ok: false, error: `Conflict on ${item.date}: ${err}` };
    }
    const [migrated] = migrateAllocationsData(
      [
        {
          ...candidate,
          updatedAt: now,
          changeHistory: [
            ...(item.changeHistory || []),
            {
              id: `ACH-${Date.now().toString(36)}-${nextSeq()}`,
              action: "Series updated",
              actorUserId: currentUser.id,
              actorName: currentUser.name,
              timestamp: now,
              summary: `${candidate.subject} · ${candidate.date} ${candidate.start}–${candidate.end}`,
            },
          ],
        },
      ],
      academicConfig,
      labs,
      demoProfiles.faculty,
    );
    updatedBatch.push(migrated);
  }

  const byId = new Map(updatedBatch.map((u) => [u.id, u]));
  const notifications = updatedBatch.flatMap((u) =>
    isPublishedAllocation(u) ? buildAllocationNotifications(u, "rescheduled", { labs, reason: "Series schedule updated" }) : [],
  );

  return {
    ok: true,
    allocations: existingAllocations.map((a) => byId.get(a.id) || a),
    updatedItems: updatedBatch,
    notifications,
  };
}

export function generateTimetableCsv(allocations = [], { labs = [] } = {}) {
  const headers = [
    "Allocation ID",
    "Date",
    "Start Time",
    "End Time",
    "Laboratory",
    "Department",
    "Academic Year",
    "Division",
    "Batch",
    "Subject",
    "Faculty",
    "Session Type",
    "Expected Students",
    "Status",
    "Remarks",
  ];
  const rows = allocations.map((a) => {
    const lab = labs.find((l) => l.id === a.labId);
    return [
      a.id,
      a.date,
      a.start,
      a.end,
      lab?.name || a.labId,
      a.department || lab?.department || "",
      a.year,
      a.division,
      a.batch,
      a.subject,
      a.faculty,
      a.sessionType || "Practical",
      a.expectedStudents ?? "",
      a.status || "Published",
      a.cancellationReason || a.reschedulingReason || a.remarks || "",
    ];
  });
  return [headers, ...rows]
    .map((r) => r.map(escapeCsvCell).join(","))
    .join("\r\n");
}
