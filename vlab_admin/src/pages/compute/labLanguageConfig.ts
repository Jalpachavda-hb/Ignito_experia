// Lab language, extension, starter-template, and execution command configuration for all
// container labs in catalog/labs.json (docs/lab-catalog.md §7). Pure helpers; tested in
// tests/labLanguageConfig.test.ts.

export interface LabExtensionRules {
  courseName: string;
  extensions: string[];
  defaultExt: string;
  defaultFileName: string;
}

export interface MultiLangOption {
  value: 'c' | 'cpp' | 'java' | 'python';
  label: string;
  defaultFileName: string;
}

const LAB_ID_TO_TYPE: Record<string, string> = {
  'python-lab': 'python',
  'java-lab': 'java',
  'linux-lab': 'linux',
  'mysql-lab': 'mysql',
  'postgres-lab': 'postgres',
  'oracle-lab': 'oracle',
  'dbms-lab': 'mysql',
  'data-science-lab': 'datascience',
  'datascience-lab': 'datascience',
  'big-data-lab': 'bigdata',
  'bigdata-lab': 'bigdata',
  'testing-lab': 'testing',
  'agile-lab': 'agilemethodology',
  'software-eng-lab': 'softwareengeering',
  'mobile-app-lab': 'android',
  'android-emulator-lab': 'android-emulator',
  'dotnet-lab': 'dotnet',
  'redhat-lab': 'redhat',
  'kali-lab': 'kali',
  'php-laravel-lab': 'php-laravel',
  'c-lab': 'c',
  'cpp-lab': 'cpp',
  'csharp-lab': 'csharp',
  'dsa-lab': 'dsa',
  'oop-lab': 'oop',
  'react-lab': 'react',
  'nodejs-lab': 'nodejs',
  'flutter-lab': 'flutter',
  'shell-scripting-lab': 'shell-scripting',
  'matlab-lab': 'matlab',
  'probability-statistics-lab': 'probability-statistics',
  'ai-lab': 'ai',
  'ml-lab': 'ml',
  'deep-learning-lab': 'deep-learning',
  'data-analytics-lab': 'data-analytics',
  'r-programming-lab': 'r',
  'apache-hadoop-lab': 'hadoop',
  'apache-spark-lab': 'spark',
  'apache-kafka-lab': 'kafka',
  'data-visualization-lab': 'data-visualization',
  'statistical-computing-lab': 'statistical-computing',
  'kubernetes-lab': 'kubernetes',
  'terraform-lab': 'terraform',
  'jenkins-lab': 'jenkins',
  'ansible-lab': 'ansible',
  'cicd-lab': 'cicd',
  'docker-lab': 'docker',
};

export function canonicalFrontendLabType(labId: string, explicitLabType?: string): string {
  const explicit = (explicitLabType || '').toLowerCase().trim();
  if (explicit) return LAB_ID_TO_TYPE[explicit] || explicit;
  const id = (labId || '').toLowerCase().trim();
  if (!id) return '';
  if (LAB_ID_TO_TYPE[id]) return LAB_ID_TO_TYPE[id];
  return id.endsWith('-lab') ? id.slice(0, -4) : id;
}

const PYTHON_DATA_EXTENSIONS = ['py', 'csv', 'json', 'xlsx', 'txt', 'md', 'html', 'png'];

