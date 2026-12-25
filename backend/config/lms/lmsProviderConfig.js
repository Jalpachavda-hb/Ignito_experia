export const LMS_PROVIDER_CONFIG = Object.freeze({
  provider: "GTU_LMS",

  // Student calls send the student's LMS JWT. M2M (client_credentials) is optional.
  authType: process.env.LMS_TOKEN_ENDPOINT ? "STUDENT_JWT_WITH_M2M" : "STUDENT_JWT",

  tokenEndpoint:
    process.env.LMS_TOKEN_ENDPOINT,

  audience:
    process.env.LMS_API_AUDIENCE,

  scope:
    process.env.LMS_M2M_SCOPE || process.env.LMS_API_SCOPE,

  grantType:
    process.env.LMS_M2M_GRANT_TYPE ||
    "client_credentials",

  baseUrl:
    process.env.LMS_API_BASE_URL || "https://verse.ignitolearn.com",

  studentProfileEndpoint:
    process.env.LMS_STUDENT_PROFILE_ENDPOINT || "/api/StudentAPI/GetStudentProfile",

  purchasedProgrammesEndpoint:
    process.env.LMS_PURCHASED_PROGRAMMES_ENDPOINT ||
    "/api/ExperiaAPI/GetStudentPurchasedProgrammeSemesterList",

  semesterCoursesEndpoint:
    process.env.LMS_SEMESTER_COURSES_ENDPOINT ||
    "/api/ExperiaAPI/GetSemesterCourseListByProgrammeId",

  coursesBySemesterEndpoint:
    process.env.LMS_COURSES_BY_SEMESTER_ENDPOINT ||
    "/api/ExperiaAPI/GetCourseBySemesterId",

  practicalAvailableProgramsEndpoint:
    process.env.LMS_PRACTICAL_AVAILABLE_PROGRAMS_ENDPOINT ||
    "/api/ExperiaAPI/GetPracticalAvailablePrograms",

  academicProgressEndpoint:
    process.env.LMS_ACADEMIC_PROGRESS_ENDPOINT || "",

  attendanceEndpoint:
    process.env.LMS_ATTENDANCE_ENDPOINT || "",

  resultsEndpoint:
    process.env.LMS_RESULTS_ENDPOINT || "",

  status: "ACTIVE",
});
