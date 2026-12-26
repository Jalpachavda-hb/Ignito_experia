/**
 * Unified student lab access: university-assigned labs ∪ student-purchased labs.
 *
 * Sources (existing data only, no new assignment mechanism):
 *   - university: the student's LMS programmes -> course catalogue -> course codes ->
 *                 course_lab_mappings (tenant_id = student's TenantId or 'PLATFORM', status
 *                 'active'). Only real mapping rows count; nothing is guessed.
 *   - purchased:  student_lab_token_transactions rows of type PURCHASE for this student.
 *   - granted:    a student_lab_token_wallets row with no purchase and no current course
 *                 mapping (e.g. tokens provisioned at SSO or by an admin). The student holds
 *                 tokens for the lab, so it stays usable and is labelled honestly.
 *   - free:       an active catalog lab whose owner AccessType is FREE. Every student gets it,
 *                 with no purchase, wallet or mapping row, and it never needs tokens.
 * Catalog:       ignito_experia_owner.labs. Deleted labs never appear; inactive labs appear
 *                 only when the student already has access, marked inactive and not launchable.
 *
 * One entry per lab (keyed by the canonical lab key: LabCode without "lab-"/"-lab"), with the
 * set of sources kept internally and exposed as accessSource university|purchased|both|granted|free
 * ("free" only when there is no other source; labAccessType/isFree say whether tokens are needed).
 */
import pool from "../lib/mysql.js";
import { loadStudentLmsContext, loadOwnedProgrammes } from "./lms/studentLmsContext.js";
import { lmsCourseService } from "./lms/LmsCourseService.js";
import { collectSemesterNumbers } from "./lms/programmeNormalize.js";
import { lmsResponseCache } from "./lms/LmsResponseCache.js";
import { resolveLabAlias } from "../lib/labAliases.js";
import { LAB_ACCESS_TYPES, isFreeAccessType } from "../lib/labAccessType.js";
import { canonicalLabKey as familyLabKey } from "../lib/labIdentity.js";

const ACCESS_TTL_SECONDS = Number(process.env.LAB_ACCESS_CACHE_TTL_SECONDS || 60);
const CATALOG_TTL_MS = Number(process.env.LAB_CATALOG_CACHE_TTL_MS || 30000);

export const canonicalLabKey = (value) =>
  String(value || "").toLowerCase().trim().replace(/^lab-/, "").replace(/-lab$/, "");

/** Every key a lab can be referred to by (code, canonical, legacy alias target). */
function labKeys(value) {
  const raw = String(value || "").toLowerCase().trim();
  if (!raw) return [];
  const keys = new Set([raw, canonicalLabKey(raw)]);
  const alias = String(resolveLabAlias(raw) || "").toLowerCase();
  if (alias) { keys.add(alias); keys.add(canonicalLabKey(alias)); }
  return [...keys];
}

const accessCacheKey = (userId) => `labaccess:v1:${String(userId)}`;

export async function invalidateStudentLabAccess(userId) {
  if (userId == null) return;
  await lmsResponseCache.invalidate(accessCacheKey(userId)).catch(() => {});
}

// ---------- catalog (global, not user-specific: safe to share between students) ----------
let catalogCache = { at: 0, rows: null, pending: null };

export async function loadLabCatalog({ db = pool, force = false } = {}) {
  const now = Date.now();
  if (!force && catalogCache.rows && now - catalogCache.at < CATALOG_TTL_MS) return catalogCache.rows;
  if (catalogCache.pending) return catalogCache.pending;
  catalogCache.pending = (async () => {
    // Newest schema first. AccessType (owner 008) or lab_categories (owner 007) may not exist yet
    // on an older owner database; then every lab is PAID, which is the existing behaviour.
    const joinedSelect = (accessCol) =>
      `SELECT l.\`LabId\`, l.\`LabCode\`, l.\`Title\`, l.\`Subtitle\`, l.\`Semester\`, l.\`Logo\`, l.\`BaseTokenPrice\`, ${accessCol}l.\`Complexity\`,
              l.\`Category\`, l.\`CategoryId\`, l.\`Description\`, l.\`RuntimeType\`, l.\`DisplayOrder\`, l.\`Status\`, l.\`IsDeleted\`,
              c.\`CategoryName\` AS \`JoinedCategoryName\`, c.\`Image\` AS \`CategoryImage\`,
              c.\`DisplayOrder\` AS \`CategoryDisplayOrder\`, c.\`IsActive\` AS \`CategoryIsActive\`
       FROM \`ignito_experia_owner\`.\`labs\` l
       LEFT JOIN \`ignito_experia_owner\`.\`lab_categories\` c ON l.\`CategoryId\` = c.\`CategoryId\`
       WHERE l.\`IsDeleted\` = 0`;
    const plainSelect = (accessCol) =>
      `SELECT \`LabId\`, \`LabCode\`, \`Title\`, \`Subtitle\`, \`Semester\`, \`Logo\`, \`BaseTokenPrice\`, ${accessCol}\`Complexity\`,
              \`Category\`, \`Description\`, \`RuntimeType\`, \`DisplayOrder\`, \`Status\`, \`IsDeleted\`
       FROM \`ignito_experia_owner\`.\`labs\`
       WHERE \`IsDeleted\` = 0`;
    const attempts = [
      joinedSelect("l.`AccessType`, "),
      joinedSelect(""),
      plainSelect("`AccessType`, "),
      plainSelect(""),
    ];
    let rows;
    let lastError;
    for (const sql of attempts) {
      try {
        [rows] = await db.query(sql);
        break;
      } catch (err) {
        lastError = err;
      }
    }
    if (!rows) throw lastError;
    catalogCache = { at: Date.now(), rows, pending: null };
    return rows;
  })().catch((err) => {
    catalogCache.pending = null;
    throw err;
  });
  return catalogCache.pending;
}