const RULES_BY_TYPE: Record<string, LabExtensionRules> = {
  python: { courseName: 'Python Programming Lab', extensions: ['py'], defaultExt: 'py', defaultFileName: 'main.py' },
  java: { courseName: 'Java Development Lab', extensions: ['java'], defaultExt: 'java', defaultFileName: 'Main.java' },
  agilemethodology: { courseName: 'Agile Methodology', extensions: ['java'], defaultExt: 'java', defaultFileName: 'Main.java' },
  agile: { courseName: 'Agile Methodology', extensions: ['java'], defaultExt: 'java', defaultFileName: 'Main.java' },
  softwareengeering: {
    courseName: 'Software Engineering',
    extensions: ['java', 'puml', 'txt', 'md'],
    defaultExt: 'java',
    defaultFileName: 'Main.java',
  },
  android: {
    courseName: 'Fundamental of Mobile Application',
    extensions: ['java', 'kt', 'xml', 'gradle', 'properties', 'sh', 'json', 'png', 'jpg', 'jpeg', 'pro'],
    defaultExt: 'java',
    defaultFileName: 'MainActivity.java',
  },
  'android-emulator': {
    courseName: 'Mobile Application with Emulator',
    extensions: ['java', 'kt', 'xml', 'gradle', 'properties', 'sh', 'json', 'png', 'jpg', 'jpeg', 'pro'],
    defaultExt: 'java',
    defaultFileName: 'MainActivity.java',
  },
  dotnet: {
    courseName: 'Web Technology Using .NET',
    extensions: ['cs', 'cshtml', 'razor', 'json', 'xml', 'csproj', 'sln', 'css', 'js', 'html', 'txt', 'config', 'props'],
    defaultExt: 'cs',
    defaultFileName: 'Program.cs',
  },
  csharp: {
    courseName: 'C# Programming Lab',
    extensions: ['cs', 'csproj', 'json', 'txt', 'md'],
    defaultExt: 'cs',
    defaultFileName: 'Program.cs',
  },
  c: {
    courseName: 'C Programming Lab',
    extensions: ['c', 'h', 'txt', 'md', 'makefile'],
    defaultExt: 'c',
    defaultFileName: 'main.c',
  },
  cpp: {
    courseName: 'C++ Programming Lab',
    extensions: ['cpp', 'cc', 'cxx', 'hpp', 'h', 'txt', 'md', 'makefile'],
    defaultExt: 'cpp',
    defaultFileName: 'main.cpp',
  },
  dsa: {
    courseName: 'Data Structures & Algorithms Lab',
    extensions: ['cpp', 'c', 'cc', 'cxx', 'h', 'hpp', 'java', 'py', 'txt', 'md'],
    defaultExt: 'cpp',
    defaultFileName: 'main.cpp',
  },
  oop: {
    courseName: 'Object-Oriented Programming Lab',
    extensions: ['java', 'cpp', 'cc', 'cxx', 'h', 'hpp', 'py', 'txt', 'md'],
    defaultExt: 'java',
    defaultFileName: 'Main.java',
  },
  'php-laravel': {
    courseName: 'PHP & Laravel Development Lab',
    extensions: ['php', 'html', 'css', 'js', 'json', 'sql', 'xml', 'env', 'sh', 'txt', 'md'],
    defaultExt: 'php',
    defaultFileName: 'index.php',
  },
  react: {
    courseName: 'React.js Development Lab',
    extensions: ['jsx', 'tsx', 'js', 'ts', 'css', 'scss', 'html', 'json', 'md', 'txt'],
    defaultExt: 'jsx',
    defaultFileName: 'App.jsx',
  },
  nodejs: {
    courseName: 'Node.js Development Lab',
    extensions: ['js', 'ts', 'mjs', 'cjs', 'json', 'sh', 'md', 'txt'],
    defaultExt: 'js',
    defaultFileName: 'index.js',
  },
  flutter: {
    courseName: 'Flutter Development Lab',
    extensions: ['dart', 'yaml', 'yml', 'json', 'md', 'txt'],
    defaultExt: 'dart',
    defaultFileName: 'main.dart',
  },
  'shell-scripting': {
    courseName: 'Shell Scripting Lab',
    extensions: ['sh', 'bash', 'zsh', 'bats', 'txt', 'text', 'cfg', 'conf', 'json', 'md'],
    defaultExt: 'sh',
    defaultFileName: 'script.sh',
  },
  linux: {
    courseName: 'Linux Administration Lab',
    extensions: ['sh', 'txt', 'text', 'bash', 'cfg', 'conf', 'json', 'py', 'c'],
    defaultExt: 'sh',
    defaultFileName: 'script.sh',
  },
  redhat: {
    courseName: 'Red Hat Linux (RHCSA Part 1)',
    extensions: ['sh', 'txt', 'text', 'bash', 'cfg', 'conf', 'json', 'py'],
    defaultExt: 'sh',
    defaultFileName: 'script.sh',
  },
  kali: {
    courseName: 'Kali Linux: Ethical Hacking Basics',
    extensions: ['sh', 'txt', 'text', 'bash', 'cfg', 'conf', 'json', 'py'],
    defaultExt: 'sh',
    defaultFileName: 'script.sh',
  },
  matlab: {
    courseName: 'MATLAB Programming Lab',
    extensions: ['m', 'csv', 'txt', 'md'],
    defaultExt: 'm',
    defaultFileName: 'script.m',
  },
  'probability-statistics': {
    courseName: 'Probability & Statistics Lab',
    extensions: PYTHON_DATA_EXTENSIONS,
    defaultExt: 'py',
    defaultFileName: 'main.py',
  },
  'statistical-computing': {
    courseName: 'Statistical Computing Lab',
    extensions: PYTHON_DATA_EXTENSIONS,
    defaultExt: 'py',
    defaultFileName: 'main.py',
  },
  ai: {
    courseName: 'Artificial Intelligence Lab',
    extensions: PYTHON_DATA_EXTENSIONS,
    defaultExt: 'py',
    defaultFileName: 'main.py',
  },
  ml: {
    courseName: 'Machine Learning Lab',
    extensions: PYTHON_DATA_EXTENSIONS,
    defaultExt: 'py',
    defaultFileName: 'main.py',
  },
  'deep-learning': {
    courseName: 'Deep Learning Lab',
    extensions: PYTHON_DATA_EXTENSIONS,
    defaultExt: 'py',
    defaultFileName: 'main.py',
  },
  'data-analytics': {
    courseName: 'Data Analytics Lab',
    extensions: PYTHON_DATA_EXTENSIONS,
    defaultExt: 'py',
    defaultFileName: 'main.py',
  },
  'data-visualization': {
    courseName: 'Data Visualization Lab',
    extensions: PYTHON_DATA_EXTENSIONS,
    defaultExt: 'py',
    defaultFileName: 'main.py',
  },
  datascience: {
    courseName: 'Data Science-I',
    extensions: PYTHON_DATA_EXTENSIONS,
    defaultExt: 'py',
    defaultFileName: 'main.py',
  },
  r: {
    courseName: 'R Programming Lab',
    extensions: ['r', 'csv', 'json', 'txt', 'md'],
    defaultExt: 'R',
    defaultFileName: 'script.R',
  },
  bigdata: {
    courseName: 'Big Data Analytics-I',
    extensions: ['py', 'java', 'csv', 'txt', 'jar', 'xml', 'sh', 'json', 'log', 'parquet', 'avro', 'orc'],
    defaultExt: 'java',
    defaultFileName: 'Main.java',
  },
  hadoop: {
    courseName: 'Apache Hadoop Lab',
    extensions: ['java', 'py', 'sh', 'csv', 'txt', 'jar', 'xml', 'json', 'log', 'parquet', 'avro', 'orc'],
    defaultExt: 'java',
    defaultFileName: 'Main.java',
  },
  spark: {
    courseName: 'Apache Spark Lab',
    extensions: ['py', 'java', 'sql', 'csv', 'json', 'parquet', 'txt', 'sh', 'md'],
    defaultExt: 'py',
    defaultFileName: 'main.py',
  },
  kafka: {
    courseName: 'Apache Kafka Lab',
    extensions: ['py', 'java', 'sh', 'properties', 'json', 'txt', 'md'],
    defaultExt: 'py',
    defaultFileName: 'main.py',
  },
  mysql: { courseName: 'DBMS & SQL Lab (MySQL)', extensions: ['sql', 'txt', 'md'], defaultExt: 'sql', defaultFileName: 'query.sql' },
  postgres: { courseName: 'DBMS & SQL Lab (PostgreSQL)', extensions: ['sql', 'txt', 'md'], defaultExt: 'sql', defaultFileName: 'query.sql' },
  oracle: { courseName: 'DBMS & SQL Lab (Oracle)', extensions: ['sql', 'txt', 'md'], defaultExt: 'sql', defaultFileName: 'query.sql' },
  dbms: { courseName: 'DBMS & SQL Lab', extensions: ['sql', 'txt', 'md'], defaultExt: 'sql', defaultFileName: 'query.sql' },
  kubernetes: {
    courseName: 'Kubernetes Lab',
    extensions: ['yaml', 'yml', 'json', 'sh', 'tpl', 'txt', 'md'],
    defaultExt: 'yaml',
    defaultFileName: 'deployment.yaml',
  },
  terraform: {
    courseName: 'Terraform Lab',
    extensions: ['tf', 'tfvars', 'hcl', 'json', 'sh', 'txt', 'md'],
    defaultExt: 'tf',
    defaultFileName: 'main.tf',
  },
  jenkins: {
    courseName: 'Jenkins Lab',
    extensions: ['jenkinsfile', 'groovy', 'sh', 'yaml', 'yml', 'json', 'txt', 'md'],
    defaultExt: 'jenkinsfile',
    defaultFileName: 'Jenkinsfile',
  },
  ansible: {
    courseName: 'Ansible Lab',
    extensions: ['yml', 'yaml', 'ini', 'cfg', 'j2', 'sh', 'json', 'txt', 'md'],
    defaultExt: 'yml',
    defaultFileName: 'playbook.yml',
  },
  cicd: {
    courseName: 'CI/CD Pipelines Lab',
    extensions: ['yml', 'yaml', 'py', 'sh', 'json', 'toml', 'makefile', 'txt', 'md'],
    defaultExt: 'yml',
    defaultFileName: 'workflow.yml',
  },
  docker: {
    courseName: 'Docker & Containerization Lab',
    extensions: ['dockerfile', 'yml', 'yaml', 'sh', 'dockerignore', 'json', 'txt', 'md'],
    defaultExt: 'dockerfile',
    defaultFileName: 'Dockerfile',
  },
  testing: {
    courseName: 'Software Testing Automation',
    extensions: ['java', 'py', 'xml', 'json', 'txt', 'md'],
    defaultExt: 'java',
    defaultFileName: 'test.java',
  },
};

