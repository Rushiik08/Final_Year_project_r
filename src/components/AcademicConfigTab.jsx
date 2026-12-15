import { useState } from "react";
import {
  BookOpen,
  Calendar,
  Clock,
  Layers,
  Plus,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { ACADEMIC_YEAR_LEVELS, WEEKDAYS } from "../data/academicConfig.js";
import { demoProfiles } from "../data/demoProfiles.js";
import { normalizeText } from "../utils/allocations.js";

export default function AcademicConfigTab({
  academicConfig,
  allocations = [],
  facultyUsers = [],
  onUpdateConfig,
  onNotify,
}) {
  const facultyOptions =
    Array.isArray(facultyUsers) && facultyUsers.length > 0
      ? facultyUsers.map((f) => ({ ...f, name: f.fullName || f.name }))
      : demoProfiles.faculty;
  const [subTab, setSubTab] = useState("structure"); // 'structure' | 'subjects' | 'calendar'
  const [error, setError] = useState("");

  // Department form
  const [deptName, setDeptName] = useState("");
  const [deptCode, setDeptCode] = useState("");
  const [deptProg, setDeptProg] = useState("");

  // Academic Session form
  const [sessLabel, setSessLabel] = useState("");
  const [sessStart, setSessStart] = useState("2026-07-01");
  const [sessEnd, setSessEnd] = useState("2027-06-30");

  // Semester form
  const [semName, setSemName] = useState("");
  const [semSessionId, setSemSessionId] = useState(
    academicConfig.sessions[0]?.id || "",
  );
  const [semYearLevel, setSemYearLevel] = useState(ACADEMIC_YEAR_LEVELS[0]);
  const [semStart, setSemStart] = useState("2026-07-01");
  const [semEnd, setSemEnd] = useState("2027-06-30");

  // Division & Batch forms
  const [divName, setDivName] = useState("");
  const [batchName, setBatchName] = useState("");

  // Subject form
  const [subCode, setSubCode] = useState("");
  const [subName, setSubName] = useState("");
  const [subDeptId, setSubDeptId] = useState(
    academicConfig.departments[0]?.id || "",
  );
  const [subYear, setSubYear] = useState(ACADEMIC_YEAR_LEVELS[0]);
  const [subSemId, setSubSemId] = useState(
    academicConfig.semesters[0]?.id || "",
  );
  const [subReqPc, setSubReqPc] = useState(true);
  const [subFacultyIds, setSubFacultyIds] = useState([]);

  // Calendar / Holiday / Slot forms
  const [holDate, setHolDate] = useState("");
  const [holName, setHolName] = useState("");
  const [slotLabel, setSlotLabel] = useState("");
  const [slotStart, setSlotStart] = useState("08:00");
  const [slotEnd, setSlotEnd] = useState("10:00");

  const saveConfig = async (next, summary) => {
    setError("");
    const res = await onUpdateConfig(next, summary);
    if (res && !res.ok) {
      setError(res.error || "Failed to update academic configuration.");
      return;
    }
    onNotify?.(summary);
  };

  const isReferencedByAllocation = (predicate) => allocations.some(predicate);

  const handleAddDepartment = (e) => {
    e.preventDefault();
    const clean = deptName.trim();
    if (!clean || !deptCode.trim()) {
      setError("Enter both department name and code.");
      return;
    }
    if (
      academicConfig.departments.some(
        (d) =>
          normalizeText(d.name) === normalizeText(clean) ||
          normalizeText(d.code) === normalizeText(deptCode),
      )
    ) {
      setError("Department with that name or code already exists.");
      return;
    }
    const next = {
      ...academicConfig,
      departments: [
        ...academicConfig.departments,
        {
          id: `DEPT-${deptCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "")}-${academicConfig.departments.length + 1}`,
          code: deptCode.trim().toUpperCase(),
          name: clean,
          programme: deptProg.trim() || `B.E. ${clean}`,
          status: "Active",
        },
      ],
    };
    saveConfig(next, `Added department "${clean}".`);
    setDeptName("");
    setDeptCode("");
    setDeptProg("");
  };

  const toggleEntityStatus = (collectionKey, id, label) => {
    const updated = academicConfig[collectionKey].map((item) =>
      item.id !== id
        ? item
        : { ...item, status: item.status === "Inactive" ? "Active" : "Inactive" },
    );
    saveConfig(
      { ...academicConfig, [collectionKey]: updated },
      `Updated status for ${label}.`,
    );
  };

  const removeIfUnreferenced = (collectionKey, id, label, checkFn) => {
    if (isReferencedByAllocation(checkFn)) {
      setError(
        `Cannot delete "${label}" because existing timetable allocations reference it. Deactivate it instead.`,
      );
      return;
    }
    saveConfig(
      {
        ...academicConfig,
        [collectionKey]: academicConfig[collectionKey].filter((item) => item.id !== id),
      },
      `Removed unused record "${label}".`,
    );
  };

  const handleAddSession = (e) => {
    e.preventDefault();
    const clean = sessLabel.trim();
    if (!clean || !sessStart || !sessEnd || sessEnd < sessStart) {
      setError("Enter a valid academic session label and start/end date range.");
      return;
    }
    if (
      academicConfig.sessions.some(
        (s) => normalizeText(s.label) === normalizeText(clean),
      )
    ) {
      setError("Academic session already exists.");
      return;
    }
    saveConfig(
      {
        ...academicConfig,
        sessions: [
          ...academicConfig.sessions,
          {
            id: `ACAD-${clean.replace(/[^0-9A-Za-z]/g, "-")}`,
            label: clean,
            startDate: sessStart,
            endDate: sessEnd,
            status: "Active",
          },
        ],
      },
      `Added academic session ${clean}.`,
    );
    setSessLabel("");
  };

  const handleAddSemester = (e) => {
    e.preventDefault();
    const clean = semName.trim();
    if (!clean || !semSessionId || !semStart || !semEnd || semEnd < semStart) {
      setError("Provide semester name, session, and valid date bounds.");
      return;
    }
    if (
      academicConfig.semesters.some(
        (s) =>
          normalizeText(s.name) === normalizeText(clean) &&
          s.academicSessionId === semSessionId,
      )
    ) {
      setError("Semester already exists in this academic session.");
      return;
    }
    saveConfig(
      {
        ...academicConfig,
        semesters: [
          ...academicConfig.semesters,
          {
            id: `SEM-${academicConfig.semesters.length + 1}-${clean.replace(/[^A-Z0-9]/gi, "").toUpperCase()}`,
            name: clean,
            academicSessionId: semSessionId,
            yearLevel: semYearLevel,
            startDate: semStart,
            endDate: semEnd,
            status: "Active",
          },
        ],
      },
      `Configured ${clean}.`,
    );
    setSemName("");
  };

  const handleAddDivision = (e) => {
    e.preventDefault();
    const clean = divName.trim().toUpperCase();
    if (!clean) return;
    if (
      academicConfig.divisions.some(
        (d) => normalizeText(d.name) === normalizeText(clean),
      )
    ) {
      setError(`Division "${clean}" already exists.`);
      return;
    }
    saveConfig(
      {
        ...academicConfig,
        divisions: [
          ...academicConfig.divisions,
          { id: `DIV-${clean}`, name: clean, status: "Active" },
        ],
      },
      `Added Division ${clean}.`,
    );
    setDivName("");
  };

  const handleAddBatch = (e) => {
    e.preventDefault();
    const clean = batchName.trim();
    if (!clean) return;
    if (
      academicConfig.batches.some(
        (b) => normalizeText(b.name) === normalizeText(clean),
      ) ||
      normalizeText(clean) === "all batches"
    ) {
      setError(`Batch "${clean}" already exists or is reserved.`);
      return;
    }
    saveConfig(
      {
        ...academicConfig,
        batches: [
          ...academicConfig.batches,
          {
            id: `BAT-${clean.replace(/[^A-Za-z0-9]/g, "").toUpperCase()}`,
            name: clean,
            status: "Active",
          },
        ],
      },
      `Added practical batch "${clean}".`,
    );
    setBatchName("");
  };

  const handleAddSubject = (e) => {
    e.preventDefault();
    const cleanName = subName.trim();
    const cleanCode = subCode.trim().toUpperCase();
    if (!cleanName || !cleanCode || !subDeptId) {
      setError("Enter subject code, name, and department.");
      return;
    }
    if (
      academicConfig.subjects.some(
        (s) =>
          normalizeText(s.code) === normalizeText(cleanCode) ||
          (normalizeText(s.name) === normalizeText(cleanName) &&
            s.departmentId === subDeptId &&
            s.year === subYear),
      )
    ) {
      setError("Duplicate subject code or name in this department/year.");
      return;
    }
    saveConfig(
      {
        ...academicConfig,
        subjects: [
          ...academicConfig.subjects,
          {
            id: `SUB-${cleanCode}`,
            code: cleanCode,
            name: cleanName,
            departmentId: subDeptId,
            year: subYear,
            semesterId: subSemId,
            requiresComputers: subReqPc,
            assignedFacultyIds: subFacultyIds,
            status: "Active",
          },
        ],
      },
      `Added subject ${cleanCode} · ${cleanName}.`,
    );
    setSubCode("");
    setSubName("");
    setSubFacultyIds([]);
  };

  const toggleSubjectFaculty = (subjectId, facultyId) => {
    const nextSubs = academicConfig.subjects.map((sub) => {
      if (sub.id !== subjectId) return sub;
      const cur = new Set(sub.assignedFacultyIds || []);
      if (cur.has(facultyId)) cur.delete(facultyId);
      else cur.add(facultyId);
      return { ...sub, assignedFacultyIds: Array.from(cur) };
    });
    saveConfig(
      { ...academicConfig, subjects: nextSubs },
      "Updated subject faculty assignment.",
    );
  };

  const toggleWorkingDay = (dayNum) => {
    const cur = new Set(academicConfig.workingDays || []);
    if (cur.has(dayNum)) cur.delete(dayNum);
    else cur.add(dayNum);
    saveConfig(
      { ...academicConfig, workingDays: Array.from(cur).sort((a, b) => a - b) },
      "Updated configured working days.",
    );
  };

  const handleAddHoliday = (e) => {
    e.preventDefault();
    if (!holDate || !holName.trim()) {
      setError("Enter both holiday date and name.");
      return;
    }
    if (academicConfig.holidays.some((h) => h.date === holDate)) {
      setError(`A holiday is already configured for ${holDate}.`);
      return;
    }
    saveConfig(
      {
        ...academicConfig,
        holidays: [
          ...academicConfig.holidays,
          {
            id: `HOL-${holDate}`,
            date: holDate,
            name: holName.trim(),
            status: "Active",
          },
        ],
      },
      `Added holiday ${holName.trim()} (${holDate}).`,
    );
    setHolDate("");
    setHolName("");
  };

  const handleAddSlot = (e) => {
    e.preventDefault();
    if (!slotStart || !slotEnd || slotEnd <= slotStart) {
      setError("Time slot end must be later than start time.");
      return;
    }
    if (
      academicConfig.timeSlots.some(
        (t) => t.start === slotStart && t.end === slotEnd,
      )
    ) {
      setError("A practical slot for this exact window already exists.");
      return;
    }
    const label = slotLabel.trim() || `${slotStart}–${slotEnd}`;
    saveConfig(
      {
        ...academicConfig,
        timeSlots: [
          ...academicConfig.timeSlots,
          {
            id: `SLT-${academicConfig.timeSlots.length + 1}`,
            label,
            start: slotStart,
            end: slotEnd,
            status: "Active",
          },
        ].sort((a, b) => a.start.localeCompare(b.start)),
      },
      `Added time slot ${label}.`,
    );
    setSlotLabel("");
  };

  return (
    <div className="sr-section-stack">
      <div className="sr-tabs" role="tablist" aria-label="Academic configuration sections">
        <button
          type="button"
          className={`sr-tab ${subTab === "structure" ? "active" : ""}`}
          onClick={() => setSubTab("structure")}
        >
          <Layers size={14} /> Sessions, Depts & Batches
        </button>
        <button
          type="button"
          className={`sr-tab ${subTab === "subjects" ? "active" : ""}`}
          onClick={() => setSubTab("subjects")}
        >
          <BookOpen size={14} /> Subjects & Faculty Mapping
        </button>
        <button
          type="button"
          className={`sr-tab ${subTab === "calendar" ? "active" : ""}`}
          onClick={() => setSubTab("calendar")}
        >
          <Calendar size={14} /> Working Days, Holidays & Slots
        </button>
      </div>

      {error && (
        <div className="form-error" role="alert">
          <ShieldAlert size={14} /> {error}
        </div>
      )}

      {subTab === "structure" && (
        <div className="sr-two-col">
          {/* Academic Sessions & Semesters */}
          <section className="panel sr-section-stack">
            <div>
              <span className="eyebrow">Academic cycle</span>
              <h3>Academic Sessions (vs Year Levels)</h3>
            </div>
            <form className="config-inline-form" onSubmit={handleAddSession}>
              <input
                value={sessLabel}
                onChange={(e) => setSessLabel(e.target.value)}
                placeholder="e.g. 2027–2028"
                aria-label="Session label"
              />
              <input
                type="date"
                value={sessStart}
                onChange={(e) => setSessStart(e.target.value)}
                aria-label="Session start"
              />
              <input
                type="date"
                value={sessEnd}
                onChange={(e) => setSessEnd(e.target.value)}
                aria-label="Session end"
              />
              <button type="submit" className="primary-button">
                <Plus size={14} /> Add
              </button>
            </form>
            <div className="config-list">
              {academicConfig.sessions.map((s) => (
                <div className="config-row" key={s.id}>
                  <div>
                    <strong>{s.label}</strong>
                    <small>{s.startDate} to {s.endDate} · {s.id}</small>
                  </div>
                  <div className="table-row-actions">
                    <button
                      type="button"
                      className="row-button"
                      onClick={() => toggleEntityStatus("sessions", s.id, s.label)}
                    >
                      {s.status === "Inactive" ? "Activate" : "Deactivate"}
                    </button>
                    <button
                      type="button"
                      className="row-button cancel-action"
                      onClick={() =>
                        removeIfUnreferenced("sessions", s.id, s.label, (a) => a.academicSessionId === s.id)
                      }
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="config-divider">
              <span className="eyebrow">Term dates</span>
              <h3>Semesters</h3>
            </div>
            <form className="config-inline-form" onSubmit={handleAddSemester}>
              <input
                value={semName}
                onChange={(e) => setSemName(e.target.value)}
                placeholder="Semester VIII"
              />
              <select
                value={semSessionId}
                onChange={(e) => setSemSessionId(e.target.value)}
              >
                {academicConfig.sessions.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
              <select
                value={semYearLevel}
                onChange={(e) => setSemYearLevel(e.target.value)}
              >
                {ACADEMIC_YEAR_LEVELS.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
              <input type="date" value={semStart} onChange={(e) => setSemStart(e.target.value)} />
              <input type="date" value={semEnd} onChange={(e) => setSemEnd(e.target.value)} />
              <button type="submit" className="primary-button">
                <Plus size={14} /> Add
              </button>
            </form>
            <div className="config-list">
              {academicConfig.semesters.map((sem) => (
                <div className="config-row" key={sem.id}>
                  <div>
                    <strong>{sem.name} ({sem.yearLevel})</strong>
                    <small>{sem.startDate} → {sem.endDate} · {sem.status}</small>
                  </div>
                  <div className="table-row-actions">
                    <button
                      type="button"
                      className="row-button"
                      onClick={() => toggleEntityStatus("semesters", sem.id, sem.name)}
                    >
                      {sem.status === "Inactive" ? "Activate" : "Deactivate"}
                    </button>
                    <button
                      type="button"
                      className="row-button cancel-action"
                      onClick={() =>
                        removeIfUnreferenced("semesters", sem.id, sem.name, (a) => a.semesterId === sem.id)
                      }
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Departments, Divisions & Batches */}
          <section className="panel sr-section-stack">
            <div>
              <span className="eyebrow">Academic units</span>
              <h3>Departments & Programmes</h3>
            </div>
            <form className="config-inline-form" onSubmit={handleAddDepartment}>
              <input
                value={deptCode}
                onChange={(e) => setDeptCode(e.target.value)}
                placeholder="Code (AIDS)"
              />
              <input
                value={deptName}
                onChange={(e) => setDeptName(e.target.value)}
                placeholder="Department name"
              />
              <input
                value={deptProg}
                onChange={(e) => setDeptProg(e.target.value)}
                placeholder="Programme (B.E. ...)"
              />
              <button type="submit" className="primary-button">
                <Plus size={14} /> Add
              </button>
            </form>
            <div className="config-list">
              {academicConfig.departments.map((d) => (
                <div className="config-row" key={d.id}>
                  <div>
                    <strong>{d.name} ({d.code})</strong>
                    <small>{d.programme} · {d.status}</small>
                  </div>
                  <div className="table-row-actions">
                    <button
                      type="button"
                      className="row-button"
                      onClick={() => toggleEntityStatus("departments", d.id, d.name)}
                    >
                      {d.status === "Inactive" ? "Activate" : "Deactivate"}
                    </button>
                    <button
                      type="button"
                      className="row-button cancel-action"
                      onClick={() =>
                        removeIfUnreferenced(
                          "departments",
                          d.id,
                          d.name,
                          (a) => a.departmentId === d.id || normalizeText(a.department) === normalizeText(d.name),
                        )
                      }
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="config-divider">
              <span className="eyebrow">Class cohorts</span>
              <h3>Divisions & Practical Batches</h3>
            </div>
            <div className="sr-two-col">
              <div>
                <form className="config-inline-form" onSubmit={handleAddDivision}>
                  <input
                    value={divName}
                    onChange={(e) => setDivName(e.target.value)}
                    placeholder="Div (C)"
                  />
                  <button type="submit" className="primary-button">
                    <Plus size={14} /> Div
                  </button>
                </form>
                <div className="config-list">
                  {academicConfig.divisions.map((div) => (
                    <div className="config-row" key={div.id}>
                      <strong>Division {div.name} ({div.status})</strong>
                      <div className="table-row-actions">
                        <button
                          type="button"
                          className="row-button"
                          onClick={() => toggleEntityStatus("divisions", div.id, div.name)}
                        >
                          {div.status === "Inactive" ? "Enable" : "Disable"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <form className="config-inline-form" onSubmit={handleAddBatch}>
                  <input
                    value={batchName}
                    onChange={(e) => setBatchName(e.target.value)}
                    placeholder="Batch (A3)"
                  />
                  <button type="submit" className="primary-button">
                    <Plus size={14} /> Batch
                  </button>
                </form>
                <div className="config-list">
                  {academicConfig.batches.map((b) => (
                    <div className="config-row" key={b.id}>
                      <strong>{b.name} ({b.status})</strong>
                      <div className="table-row-actions">
                        <button
                          type="button"
                          className="row-button"
                          onClick={() => toggleEntityStatus("batches", b.id, b.name)}
                        >
                          {b.status === "Inactive" ? "Enable" : "Disable"}
                        </button>
                        <button
                          type="button"
                          className="row-button cancel-action"
                          onClick={() =>
                            removeIfUnreferenced(
                              "batches",
                              b.id,
                              b.name,
                              (a) => a.batchId === b.id || normalizeText(a.batch) === normalizeText(b.name),
                            )
                          }
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      {subTab === "subjects" && (
        <section className="panel sr-section-stack">
          <div>
            <span className="eyebrow">Curriculum catalog</span>
            <h3>Subjects & Faculty Teaching Assignments</h3>
          </div>
          <form className="inventory-form-grid" onSubmit={handleAddSubject}>
            <label>
              Subject code *
              <input
                value={subCode}
                onChange={(e) => setSubCode(e.target.value)}
                placeholder="e.g. CSL402"
              />
            </label>
            <label>
              Subject name *
              <input
                value={subName}
                onChange={(e) => setSubName(e.target.value)}
                placeholder="e.g. Distributed Systems Lab"
              />
            </label>
            <label>
              Department *
              <select value={subDeptId} onChange={(e) => setSubDeptId(e.target.value)}>
                {academicConfig.departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </label>
            <label>
              Academic year level
              <select value={subYear} onChange={(e) => setSubYear(e.target.value)}>
                {ACADEMIC_YEAR_LEVELS.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </label>
            <label>
              Semester
              <select value={subSemId} onChange={(e) => setSubSemId(e.target.value)}>
                {academicConfig.semesters.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.yearLevel})</option>
                ))}
              </select>
            </label>
            <label className="history-toggle">
              <input
                type="checkbox"
                checked={subReqPc}
                onChange={(e) => setSubReqPc(e.target.checked)}
              />
              <span>Requires computer workstations</span>
            </label>
            <div className="inventory-full-span">
              <span className="eyebrow">Assign Faculty</span>
              <div className="faculty-assign-pills">
                {facultyOptions.map((f) => {
                  const active = subFacultyIds.includes(f.id);
                  return (
                    <label key={f.id} className="history-toggle">
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() =>
                          setSubFacultyIds((prev) =>
                            active ? prev.filter((id) => id !== f.id) : [...prev, f.id],
                          )
                        }
                      />
                      <span>{f.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <div>
              <button type="submit" className="primary-button">
                <Plus size={14} /> Add Subject
              </button>
            </div>
          </form>

          <div className="table-scroll">
            <table className="pc-inventory-table">
              <thead>
                <tr>
                  <th>Code & Subject</th>
                  <th>Department & Year</th>
                  <th>PC Req</th>
                  <th>Assigned Faculty</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {academicConfig.subjects.map((sub) => {
                  const dept = academicConfig.departments.find((d) => d.id === sub.departmentId);
                  return (
                    <tr key={sub.id} className={sub.status === "Inactive" ? "row-decommissioned" : ""}>
                      <td>
                        <strong>{sub.name}</strong>
                        <small>{sub.code} · {sub.id}</small>
                      </td>
                      <td>
                        {dept?.name || sub.departmentId}
                        <small>{sub.year}</small>
                      </td>
                      <td>{sub.requiresComputers ? "Yes (1:1 PC)" : "Floor seats"}</td>
                      <td>
                        <div className="faculty-assign-pills">
                          {facultyOptions.map((f) => (
                            <label key={f.id} className="history-toggle">
                              <input
                                type="checkbox"
                                checked={(sub.assignedFacultyIds || []).includes(f.id)}
                                onChange={() => toggleSubjectFaculty(sub.id, f.id)}
                              />
                              <span>{f.name}</span>
                            </label>
                          ))}
                        </div>
                      </td>
                      <td>
                        <div className="table-row-actions">
                          <button
                            type="button"
                            className="row-button"
                            onClick={() => toggleEntityStatus("subjects", sub.id, sub.name)}
                          >
                            {sub.status === "Inactive" ? "Activate" : "Deactivate"}
                          </button>
                          <button
                            type="button"
                            className="row-button cancel-action"
                            onClick={() =>
                              removeIfUnreferenced(
                                "subjects",
                                sub.id,
                                sub.name,
                                (a) => a.subjectId === sub.id || normalizeText(a.subject) === normalizeText(sub.name),
                              )
                            }
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {subTab === "calendar" && (
        <div className="sr-two-col">
          <section className="panel sr-section-stack">
            <div>
              <span className="eyebrow">Institutional schedule bounds</span>
              <h3>Working Days & Operating Hours</h3>
            </div>
            <div className="weekday-chips">
              {WEEKDAYS.map((w) => {
                const active = (academicConfig.workingDays || []).includes(w.day);
                return (
                  <button
                    key={w.day}
                    type="button"
                    className={`weekday-chip ${active ? "selected" : ""}`}
                    onClick={() => toggleWorkingDay(w.day)}
                  >
                    {w.short}
                  </button>
                );
              })}
            </div>
            <div className="inventory-form-grid">
              <label>
                Daily start hour
                <input
                  type="time"
                  value={academicConfig.workingHours?.start || "08:00"}
                  onChange={(e) =>
                    saveConfig(
                      {
                        ...academicConfig,
                        workingHours: {
                          ...(academicConfig.workingHours || {}),
                          start: e.target.value,
                        },
                      },
                      "Updated lab opening hour.",
                    )
                  }
                />
              </label>
              <label>
                Daily closing hour
                <input
                  type="time"
                  value={academicConfig.workingHours?.end || "19:00"}
                  onChange={(e) =>
                    saveConfig(
                      {
                        ...academicConfig,
                        workingHours: {
                          ...(academicConfig.workingHours || {}),
                          end: e.target.value,
                        },
                      },
                      "Updated lab closing hour.",
                    )
                  }
                />
              </label>
            </div>

            <div className="config-divider">
              <span className="eyebrow">Non-instructional dates</span>
              <h3>Holidays</h3>
            </div>
            <form className="config-inline-form" onSubmit={handleAddHoliday}>
              <input
                type="date"
                value={holDate}
                onChange={(e) => setHolDate(e.target.value)}
                aria-label="Holiday date"
              />
              <input
                value={holName}
                onChange={(e) => setHolName(e.target.value)}
                placeholder="Holiday name"
              />
              <button type="submit" className="primary-button">
                <Plus size={14} /> Add Holiday
              </button>
            </form>
            <div className="config-list">
              {academicConfig.holidays.map((h) => (
                <div className="config-row" key={h.id}>
                  <div>
                    <strong>{h.name}</strong>
                    <small>{h.date} · {h.status}</small>
                  </div>
                  <button
                    type="button"
                    className="row-button"
                    onClick={() => toggleEntityStatus("holidays", h.id, h.name)}
                  >
                    {h.status === "Inactive" ? "Activate" : "Deactivate"}
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section className="panel sr-section-stack">
            <div>
              <span className="eyebrow">Timetable grid rows</span>
              <h3><Clock size={14} /> Practical Time Slots</h3>
            </div>
            <form className="config-inline-form" onSubmit={handleAddSlot}>
              <input
                value={slotLabel}
                onChange={(e) => setSlotLabel(e.target.value)}
                placeholder="Slot label (optional)"
              />
              <input
                type="time"
                value={slotStart}
                onChange={(e) => setSlotStart(e.target.value)}
              />
              <input
                type="time"
                value={slotEnd}
                onChange={(e) => setSlotEnd(e.target.value)}
              />
              <button type="submit" className="primary-button">
                <Plus size={14} /> Add Slot
              </button>
            </form>
            <div className="config-list">
              {academicConfig.timeSlots.map((slot) => (
                <div className="config-row" key={slot.id}>
                  <div>
                    <strong>{slot.label}</strong>
                    <small>{slot.start} – {slot.end} · {slot.status}</small>
                  </div>
                  <div className="table-row-actions">
                    <button
                      type="button"
                      className="row-button"
                      onClick={() => toggleEntityStatus("timeSlots", slot.id, slot.label)}
                    >
                      {slot.status === "Inactive" ? "Activate" : "Deactivate"}
                    </button>
                    <button
                      type="button"
                      className="row-button cancel-action"
                      onClick={() =>
                        removeIfUnreferenced(
                          "timeSlots",
                          slot.id,
                          slot.label,
                          (a) => a.start === slot.start && a.end === slot.end,
                        )
                      }
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