export function resetLabCatalogCache() {
  catalogCache = { at: 0, rows: null, pending: null };
}

/** Catalog row for a lab code / id / legacy alias, or null. */
export function findCatalogLab(rows, labRef) {
  const byKey = indexCatalog(rows || []);
  for (const key of [...labKeys(labRef), String(labRef || "")]) {
    const lab = byKey.get(key);
    if (lab) return lab;
  }
  return null;
}

/**
 * Owner catalog row for a lab, read from the database now (not from the shared cache), so a
 * Paid <-> Free change by the Owner applies to the very next lab start. Used to decide whether a
 * start may skip the token check: the request body is never consulted. Null when unknown/deleted.
 */
export async function getCatalogLabFresh(labRef, { db = pool } = {}) {
  const rows = await loadLabCatalog({ db, force: true });
  return findCatalogLab(rows, labRef);
}

function indexCatalog(rows) {
  const byKey = new Map();
  for (const lab of rows) {
    for (const key of [...labKeys(lab.LabCode), String(lab.LabId)]) {
      if (!byKey.has(key)) byKey.set(key, lab);
    }
  }
  // Wallets and purchases are stored under the lab family key (lib/labIdentity.js, e.g. "dotnet",
  // "dbms"). Index those too, after the exact codes so an exact code always wins.
  for (const lab of rows) {
    const familyKey = familyLabKey(lab.LabCode, lab.Title);
    if (familyKey && !byKey.has(familyKey)) byKey.set(familyKey, lab);
  }
  return byKey;
}

// ---------- university source ----------
async function universityCourseCodes(ctx) {
  if (!ctx?.universityStudent || !ctx?.tenant) return { codes: [], lmsStatus: null };
  const owned = await loadOwnedProgrammes(ctx);
  const programmes = owned.programmes || [];
  if (!programmes.length) return { codes: [], lmsStatus: owned.lmsStatus || "LMS_NO_PROGRAMMES" };

  // Programme catalogues in parallel (each is cached by LmsResponseCache).
  const results = await Promise.allSettled(
    programmes.map((programme) =>
      lmsCourseService.getByProgramme({
        tenantId: ctx.tenant.TenantId,
        provider: ctx.provider,
        programmeId: programme.programmeId ?? programme.programId,
        semester: null,
        externalStudentId: ctx.externalStudentId,
      }).then((catalogue) => ({ programme, catalogue }))
    )
  );

  const codes = new Set();
  let anyLive = false;
  for (const r of results) {
    if (r.status !== "fulfilled") continue;
    const { programme, catalogue } = r.value;
    if (catalogue?.lmsStatus !== "LIVE") continue;
    anyLive = true;
    const allowed = collectSemesterNumbers(
      catalogue.semesterList,
      programme?.semesters
    );
    for (const course of catalogue.courseList || []) {
      const sem = course?.semesterNumber ?? course?.semesterId ?? course?.semester;
      if (allowed.size && sem != null && sem !== "" && !allowed.has(String(sem))) continue;
      const code = String(course?.courseCode || course?.code || course?.subjectCode || "").trim();
      if (code) codes.add(code);
    }
  }
  return { codes: [...codes], lmsStatus: anyLive ? "LIVE" : (owned.lmsStatus || "LMS_COURSES_UNAVAILABLE") };
}

async function universityMappings(db, tenantId, codes) {
  if (!tenantId || !codes.length) return [];
  const [rows] = await db.query(
    `SELECT lab_id, course_code, practical_credit, tenant_id
     FROM course_lab_mappings
     WHERE (tenant_id = ? OR tenant_id = 'PLATFORM')
       AND status = 'active'
       AND course_code IN (${codes.map(() => "?").join(",")})
     ORDER BY CASE WHEN tenant_id = ? THEN 0 ELSE 1 END, id DESC`,
    [tenantId, ...codes, tenantId]
  );
  return rows;
}

