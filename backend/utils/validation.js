import path from "path";
import { canonicalLabType } from "../lib/labTypeMapper.js";

const LAB_EXTENSION_RULES = {
  python: { name: "Python Programming Lab", extensions: ["py"] },
  java: { name: "Java Lab", extensions: ["java"] },
  agilemethodology: { name: "Agile Methodology", extensions: ["java"] },
  agile: { name: "Agile Methodology", extensions: ["java"] },
  android: { name: "Fundamental of Mobile (Android Lab)", extensions: ["java", "kt", "xml", "gradle", "properties", "sh", "json"] },
  "android-emulator": { name: "Mobile Application with Emulator", extensions: ["java", "kt", "xml", "gradle", "properties", "sh", "json"] },
  mobile: { name: "Fundamental of Mobile (Android Lab)", extensions: ["java", "kt", "xml", "gradle", "properties", "sh", "json"] },
  bigdata: { name: "Big Data Lab", extensions: ["py", "java", "csv", "txt", "jar", "xml", "sh", "json", "log", "parquet", "avro", "orc"] },
  hadoop: { name: "Apache Hadoop Lab", extensions: ["py", "java", "csv", "txt", "jar", "xml", "sh", "json", "log", "parquet", "avro", "orc"] },
  spark: { name: "Apache Spark Lab", extensions: ["py", "java", "sql", "csv", "json", "parquet", "txt", "sh", "md"] },
  kafka: { name: "Apache Kafka Lab", extensions: ["py", "java", "sh", "properties", "json", "txt", "md"] },
  linux: { name: "Linux Lab", extensions: ["sh", "txt", "text", "bash", "cfg", "conf", "json", "py", "c", ""] },
  redhat: { name: "Red Hat Linux Lab", extensions: ["sh", "txt", "text", "bash", "cfg", "conf", "json", "py", ""] },
  kali: { name: "Kali Linux Lab", extensions: ["sh", "txt", "text", "bash", "cfg", "conf", "json", "py", ""] },
  "shell-scripting": { name: "Shell Scripting Lab", extensions: ["sh", "bash", "zsh", "bats", "txt", "text", "cfg", "conf", "json", "md", ""] },
  dotnet: { name: ".NET Lab", extensions: ["cs", "cshtml", "razor", "json", "xml", "csproj", "sln", "css", "js", "html", "txt", "config", "props"] },
  csharp: { name: "C# Programming Lab", extensions: ["cs", "csproj", "json", "txt", "md"] },
  c: { name: "C Programming Lab", extensions: ["c", "h", "txt", "md", "makefile"] },
  cpp: { name: "C++ Programming Lab", extensions: ["cpp", "cc", "cxx", "hpp", "h", "txt", "md", "makefile"] },
  dsa: { name: "Data Structures & Algorithms Lab", extensions: ["cpp", "c", "cc", "cxx", "h", "hpp", "java", "py", "txt", "md"] },
  oop: { name: "Object-Oriented Programming Lab", extensions: ["java", "cpp", "cc", "cxx", "h", "hpp", "py", "txt", "md"] },
  "php-laravel": { name: "PHP & Laravel Development Lab", extensions: ["php", "html", "css", "js", "json", "sql", "xml", "env", "sh", "txt", "md"] },
  react: { name: "React.js Development Lab", extensions: ["jsx", "tsx", "js", "ts", "css", "scss", "html", "json", "md", "txt"] },
  nodejs: { name: "Node.js Development Lab", extensions: ["js", "ts", "mjs", "cjs", "json", "sh", "md", "txt"] },
  flutter: { name: "Flutter Development Lab", extensions: ["dart", "yaml", "yml", "json", "md", "txt"] },
  matlab: { name: "MATLAB Programming Lab", extensions: ["m", "csv", "txt", "md"] },
  datascience: { name: "Data Science-I", extensions: ["py", "csv", "json", "xlsx", "txt", "md", "html", "png"] },
  "probability-statistics": { name: "Probability & Statistics Lab", extensions: ["py", "csv", "json", "xlsx", "txt", "md", "html", "png"] },
  "statistical-computing": { name: "Statistical Computing Lab", extensions: ["py", "csv", "json", "xlsx", "txt", "md", "html", "png"] },
  ai: { name: "Artificial Intelligence Lab", extensions: ["py", "csv", "json", "xlsx", "txt", "md", "html", "png"] },
  ml: { name: "Machine Learning Lab", extensions: ["py", "csv", "json", "xlsx", "txt", "md", "html", "png"] },
  "deep-learning": { name: "Deep Learning Lab", extensions: ["py", "csv", "json", "xlsx", "txt", "md", "html", "png"] },
  "data-analytics": { name: "Data Analytics Lab", extensions: ["py", "csv", "json", "xlsx", "txt", "md", "html", "png"] },
  "data-visualization": { name: "Data Visualization Lab", extensions: ["py", "csv", "json", "xlsx", "txt", "md", "html", "png"] },
  r: { name: "R Programming Lab", extensions: ["r", "csv", "json", "txt", "md"] },
  kubernetes: { name: "Kubernetes Lab", extensions: ["yaml", "yml", "json", "sh", "tpl", "txt", "md"] },
  terraform: { name: "Terraform Lab", extensions: ["tf", "tfvars", "hcl", "json", "sh", "txt", "md"] },
  jenkins: { name: "Jenkins Lab", extensions: ["jenkinsfile", "groovy", "sh", "yaml", "yml", "json", "txt", "md"] },
  ansible: { name: "Ansible Lab", extensions: ["yml", "yaml", "ini", "cfg", "j2", "sh", "json", "txt", "md"] },
  cicd: { name: "CI/CD Pipelines Lab", extensions: ["yml", "yaml", "py", "sh", "json", "toml", "makefile", "txt", "md"] },
  docker: { name: "Docker & Containerization Lab", extensions: ["dockerfile", "yml", "yaml", "sh", "dockerignore", "json", "txt", "md"] },
  mysql: { name: "DBMS & SQL Lab (MySQL)", extensions: ["sql", "txt", "md"] },
  postgres: { name: "DBMS & SQL Lab (PostgreSQL)", extensions: ["sql", "txt", "md"] },
  oracle: { name: "DBMS & SQL Lab (Oracle)", extensions: ["sql", "txt", "md"] },
  dbms: { name: "DBMS & SQL Lab", extensions: ["sql", "txt", "md"] },
};