export function getLabExtensionRules(labName: string, labId: string, labType?: string): LabExtensionRules {
  const canonical = canonicalFrontendLabType(labId, labType);
  if (canonical && RULES_BY_TYPE[canonical]) {
    const rule = RULES_BY_TYPE[canonical];
    return { ...rule, courseName: labName || rule.courseName };
  }

  const name = (labName || '').toLowerCase();
  const id = (labId || '').toLowerCase();
  if (name.includes('agile') || id.includes('agile')) return RULES_BY_TYPE.agilemethodology;
  if (name.includes('mobile') || id.includes('mobile') || id.includes('android')) return RULES_BY_TYPE.android;
  if (name.includes('big data') || id.includes('big-data')) return RULES_BY_TYPE.bigdata;
  if (name.includes('.net') || id.includes('dotnet')) return RULES_BY_TYPE.dotnet;
  if (name.includes('java') || id.includes('java')) return RULES_BY_TYPE.java;
  if (name.includes('python') || id.includes('python')) return RULES_BY_TYPE.python;

  return {
    courseName: labName || 'this Lab',
    extensions: ['py', 'java', 'js', 'jsx', 'html', 'css', 'json', 'md', 'csv', 'txt', 'log', 'xml', 'parquet', 'avro', 'orc', 'sh', 'jar'],
    defaultExt: 'txt',
    defaultFileName: 'script.txt',
  };
}

