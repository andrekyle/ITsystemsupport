import { courseScopedKey, courseScopedUnit } from "../lib/courseScope";
import { activeCourseId } from "../data/courses";
import { assignmentForCourse, canSeeProfile, isAssignedStaff, staffRolesForCohort, useAssignments } from "../lib/assignments";
import { isAdminRole } from "../types";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Profile, UnitStandard } from "../types";
import { isStaff } from "../types";
import { COURSE_META, MODULES, usLabel } from "../data/course";
import { supabase } from "../lib/supabase";
import { TENANT_ID } from "../lib/tenant";
import { reprocessSignature } from "../lib/signature";
import { fetchCloudDirectory, updateCloudProfile } from "../lib/directory";
import { loadProfiles, updateProfile } from "../store";
import { logAudit } from "../lib/audit";
import { parseSessionDates } from "../lib/integrations";
import { Icon } from "../icons";
import { ConfirmModal } from "../components/Modal";
import { FitSheet } from "../components/FitSheet";
import { DateTimePicker } from "../components/DateTimePicker";
import { Select } from "../components/Select";
import { DocumentSignature } from "../components/DocumentSignature";
import { saveAttendanceRow } from "../lib/saveAttendanceRow";
import { flushKey, flushValue, hasPendingCloudWrite, writeFromCloud } from "../lib/sync";

/**
 * Attendance Register — exact replica of the Eruditio paper form.
 *
 * One shared register exists per session date (Fridays). Every signed-in
 * learner signs their own row during class; the register is shared across
 * all accounts (itss.attendance.<date> → shared_state) and can be
 * downloaded as a PDF (print-to-PDF, A4 landscape).
 */

const ROW_COUNT = 15;
const TYPE_OPTIONS = ["Induction", "Training", "Tutoring", "Assessment", "Interviews"] as const;

/** All calendar dates a unit is scheduled on (from its "dates" string like "5, 6 Aug 2026"). */
function unitScheduledIsoDates(u: UnitStandard): string[] {
  return parseSessionDates(u.dates, u.time).map(({ start }) => {
    const mm = String(start.getMonth() + 1).padStart(2, "0");
    const dd = String(start.getDate()).padStart(2, "0");
    return `${start.getFullYear()}-${mm}-${dd}`;
  });
}

interface AttRow {
  name: string;
  surname: string;
  idNumber: string;
  race: string;
  gender: string;
  arrival: string;
  signature: string;
  /** data-URL of the learner's handwritten signature */
  signatureImage?: string;
}

interface AttData {
  header: Record<string, string>;
  /** profile id -> the row that learner signed */
  rows: Record<string, AttRow>;
  /** signing order (profile ids) */
  order: string[];
}

const EMPTY: AttData = { header: {}, rows: {}, order: [] };

const ATTENDANCE_PREFIX = courseScopedKey("itss.attendance.");
const attKey = (dateIso: string) => `${ATTENDANCE_PREFIX}${dateIso}`;
const attRowKey = (dateIso: string, profileId: string) =>
  `${ATTENDANCE_PREFIX}${dateIso}.row.${profileId}`;
const escapedAttendancePrefix = ATTENDANCE_PREFIX.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const registerKeyPattern = new RegExp(`^${escapedAttendancePrefix}\\d{4}-\\d{2}-\\d{2}$`);
const registerRowKeyPattern = new RegExp(`^(${escapedAttendancePrefix}\\d{4}-\\d{2}-\\d{2})\\.row\\..+$`);
const attendanceMigrationKey = (dateIso: string) =>
  `itssDevice.attendanceMigrated.${courseScopedUnit(dateIso)}`;