// ---------- wallet / purchase source ----------
async function walletsAndPurchases(db, userId, email) {
  const sid = String(userId);
  const [wallets] = await db.query(
    `SELECT LabId, TotalPurchasedTokens, ConsumedTokens,
            CASE WHEN CAST(TotalPurchasedTokens AS SIGNED) >= CAST(ConsumedTokens AS SIGNED)
                 THEN CAST(TotalPurchasedTokens AS SIGNED) - CAST(ConsumedTokens AS SIGNED) ELSE 0 END AS RemainingTokens
     FROM student_lab_token_wallets
     WHERE StudentId = ? OR (? IS NOT NULL AND LOWER(StudentId) = LOWER(?))`,
    [sid, email || null, email || null]
  );
  const [purchases] = await db.query(
    `SELECT DISTINCT LabId
     FROM student_lab_token_transactions
     WHERE (StudentId = ? OR (? IS NOT NULL AND LOWER(StudentId) = LOWER(?)))
       AND TransactionType = 'PURCHASE'`,
    [sid, email || null, email || null]
  );
  return { wallets, purchases };
}

/**
 * Pure merge step (exported for tests).
 * @returns {Array<object>} one entry per catalog lab the student may access
 */
export function mergeLabAccess({ catalog, universityRows = [], wallets = [], purchases = [] }) {
  const byKey = indexCatalog(catalog);
  const entries = new Map(); // catalog LabId -> entry

  const entryFor = (labRef) => {
    let lab = null;
    for (const key of labKeys(labRef)) {
      lab = byKey.get(key);
      if (lab) break;
    }
    if (!lab) return null; // deleted or unknown lab: never exposed
    let entry = entries.get(lab.LabId);
    if (!entry) {
      entry = { lab, sources: new Set(), courses: new Set(), practicalCredit: null, remainingTokens: 0, totalTokens: 0, consumedTokens: 0, hasWallet: false };
      entries.set(lab.LabId, entry);
    }
    return entry;
  };

  for (const row of universityRows) {
    const entry = entryFor(row.lab_id);
    if (!entry) continue;
    entry.sources.add("university");
    if (row.course_code) entry.courses.add(String(row.course_code));
    const credit = Number(row.practical_credit);
    if (Number.isFinite(credit) && credit > 0) entry.practicalCredit = Math.max(entry.practicalCredit || 0, credit);
  }
  for (const row of purchases) {
    const entry = entryFor(row.LabId);
    if (entry) entry.sources.add("purchased");
  }
  for (const w of wallets) {
    const entry = entryFor(w.LabId);
    if (!entry) continue;
    entry.hasWallet = true;
    // Several legacy rows can exist for one lab (e.g. "java" and "java-lab"); add them up.
    entry.remainingTokens += Math.max(0, Number(w.RemainingTokens) || 0);
    entry.totalTokens += Number(w.TotalPurchasedTokens) || 0;
    entry.consumedTokens += Number(w.ConsumedTokens) || 0;
  }
  // FREE labs (owner AccessType) are open to every student without a purchase, wallet or
  // mapping. Only active ones are added here; an inactive FREE lab still appears when the student
  // already had access through another source, like any other inactive lab. A lab that is also
  // purchased/assigned keeps a single entry (keyed by LabId), so nothing is listed twice.
  for (const lab of catalog) {
    if (!isFreeAccessType(lab.AccessType)) continue;
    if (String(lab.Status || "").toLowerCase() !== "active") continue;
    const entry = entryFor(lab.LabCode);
    if (entry) entry.sources.add("free");
  }

  const result = [];
  for (const entry of entries.values()) {
    // Same rule as before ("no purchase and no mapping"); a FREE source does not hide it.
    if (entry.hasWallet && !entry.sources.has("university") && !entry.sources.has("purchased")) entry.sources.add("granted");
    if (!entry.sources.size) continue;
    const { lab } = entry;
    const active = String(lab.Status || "").toLowerCase() === "active";
    const isFree = isFreeAccessType(lab.AccessType);
    const university = entry.sources.has("university");
    const purchased = entry.sources.has("purchased");
    const granted = entry.sources.has("granted");
    const accessSource = university && purchased ? "both" : university ? "university" : purchased ? "purchased" : granted ? "granted" : "free";
    const hasTokens = entry.remainingTokens > 0;
    const isCatActive = lab.CategoryId != null && lab.JoinedCategoryName != null && Boolean(lab.CategoryIsActive);
    const categoryId = isCatActive ? Number(lab.CategoryId) : null;
    const categoryName = isCatActive ? lab.JoinedCategoryName : null;
    result.push({
      id: lab.LabCode,
      labId: lab.LabCode,
      dbId: lab.LabId,
      labCode: lab.LabCode,
      title: lab.Title || lab.LabCode,
      subtitle: lab.Subtitle || "",
      semester: lab.Semester || "",
      logo: lab.Logo || "",
      category: categoryName || lab.Category || "",
      categoryId,
      categoryName,
      categoryImage: isCatActive ? (lab.CategoryImage || null) : null,
      categoryDisplayOrder: isCatActive && lab.CategoryDisplayOrder != null ? Number(lab.CategoryDisplayOrder) : null,
      complexity: lab.Complexity || "",
      description: lab.Description || "",
      runtimeType: lab.RuntimeType || "",
      baseTokenPrice: lab.BaseTokenPrice != null ? Number(lab.BaseTokenPrice) : null,
      // Named labAccessType: the student UI already uses accessType for university/personal.
      labAccessType: isFree ? LAB_ACCESS_TYPES.FREE : LAB_ACCESS_TYPES.PAID,
      isFree,
      displayOrder: Number(lab.DisplayOrder) || 0,
      status: active ? "active" : "inactive",
      access: {
        accessSource,
        sources: [...entry.sources].sort(),
        viaUniversity: university,
        viaPurchase: purchased,
        viaFree: isFree,
        isFree,
        courses: [...entry.courses].sort(),
        practicalCredit: entry.practicalCredit,
        // Wallet figures are reported unchanged (a FREE lab never touches the wallet).
        remainingTokens: entry.remainingTokens,
        totalTokens: entry.totalTokens,
        consumedTokens: entry.consumedTokens,
        hasTokens,
        // FREE: no tokens needed. Otherwise a university lab without a wallet yet gets its
        // course credit on first start.
        canLaunch: active && (isFree || hasTokens || (university && !entry.hasWallet)),
        needsTokens: active && !isFree && !hasTokens && !(university && !entry.hasWallet),
      },
    });
  }
  result.sort((a, b) => a.displayOrder - b.displayOrder || a.title.localeCompare(b.title));
  return result;
}