/** Validates file names including extensionless special files (Dockerfile, Jenkinsfile, Makefile, .env). */
export function isValidLabFileName(fileName: string, allowedExtensions: string[]): boolean {
  const base = (fileName || '').trim().split('/').pop()?.toLowerCase() || '';
  if (!base) return false;
  const dotIdx = base.lastIndexOf('.');
  const token = dotIdx >= 0 ? base.slice(dotIdx + 1) : base;
  if (!token) return false;
  if (allowedExtensions.includes(token)) return true;
  // Also allow Dockerfile.* (e.g. Dockerfile.dev) when dockerfile is permitted.
  if (allowedExtensions.includes('dockerfile') && base.startsWith('dockerfile')) return true;
  return false;
}

export function detectLanguage(fileName: string): string {
  const base = (fileName || '').split('/').pop()?.toLowerCase() || '';
  if (base === 'dockerfile' || base.startsWith('dockerfile.')) return 'dockerfile';
  if (base === 'jenkinsfile') return 'groovy';
  if (base === 'makefile') return 'makefile';
  const ext = base.includes('.') ? base.split('.').pop() || '' : '';
  if (ext === 'py' || ext === 'ipynb') return 'python';
  if (ext === 'java') return 'java';
  if (ext === 'c' || ext === 'h') return 'c';
  if (ext === 'cpp' || ext === 'cc' || ext === 'cxx' || ext === 'hpp') return 'cpp';
  if (ext === 'cs') return 'csharp';
  if (ext === 'cshtml' || ext === 'razor') return 'razor';
  if (ext === 'php') return 'php';
  if (ext === 'ts' || ext === 'tsx') return 'typescript';
  if (ext === 'js' || ext === 'jsx' || ext === 'mjs' || ext === 'cjs') return 'javascript';
  if (ext === 'dart') return 'dart';
  if (ext === 'r') return 'r';
  if (ext === 'm') return 'matlab';
  if (ext === 'html') return 'html';
  if (ext === 'css' || ext === 'scss') return 'css';
  if (ext === 'csproj' || ext === 'xml') return 'xml';
  if (ext === 'json') return 'json';
  if (ext === 'yml' || ext === 'yaml') return 'yaml';
  if (ext === 'tf' || ext === 'tfvars' || ext === 'hcl') return 'hcl';
  if (ext === 'sql') return 'sql';
  if (ext === 'md') return 'markdown';
  if (ext === 'gradle' || ext === 'groovy') return 'groovy';
  if (ext === 'properties' || ext === 'ini' || ext === 'conf' || ext === 'cfg' || ext === 'env') return 'ini';
  if (ext === 'sh' || ext === 'bash' || ext === 'zsh' || ext === 'bats') return 'shell';
  return 'text';
}

