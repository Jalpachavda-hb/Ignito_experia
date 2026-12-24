const LAB_ID_TO_TYPE = {
  "python-lab": "python",
  "java-lab": "java",
  "linux-lab": "linux",
  "mysql-lab": "mysql",
  "postgres-lab": "postgres",
  "oracle-lab": "oracle",
  // Legacy ID: dbms-lab is an alias of mysql-lab (see config/labs.js).
  "dbms-lab": "mysql",
  "datascience-lab": "datascience",
  "data-science-lab": "datascience",
  "bigdata-lab": "bigdata",
  "big-data-lab": "bigdata",
  "testing-lab": "testing",
  "agile-lab": "agilemethodology",
  "mobile-app-lab": "android",
  "android-emulator-lab": "android-emulator",
  "dotnet-lab": "dotnet",
  "software-eng-lab": "softwareengeering",
  "redhat-lab": "redhat",
  "kali-lab": "kali",
  "php-laravel-lab": "php-laravel",
  "c-lab": "c",
  "cpp-lab": "cpp",
  "csharp-lab": "csharp",
  "dsa-lab": "dsa",
  "oop-lab": "oop",
  "react-lab": "react",
  "nodejs-lab": "nodejs",
  "flutter-lab": "flutter",
  "shell-scripting-lab": "shell-scripting",
  "matlab-lab": "matlab",
  "probability-statistics-lab": "probability-statistics",
  "ai-lab": "ai",
  "ml-lab": "ml",
  "deep-learning-lab": "deep-learning",
  "data-analytics-lab": "data-analytics",
  "r-programming-lab": "r",
  "apache-hadoop-lab": "hadoop",
  "apache-spark-lab": "spark",
  "apache-kafka-lab": "kafka",
  "data-visualization-lab": "data-visualization",
  "statistical-computing-lab": "statistical-computing",
  "kubernetes-lab": "kubernetes",
  "terraform-lab": "terraform",
  "jenkins-lab": "jenkins",
  "ansible-lab": "ansible",
  "cicd-lab": "cicd",
  "docker-lab": "docker",
};

const LANGUAGE_TO_TYPE = {
  python: "python",
  java: "java",
  csharp: "dotnet",
  "c#": "dotnet",
  cs: "dotnet",
  c: "c",
  cpp: "cpp",
  "c++": "cpp",
  php: "php-laravel",
  javascript: "nodejs",
  typescript: "nodejs",
  dart: "flutter",
  r: "r",
  matlab: "matlab",
  octave: "matlab",
  hcl: "terraform",
  terraform: "terraform",
  shell: "linux",
  bash: "linux",
  sql: "dbms",
};

export const canonicalLabType = (labId) => {
  if (!labId) return labId;
  const key = String(labId).toLowerCase().trim();
  if (LAB_ID_TO_TYPE[key]) return LAB_ID_TO_TYPE[key];
  if (key.endsWith("-lab")) return key.replace(/-lab$/, "");
  return key;
};

export const resolveLabType = ({ labId, language, labType }) => {
  if (labType) return String(labType).toLowerCase().trim();
  if (labId) {
    const mapped = canonicalLabType(labId);
    if (mapped) return mapped;
  }
  if (language && LANGUAGE_TO_TYPE[String(language).toLowerCase()]) {
    return LANGUAGE_TO_TYPE[String(language).toLowerCase()];
  }
  return language?.toLowerCase() || "python";
};

const PYTHON_DATA_EXTENSIONS = ["py", "csv", "json", "xlsx", "txt", "md", "html", "png"];

export const getAllowedExtensions = (labId) => {
  const type = canonicalLabType(labId || "");
  if (type === "agilemethodology" || type === "agile" || type === "java") {
    return ["java"];
  }
  if (type === "python") {
    return ["py"];
  }
  if (type === "c") {
    return ["c", "h", "txt", "md", "makefile"];
  }
  if (type === "cpp") {
    return ["cpp", "cc", "cxx", "hpp", "h", "txt", "md", "makefile"];
  }
  if (type === "csharp") {
    return ["cs", "csproj", "json", "txt", "md"];
  }
  if (type === "dsa") {
    return ["cpp", "c", "cc", "cxx", "h", "hpp", "java", "py", "txt", "md"];
  }
  if (type === "oop") {
    return ["java", "cpp", "cc", "cxx", "h", "hpp", "py", "txt", "md"];
  }
  if (type === "php-laravel") {
    return ["php", "html", "css", "js", "json", "sql", "xml", "env", "sh", "txt", "md"];
  }
  if (type === "react") {
    return ["jsx", "tsx", "js", "ts", "css", "scss", "html", "json", "md", "txt"];
  }
  if (type === "nodejs") {
    return ["js", "ts", "mjs", "cjs", "json", "sh", "md", "txt"];
  }
  if (type === "flutter") {
    return ["dart", "yaml", "yml", "json", "md", "txt"];
  }
  if (type === "shell-scripting") {
    return ["sh", "bash", "zsh", "bats", "txt", "text", "cfg", "conf", "json", "md"];
  }
  if (type === "matlab") {
    return ["m", "csv", "txt", "md"];
  }
  if (["datascience", "probability-statistics", "statistical-computing", "ai", "ml", "deep-learning", "data-analytics", "data-visualization"].includes(type)) {
    return PYTHON_DATA_EXTENSIONS;
  }
  if (type === "r") {
    return ["r", "csv", "json", "txt", "md"];
  }
  if (type === "bigdata" || type === "hadoop") {
    return ["py", "java", "csv", "txt", "jar", "xml", "sh", "json", "log", "parquet", "avro", "orc"];
  }
  if (type === "spark") {
    return ["py", "java", "sql", "csv", "json", "parquet", "txt", "sh", "md"];
  }
  if (type === "kafka") {
    return ["py", "java", "sh", "properties", "json", "txt", "md"];
  }
  if (type === "kubernetes") {
    return ["yaml", "yml", "json", "sh", "tpl", "txt", "md"];
  }
  if (type === "terraform") {
    return ["tf", "tfvars", "hcl", "json", "sh", "txt", "md"];
  }
  if (type === "jenkins") {
    return ["jenkinsfile", "groovy", "sh", "yaml", "yml", "json", "txt", "md"];
  }
  if (type === "ansible") {
    return ["yml", "yaml", "ini", "cfg", "j2", "sh", "json", "txt", "md"];
  }
  if (type === "cicd") {
    return ["yml", "yaml", "py", "sh", "json", "toml", "makefile", "txt", "md"];
  }
  if (type === "docker") {
    return ["dockerfile", "yml", "yaml", "sh", "dockerignore", "json", "txt", "md"];
  }
  if (type === "android" || type === "android-emulator" || type === "mobile") {
    return ["java", "kt", "xml", "gradle", "properties", "sh", "json", "png", "jpg", "jpeg", "pro"];
  }
  if (type === "dotnet") {
    return ["cs", "cshtml", "razor", "json", "xml", "csproj", "sln", "css", "js", "html", "txt", "config", "props"];
  }
  if (["mysql", "postgres", "oracle", "dbms"].includes(type)) {
    return ["sql", "txt", "md"];
  }
  return ["py", "java", "js", "jsx", "html", "css", "json", "md", "csv", "txt", "log", "xml", "parquet", "avro", "orc", "sh", "jar"];
};
