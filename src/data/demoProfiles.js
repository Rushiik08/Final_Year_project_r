/**
 * Minimal demonstration user profiles with stable user IDs for ownership
 * tracking and notification routing.
 * Note: This is a frontend preview selector — NOT institutional authentication.
 */

export const demoProfiles = {
  admin: [
    {
      id: "USR-ADM-01",
      role: "admin",
      name: "Campus Administrator",
      label: "Administrator · Server room manager",
      department: "IT & Infrastructure",
      initials: "AD",
    },
  ],
  faculty: [
    {
      id: "USR-FAC-01",
      facultyId: "FAC-201",
      role: "faculty",
      name: "Prof. S. Kulkarni",
      label: "Faculty · Computer Engineering",
      departmentId: "DEPT-COMP",
      department: "Computer Engineering",
      initials: "SK",
    },
    {
      id: "USR-FAC-02",
      facultyId: "FAC-202",
      role: "faculty",
      name: "Prof. R. Joshi",
      label: "Faculty · E&TC Engineering",
      departmentId: "DEPT-ETC",
      department: "Electronics & Telecommunication",
      initials: "RJ",
    },
  ],
  student: [
    {
      id: "USR-STU-01",
      studentId: "I2IT-2026-FE-014",
      role: "student",
      name: "Aarav Sharma",
      label: "Student · FE Comp (Div A · Batch 1)",
      departmentId: "DEPT-COMP",
      department: "Computer Engineering",
      academicSessionId: "ACAD-2026-27",
      semesterId: "SEM-II",
      year: "First Year",
      divisionId: "DIV-A",
      division: "A",
      batchId: "BAT-1",
      batch: "Batch 1",
      initials: "AS",
    },
    {
      id: "USR-STU-02",
      studentId: "I2IT-2023-IT-042",
      role: "student",
      name: "Priya Patil",
      label: "Student · BE IT (Div A · Batch 1)",
      departmentId: "DEPT-IT",
      department: "Information Technology",
      academicSessionId: "ACAD-2026-27",
      semesterId: "SEM-VIII",
      year: "Fourth Year",
      divisionId: "DIV-A",
      division: "A",
      batchId: "BAT-1",
      batch: "Batch 1",
      initials: "PP",
    },
  ],
  visitor: [
    {
      id: "USR-PUB-01",
      role: "visitor",
      name: "Campus Visitor",
      label: "Public Access",
      department: "Public",
      initials: "VS",
    },
  ],
};

export function getDefaultProfileForRole(role) {
  return demoProfiles[role]?.[0] || demoProfiles.visitor[0];
}

export function getProfileById(userId) {
  for (const list of Object.values(demoProfiles)) {
    const found = list.find((u) => u.id === userId);
    if (found) return found;
  }
  return null;
}