export function getMultiLanguageOptions(labId: string, labType?: string): MultiLangOption[] | null {
  const canonical = canonicalFrontendLabType(labId, labType);
  if (canonical === 'dsa') {
    return [
      { value: 'cpp', label: 'C++ (G++ 17)', defaultFileName: 'main.cpp' },
      { value: 'c', label: 'C (GCC 17)', defaultFileName: 'main.c' },
      { value: 'java', label: 'Java (JDK 21)', defaultFileName: 'Main.java' },
      { value: 'python', label: 'Python 3', defaultFileName: 'main.py' },
    ];
  }
  if (canonical === 'oop') {
    return [
      { value: 'java', label: 'Java (JDK 21)', defaultFileName: 'Main.java' },
      { value: 'cpp', label: 'C++ (G++ 17)', defaultFileName: 'main.cpp' },
      { value: 'python', label: 'Python 3', defaultFileName: 'main.py' },
    ];
  }
  return null;
}

export function getDefaultStarterContent(fileName: string, options: { isDotnet?: boolean } = {}): string {
  const base = (fileName || '').split('/').pop() || '';
  const lower = base.toLowerCase();
  if (options.isDotnet && base === 'Program.cs') {
    return `using System;\n\nclass Program\n{\n    static void Main()\n    {\n        // Write your code here\n    }\n}\n`;
  }
  if (lower.endsWith('.cs')) {
    return `using System;\n\nclass Program\n{\n    static void Main()\n    {\n        Console.WriteLine("Hello, World!");\n    }\n}\n`;
  }
  if (lower.endsWith('.java')) {
    const javaClassName = base.replace(/\.java$/i, '') || 'Main';
    return `public class ${javaClassName} {\n    public static void main(String[] args) {\n        System.out.println("Hello, World!");\n    }\n}\n`;
  }
  if (lower.endsWith('.c')) {
    return `#include <stdio.h>\n\nint main(void) {\n    printf("Hello, World!\\n");\n    return 0;\n}\n`;
  }
  if (lower.endsWith('.cpp') || lower.endsWith('.cc') || lower.endsWith('.cxx')) {
    return `#include <iostream>\n\nint main() {\n    std::cout << "Hello, World!" << std::endl;\n    return 0;\n}\n`;
  }
  if (lower.endsWith('.php')) {
    return `<?php\n\necho "Hello, World!\\n";\n`;
  }
  if (lower.endsWith('.dart')) {
    return `void main() {\n  print('Hello, World!');\n}\n`;
  }
  if (lower.endsWith('.r')) {
    return `cat("Hello, World!\\n")\n`;
  }
  if (lower.endsWith('.m')) {
    return `disp('Hello, World!');\n`;
  }
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) {
    return `const message: string = "Hello, TypeScript!";\nconsole.log(message);\n`;
  }
  if (lower.endsWith('.js') || lower.endsWith('.jsx')) {
    return `console.log("Hello, World!");\n`;
  }
  if (lower.endsWith('.sh') || lower.endsWith('.bash') || lower.endsWith('.zsh')) {
    return `#!/usr/bin/env bash\nset -euo pipefail\necho "Hello, World!"\n`;
  }
  if (lower.endsWith('.sql')) {
    return `SELECT 'Hello, SQL!' AS greeting;\n`;
  }
  if (lower === 'dockerfile' || lower.startsWith('dockerfile.')) {
    return `FROM python:3.11-slim\nWORKDIR /app\nCOPY . .\nCMD ["python3", "main.py"]\n`;
  }
  if (lower === 'jenkinsfile') {
    return `pipeline {\n  agent any\n  stages {\n    stage('Build') {\n      steps {\n        echo 'Hello from Jenkins'\n      }\n    }\n  }\n}\n`;
  }
  if (lower.endsWith('.tf')) {
    return `resource "random_id" "example" {\n  byte_length = 4\n}\n\noutput "id" {\n  value = random_id.example.hex\n}\n`;
  }
  return '';
}

