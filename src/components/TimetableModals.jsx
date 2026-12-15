import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Download,
  Repeat,
  Upload,
  X,
} from "lucide-react";
import {
  ACADEMIC_YEAR_LEVELS,
  SESSION_TYPES,
  WEEKDAYS,
} from "../data/academicConfig.js";
import { demoProfiles } from "../data/demoProfiles.js";
import { getLocalDateString } from "../utils/date.js";
import {
  TIMETABLE_CSV_TEMPLATE,
  getLabAvailabilitySummary,
  parseAndValidateTimetableCsv,
  previewRecurringSeries,
} from "../utils/allocations.js";

function triggerDownload(filename, text) {
  const blob = new Blob([text], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function AllocationFormModal({
  currentUser,
  academicConfig,
  labs,
  allocations,
  infraState,
  tickets,
  facultyUsers = [],
  initialData = null, // { id?, labId?, date?, start?, end? }
  onClose,
  onSaveSingle,
  onSaveSeries,
  onUpdateSeries,
}) {
  const facultyOptions = useMemo(() => {
    if (Array.isArray(facultyUsers) && facultyUsers.length > 0) {
      return facultyUsers.map((f) => ({
        ...f,
        name: f.fullName || f.name,
      }));
    }
    return demoProfiles.faculty;
  }, [facultyUsers]);
  const isAdmin = currentUser.role === "admin";
  const existing = initialData?.id
    ? allocations.find((a) => a.id === initialData.id) || initialData
    : null;
  const isEdit = Boolean(existing?.id);
  const isSeriesEdit = Boolean(isEdit && existing?.recurrenceSeriesId);

  const activeSessions = academicConfig.sessions.filter((s) => s.status !== "Inactive");
  const activeDepts = academicConfig.departments.filter((d) => d.status !== "Inactive");
  const activeDivs = academicConfig.divisions.filter((d) => d.status !== "Inactive");
  const activeBatches = academicConfig.batches.filter((b) => b.status !== "Inactive");

  const defaultDept =
    activeDepts.find((d) => d.id === currentUser.departmentId) || activeDepts[0];
  const defaultSession = activeSessions[0] || academicConfig.sessions[0];

  const [sessionId, setSessionId] = useState(
    existing?.academicSessionId || defaultSession?.id || "",
  );
  const [semesterId, setSemesterId] = useState(existing?.semesterId || "");
  const [departmentId, setDepartmentId] = useState(
    existing?.departmentId || defaultDept?.id || "",
  );
  const [year, setYear] = useState(existing?.year || ACADEMIC_YEAR_LEVELS[0]);
  const [divisionId, setDivisionId] = useState(
    existing?.divisionId || activeDivs[0]?.id || "DIV-A",
  );
  const [batch, setBatch] = useState(existing?.batch || "All batches");
  const [subjectId, setSubjectId] = useState(existing?.subjectId || "");
  const [customSubject, setCustomSubject] = useState(existing?.subject || "");
  const [facultyId, setFacultyId] = useState(
    isAdmin ? existing?.facultyId || facultyOptions[0]?.id || "" : currentUser.id,
  );
  const [sessionType, setSessionType] = useState(existing?.sessionType || "Practical");
  const [date, setDate] = useState(
    existing?.date || initialData?.date || getLocalDateString(),
  );
  const [start, setStart] = useState(existing?.start || initialData?.start || "09:00");
  const [end, setEnd] = useState(existing?.end || initialData?.end || "11:00");
  const [labId, setLabId] = useState(existing?.labId || initialData?.labId || labs[0]?.id || "");
  const [expectedStudents, setExpectedStudents] = useState(
    existing?.expectedStudents ?? 20,
  );
  const [remarks, setRemarks] = useState(existing?.remarks || "");

  // Recurring mode state
  const [isRecurring, setIsRecurring] = useState(false);
  const [seriesStart, setSeriesStart] = useState(date);
  const [seriesEnd, setSeriesEnd] = useState(date);
  const [daysOfWeek, setDaysOfWeek] = useState([1]);
  const [seriesPreview, setSeriesPreview] = useState(null);
  const [editScope, setEditScope] = useState("single");
  const [error, setError] = useState("");

  const availableSemesters = useMemo(
    () =>
      academicConfig.semesters.filter(
        (s) =>
          s.status !== "Inactive" &&
          (!sessionId || s.academicSessionId === sessionId),
      ),
    [academicConfig.semesters, sessionId],
  );

  const resolvedSemesterId =
    availableSemesters.some((s) => s.id === semesterId)
      ? semesterId
      : availableSemesters.find((s) => s.yearLevel === year)?.id ||
        availableSemesters[0]?.id ||
        "";

  const filteredSubjects = useMemo(
    () =>
      academicConfig.subjects.filter((s) => {
        if (s.status === "Inactive") return false;
        if (departmentId && s.departmentId !== departmentId) return false;
        if (year && s.year && s.year !== year) return false;
        return true;
      }),
    [academicConfig.subjects, departmentId, year],
  );

  const resolvedSubject =
    filteredSubjects.find((s) => s.id === subjectId) ||
    academicConfig.subjects.find((s) => s.id === subjectId) ||
    null;

  const selectedDeptObj = academicConfig.departments.find((d) => d.id === departmentId);
  const selectedDivObj = academicConfig.divisions.find((d) => d.id === divisionId);
  const selectedFacultyObj = isAdmin
    ? facultyOptions.find((f) => f.id === facultyId) || { id: facultyId, name: existing?.faculty || "" }
    : currentUser;

  const labAvailabilityList = useMemo(
    () =>
      labs.map((lab) =>
        getLabAvailabilitySummary(lab, {
          date,
          start,
          end,
          allocations,
          infraState: isAdmin ? infraState : null,
          tickets,
          requiredComputers:
            resolvedSubject?.requiresComputers === false ? 0 : Number(expectedStudents || 0),
          excludeAllocationId: existing?.id || "",
        }),
      ),
    [labs, date, start, end, allocations, isAdmin, infraState, tickets, resolvedSubject, expectedStudents, existing?.id],
  );

  const selectedLabAvail = labAvailabilityList.find((l) => l.lab.id === labId);

  const buildPayload = (status = "Published") => {
    const subjectName = resolvedSubject?.name || customSubject.trim();
    const divName = selectedDivObj?.name || existing?.division || "A";
    return {
      id: existing?.id || "",
      academicSessionId: sessionId,
      semesterId: resolvedSemesterId,
      departmentId,
      department: selectedDeptObj?.name || "",
      year,
      divisionId,
      division: divName,
      batch,
      subjectId: resolvedSubject?.id || "",
      subject: subjectName,
      facultyId: selectedFacultyObj?.id || "",
      faculty: selectedFacultyObj?.name || "",
      labId,
      date,
      start,
      end,
      expectedStudents: Number(expectedStudents) || 0,
      requiresComputers: resolvedSubject ? Boolean(resolvedSubject.requiresComputers) : true,
      sessionType,
      status,
      remarks: remarks.trim(),
    };
  };

  const handleSave = async (status) => {
    setError("");
    const payload = buildPayload(status);
    if (isSeriesEdit && editScope !== "single") {
      const res = await onUpdateSeries(existing.id, payload, editScope);
      if (res && !res.ok) setError(res.error);
      return;
    }
    const res = await onSaveSingle(payload);
    if (res && !res.ok) setError(res.error);
  };

  const handlePreviewSeries = () => {
    setError("");
    const payload = buildPayload("Published");
    const preview = previewRecurringSeries(
      {
        startDate: seriesStart,
        endDate: seriesEnd,
        daysOfWeek,
        baseEntry: payload,
      },
      allocations,
      labs,
      { academicConfig, currentUser },
    );
    if (!preview.ok) {
      setError(preview.error);
      setSeriesPreview(null);
      return;
    }
    setSeriesPreview(preview);
  };

  const handleConfirmSeries = async (status) => {
    if (!seriesPreview?.validOccurrences?.length) {
      setError("No valid sessions generated in the preview.");
      return;
    }
    const items = seriesPreview.validOccurrences.map((item) => ({
      ...item,
      status,
    }));
    const res = await onSaveSeries(items, {
      seriesId: seriesPreview.seriesId,
      holidaySkipped: seriesPreview.holidaySkipped,
      conflicts: seriesPreview.conflicts,
    });
    if (res && !res.ok) setError(res.error);
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-dialog inventory-modal timetable-form-modal"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Academic scheduling</span>
            <h2>
              {isEdit ? "Edit timetable allocation" : "Create lab allocation"}
            </h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <div className="inventory-form-grid">
          <label>
            1. Academic session *
            <select value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
              {activeSessions.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
          </label>
          <label>
            2. Semester *
            <select value={resolvedSemesterId} onChange={(e) => setSemesterId(e.target.value)}>
              {availableSemesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.yearLevel})
                </option>
              ))}
            </select>
          </label>
          <label>
            3. Department *
            <select
              value={departmentId}
              onChange={(e) => {
                setDepartmentId(e.target.value);
                setSubjectId("");
              }}
            >
              {activeDepts.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </label>
          <label>
            4. Academic year level *
            <select
              value={year}
              onChange={(e) => {
                setYear(e.target.value);
                setSubjectId("");
              }}
            >
              {ACADEMIC_YEAR_LEVELS.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </label>
          <label>
            5. Division *
            <select value={divisionId} onChange={(e) => setDivisionId(e.target.value)}>
              {activeDivs.map((d) => (
                <option key={d.id} value={d.id}>Division {d.name}</option>
              ))}
            </select>
          </label>
          <label>
            6. Practical batch *
            <select value={batch} onChange={(e) => setBatch(e.target.value)}>
              <option value="All batches">All batches</option>
              {activeBatches.map((b) => (
                <option key={b.id} value={b.name}>{b.name}</option>
              ))}
            </select>
          </label>
          <label>
            7. Subject *
            <select
              value={subjectId}
              onChange={(e) => {
                setSubjectId(e.target.value);
                const sub = academicConfig.subjects.find((s) => s.id === e.target.value);
                if (sub) setCustomSubject(sub.name);
              }}
            >
              <option value="">Custom / Select configured subject</option>
              {filteredSubjects.map((s) => {
                const isMine = (s.assignedFacultyIds || []).includes(currentUser.id);
                return (
                  <option key={s.id} value={s.id}>
                    {s.code} · {s.name}{isMine ? " ★ Assigned" : ""}
                  </option>
                );
              })}
            </select>
          </label>
          {!subjectId && (
            <label>
              Subject display name *
              <input
                value={customSubject}
                onChange={(e) => setCustomSubject(e.target.value)}
                placeholder="Enter subject title"
              />
            </label>
          )}
          <label>
            8. Faculty *
            {isAdmin ? (
              <select value={facultyId} onChange={(e) => setFacultyId(e.target.value)}>
                {!facultyOptions.some((f) => f.id === facultyId) && existing?.faculty && (
                  <option value={facultyId}>{existing.faculty} (Historical)</option>
                )}
                {facultyOptions.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.department || "Faculty"})
                  </option>
                ))}
              </select>
            ) : (
              <input value={`${currentUser.name} (${currentUser.id})`} disabled />
            )}
          </label>
          <label>
            Session type
            <select value={sessionType} onChange={(e) => setSessionType(e.target.value)}>
              {SESSION_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Expected student count *
            <input
              type="number"
              min="1"
              max="120"
              value={expectedStudents}
              onChange={(e) => setExpectedStudents(e.target.value)}
            />
          </label>

          {!isEdit && (
            <label className="history-toggle inventory-full-span">
              <input
                type="checkbox"
                checked={isRecurring}
                onChange={(e) => {
                  setIsRecurring(e.target.checked);
                  setSeriesPreview(null);
                }}
              />
              <span><Repeat size={13} /> Schedule recurring weekly practical series</span>
            </label>
          )}

          {!isRecurring ? (
            <label>
              9. Date *
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </label>
          ) : (
            <>
              <label>
                Series start date *
                <input type="date" value={seriesStart} onChange={(e) => { setSeriesStart(e.target.value); setSeriesPreview(null); }} />
              </label>
              <label>
                Series end date *
                <input type="date" value={seriesEnd} onChange={(e) => { setSeriesEnd(e.target.value); setSeriesPreview(null); }} />
              </label>
              <div className="inventory-full-span">
                <span className="eyebrow">Days of the week</span>
                <div className="weekday-chips">
                  {WEEKDAYS.filter((w) => academicConfig.workingDays.includes(w.day)).map((w) => {
                    const active = daysOfWeek.includes(w.day);
                    return (
                      <button
                        key={w.day}
                        type="button"
                        className={`weekday-chip ${active ? "selected" : ""}`}
                        onClick={() => {
                          setSeriesPreview(null);
                          setDaysOfWeek((prev) =>
                            active ? prev.filter((d) => d !== w.day) : [...prev, w.day],
                          );
                        }}
                      >
                        {w.short}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          <label>
            Quick slot preset
            <select
              value=""
              onChange={(e) => {
                const slot = academicConfig.timeSlots.find((s) => s.id === e.target.value);
                if (slot) {
                  setStart(slot.start);
                  setEnd(slot.end);
                  setSeriesPreview(null);
                }
              }}
            >
              <option value="">Choose preset or enter times manually</option>
              {academicConfig.timeSlots
                .filter((s) => s.status !== "Inactive")
                .map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
            </select>
          </label>
          <label>
            10. Start time *
            <input type="time" value={start} onChange={(e) => { setStart(e.target.value); setSeriesPreview(null); }} />
          </label>
          <label>
            11. End time *
            <input type="time" value={end} onChange={(e) => { setEnd(e.target.value); setSeriesPreview(null); }} />
          </label>

          <label className="inventory-full-span">
            12. Laboratory (live slot availability shown for {date} {start}–{end}) *
            <select value={labId} onChange={(e) => { setLabId(e.target.value); setSeriesPreview(null); }}>
              {labAvailabilityList.map((info) => (
                <option key={info.lab.id} value={info.lab.id}>
                  {info.lab.name} · {info.lab.department} · {info.availabilityState} ({info.usableCount} usable PCs / {info.maxCapacity} seats)
                </option>
              ))}
            </select>
          </label>

          {selectedLabAvail?.maintenanceAdvisory && (
            <div className="alloc-maint-advisory inventory-full-span">
              <AlertTriangle size={15} />
              <div>
                <strong>Operational advisory for {selectedLabAvail.lab.name}:</strong>{" "}
                {selectedLabAvail.lab.status !== "Active"
                  ? `Status is ${selectedLabAvail.lab.status}. `
                  : ""}
                {selectedLabAvail.openTicketCount > 0
                  ? `${selectedLabAvail.openTicketCount} open maintenance ticket(s). `
                  : ""}
                {selectedLabAvail.hasInfraImpact
                  ? "Upstream network device maintenance may affect connectivity."
                  : ""}
              </div>
            </div>
          )}

          {isSeriesEdit && (
            <label className="inventory-full-span">
              Recurring series edit scope
              <select value={editScope} onChange={(e) => setEditScope(e.target.value)}>
                <option value="single">Edit this session only ({existing.date})</option>
                <option value="future">Edit this and future scheduled sessions in series</option>
                <option value="series">Edit all non-completed sessions in series</option>
              </select>
            </label>
          )}

          <label className="inventory-full-span">
            14. Additional remarks (optional)
            <input
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Software requirement, exam batch notes, etc."
            />
          </label>
        </div>

        {isRecurring && seriesPreview && (
          <div className="series-preview-box">
            <strong>
              Series preview: {seriesPreview.validOccurrences.length} valid ·{" "}
              {seriesPreview.holidaySkipped.length} holiday/off skipped ·{" "}
              {seriesPreview.conflicts.length} conflict(s)
            </strong>
            {seriesPreview.conflicts.length > 0 && (
              <ul className="series-conflict-list">
                {seriesPreview.conflicts.map((c) => (
                  <li key={c.date}>
                    <strong>{c.date}:</strong> {c.reason}
                  </li>
                ))}
              </ul>
            )}
            {seriesPreview.holidaySkipped.length > 0 && (
              <small className="muted-text">
                Skipped: {seriesPreview.holidaySkipped.map((h) => `${h.date} (${h.reason})`).join(" · ")}
              </small>
            )}
          </div>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            Cancel
          </button>
          {!isRecurring ? (
            <>
              <button
                type="button"
                className="outline-button"
                onClick={() => handleSave("Draft")}
              >
                Save as Draft
              </button>
              <button
                type="button"
                className="primary-button"
                onClick={() => handleSave("Published")}
              >
                <Check size={14} />{" "}
                {isEdit ? "Save & Publish" : "Publish Allocation"}
              </button>
            </>
          ) : !seriesPreview ? (
            <button
              type="button"
              className="primary-button"
              onClick={handlePreviewSeries}
            >
              <Repeat size={14} /> Preview Generated Dates
            </button>
          ) : (
            <>
              <button
                type="button"
                className="outline-button"
                onClick={handlePreviewSeries}
              >
                Re-check Preview
              </button>
              <button
                type="button"
                className="outline-button"
                disabled={!seriesPreview.validOccurrences.length}
                onClick={() => handleConfirmSeries("Draft")}
              >
                Save {seriesPreview.validOccurrences.length} as Drafts
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={!seriesPreview.validOccurrences.length}
                onClick={() => handleConfirmSeries("Published")}
              >
                Confirm & Publish {seriesPreview.validOccurrences.length} Session(s)
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function RescheduleAllocationModal({
  allocation,
  labs,
  allocations,
  academicConfig,
  onClose,
  onConfirm,
}) {
  const [date, setDate] = useState(allocation.date);
  const [start, setStart] = useState(allocation.start);
  const [end, setEnd] = useState(allocation.end);
  const [labId, setLabId] = useState(allocation.labId);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    const res = await onConfirm(allocation.id, {
      date,
      start,
      end,
      labId,
      reschedulingReason: reason,
    });
    if (res && !res.ok) setError(res.error);
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal-dialog inventory-modal"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Reschedule {allocation.id}</span>
            <h2>{allocation.subject}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose}>
            <X size={17} />
          </button>
        </div>

        <div className="inventory-form-grid">
          <label>
            New date *
            <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label>
            New start time *
            <input type="time" required value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label>
            New end time *
            <input type="time" required value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
          <label>
            Laboratory *
            <select value={labId} onChange={(e) => setLabId(e.target.value)}>
              {labs.map((lab) => {
                const avail = getLabAvailabilitySummary(lab, {
                  date,
                  start,
                  end,
                  allocations,
                  excludeAllocationId: allocation.id,
                });
                return (
                  <option key={lab.id} value={lab.id}>
                    {lab.name} · {avail.availabilityState}
                  </option>
                );
              })}
            </select>
          </label>
          <label className="inventory-full-span">
            Rescheduling reason *
            <input
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Lab shifted due to maintenance advisory / exam clash"
            />
          </label>
        </div>
        <small className="muted-text">
          Working hours: {academicConfig.workingHours?.start}–{academicConfig.workingHours?.end}. Original record ID ({allocation.id}) and change history will be preserved.
        </small>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="primary-button">
            Confirm Reschedule
          </button>
        </div>
      </form>
    </div>
  );
}

export function CancelAllocationModal({
  allocation,
  onClose,
  onConfirm,
}) {
  const [reason, setReason] = useState("");
  const [scope, setScope] = useState("single");
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!reason.trim()) {
      setError("Cancellation reason is required.");
      return;
    }
    const res = await onConfirm(allocation.id, reason.trim(), scope);
    if (res && !res.ok) setError(res.error);
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <form
        className="modal-dialog inventory-modal"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Soft cancellation</span>
            <h2>Cancel {allocation.subject}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose}>
            <X size={17} />
          </button>
        </div>
        <p className="muted-text">
          {allocation.date} · {allocation.start}–{allocation.end} · {allocation.year} Div {allocation.division} ({allocation.batch})
        </p>
        {allocation.recurrenceSeriesId && (
          <label>
            Recurring cancellation scope
            <select value={scope} onChange={(e) => setScope(e.target.value)}>
              <option value="single">Cancel this session only</option>
              <option value="future">Cancel this and all future sessions in series</option>
              <option value="series">Cancel all remaining non-completed sessions in series</option>
            </select>
          </label>
        )}
        <label>
          Cancellation reason *
          <input
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Faculty indisposed / Institutional workshop"
          />
        </label>
        <small className="muted-text">
          Cancelled sessions stay preserved in history for accountability and release the laboratory slot.
        </small>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            Keep Session
          </button>
          <button type="submit" className="primary-button cancel-action">
            Confirm Cancellation
          </button>
        </div>
      </form>
    </div>
  );
}

export function TimetableCsvImportModal({
  currentUser,
  allocations,
  labs,
  academicConfig,
  onClose,
  onImportDrafts,
}) {
  const [csvText, setCsvText] = useState("");
  const [preview, setPreview] = useState(null);

  const runPreview = (text) => {
    setCsvText(text);
    if (!text.trim()) {
      setPreview(null);
      return;
    }
    setPreview(
      parseAndValidateTimetableCsv(text, {
        existingAllocations: allocations,
        labs,
        academicConfig,
        currentUser,
      }),
    );
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-dialog inventory-modal ticket-detail-dialog"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">Administrator bulk import</span>
            <h2>Import Timetable CSV (as Drafts)</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose}>
            <X size={17} />
          </button>
        </div>

        <div className="pc-header-actions" style={{ marginBottom: "10px" }}>
          <button
            type="button"
            className="outline-button"
            onClick={() => triggerDownload("timetable-import-template.csv", TIMETABLE_CSV_TEMPLATE)}
          >
            <Download size={14} /> Sample Template
          </button>
          <label className="outline-button" style={{ cursor: "pointer" }}>
            <Upload size={14} /> Choose CSV File
            <input
              type="file"
              accept=".csv,text/csv"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => runPreview(String(reader.result || ""));
                reader.readAsText(file);
              }}
            />
          </label>
        </div>

        <label>
          Or paste CSV rows
          <textarea
            rows={5}
            value={csvText}
            onChange={(e) => runPreview(e.target.value)}
            placeholder={TIMETABLE_CSV_TEMPLATE}
          />
        </label>

        {preview && (
          <div className="series-preview-box">
            <strong>
              Valid draft rows: {preview.validRows.length} · Rejected rows: {preview.invalidRows.length}
            </strong>
            {preview.invalidRows.length > 0 && (
              <ul className="series-conflict-list">
                {preview.invalidRows.map((row) => (
                  <li key={row.rowNumber}>
                    <strong>Row {row.rowNumber}:</strong> {row.error}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="outline-button" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={!preview?.validRows?.length}
            onClick={async () => {
              const res = await onImportDrafts(preview.validRows);
              if (res?.ok) onClose();
            }}
          >
            Import {preview?.validRows?.length || 0} Draft Record(s)
          </button>
        </div>
      </div>
    </div>
  );
}
