/**
 * Reads the student's details out of a verified LMS JWT.
 *
 * The LMS is an ASP.NET application, so a claim can arrive under several names:
 * a short JWT name (email, sub), a camelCase/PascalCase name (studentId, StudentId), or a
 * .NET ClaimTypes URI (http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress).
 * Lookup ignores case. A repeated claim (.NET emits an array) yields its first value.
 *
 * LMS_JWT_CLAIM_MAP can name extra claim keys per field, as JSON, for example
 *   LMS_JWT_CLAIM_MAP={"studentId":["StuId"],"mobile":["MobileNo"]}
 * Names given there are tried before the built-in ones.
 */

const XML = "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/";
const MS = "http://schemas.microsoft.com/ws/2008/06/identity/claims/";

const CLAIM_NAMES = {
  subject: ["sub", "nameid", `${XML}nameidentifier`, "user_id", "userId", "uid", "id"],
  email: ["email", "Email", `${XML}emailaddress`, "upn", `${XML}upn`, "preferred_username", "unique_name"],
  name: ["name", "fullName", "FullName", "applicantFullName", "studentName", `${XML}name`, "unique_name"],
  givenName: ["given_name", "firstName", "FirstName", `${XML}givenname`],
  familyName: ["family_name", "lastName", "LastName", `${XML}surname`],
  studentId: ["studentId", "student_id", "lmsStudentId", "StudentID"],
  admissionId: ["studentDegreeAdmissionId", "student_degree_admission_id", "admissionId", "AdmissionId"],
  tenantSlug: ["tenantSlug", "slug", "universitySlug", "university_slug", "tenant"],
  tenantId: ["tenantId", "universityId", "tenant_id", "university_id"],
  provider: ["provider", "lmsProvider"],
  role: ["role", "roles", `${MS}role`],
  mobile: ["mobile", "mobileNo", "mobileNumber", "phone_number", "phone", `${XML}mobilephone`],
  alternateMobile: ["alternateMobile", "alternateMobileNo", "alternate_mobile"],
  gender: ["gender", `${XML}gender`],
  dateOfBirth: ["dateOfBirth", "dob", "birthdate", `${XML}dateofbirth`],
  address: ["address", `${XML}streetaddress`],
  profileImage: ["studentProfileImage", "profileImage", "picture", "photo"],
  enrollmentNumber: ["enrollmentNumber", "enrollmentNo", "enrolmentNumber", "studentCode"],
  programmeName: ["programName", "programmeName", "program", "programme"],
  programmeId: ["programId", "programmeId"],
  currentSemester: ["currentSemester", "semester", "semesterName"],
  collegeName: ["collegeName", "college", "instituteName"],
  replayId: ["jti", "nonce"],
};

function extraNames(env) {
  const raw = env?.LMS_JWT_CLAIM_MAP;
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    console.warn("[lmsClaims] LMS_JWT_CLAIM_MAP is not valid JSON; ignoring it.");
    return {};
  }
}

function clean(value) {
  if (Array.isArray(value)) value = value.find((v) => v != null && String(v).trim() !== "");
  if (value == null || typeof value === "object") return null;
  const text = String(value).trim();
  return text && text !== "null" && text !== "undefined" ? text : null;
}

function indexClaims(payload) {
  const index = new Map();
  for (const [key, value] of Object.entries(payload || {})) {
    const lower = key.toLowerCase();
    if (!index.has(lower)) index.set(lower, value);
  }
  return index;
}

function pick(index, names) {
  for (const name of names) {
    const value = clean(index.get(String(name).toLowerCase()));
    if (value) return value;
  }
  return null;
}

/** @returns {Record<string, string|null>} normalised student fields from the token */
export function readLmsClaims(payload, env = process.env) {
  const index = indexClaims(payload);
  const extra = extraNames(env);
  const out = {};
  for (const [field, names] of Object.entries(CLAIM_NAMES)) {
    const custom = Array.isArray(extra[field]) ? extra[field] : extra[field] ? [extra[field]] : [];
    out[field] = pick(index, [...custom, ...names]);
  }

  // unique_name / preferred_username are emails only when they look like one.
  if (out.email && !out.email.includes("@")) out.email = null;
  if (out.email) out.email = out.email.toLowerCase();

  if (!out.name) {
    const joined = [out.givenName, out.familyName].filter(Boolean).join(" ").trim();
    out.name = joined || null;
  }
  // An email is not a display name.
  if (out.name && out.name.includes("@") && out.name === out.email) {
    const joined = [out.givenName, out.familyName].filter(Boolean).join(" ").trim();
    out.name = joined || null;
  }
  if (out.tenantSlug) out.tenantSlug = out.tenantSlug.toLowerCase();
  return out;
}