export function supportsInteractiveConsoleStdin(language?: string, fileName?: string): boolean {
  const lang = (language || '').toLowerCase();
  const lower = (fileName || '').toLowerCase();
  return (
    lang === 'python' ||
    lang === 'java' ||
    lang === 'csharp' ||
    lower.endsWith('.py') ||
    lower.endsWith('.java') ||
    lower.endsWith('.cs')
  );
}

export function resolveRunTarget({
  labId,
  labType,
  fileName,
  fileLanguage,
  selectedLanguage,
  isAndroid,
  isDotnet,
  isSelenium,
  dotnetAction,
}: {
  labId: string;
  labType?: string;
  fileName?: string;
  fileLanguage?: string;
  selectedLanguage?: string;
  isAndroid?: boolean;
  isDotnet?: boolean;
  isSelenium?: boolean;
  dotnetAction?: 'build' | 'run';
}): { resolvedLabType: string; language: string; commandText: string } {
  const canonical = canonicalFrontendLabType(labId, labType);
  const name = fileName || RULES_BY_TYPE[canonical]?.defaultFileName || 'main.py';
  const lower = name.toLowerCase();
  const detectedLang = fileLanguage || detectLanguage(name);

  if (isAndroid) {
    return { resolvedLabType: canonical === 'android-emulator' ? 'android-emulator' : 'android', language: 'shell', commandText: './build.sh' };
  }
  if (isDotnet) {
    return {
      resolvedLabType: 'dotnet',
      language: 'csharp',
      commandText: dotnetAction === 'build' ? 'dotnet build' : 'dotnet run',
    };
  }
  if (isSelenium) {
    return {
      resolvedLabType: 'testing',
      language: detectedLang === 'python' ? 'python' : 'java',
      commandText: detectedLang === 'python' ? `python3 ${name}` : `java ${name}`,
    };
  }

  if (canonical === 'dsa' || canonical === 'oop') {
    const lang = selectedLanguage || (['c', 'cpp', 'java', 'python'].includes(detectedLang) ? detectedLang : (canonical === 'dsa' ? 'cpp' : 'java'));
    const commandByLang: Record<string, string> = {
      c: `gcc ${name} && ./a.out`,
      cpp: `g++ ${name} && ./a.out`,
      java: `java ${name}`,
      python: `python3 ${name}`,
    };
    return { resolvedLabType: canonical, language: lang, commandText: commandByLang[lang] || `run ${name}` };
  }

  if (canonical === 'csharp') return { resolvedLabType: 'csharp', language: 'csharp', commandText: `dotnet run (${name})` };
  if (canonical === 'c') return { resolvedLabType: 'c', language: 'c', commandText: `gcc ${name} && ./a.out` };
  if (canonical === 'cpp') return { resolvedLabType: 'cpp', language: 'cpp', commandText: `g++ ${name} && ./a.out` };
  if (canonical === 'php-laravel') return { resolvedLabType: 'php-laravel', language: 'php', commandText: `php ${name}` };
  if (canonical === 'react') {
    const isTest = /\.(test)\.(js|jsx|ts|tsx)$/i.test(lower);
    return { resolvedLabType: 'react', language: detectedLang, commandText: isTest ? `npm test -- ${name}` : 'npm run build' };
  }
  if (canonical === 'nodejs') {
    return {
      resolvedLabType: 'nodejs',
      language: lower.endsWith('.ts') ? 'typescript' : 'javascript',
      commandText: lower.endsWith('.ts') ? `ts-node ${name}` : `node ${name}`,
    };
  }
  if (canonical === 'flutter') {
    const isTest = lower.endsWith('_test.dart');
    const isUi = isTest || lower.includes('lib/main.dart') || lower === 'main.dart';
    return {
      resolvedLabType: 'flutter',
      language: 'dart',
      commandText: isTest ? `flutter test --no-pub ${name}` : isUi ? 'flutter analyze --no-pub' : `dart run ${name}`,
    };
  }
  if (canonical === 'matlab') return { resolvedLabType: 'matlab', language: 'matlab', commandText: `octave-cli ${name}` };
  if (canonical === 'r') return { resolvedLabType: 'r', language: 'r', commandText: `Rscript ${name}` };
  if (['mysql', 'postgres', 'oracle', 'dbms'].includes(canonical)) {
    return { resolvedLabType: canonical, language: 'sql', commandText: `${canonical} < ${name}` };
  }
  if (canonical === 'kubernetes') {
    return {
      resolvedLabType: 'kubernetes',
      language: detectedLang,
      commandText: lower.endsWith('.sh') ? `bash ${name}` : `kubeconform -summary ${name}`,
    };
  }
  if (canonical === 'terraform') {
    return {
      resolvedLabType: 'terraform',
      language: detectedLang,
      commandText: lower.endsWith('.sh') ? `bash ${name}` : `terraform init && validate && plan`,
    };
  }
  if (canonical === 'jenkins') {
    return {
      resolvedLabType: 'jenkins',
      language: detectedLang,
      commandText: lower.endsWith('.sh') ? `bash ${name}` : `jenkins validate ${name}`,
    };
  }
  if (canonical === 'ansible') {
    return {
      resolvedLabType: 'ansible',
      language: detectedLang,
      commandText: lower.endsWith('.sh') ? `bash ${name}` : `ansible-playbook ${name}`,
    };
  }
  if (canonical === 'cicd') {
    return {
      resolvedLabType: 'cicd',
      language: detectedLang,
      commandText: lower.endsWith('.py') ? `python3 ${name}` : lower.endsWith('.sh') ? `bash ${name}` : `actionlint / yamllint ${name}`,
    };
  }
  if (canonical === 'docker') {
    return {
      resolvedLabType: 'docker',
      language: detectedLang,
      commandText: lower.endsWith('.yml') || lower.endsWith('.yaml') ? `docker compose -f ${name} config` : lower.endsWith('.sh') ? `bash ${name}` : `hadolint ${name}`,
    };
  }
  if (['linux', 'redhat', 'kali', 'shell-scripting'].includes(canonical)) {
    return {
      resolvedLabType: canonical,
      language: detectedLang === 'python' ? 'python' : 'shell',
      commandText: detectedLang === 'python' ? `python3 ${name}` : `bash ${name}`,
    };
  }
  if (['java', 'agilemethodology', 'softwareengeering', 'bigdata', 'hadoop'].includes(canonical) || lower.endsWith('.java')) {
    return {
      resolvedLabType: canonical || 'java',
      language: lower.endsWith('.py') ? 'python' : lower.endsWith('.sh') ? 'shell' : 'java',
      commandText: lower.endsWith('.py') ? `python3 ${name}` : lower.endsWith('.sh') ? `bash ${name}` : `java ${name}`,
    };
  }
  if (canonical === 'spark' || canonical === 'kafka') {
    return {
      resolvedLabType: canonical,
      language: detectedLang,
      commandText: lower.endsWith('.java') ? `java ${name}` : lower.endsWith('.sh') ? `bash ${name}` : `python3 ${name}`,
    };
  }

  return {
    resolvedLabType: canonical || 'python',
    language: detectedLang || 'python',
    commandText: `python3 ${name}`,
  };
}