/** Names on the register always start with a capital letter (per word). */
function capWords(s: string): string {
  return s.replace(/(^|[\s'’-])(\p{Ll})/gu, (_m, p: string, c: string) => p + c.toUpperCase());
}

/** Apply register-wide fixes to loaded data (capitalised names/surnames). */
function normalizeReg(data: AttData): AttData {
  const rows: AttData["rows"] = {};
  for (const [pid, row] of Object.entries(data.rows)) {
    rows[pid] = { ...row, name: capWords(row.name ?? ""), surname: capWords(row.surname ?? "") };
  }
  // Legacy whole-register writes could leave a valid row out of `order`,
  // which made that signer invisible even though their signature was saved.
  const existingOrder = Array.isArray(data.order) ? data.order : [];
  const order = [
    ...existingOrder.filter((pid, index) => !!rows[pid] && existingOrder.indexOf(pid) === index),
    ...Object.keys(rows).filter((pid) => !existingOrder.includes(pid)),
  ];
  return { ...data, rows, order };
}

/** Keep signature images only in their authoritative per-person row keys.
 * Duplicating every base64 image in the aggregate register quickly exhausts
 * the browser's small localStorage quota. */
function compactReg(data: AttData): AttData {
  return {
    ...data,
    rows: Object.fromEntries(
      Object.entries(data.rows).map(([pid, { signatureImage: _image, ...row }]) => [pid, row])
    ),
  };
}

function writeReg(key: string, data: AttData): void {
  localStorage.setItem(key, JSON.stringify(compactReg(data)));
}

function readReg(key: string): AttData {
  let data: AttData = EMPTY;
  try {
    const raw = localStorage.getItem(key);
    if (raw) data = normalizeReg({ ...EMPTY, ...(JSON.parse(raw) as Partial<AttData>) });
  } catch {
    /* fall through */
  }
  const dateIso = key.match(registerKeyPattern)?.[0]?.slice(ATTENDANCE_PREFIX.length);
  if (!dateIso) return data;
  const prefix = `${ATTENDANCE_PREFIX}${dateIso}.row.`;
  const rows = { ...data.rows };
  const order = [...data.order];
  for (let i = 0; i < localStorage.length; i++) {
    const rowKey = localStorage.key(i);
    if (!rowKey?.startsWith(prefix)) continue;
    const profileId = rowKey.slice(prefix.length);
    try {
      const row = JSON.parse(localStorage.getItem(rowKey) ?? "null") as AttRow | null;
      if (!profileId || !row) continue;
      rows[profileId] = row;
      if (!order.includes(profileId)) order.push(profileId);
    } catch {
      /* ignore one malformed row */
    }
  }
  return normalizeReg({ ...data, rows, order });
}

function needsLegacySharedStateRead(error: { message?: string } | null): boolean {
  return !!error && /tenant_id|column .*does not exist|schema cache/i.test(error.message ?? "");
}

async function pullLatest(key: string, strict = false): Promise<AttData | null> {
  if (!supabase) return null;
  try {
    const dateIso = key.slice(ATTENDANCE_PREFIX.length);
    let registerResult = await supabase
      .from("shared_state")
      .select("value")
      .eq("tenant_id", TENANT_ID)
      .eq("key", key)
      .maybeSingle();
    let rowResult = await supabase
      .from("shared_state")
      .select("key,value")
      .eq("tenant_id", TENANT_ID)
      .like("key", `${ATTENDANCE_PREFIX}${dateIso}.row.%`);
    // Keep old deployments readable while the tenant migration is being
    // applied. This fallback is read-only and only used for a missing column.
    if (needsLegacySharedStateRead(registerResult.error) || needsLegacySharedStateRead(rowResult.error)) {
      [registerResult, rowResult] = await Promise.all([
        supabase.from("shared_state").select("value").eq("key", key).maybeSingle(),
        supabase.from("shared_state").select("key,value").like("key", `${ATTENDANCE_PREFIX}${dateIso}.row.%`),
      ]);
    }
    // Some historical registers were saved before tenant tagging and can
    // therefore be invisible to the tenant-scoped query even though they are
    // still present in Supabase. Recover those rows for the legacy Investec
    // tenant only; tenant-scoped rows remain authoritative below.
    if (
      TENANT_ID === "investec" &&
      !registerResult.data?.value &&
      !registerResult.error &&
      !rowResult.error &&
      !(rowResult.data?.length)
    ) {
      [registerResult, rowResult] = await Promise.all([
        supabase.from("shared_state").select("value").eq("key", key).maybeSingle(),
        supabase.from("shared_state").select("key,value").like("key", `${ATTENDANCE_PREFIX}${dateIso}.row.%`),
      ]);
    }
    if (registerResult.error && rowResult.error) {
      throw registerResult.error;
    }
    if (registerResult.error) {
      console.warn("Could not load attendance register header; using saved learner rows.", registerResult.error);
    }
    if (rowResult.error) {
      console.warn("Could not load attendance learner rows; using the saved register snapshot.", rowResult.error);
    }
    let merged: AttData = { header: {}, rows: {}, order: [] };
    if (registerResult.data?.value) {
      try {
        merged = normalizeReg({ ...EMPTY, ...(JSON.parse(registerResult.data.value) as Partial<AttData>) });
      } catch (error) {
        // An older malformed aggregate must not hide authoritative row records.
        console.warn("Could not read attendance register header", key, error);
      }
    }
    for (const saved of rowResult.data ?? []) {
      const profileId = saved.key.slice(`${ATTENDANCE_PREFIX}${dateIso}.row.`.length);
      if (!profileId) continue;
      try {
        const row = JSON.parse(saved.value) as AttRow;
        merged = {
          ...merged,
          rows: { ...merged.rows, [profileId]: row },
          order: merged.order.includes(profileId) ? merged.order : [...merged.order, profileId],
        };
      } catch {
        /* ignore one malformed row without hiding the rest of the class */
      }
    }
    // A queued deletion must also suppress the older cloud aggregate/row
    // while the device is waiting to reconnect.
    for (const profileId of Object.keys(merged.rows)) {
      const rowKey = attRowKey(dateIso, profileId);
      if (hasPendingCloudWrite(rowKey) && localStorage.getItem(rowKey) === null) {
        delete merged.rows[profileId];
        merged.order = merged.order.filter(id => id !== profileId);
      }
    }
    // The legacy aggregate can contain rows that were never copied to the
    // per-person cloud keys, or the row query can be partially unavailable.
    // Restore only rows missing from the cloud result; cloud rows remain
    // authoritative when both copies exist.
    const local = readReg(key);
    for (const [profileId, localRow] of Object.entries(local.rows)) {
      const cloudRow = merged.rows[profileId];
      if (!cloudRow) {
        // Once this register's legacy rows have been migrated, absence from
        // the cloud is authoritative. Re-merging an old device cache here
        // would resurrect a learner that staff deliberately removed.
        const rowKey = attRowKey(dateIso, profileId);
        const migrationComplete = !!localStorage.getItem(attendanceMigrationKey(dateIso));
        if (migrationComplete && !registerResult.error && !rowResult.error && !hasPendingCloudWrite(rowKey)) {
          localStorage.removeItem(rowKey);
          continue;
        }
        merged.rows[profileId] = localRow;
        if (!merged.order.includes(profileId)) merged.order.push(profileId);
        continue;
      }
      // Signature images are also kept in the per-row local cache. Preserve a
      // locally available image when an older/cloud row has only typed text.
      if (localRow.signatureImage && !cloudRow.signatureImage) {
        merged.rows[profileId] = { ...cloudRow, signatureImage: localRow.signatureImage };
      }
    }
    if (registerResult.data?.value || Object.keys(merged.rows).length) return normalizeReg(merged);
  } catch (error) {
    if (strict) throw error;
    /* offline — use local copy */
  }
  return null;
}

/** Cache a successful cloud refresh without echoing the downloaded snapshot
 * back as a new write, which could race with a learner signing. */
function cachePulledRegister(dateIso: string, data: AttData): void {
  try {
    writeFromCloud(attKey(dateIso), JSON.stringify(compactReg(data)));
    for (const [profileId, row] of Object.entries(data.rows)) {
      writeFromCloud(attRowKey(dateIso, profileId), JSON.stringify(row));
    }
  } catch (error) {
    // Cloud records can still be displayed when the browser cache is full.
    console.warn("Register loaded; browser cache unavailable:", error);
  }
}

/** Every register key: those on this device plus any others in the cloud. */
async function allRegisterKeys(reportCloudFailure = false): Promise<string[]> {
  const keys = new Set<string>();
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && registerKeyPattern.test(k)) keys.add(k);
    else if (k) {
      const registerKey = k.match(registerRowKeyPattern)?.[1];
      if (registerKey) keys.add(registerKey);
    }
  }
  if (supabase) {
    try {
      // Shared state may contain more than the server's default page size.
      // Row-only dates are valid even when the old aggregate key is absent.
      const pageSize = 500;
      for (let offset = 0; ; offset += pageSize) {
        let result = await supabase
          .from("shared_state")
          .select("key")
          .eq("tenant_id", TENANT_ID)
          .like("key", `${ATTENDANCE_PREFIX}%`)
          .order("key")
          .range(offset, offset + pageSize - 1);
        if (needsLegacySharedStateRead(result.error)) {
          result = await supabase
            .from("shared_state")
            .select("key")
            .like("key", `${ATTENDANCE_PREFIX}%`)
            .order("key")
            .range(offset, offset + pageSize - 1);
        }
        const { data, error } = result;
        if (error) throw error;
        if (TENANT_ID === "investec" && offset === 0 && !data?.length) {
          const legacy = await supabase
            .from("shared_state")
            .select("key")
            .like("key", `${ATTENDANCE_PREFIX}%`)
            .order("key")
            .range(0, pageSize - 1);
          if (legacy.error) throw legacy.error;
          if (legacy.data?.length) {
            for (const row of legacy.data) {
              if (registerKeyPattern.test(row.key)) keys.add(row.key);
              else {
                const registerKey = row.key.match(registerRowKeyPattern)?.[1];
                if (registerKey) keys.add(registerKey);
              }
            }
            if (legacy.data.length < pageSize) break;
            continue;
          }
        }
        for (const row of data ?? []) {
          if (registerKeyPattern.test(row.key)) keys.add(row.key);
          else {
            const registerKey = row.key.match(registerRowKeyPattern)?.[1];
            if (registerKey) keys.add(registerKey);
          }
        }
        if (!data || data.length < pageSize) break;
      }
    } catch (error) {
      if (reportCloudFailure && !keys.size) throw error;
      /* offline — local keys only */
    }
  }
  return [...keys];
}

/** Write a learner's (new) signature into every register row they signed —
 *  past sessions included — so a replaced signature pulls through everywhere. */
export async function updateRegisterSignatures(
  profileId: string,
  signatureImage: string
): Promise<void> {
  for (const key of await allRegisterKeys()) {
    const data = (await pullLatest(key)) ?? readReg(key);
    const row = data.rows[profileId];
    if (!row || row.signatureImage === signatureImage) continue;
    const next = { ...data, rows: { ...data.rows, [profileId]: { ...row, signatureImage } } };
    writeReg(key, next); // compact aggregate also syncs to the shared cloud copy
    const dateIso = key.slice(ATTENDANCE_PREFIX.length);
    localStorage.setItem(attRowKey(dateIso, profileId), JSON.stringify(next.rows[profileId]));
  }
}

function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

/** Opening the register always starts with today's local date. */
const defaultRegisterDate = () => isoDate(new Date());

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** The unit standard scheduled on the given date (from the training calendar). */
function unitForDate(dateIso: string): string {
  const d = new Date(`${dateIso}T12:00:00`);
  for (const m of MODULES) {
    for (const u of m.units) {
      const year = u.dates.match(/\b20\d{2}\b/);
      if (!year || +year[0] !== d.getFullYear()) continue;
      for (const seg of u.dates.matchAll(
        /(\d{1,2}(?:\s*,\s*\d{1,2})*)\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/gi
      )) {
        if (MONTHS.indexOf(seg[2].toLowerCase()) !== d.getMonth()) continue;
        if (seg[1].split(/\s*,\s*/).some((x) => +x === d.getDate())) return usLabel(u.us);
      }
    }
  }
  return "";
}

function headerDefaults(dateIso: string): Record<string, string> {
  const d = new Date(`${dateIso}T12:00:00`);
  return {
    course: COURSE_META.title,    venue: "100 Grayston Drive, Sandown, Sandton, 2196, South Africa",
    nqf: String(COURSE_META.nqfLevel),
    credits: String(COURSE_META.credits),
    unitStandards: unitForDate(dateIso),
    type: "Training",
    client: "Investec",
    qualification: `SAQA ${COURSE_META.saqaId}`,
    facilitator: "Andre Snell",
    date: d.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }),
  };
}