class StudentLabAccessService {
  /**
   * @returns {Promise<{ labs: object[], tenantId: string|null, isLmsStudent: boolean, universityStatus: string|null, generatedAt: string, cache: "HIT"|"MISS" }>}
   */
  async getAccess(auth, { forceRefresh = false, db = pool, resolveCourseCodes = universityCourseCodes } = {}) {
    if (!auth?.userId) throw new Error("auth.userId required");
    const key = accessCacheKey(auth.userId);
    if (!forceRefresh) {
      const cached = await lmsResponseCache.read(key).catch(() => null);
      if (cached) return { ...cached, cache: "HIT" };
    }

    const ctx = await loadStudentLmsContext(auth);
    const userId = ctx.profile?.UserId ?? auth.userId;
    const email = ctx.profile?.Email || auth.email || null;
    const tenantId = ctx.tenant?.TenantId || null;

    const [catalog, uni, owned] = await Promise.all([
      loadLabCatalog({ db }),
      resolveCourseCodes(ctx).catch((err) => {
        console.warn("[StudentLabAccess] LMS courses unavailable:", err.message);
        return { codes: [], lmsStatus: "LMS_COURSES_UNAVAILABLE" };
      }),
      walletsAndPurchases(db, userId, email),
    ]);
    const universityRows = await universityMappings(db, tenantId, uni.codes);

    const labs = mergeLabAccess({ catalog, universityRows, wallets: owned.wallets, purchases: owned.purchases });
    const payload = {
      labs,
      tenantId,
      isLmsStudent: Boolean(ctx.universityStudent),
      // LIVE, or why university labs could not be confirmed (purchased/granted labs still listed).
      universityStatus: ctx.universityStudent ? uni.lmsStatus : null,
      generatedAt: new Date().toISOString(),
    };
    // Only cache a complete answer; an LMS outage should not pin a partial list for a minute.
    if (!ctx.universityStudent || uni.lmsStatus === "LIVE") {
      await lmsResponseCache.write(key, payload, ACCESS_TTL_SECONDS).catch(() => {});
    }
    return { ...payload, cache: "MISS" };
  }

  /** Access entry for one lab, or null when the student has no access. */
  async getLabAccess(auth, labRef, opts = {}) {
    const { labs } = await this.getAccess(auth, opts);
    const wanted = new Set(labKeys(labRef));
    return labs.find((l) => labKeys(l.labCode).some((k) => wanted.has(k)) || wanted.has(String(l.dbId))) || null;
  }
}

export const studentLabAccessService = new StudentLabAccessService();
export default studentLabAccessService;
