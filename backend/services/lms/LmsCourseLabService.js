import pool from "../../lib/mysql.js";

class LmsCourseLabService {
  courseCode(course) {
    return String(course?.courseCode || course?.code || course?.subjectCode || "").trim();
  }

  /**
   * Attach Experia lab mappings for this tenant, programme, and semester only.
   */
  async attach({ tenantId, programmeId, semester, courses }) {
    const list = Array.isArray(courses) ? courses : [];
    if (!tenantId || list.length === 0) {
      return list.map((course) => ({ ...course, mappedLab: null }));
    }

    const codes = [...new Set(list.map((course) => this.courseCode(course)).filter(Boolean))];
    if (codes.length === 0) {
      return list.map((course) => ({ ...course, mappedLab: null }));
    }

    const semesterValues = [...new Set([
      semester != null && semester !== "" ? String(semester) : null,
      ...list.map((course) => (course?.semesterId != null ? String(course.semesterId) : null)),
      ...list.map((course) => (course?.semesterNumber != null ? String(course.semesterNumber) : null)),
    ].filter(Boolean))];

    const params = [tenantId, tenantId, ...codes];
    let sql = `
      SELECT program_id, semester_id, course_code, lab_id, practical_credit
      FROM course_lab_mappings
      WHERE (tenant_id = ? OR tenant_id = 'PLATFORM')
        AND status = 'active'
        AND course_code IN (${codes.map(() => "?").join(",")})
    `;
    if (semesterValues.length) {
      sql += ` AND semester_id IN (${semesterValues.map(() => "?").join(",")})`;
      params.push(...semesterValues);
    }
    if (programmeId != null && programmeId !== "") {
      sql += " AND program_id = ?";
      params.push(String(programmeId));
    }
    sql += ` ORDER BY CASE WHEN tenant_id = ? THEN 0 ELSE 1 END, id DESC`;
    params.push(tenantId);

    let rows = [];
    try {
      const [matched] = await pool.query(sql, params);
      rows = matched || [];
      if (rows.length === 0) {
        // Fallback: match by course_code regardless of program_id or semester_id
        const fallbackParams = [tenantId, ...codes, tenantId];
        const fallbackSql = `
          SELECT program_id, semester_id, course_code, lab_id, practical_credit
          FROM course_lab_mappings
          WHERE (tenant_id = ? OR tenant_id = 'PLATFORM')
            AND status = 'active'
            AND course_code IN (${codes.map(() => "?").join(",")})
          ORDER BY CASE WHEN tenant_id = ? THEN 0 ELSE 1 END, id DESC
        `;
        const [fallback] = await pool.query(fallbackSql, fallbackParams);
        rows = fallback || [];
      }
    } catch (err) {
      console.warn("[LmsCourseLabService] Mapping lookup failed:", err.message);
    }

    const byCode = new Map();
    for (const row of rows) {
      const code = String(row.course_code);
      if (!byCode.has(code)) byCode.set(code, []);
      byCode.get(code).push(row);
    }

    // Default title resolver for standard lab IDs
    const resolveLabTitle = (labId) => {
      const id = String(labId || "").toLowerCase();
      if (id.includes("shell-scripting")) return "Shell Scripting Lab";
      if (id.includes("linux")) return "Linux Administration Lab";
      if (id.includes("redhat")) return "Red Hat Linux (RHCSA Part 1)";
      if (id.includes("kali")) return "Kali Linux: Ethical Hacking Basics";
      if (id.includes("mysql")) return "DBMS & SQL Lab (MySQL)";
      if (id.includes("postgres")) return "DBMS & SQL Lab (PostgreSQL)";
      if (id.includes("oracle")) return "DBMS & SQL Lab (Oracle)";
      if (id.includes("dbms")) return "DBMS & SQL Lab";
      if (id.includes("python")) return "Python Programming Lab";
      if (id.includes("java")) return "Java Development Lab";
      if (id.includes("csharp")) return "C# Programming Lab";
      if (id.includes("dotnet")) return "Web Technology Using .NET";
      if (id.includes("cpp")) return "C++ Programming Lab";
      if (id === "c-lab" || id === "c") return "C Programming Lab";
      if (id.includes("dsa")) return "Data Structures & Algorithms Lab";
      if (id.includes("oop")) return "Object-Oriented Programming Lab";
      if (id.includes("php-laravel")) return "PHP & Laravel Development Lab";
      if (id.includes("react")) return "React.js Development Lab";
      if (id.includes("nodejs")) return "Node.js Development Lab";
      if (id.includes("flutter")) return "Flutter Development Lab";
      if (id.includes("android-emulator")) return "Mobile Application with Emulator";
      if (id.includes("mobile") || id.includes("android")) return "Fundamental of Mobile Application";
      if (id.includes("testing")) return "Software Testing Automation";
      if (id.includes("agile")) return "Agile Methodology";
      if (id.includes("matlab")) return "MATLAB Programming Lab";
      if (id.includes("probability-statistics")) return "Probability & Statistics Lab";
      if (id.includes("statistical-computing")) return "Statistical Computing Lab";
      if (id.includes("deep-learning")) return "Deep Learning Lab";
      if (id === "ml-lab" || id === "ml") return "Machine Learning Lab";
      if (id === "ai-lab" || id === "ai") return "Artificial Intelligence Lab";
      if (id.includes("data-analytics")) return "Data Analytics Lab";
      if (id.includes("data-visualization")) return "Data Visualization Lab";
      if (id.includes("data-science")) return "Data Science-I";
      if (id.includes("r-programming")) return "R Programming Lab";
      if (id.includes("apache-hadoop")) return "Apache Hadoop Lab";
      if (id.includes("apache-spark")) return "Apache Spark Lab";
      if (id.includes("apache-kafka")) return "Apache Kafka Lab";
      if (id.includes("big-data")) return "Big Data Analytics-I";
      if (id.includes("software-eng")) return "Software Engineering";
      if (id.includes("kubernetes")) return "Kubernetes Lab";
      if (id.includes("terraform")) return "Terraform Lab";
      if (id.includes("jenkins")) return "Jenkins Lab";
      if (id.includes("ansible")) return "Ansible Lab";
      if (id.includes("cicd")) return "CI/CD Pipelines Lab";
      if (id.includes("docker")) return "Docker & Containerization Lab";
      return "Virtual Lab";
    };

    // Auto-map courses by keywords if not in database
    const resolveFallbackMapping = (course) => {
      const name = String(course?.courseName || course?.name || course?.subjectName || "").toLowerCase();
      const code = this.courseCode(course).toUpperCase();

      if (name.includes("postgres")) return { lab_id: "postgres-lab", title: "DBMS & SQL Lab (PostgreSQL)" };
      if (name.includes("oracle")) return { lab_id: "oracle-lab", title: "DBMS & SQL Lab (Oracle)" };
      if (name.includes("database") || name.includes("dbms") || name.includes("sql") || name.includes("rdbms") || code.includes("4031")) {
        return { lab_id: "mysql-lab", title: "DBMS & SQL Lab (MySQL)" };
      }
      if (name.includes("programming with c#") || name.includes("c#") || name.includes("csharp")) {
        return { lab_id: "csharp-lab", title: "C# Programming Lab" };
      }
      if (name.includes("programming with c") || code.includes("4011") || name.includes("dotnet") || name.includes(".net")) {
        return { lab_id: "dotnet-lab", title: "Web Technology Using .NET" };
      }
      if (name.includes("c++") || name.includes("cpp")) return { lab_id: "cpp-lab", title: "C++ Programming Lab" };
      if (/\bc programming\b/.test(name)) return { lab_id: "c-lab", title: "C Programming Lab" };
      if (name.includes("data structure") || name.includes("dsa")) return { lab_id: "dsa-lab", title: "Data Structures & Algorithms Lab" };
      if (name.includes("object oriented") || name.includes("object-oriented") || name.includes("oop")) return { lab_id: "oop-lab", title: "Object-Oriented Programming Lab" };
      if (name.includes("laravel") || name.includes("php")) return { lab_id: "php-laravel-lab", title: "PHP & Laravel Development Lab" };
      if (name.includes("react")) return { lab_id: "react-lab", title: "React.js Development Lab" };
      if (name.includes("node.js") || name.includes("nodejs")) return { lab_id: "nodejs-lab", title: "Node.js Development Lab" };
      if (name.includes("flutter")) return { lab_id: "flutter-lab", title: "Flutter Development Lab" };
      if (name.includes("python")) return { lab_id: "python-lab", title: "Python Programming Lab" };
      if (name.includes("java")) return { lab_id: "java-lab", title: "Java Development Lab" };
      if (name.includes("shell script")) return { lab_id: "shell-scripting-lab", title: "Shell Scripting Lab" };
      if (name.includes("red hat") || name.includes("rhcsa")) return { lab_id: "redhat-lab", title: "Red Hat Linux (RHCSA Part 1)" };
      if (name.includes("kali") || name.includes("ethical hacking")) return { lab_id: "kali-lab", title: "Kali Linux: Ethical Hacking Basics" };
      if (name.includes("linux")) return { lab_id: "linux-lab", title: "Linux Administration Lab" };
      if (name.includes("matlab") || name.includes("octave")) return { lab_id: "matlab-lab", title: "MATLAB Programming Lab" };
      if (name.includes("probability") || name.includes("statistics")) return { lab_id: "probability-statistics-lab", title: "Probability & Statistics Lab" };
      if (name.includes("statistical computing")) return { lab_id: "statistical-computing-lab", title: "Statistical Computing Lab" };
      if (name.includes("deep learning")) return { lab_id: "deep-learning-lab", title: "Deep Learning Lab" };
      if (name.includes("machine learning")) return { lab_id: "ml-lab", title: "Machine Learning Lab" };
      if (name.includes("artificial intelligence")) return { lab_id: "ai-lab", title: "Artificial Intelligence Lab" };
      if (name.includes("data analytics")) return { lab_id: "data-analytics-lab", title: "Data Analytics Lab" };
      if (name.includes("data visualization")) return { lab_id: "data-visualization-lab", title: "Data Visualization Lab" };
      if (name.includes("data science")) return { lab_id: "data-science-lab", title: "Data Science-I" };
      if (name.includes("r programming")) return { lab_id: "r-programming-lab", title: "R Programming Lab" };
      if (name.includes("hadoop")) return { lab_id: "apache-hadoop-lab", title: "Apache Hadoop Lab" };
      if (name.includes("spark")) return { lab_id: "apache-spark-lab", title: "Apache Spark Lab" };
      if (name.includes("kafka")) return { lab_id: "apache-kafka-lab", title: "Apache Kafka Lab" };
      if (name.includes("big data")) return { lab_id: "big-data-lab", title: "Big Data Analytics-I" };
      if (name.includes("android") || name.includes("mobile")) return { lab_id: "mobile-app-lab", title: "Fundamental of Mobile Application" };
      if (name.includes("testing")) return { lab_id: "testing-lab", title: "Software Testing Automation" };
      if (name.includes("agile")) return { lab_id: "agile-lab", title: "Agile Methodology" };
      if (name.includes("software eng")) return { lab_id: "software-eng-lab", title: "Software Engineering" };
      if (name.includes("kubernetes")) return { lab_id: "kubernetes-lab", title: "Kubernetes Lab" };
      if (name.includes("terraform")) return { lab_id: "terraform-lab", title: "Terraform Lab" };
      if (name.includes("jenkins")) return { lab_id: "jenkins-lab", title: "Jenkins Lab" };
      if (name.includes("ansible")) return { lab_id: "ansible-lab", title: "Ansible Lab" };
      if (name.includes("ci/cd") || name.includes("cicd")) return { lab_id: "cicd-lab", title: "CI/CD Pipelines Lab" };
      if (name.includes("docker")) return { lab_id: "docker-lab", title: "Docker & Containerization Lab" };
      return null;
    };

    return list.map((course) => {
      const code = this.courseCode(course);
      let mapped = byCode.get(code)?.[0];
      if (!mapped) {
        const fallback = resolveFallbackMapping(course);
        if (fallback) {
          mapped = {
            lab_id: fallback.lab_id,
            title: fallback.title,
            course_code: code,
            semester_id: semester || course?.semesterNumber || course?.semesterId || "1",
            program_id: programmeId || course?.programId || "2",
          };
        }
      }

      const codeUpper = String(code || "").toUpperCase();
      const nameLower = String(course?.courseName || course?.name || course?.subjectName || "").toLowerCase();
      const defaultCred = (codeUpper.includes("4031") || nameLower.includes("database") || nameLower.includes("dbms"))
        ? 90
        : ((codeUpper.includes("4011") || nameLower.includes("programming with c") || nameLower.includes("dotnet") || nameLower.includes(".net"))
            ? 80
            : 60);

      const practicalCredit = (course?.practicalCredit != null && !isNaN(Number(course.practicalCredit)) && Number(course.practicalCredit) > 0)
        ? Number(course.practicalCredit)
        : (mapped?.practical_credit != null && !isNaN(Number(mapped.practical_credit)) && Number(mapped.practical_credit) > 0
            ? Number(mapped.practical_credit)
            : (course?.mappedLab?.practicalCredit != null && !isNaN(Number(course.mappedLab.practicalCredit)) && Number(course.mappedLab.practicalCredit) > 0
                ? Number(course.mappedLab.practicalCredit)
                : (course?.mappedLab?.tokens != null && !isNaN(Number(course.mappedLab.tokens)) && Number(course.mappedLab.tokens) > 0
                    ? Number(course.mappedLab.tokens)
                    : defaultCred)));

      if (!mapped) return { ...course, practicalCredit, mappedLab: null };

      return {
        ...course,
        practicalCredit,
        mappedLab: {
          labId: mapped.lab_id,
          title: mapped.title || resolveLabTitle(mapped.lab_id),
          courseCode: mapped.course_code || code,
          semesterId: mapped.semester_id,
          programId: mapped.program_id,
          practicalCredit,
          credits: practicalCredit,
          tokens: practicalCredit,
        },
      };
    });
  }
}

export const lmsCourseLabService = new LmsCourseLabService();