/**
 * Validates a file's extension and matches its contents against language rules.
 * Returns { valid: true } or { valid: false, error: string }.
 */
export const validateFile = (filePath, content, labIdOrType, options = {}) => {
  const baseName = path.posix.basename(String(filePath || "").replace(/\\/g, "/")).toLowerCase();
  const dotIdx = baseName.lastIndexOf(".");
  const ext = dotIdx >= 0 ? baseName.slice(dotIdx + 1) : baseName;
  const resolvedType = canonicalLabType(labIdOrType || "");

  // 1. Identify the Lab Group & Extension validation
  const rule = LAB_EXTENSION_RULES[resolvedType] || LAB_EXTENSION_RULES[String(labIdOrType || "").toLowerCase()] || null;
  const allowedExtensions = rule?.extensions || [];
  const courseName = rule?.name || "";

  // If a lab group is identified, validate the extension
  if (allowedExtensions.length > 0) {
    const allowed =
      allowedExtensions.includes(ext) ||
      (dotIdx < 0 && allowedExtensions.includes("")) ||
      (allowedExtensions.includes("dockerfile") && baseName.startsWith("dockerfile."));
    if (!allowed) {
      return {
        valid: false,
        error: `Validation Error: Invalid file extension .${ext}. Only the following extensions are allowed for ${courseName}: ${allowedExtensions.filter(Boolean).map(e => `.${e}`).join(', ')}`
      };
    }
  }

  // 2. Content Validation based on Extension (Enforce language rules)
  if (content) {
    const codeStr = String(content);
    if (ext === 'java') {
      // Check if user wrote Python in a .java file
      const hasPythonPrint = /^\s*print\s*\(.*\)/m.test(codeStr) && !codeStr.includes('System.out');
      const hasPythonDef = /^\s*def\s+[a-zA-Z0-9_]+\s*\(.*\)\s*:/m.test(codeStr);
      const hasPythonCommentOnly = /^\s*#/m.test(codeStr) && !codeStr.includes('//') && !codeStr.includes('/*');
      const hasNoJavaClass = !/\bclass\b/.test(codeStr);

      if (hasPythonPrint || hasPythonDef || (hasPythonCommentOnly && hasNoJavaClass)) {
        return {
          valid: false,
          error: "Validation Error: File has a .java extension but contains Python or invalid code. Java files must follow Java syntax."
        };
      }

      // Check if public class name matches file name (ONLY on code execution/run, not on save)
      if (options.isRun) {
        const publicClassMatch = codeStr.match(/\bpublic\s+(?:(?:final|abstract)\s+)?class\s+([a-zA-Z0-9_]+)/);
        if (publicClassMatch) {
          const className = publicClassMatch[1];
          const fileName = path.basename(filePath, '.java');
          if (className !== fileName) {
            return {
              valid: false,
              error: `Validation Error: Class '${className}' is public, should be declared in a file named ${className}.java`
            };
          }
        }
      }
    }

    if (ext === 'py') {
      // Check if user wrote Java in a .py file
      const hasJavaClass = /\bpublic\s+class\s+[a-zA-Z0-9_]+/.test(codeStr);
      const hasJavaPrint = /System\.out\.print/.test(codeStr);
      const hasJavaImport = /import\s+[a-zA-Z0-9_.]+\s*;\s*$/.test(codeStr);
      
      if (hasJavaClass || hasJavaPrint || hasJavaImport) {
        return {
          valid: false,
          error: "Validation Error: File has a .py extension but contains Java or invalid code. Python files must follow Python syntax."
        };
      }
    }

    if (ext === 'xml') {
      const trimmed = codeStr.trim();
      if (trimmed && (!trimmed.startsWith('<') || !trimmed.endsWith('>'))) {
        return {
          valid: false,
          error: "Validation Error: XML file must contain valid XML markup starting with '<' and ending with '>'."
        };
      }
    }
  }

  return { valid: true };
};