/** Read-only register sheet used by the "Download all registers" print view. */
function StaticSheet({
  dateIso,
  data,
  signatureImages,
}: {
  dateIso: string;
  data: AttData;
  signatureImages?: Record<string, string>;
}) {
  const defaults = headerDefaults(dateIso);
  const hdr = (field: string) => data.header[field] ?? defaults[field] ?? "";
  return (
    <div className="att-sheet att-sheet-static">
      <div className="att-logo">
        <img src="/downloads/cropped-cropped-Final_Full-Logo2-768x255.png" alt="Eruditio — Empower · Develop · Transform" />
      </div>
      <div className="att-banner">ATTENDANCE REGISTER</div>
      <table className="att-head">
        <tbody>
          <tr>
            <td className="lbl">Course</td>
            <td><span>{hdr("course")}</span></td>
            <td className="lbl">Venue</td>
            <td><span>{hdr("venue")}</span></td>
          </tr>
          <tr>
            <td className="lbl">NQF Level</td>
            <td><span>{hdr("nqf")}</span></td>
            <td className="lbl">Credits</td>
            <td><span>{hdr("credits")}</span></td>
          </tr>
          <tr>
            <td className="lbl">Unit Standards</td>
            <td><span>{hdr("unitStandards")}</span></td>
            <td className="lbl">Type</td>
            <td className="att-types">
              {TYPE_OPTIONS.map((t) => (
                <button key={t} type="button" className="att-type" disabled>
                  {t} <span className={`att-radio${hdr("type") === t ? " on" : ""}`} />
                </button>
              ))}
            </td>
          </tr>
        </tbody>
      </table>
      <div className="att-main-wrap">
        <img className="att-watermark icon" src="/downloads/Colour-ICon_1-scaled-1536x1339.png" alt="" aria-hidden="true" />
        <img className="att-watermark full" src="/downloads/cropped-cropped-Final_Full-Logo2-768x255.png" alt="" aria-hidden="true" />
        <table className="att-main">
          <thead>
            <tr>
              <th colSpan={2}>Name</th>
              <th>Surname</th>
              <th>ID Number</th>
              <th>Race</th>
              <th>Gender</th>
              <th>Time</th>
              <th>Signature</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: Math.max(ROW_COUNT, data.order.length) }, (_, i) => {
              const pid = data.order[i];
              const row = pid ? data.rows[pid] : undefined;
              const signatureImage = row?.signatureImage ?? (pid ? signatureImages?.[pid] : undefined);
              return (
                <tr key={i}>
                  <td className="att-num">{i + 1}.</td>
                  <td className="att-name">{row?.name}</td>
                  <td>{row?.surname}</td>
                  <td>{row?.idNumber}</td>
                  <td>{row?.race}</td>
                  <td>{row?.gender}</td>
                  <td>{row?.arrival}</td>
                  <td className="att-sig-cell">
                    {signatureImage ? (
                      <img className="att-sig-img" src={signatureImage} alt={`${row?.name} signature`} />
                    ) : (
                      <span className="att-sig">{row?.signature}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <table className="att-foot">
        <tbody>
          <tr>
            <td className="lbl">Client:</td>
            <td><span>{hdr("client")}</span></td>
            <td className="lbl">Qualification:</td>
            <td><span>{hdr("qualification")}</span></td>
          </tr>
          <tr>
            <td className="lbl">Facilitator:</td>
            <td><span>{hdr("facilitator")}</span></td>
            <td className="lbl">Date:</td>
            <td><span>{hdr("date")}</span></td>
          </tr>
        </tbody>
      </table>
      <div className="att-company">
        <div>Eruditio Skills Development Consultants (Pty) Ltd</div>
        <div>Office 44/45 Villa Valencia Business Park, 244 Monument Road</div>
        <div>Glen Marais, Kempton Park 1619</div>
        <div>
          www.eruditio.co.za&ensp;<span className="att-link">info@eruditio.co.za</span>&ensp;+27 11 973 0205
        </div>
      </div>
    </div>
  );
}

export function AttendancePage({
  profile,
  onUpdateProfile,
}: {
  profile: Profile;
  onUpdateProfile: (patch: Partial<Profile>) => void;
}) {
  const assignments = useAssignments();
  const [directoryProfiles, setDirectoryProfiles] = useState<Profile[]>([]);
  const staff = isStaff(profile.role);
  const isSuper = isAdminRole(profile.role);
  const [dateIso, setDateIso] = useState(defaultRegisterDate);
  const registerRevision = useRef(0);
  const deletingRegister = useRef(false);
  const [deleting, setDeleting] = useState(false);
  const [removeProfileId, setRemoveProfileId] = useState("");
  const [reg, setReg] = useState<AttData>(() => readReg(attKey(dateIso)));
  const [askSig, setAskSig] = useState(false);
  const [sigPreview, setSigPreview] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{ kind: "register" } | { kind: "row"; pid: string } | null>(null);
  /** all signed registers, loaded for the print-all view (null = normal single-register mode) */
  const [allRegs, setAllRegs] = useState<{ date: string; data: AttData }[] | null>(null);
  const [loadingAll, setLoadingAll] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<{ percent: number; label: string } | null>(null);
  /** bulk-print chooser: every signed register, so staff can pick which session dates to print */
  const [pickRegs, setPickRegs] = useState<{ date: string; data: AttData }[] | null>(null);
  const [pickedDates, setPickedDates] = useState<Set<string>>(new Set());
  const [savedDates, setSavedDates] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [signing, setSigning] = useState(false);
  const [attendanceNote, setAttendanceNote] = useState("");
  const [profileSignatures, setProfileSignatures] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      loadProfiles()
        .filter((p) => !!p.signatureImage)
        .map((p) => [p.id, p.signatureImage as string])
    )
  );
  const storageKey = attKey(dateIso);
  const allowedProfileIds = new Set([
    profile.id,
    ...assignmentForCourse(profile, assignments, activeCourseId()).learnerIds,
    ...[...loadProfiles(), ...directoryProfiles].filter(p => canSeeProfile(profile, p, assignments)).map(p => p.id),
  ]);
  const visibleRegister = (data: AttData): AttData => {
    if (!isAssignedStaff(profile)) return data;
    const order = data.order.filter(id => allowedProfileIds.has(id));
    return { ...data, order, rows: Object.fromEntries(Object.entries(data.rows).filter(([id]) => allowedProfileIds.has(id))) };
  };
  const visibleOrder = visibleRegister(reg).order;


  useEffect(() => {
    if (!staff) return;
    let active = true;
    void allRegisterKeys(true).then((keys) => {
      if (active) setSavedDates(keys.map((key) => key.slice(ATTENDANCE_PREFIX.length)).sort().reverse());
    }).catch(() => {
      if (active) setAttendanceNote("Saved register dates could not be loaded. Check your connection and try again.");
    });
    return () => { active = false; };
  }, [staff, dateIso]);

  useEffect(() => {
    let active = true;
    void fetchCloudDirectory().then((dir) => {
      if (!active || !dir) return;
      setDirectoryProfiles(dir.profiles);
      setProfileSignatures((current) => {
        const next = { ...current };
        for (const p of dir.profiles) if (p.signatureImage) next[p.id] = p.signatureImage;
        return next;
      });
    });
    return () => {
      active = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (deletingRegister.current) return;
    const revision = registerRevision.current;
    const isCurrent = () => revision === registerRevision.current;
    setRefreshing(true);
    try {
      const local = readReg(storageKey);
      // Migrate every row available on this device, not only the current
      // learner. A phone may hold the fuller legacy copy and can therefore
      // restore rows that another device no longer has.
      if (!localStorage.getItem(attendanceMigrationKey(dateIso))) {
        try {
          const migrations: Promise<void>[] = [];
          for (const [profileId, row] of Object.entries(local.rows)) {
            const rowKey = attRowKey(dateIso, profileId);
            localStorage.setItem(rowKey, JSON.stringify(row));
            migrations.push(flushKey(rowKey, !!supabase));
          }
          await Promise.all(migrations);
          if (!isCurrent()) return;
          localStorage.setItem(attendanceMigrationKey(dateIso), "1");
        } catch {
          if (!isCurrent()) return;
          setAttendanceNote("Some saved signatures are waiting to sync — try Refresh again online.");
          setReg(local);
          // A failed legacy upload must not block the download half of
          // Refresh. Staff still need to see rows that other learners have
          // already saved in the cloud; the unsent local rows remain queued
          // and are merged back into the downloaded register below.
        }
      }
      const latest = await pullLatest(storageKey, !!supabase);
      if (!isCurrent()) return;
      if (latest) {
        // Keep a newly signed local row while its cloud write is still queued.
        const myLocalRow = local.rows[profile.id];
        const next = myLocalRow && !latest.rows[profile.id]
          ? {
              ...latest,
              rows: { ...latest.rows, [profile.id]: myLocalRow },
              order: latest.order.includes(profile.id)
                ? latest.order
                : [...latest.order, profile.id],
            }
          : latest;
        cachePulledRegister(dateIso, next);
        setReg(next);
      } else {
        setReg(local);
      }
      const ownRowKey = attRowKey(dateIso, profile.id);
      if (hasPendingCloudWrite(ownRowKey)) {
        try {
          await flushKey(ownRowKey, true);
          if (!isCurrent()) return;
          setAttendanceNote("Your signature is saved and synced.");
        } catch {
          if (!isCurrent()) return;
          setAttendanceNote("Signature saved. Cloud sync is pending — tap Refresh to retry.");
        }
      } else if (supabase) {
        const count = Object.keys((latest ?? local).rows).length;
        setAttendanceNote(`Register refreshed — ${count} learner${count === 1 ? "" : "s"} signed.`);
      }
    } catch (error) {
      if (!isCurrent()) return;
      console.error("Attendance refresh failed:", error);
      setReg(readReg(storageKey));
      const detail = error && typeof error === "object" && "message" in error ? String(error.message) : "";
      const setupProblem = /tenant_id|current_tenant|schema cache|column/i.test(detail);
      setAttendanceNote(setupProblem
        ? "Refresh failed — the production database migration has not been applied. Run the latest Supabase migration, then retry."
        : "Refresh failed — the cloud register could not be loaded. Check the connection and try again.");
    } finally {
      setRefreshing(false);
    }
  }, [dateIso, profile.id, storageKey]);

  // load the selected day's register and keep it fresh while class is on
  useEffect(() => {
    registerRevision.current++;
    setReg(readReg(storageKey));
    void refresh();
    const t = setInterval(() => void refresh(), 30_000);
    return () => { clearInterval(t); registerRevision.current++; };
  }, [storageKey, refresh]);

  const save = useCallback(
    (next: AttData) => {
      registerRevision.current++;
      writeReg(storageKey, next);
      setReg(next);
    },
    [storageKey]
  );

  const defaults = headerDefaults(dateIso);
  const hdr = (field: string) => reg.header[field] ?? defaults[field] ?? "";
  const setHdr = (field: string, value: string) =>
    save({ ...reg, header: { ...reg.header, [field]: value } });

  // Every signed-in role, including the Super User, may sign the selected
  // register. The only restriction is one row per profile on that register.
  const signed = !!reg.rows[profile.id];
  const canSign = !signed;

  /** Sign the register: my details from my enrolment form + arrival time now. */
  const signNow = async (signatureImage?: string) => {
    if (signing || deletingRegister.current) return;
    registerRevision.current++;
    setSigning(true);
    setAttendanceNote("");
    try {
      const local = readReg(storageKey);
      const e = profile.enrolment;
      const parts = profile.name.trim().split(/\s+/);
      const now = new Date();
      const sig = signatureImage ?? profile.signatureImage;
      const row: AttRow = local.rows[profile.id] ?? reg.rows[profile.id] ?? {
        name: capWords(e?.firstNames || parts.slice(0, -1).join(" ") || profile.name),
        surname: capWords(e?.surname || (parts.length > 1 ? parts[parts.length - 1] : "")),
        idNumber: e?.idNumber || "",
        race: e?.equityGroup || "",
        gender: e?.gender || "",
        arrival: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
        signature: e?.signature || profile.name,
        ...(sig ? { signatureImage: sig } : {}),
      };
      const next = {
        header: { ...local.header, ...reg.header },
        rows: { ...local.rows, [profile.id]: row },
        order: local.order.includes(profile.id) ? local.order : [...local.order, profile.id],
      };
      const ownRowKey = attRowKey(dateIso, profile.id);
      const result = await saveAttendanceRow(
        ownRowKey,
        JSON.stringify(row),
        (key, value) => localStorage.setItem(key, value),
        (key, value) => flushValue(key, value, true),
        () => {
          setReg(next);
          try { writeReg(storageKey, next); } catch (error) {
            console.warn("Signature saved; register cache unavailable:", error);
          }
        },
      );
      setAttendanceNote(result === "local"
        ? "Signature saved on this device. Cloud sync is pending - tap Refresh to retry."
        : result === "cloud"
          ? "Signed successfully and saved to the cloud. Local browser storage is full or unavailable."
          : "Signed successfully.");
      logAudit(profile, "attendance.sign", `Signed the ${dateIso} attendance register at ${row.arrival}`);
    } catch (error) {
      console.error("Attendance signature save failed:", error);
      setAttendanceNote("The signature could not be saved. Check your connection and browser storage, then try again.");
    } finally {
      setSigning(false);
    }
  };

  /** Attendance must never be blocked by an optional signature image. The
   *  learner's typed enrolment signature/name is a valid fallback and a saved
   *  handwritten image is used automatically when one exists. */
  const onSignClick = () => {
    void signNow();
  };

  const saveSigAndSign = () => {
    if (!sigPreview) return;
    onUpdateProfile({ signatureImage: sigPreview, signatureAsked: true });
    setAskSig(false);
    void (async () => {
      await signNow(sigPreview);
      // pull the new signature through to any previously signed registers
      await updateRegisterSignatures(profile.id, sigPreview);
    })();
  };

  const skipSig = () => {
    onUpdateProfile({ signatureAsked: true });
    setAskSig(false);
    void signNow();
  };

  const [fixingSig, setFixingSig] = useState(false);
  const [fixNote, setFixNote] = useState("");

  /** Staff: re-run the signature cleanup on every saved signature — all
   *  attendance registers plus every profile (this account and others). */
  const fixSignatures = async () => {
    if (!isSuper) return;
    setFixingSig(true);
    setFixNote("Cleaning signatures…");
    let fixed = 0;
    try {
      // 1) every attendance register (shared, hydrated to this device)
      for (const key of await allRegisterKeys()) {
        const data = (await pullLatest(key)) ?? readReg(key);
        let changed = false;
        for (const pid of Object.keys(data.rows)) {
          const img = data.rows[pid].signatureImage;
          if (!img) continue;
          const next = await reprocessSignature(img);
          if (next) {
            data.rows[pid] = { ...data.rows[pid], signatureImage: next };
            changed = true;
            fixed++;
          }
        }
        if (changed) {
          writeReg(key, data); // compact aggregate also syncs to the cloud
          const dateIso = key.slice(ATTENDANCE_PREFIX.length);
          await Promise.all(
            Object.entries(data.rows)
              .filter(([, row]) => !!row.signatureImage)
              .map(async ([pid, row]) => {
                const rowKey = attRowKey(dateIso, pid);
                localStorage.setItem(rowKey, JSON.stringify(row));
                await flushKey(rowKey);
              })
          );
          if (key === storageKey) setReg(data);
        }
      }

      // 2) profiles on this account (used the next time each learner signs)
      for (const p of loadProfiles()) {
        if (!p.signatureImage) continue;
        const next = await reprocessSignature(p.signatureImage);
        if (!next) continue;
        if (p.id === profile.id) onUpdateProfile({ signatureImage: next });
        else updateProfile(p.id, { signatureImage: next });
        fixed++;
      }

      // 3) profiles owned by other signed-in accounts (cloud)
      const dir = await fetchCloudDirectory();
      for (const p of dir?.profiles ?? []) {
        if (!p.signatureImage || !dir?.owners[p.id]) continue;
        const next = await reprocessSignature(p.signatureImage);
        if (!next) continue;
        const err = await updateCloudProfile(dir.owners[p.id], p.id, { signatureImage: next });
        if (!err) fixed++;
      }

      setFixNote(
        fixed ? `Cleaned ${fixed} signature${fixed === 1 ? "" : "s"}.` : "No saved signatures found."
      );
    } catch {
      setFixNote("Could not clean every signature — please try again.");
    } finally {
      setFixingSig(false);
    }
  };

  const setCell = (pid: string, field: keyof AttRow, value: string) => {
    const v = field === "name" || field === "surname" ? capWords(value) : value;
    const row = { ...reg.rows[pid], [field]: v };
    save({ ...reg, rows: { ...reg.rows, [pid]: row } });
    localStorage.setItem(attRowKey(dateIso, pid), JSON.stringify(row));
  };

  const clearRow = async (pid: string) => {
    if (!canDeleteRow(pid) || deletingRegister.current) return;
    deletingRegister.current = true; setDeleting(true);
    registerRevision.current++;
    try {
      const rows = { ...reg.rows };
      delete rows[pid];
      const rowKey = attRowKey(dateIso, pid);
      save({ ...reg, rows, order: reg.order.filter((id) => id !== pid) });
      localStorage.removeItem(rowKey);
      // A destructive edit must reach the cloud before a refresh or export
      // can pull the former row back into this device's register cache.
      await Promise.all([flushKey(rowKey, !!supabase), flushKey(storageKey, !!supabase)]);
      if (supabase) {
        const {data,error} = await supabase.from("shared_state").select("key,value")
          .eq("tenant_id", TENANT_ID).in("key", [rowKey, storageKey]);
        if (error) throw new Error(`Could not verify removal: ${error.message}`);
        if ((data ?? []).some(record => record.key === rowKey || record.key === storageKey && JSON.parse(record.value).rows?.[pid])) {
          throw new Error("The cloud register still contains this signed user. The database did not apply the removal.");
        }
      }
      setRemoveProfileId("");
      setAttendanceNote("Learner removed from this register.");
    } catch (error) {
      console.error("Attendance row deletion is waiting to sync:", error);
      const detail = error instanceof Error ? error.message : "Cloud removal could not be confirmed.";
      setAttendanceNote(`Removal is saved on this device, but has not been confirmed in the cloud. ${detail}`);
    } finally {
      deletingRegister.current = false; setDeleting(false);
    }
  };

  /** Administrators can clear the whole register for the selected date. */
  const clearRegister = async () => {
    if (!isSuper || deletingRegister.current) return;
    deletingRegister.current = true; setDeleting(true);
    registerRevision.current++;
    try {
      const rowKeys = Object.keys(reg.rows).map((pid) => attRowKey(dateIso, pid));
      for (const rowKey of rowKeys) localStorage.removeItem(rowKey);
      save(EMPTY);
      await Promise.all([...rowKeys.map((rowKey) => flushKey(rowKey, !!supabase)), flushKey(storageKey, !!supabase)]);
      setAttendanceNote("Register cleared.");
    } catch (error) {
      console.error("Attendance register deletion is waiting to sync:", error);
      setAttendanceNote("Register cleared on this device. Cloud deletion is pending — keep this page open and tap Refresh when online.");
    } finally {
      deletingRegister.current = false; setDeleting(false);
    }
  };

  /** Print with a landscape @page rule injected for the duration of the dialog.
      (The rule can't live in styles.css — @page is global and would flip every
      other page's print, e.g. the Registration Form, into landscape.) */
  const printLandscape = async (onDone?: () => void) => {
    const images = Array.from(document.querySelectorAll<HTMLImageElement>(".att-sheet .att-sig-img"));
    await Promise.all(
      images.map(async (image) => {
        if (image.complete) return;
        await image.decode().catch(() => { /* print remaining rows if an image fails */ });
      })
    );
    const style = document.createElement("style");
    style.textContent = "@page { size: A4 landscape; margin: 8mm; }";
    document.head.appendChild(style);
    let fallback: ReturnType<typeof setTimeout>;
    const finish = () => {
      window.removeEventListener("afterprint", finish);
      clearTimeout(fallback);
      style.remove();
      onDone?.();
    };
    window.addEventListener("afterprint", finish, { once: true });
    // Some browsers do not emit afterprint when the dialog is cancelled.
    fallback = setTimeout(finish, 120_000);
    try {
      window.print();
    } catch (error) {
      finish();
      throw error;
    }
  };

  /** Gather every signed register (local + cloud) and let staff pick the dates to print. */
  const downloadAll = async () => {
    if (loadingAll) return;
    setLoadingAll(true);
    setDownloadProgress({ percent: 0, label: 'Finding saved registers' });
    setAttendanceNote("");
    try {
      const regs: { date: string; data: AttData }[] = [];
      const keys = await allRegisterKeys(true);
      let completed = 0;
      for (const key of keys) {
        try {
          const data = visibleRegister((await pullLatest(key)) ?? readReg(key));
          if (!Object.keys(data.rows).length) continue; // skip unsigned/empty registers
          regs.push({ date: key.slice(ATTENDANCE_PREFIX.length), data });
        } catch (error) {
          console.warn("Could not load attendance register", key, error);
        } finally {
          completed++;
          setDownloadProgress({ percent: Math.min(99, Math.round(completed / keys.length * 100)), label: `Loading registers (${completed} of ${keys.length})` });
        }
      }
      regs.sort((a, b) => a.date.localeCompare(b.date));
      setDownloadProgress({ percent: 100, label: regs.length ? `${regs.length} signed registers ready` : 'Register search complete' });
      if (!regs.length) {
        setAttendanceNote("No signed registers are available to download yet.");
        return;
      }
      setPickRegs(regs);
      setPickedDates(new Set(regs.map((r) => r.date))); // everything selected by default
    } catch (error) {
      setDownloadProgress(null);
      console.error("Could not gather attendance registers", error);
      setAttendanceNote("The registers could not be loaded. Check your connection and try again.");
    } finally {
      setLoadingAll(false);
    }
  };

  const openedAllRegisters = useRef(false);
  useEffect(() => {
    if (!staff || openedAllRegisters.current || !["all", "html"].includes(new URLSearchParams(window.location.search).get("attendanceExport") ?? "")) return;
    openedAllRegisters.current = true;
    void downloadAll();
  }, [staff]);

  const downloadPickedHtml = () => {
    const selected = pickRegs?.filter(item => pickedDates.has(item.date)) ?? [];
    if (!selected.length) return;
    setAllRegs(selected);
    setLoadingAll(true);
    setDownloadProgress({ percent: 0, label: 'Preparing download' });
    setTimeout(() => {
      void (async () => {
        try {
          const source = document.querySelector<HTMLElement>(".att-all");
          if (!source) throw new Error("The attendance sheets could not be rendered.");
          const clone = source.cloneNode(true) as HTMLElement;
          const images = Array.from(clone.querySelectorAll<HTMLImageElement>("img")).filter(image => !image.src.startsWith('data:'));
          let completedImages = 0;
          for (const image of images) {
            const response = await fetch(image.src);
            if (!response.ok) throw new Error("A register image could not be included. Retry the export.");
            const blob = await response.blob();
            image.src = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(blob);
            });
            completedImages++;
            setDownloadProgress({ percent: Math.round(completedImages / images.length * 95), label: `Preparing images (${completedImages} of ${images.length})` });
          }
          const styles = Array.from(document.styleSheets).map(sheet => {
            try { return Array.from(sheet.cssRules).map(rule => rule.cssText).join("\n"); } catch { return ""; }
          }).join("\n");
          const html = '<!doctype html><html lang="en" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Signed attendance registers</title><style>' + styles + '\nbody{margin:0;padding:20px;background:#eee;color:#111}.att-all{display:block!important;position:static!important}.att-sheet{margin:0 auto 24px;background:white}.register-export-actions{margin:0 auto 16px;text-align:center}@page{size:A4 landscape;margin:8mm}@media print{.register-export-actions{display:none}.att-sheet{break-after:page;margin:0}.att-sheet:last-child{break-after:auto}}</style></head><body><div class="register-export-actions"><button onclick="window.print()">Print / save PDF</button><p>' + selected.length + ' signed session registers</p></div>' + clone.outerHTML + '</body></html>';
          const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
          const link = document.createElement("a"); link.href = url; link.download = "Eruditio-Signed-Attendance-Registers.html"; link.click();
          setDownloadProgress({ percent: 100, label: 'Download prepared' });
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (error) {
          setDownloadProgress(null);
          setAttendanceNote(error instanceof Error ? error.message : "Could not export the signed registers.");
        } finally { setAllRegs(null); setLoadingAll(false); }
      })();
    }, 700);
  };

  const togglePicked = (date: string) =>
    setPickedDates((prev) => {
      const next = new Set(prev);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });

  /** Print the chosen registers — one A4 landscape page per session date. */
  const printPicked = () => {
    if (!pickRegs) return;
    const regs = pickRegs.filter((r) => pickedDates.has(r.date));
    if (!regs.length) return;
    setPickRegs(null);
    setAllRegs(regs);
    // let React render the sheets (and images lay out) before opening the print dialog
    setTimeout(() => {
      void (async () => {
        await printLandscape(() => setAllRegs(null));
      })();
    }, 700);
  };

  const autoHtmlExported = useRef(false);
  useEffect(() => {
    if (!staff || !pickRegs?.length || autoHtmlExported.current || new URLSearchParams(window.location.search).get("attendanceExport") !== "html") return;
    autoHtmlExported.current = true;
    downloadPickedHtml();
  }, [staff, pickRegs, pickedDates]);

  const onConfirm = () => {
    if (!confirming) return;
    const action = confirming;
    setConfirming(null);
    if (action.kind === "register") void clearRegister();
    else void clearRow(action.pid);
  };

  // students only sign; the register itself is edited by staff
  const canEditRow = (pid: string) => {
    if (!staff) return false;
    if (!isAssignedStaff(profile)) return true;
    if (!allowedProfileIds.has(pid)) return false;
    const knownProfiles = [...loadProfiles(), ...directoryProfiles];
    const learner = knownProfiles.find(person => person.id === pid || person.cloudUserId === pid);
    return !!learner && staffRolesForCohort(profile, learner.cohortId, assignments, knownProfiles).has("Facilitator");
  };
  const canDeleteRow = (pid: string) => isSuper || (isAssignedStaff(profile) && canEditRow(pid));
  const removableProfiles = visibleOrder.filter(canDeleteRow);

  const cell = (pid: string, field: keyof AttRow, cls?: string) => {
    const row = reg.rows[pid];
    if (!row) return null;
    return canEditRow(pid) ? (
      <input
        className={`att-cell${cls ? ` ${cls}` : ""}`}
        value={row[field]}
        onChange={(e) => setCell(pid, field, e.target.value)}
      />
    ) : (
      <span className={cls}>{row[field]}</span>
    );
  };

  const hdrCell = (field: string) =>
    staff ? (
      <input className="att-cell" value={hdr(field)} onChange={(e) => setHdr(field, e.target.value)} />
    ) : (
      <span>{hdr(field)}</span>
    );

  return (
    <div className="attendance-page">
      <header className="attendance-register-banner no-print">
        <div>
          <span>LEARNING &amp; DEVELOPMENT</span>
          <h1>Attendance Register</h1>
          <p>
            Select any session date and sign its register — your details fill in from your enrolment
            form. {staff ? "Staff can edit any field, view past registers and download the PDF." : ""}
          </p>
        </div>
      </header>

      <div className="att-controls no-print">
        <div className="att-control-row">
          <div className="att-menu-cluster">
            <button
              className="btn primary sm att-sign-button"
              aria-pressed={signed}
              disabled={!canSign || signing}
              onClick={onSignClick}
            >
              {signing ? "Signing…" : signed ? "Signed" : "Sign the register"}
            </button>
            <div className="att-menu-items" role="toolbar" aria-label="Attendance register actions">
            <div className="att-date-control">
              <DateTimePicker
                id="att-session-date"
                ariaLabel="Register date"
                withTime={false}
                clearable={false}
                value={dateIso}
                onChange={(v) => v && setDateIso(v)}
              />
            </div>
            {staff && savedDates.length > 0 && (
              <div className="att-saved-register-control">
                <label htmlFor="att-saved-register">Saved registers</label>
                <Select
                  id="att-saved-register"
                  className="att-register-select"
                  ariaLabel="Open a saved register"
                  placeholder="Select a saved date"
                  value={savedDates.includes(dateIso) ? dateIso : ""}
                  onChange={setDateIso}
                  options={savedDates.map((date) => ({
                    value: date,
                    label: new Date(`${date}T12:00:00`).toLocaleDateString("en-ZA", { day: "numeric", month: "long", year: "numeric" }),
                  }))}
                />
              </div>
            )}
            <button className="btn ghost sm" aria-label="Refresh register" data-tooltip="Refresh register" disabled={refreshing || signing || deleting} onClick={() => void refresh()}>
              <Icon name="refresh" size={15} /> {refreshing ? "Refreshing…" : "Refresh"}
            </button>
            {staff && (
              <button className="btn ghost sm" aria-label="Download register as PDF" data-tooltip="Download as PDF" onClick={() => void printLandscape()}>
                <Icon name="document" size={15} /> Download as PDF
              </button>
            )}
            {staff && (
              <button className="btn ghost sm" aria-label="Download registers" data-tooltip="Download registers" disabled={loadingAll} onClick={() => void downloadAll()}>
                <Icon name="cloudDownload" size={15} /> {loadingAll ? "Gathering registers…" : "Download registers…"}
              </button>
            )}
            {staff && (
              <button className="btn ghost sm" aria-label="Fix signatures" data-tooltip="Fix signatures" disabled={fixingSig} onClick={() => void fixSignatures()}>
                <Icon name="wrench" size={15} /> {fixingSig ? "Cleaning…" : "Fix signatures"}
              </button>
            )}
            {isAdminRole(profile.role) && (
              <button className="btn ghost sm danger" aria-label="Clear register" data-tooltip="Clear register" disabled={deleting} onClick={() => setConfirming({ kind: "register" })}>
                <Icon name="trash" size={15} /> Clear register
              </button>
            )}
            </div>
          </div>
          {downloadProgress && <div className="att-download-progress" role="status" aria-live="polite"><span>{downloadProgress.label} — <strong>{downloadProgress.percent}%</strong></span><progress max={100} value={downloadProgress.percent} aria-label="Register download progress" /></div>}
          {removableProfiles.length > 0 && <div className="att-remove-user" role="group" aria-label="Remove a signed user">
            <Select ariaLabel="Signed user to remove" placeholder="Select a signed user" disabled={deleting}
              value={removableProfiles.includes(removeProfileId) ? removeProfileId : ""}
              onChange={setRemoveProfileId} options={removableProfiles.map(pid => ({value: pid, label: `${reg.rows[pid].name} ${reg.rows[pid].surname}`}))} />
            <button type="button" className="btn ghost sm danger" disabled={deleting || !removableProfiles.includes(removeProfileId)}
              onClick={() => setConfirming({kind: "row", pid: removeProfileId})}>
              <Icon name="trash" size={16} />Remove signed user
            </button>
          </div>}
          {(fixNote || attendanceNote || (staff && !Object.keys(reg.rows).length && savedDates.length > 0) || signed) && (
            <div className="att-control-status" role="status" aria-live="polite">
              {fixNote && <span className="att-note">{fixNote}</span>}
              {attendanceNote && <span className="att-note">{attendanceNote}</span>}
              {staff && !Object.keys(reg.rows).length && savedDates.length > 0 && (
                <span className="att-note">No signatures on this date. Open a saved register to view earlier entries.</span>
              )}
              {signed && (
                <span className="att-note">
                  {staff ? "You have signed — you can still edit your row." : "You have signed the register."}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {askSig && (
        <div className="card att-sigask no-print">
          <h3>Add your signature</h3>
          <p>
            Draw your usual signature below or use the upload control to add a clear photo. It is
            saved to your profile and can be reused on the attendance register.
          </p>
          <DocumentSignature
            className="attendance-signature-input"
            value={sigPreview ?? ""}
            label="Attendance signature"
            onChange={value => setSigPreview(value.startsWith("data:image/") ? value : null)}
          />
          <div className="att-sigask-actions">
            <button className="btn primary" disabled={!sigPreview} onClick={saveSigAndSign}>
              <Icon name="check" /> Save signature &amp; sign the register
            </button>
            <button className="btn ghost" onClick={skipSig}>
              Continue without a signature image
            </button>
          </div>
        </div>
      )}

      {pickRegs && (
        <div className="card att-pickdates no-print">
          <h3>Bulk print registers</h3>
          <p>
            Choose the session dates to include. Each register prints on its own A4 landscape
            page — pick “Save as PDF” in the print dialog to download them as one document.
          </p>
          <div className="att-pick-list">
            {pickRegs.map((r) => {
              const n = Object.keys(r.data.rows).length;
              return (
                <label key={r.date} className="att-pick-date">
                  <input
                    type="checkbox"
                    checked={pickedDates.has(r.date)}
                    onChange={() => togglePicked(r.date)}
                  />
                  <span className="att-pick-when">
                    {new Date(`${r.date}T12:00:00`).toLocaleDateString(undefined, {
                      weekday: "short",
                      day: "numeric",
                      month: "long",
                      year: "numeric",
                    })}
                  </span>
                  <span className="att-pick-count">
                    {n} signature{n === 1 ? "" : "s"}
                  </span>
                </label>
              );
            })}
          </div>
          <div className="att-sigask-actions">
            <button className="btn" disabled={loadingAll || !pickedDates.size} onClick={downloadPickedHtml}>Download selected HTML ({pickedDates.size})</button>
            <button className="btn primary att-print-selected" disabled={loadingAll || !pickedDates.size} onClick={printPicked}>
              <Icon name="download" size={13} /> Print selected ({pickedDates.size})
            </button>
            <button
              className="btn ghost"
              onClick={() =>
                setPickedDates(
                  pickedDates.size === pickRegs.length
                    ? new Set()
                    : new Set(pickRegs.map((r) => r.date))
                )
              }
            >
              {pickedDates.size === pickRegs.length ? "Clear all" : "Select all"}
            </button>
            <button className="btn ghost" onClick={() => setPickRegs(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {allRegs &&
        createPortal(
          <div className="att-all">
            {allRegs.map((r) => (
              <StaticSheet
                key={r.date}
                dateIso={r.date}
                data={visibleRegister(r.data)}
                signatureImages={profileSignatures}
              />
            ))}
          </div>,
          document.body
        )}
      <FitSheet width={1060}>
      <div className="att-sheet">
        <div className="att-logo">
          <img src="/downloads/cropped-cropped-Final_Full-Logo2-768x255.png" alt="Eruditio — Empower · Develop · Transform" />
        </div>

        <div className="att-banner">ATTENDANCE REGISTER</div>

        <table className="att-head">
          <tbody>
            <tr>
              <td className="lbl">Course</td>
              <td>{hdrCell("course")}</td>
              <td className="lbl">Venue</td>
              <td>{hdrCell("venue")}</td>
            </tr>
            <tr>
              <td className="lbl">NQF Level</td>
              <td>{hdrCell("nqf")}</td>
              <td className="lbl">Credits</td>
              <td>{hdrCell("credits")}</td>
            </tr>
            <tr>
              <td className="lbl">Unit Standards</td>
              <td>{hdrCell("unitStandards")}</td>
              <td className="lbl">Type</td>
              <td className="att-types">
                {TYPE_OPTIONS.map((t) => (
                  <button
                    key={t}
                    type="button"
                    className="att-type"
                    disabled={!staff}
                    onClick={() => setHdr("type", hdr("type") === t ? "" : t)}
                  >
                    {t} <span className={`att-radio${hdr("type") === t ? " on" : ""}`} />
                  </button>
                ))}
              </td>
            </tr>
          </tbody>
        </table>

        <div className="att-main-wrap">
          <img
            className="att-watermark icon"
            src="/downloads/Colour-ICon_1-scaled-1536x1339.png"
            alt=""
            aria-hidden="true"
          />
          <img
            className="att-watermark full"
            src="/downloads/cropped-cropped-Final_Full-Logo2-768x255.png"
            alt=""
            aria-hidden="true"
          />
          <table className="att-main">
            <thead>
              <tr>
                <th colSpan={2}>Name</th>
                <th>Surname</th>
                <th>ID Number</th>
                <th>Race</th>
                <th>Gender</th>
                <th>Time</th>
                <th>Signature</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: Math.max(ROW_COUNT, visibleOrder.length) }, (_, i) => {
                const pid = visibleOrder[i];
                const rowSignatureImage = pid
                  ? reg.rows[pid]?.signatureImage ?? profileSignatures[pid]
                  : undefined;
                return (
                  <tr key={i}>
                    <td className="att-num">{i + 1}.</td>
                    <td className="att-name">{pid ? cell(pid, "name") : null}</td>
                    <td>{pid ? cell(pid, "surname") : null}</td>
                    <td>{pid ? cell(pid, "idNumber") : null}</td>
                    <td>{pid ? cell(pid, "race") : null}</td>
                    <td>{pid ? cell(pid, "gender") : null}</td>
                    <td>{pid ? cell(pid, "arrival") : null}</td>
                    <td className="att-sig-cell">
                      {pid && rowSignatureImage ? (
                        <img
                          className="att-sig-img"
                          src={rowSignatureImage}
                          alt={`${reg.rows[pid].name} signature`}
                        />
                      ) : pid ? (
                        cell(pid, "signature", "att-sig")
                      ) : null}
                      {pid && canDeleteRow(pid) && (
                        <button
                          className="att-clear no-print"
                          type="button"
                          aria-label={`Remove ${reg.rows[pid].name} ${reg.rows[pid].surname} from register`}
                          disabled={deleting}
                          data-app-tooltip="Remove this learner from the register"
                          onClick={() => setConfirming({ kind: "row", pid })}
                        >
                          <Icon name="trash" size={16} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <table className="att-foot">
          <tbody>
            <tr>
              <td className="lbl">Client:</td>
              <td>{hdrCell("client")}</td>
              <td className="lbl">Qualification:</td>
              <td>{hdrCell("qualification")}</td>
            </tr>
            <tr>
              <td className="lbl">Facilitator:</td>
              <td>{hdrCell("facilitator")}</td>
              <td className="lbl">Date:</td>
              <td>{hdrCell("date")}</td>
            </tr>
          </tbody>
        </table>

        <div className="att-company">
          <div>Eruditio Skills Development Consultants (Pty) Ltd</div>
          <div>Office 44/45 Villa Valencia Business Park, 244 Monument Road</div>
          <div>Glen Marais, Kempton Park 1619</div>
          <div>
            www.eruditio.co.za&ensp;<span className="att-link">info@eruditio.co.za</span>&ensp;+27 11 973 0205
          </div>
        </div>
      </div>
      </FitSheet>

      {confirming && (
        <ConfirmModal
          title={confirming.kind === "register" ? "Clear this register?" : "Remove this learner?"}
          message={
            confirming.kind === "register" ? (
              <>All signatures and edits for this date will be removed. This cannot be undone.</>
            ) : (
              <>
                Remove{" "}
                <strong>
                  {reg.rows[confirming.pid]?.name} {reg.rows[confirming.pid]?.surname}
                </strong>{" "}
                from this register? Use this when someone signed by accident.
              </>
            )
          }
          confirmLabel={confirming.kind === "register" ? "Clear register" : "Remove learner"}
          danger
          onConfirm={onConfirm}
          onCancel={() => setConfirming(null)}
        />
      )}
    </div>
  );
}
