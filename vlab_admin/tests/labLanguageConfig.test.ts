// Run: node --test tests/labLanguageConfig.test.ts   (Node >= 22.18 strips the types natively)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalFrontendLabType,
  detectLanguage,
  getDefaultStarterContent,
  getLabExtensionRules,
  getMultiLanguageOptions,
  isValidLabFileName,
  resolveRunTarget,
  supportsInteractiveConsoleStdin,
} from '../src/pages/compute/labLanguageConfig.ts';

test('canonicalFrontendLabType maps all 44 container labs without collisions', () => {
  const expected: Record<string, string> = {
    'python-lab': 'python',
    'java-lab': 'java',
    'linux-lab': 'linux',
    'mysql-lab': 'mysql',
    'postgres-lab': 'postgres',
    'oracle-lab': 'oracle',
    'data-science-lab': 'datascience',
    'big-data-lab': 'bigdata',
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

  for (const [labId, labType] of Object.entries(expected)) {
    assert.equal(canonicalFrontendLabType(labId), labType);
    assert.equal(canonicalFrontendLabType(labId, labType), labType);
  }
});

test('getLabExtensionRules separates csharp from dotnet, data-analytics from bigdata, and supports DevOps files', () => {
  const csharp = getLabExtensionRules('C# Programming Lab', 'csharp-lab');
  assert.ok(csharp.extensions.includes('cs'));
  assert.ok(!csharp.extensions.includes('cshtml'));

  const dotnet = getLabExtensionRules('Web Technology Using .NET', 'dotnet-lab');
  assert.ok(dotnet.extensions.includes('cshtml'));

  const analytics = getLabExtensionRules('Data Analytics Lab', 'data-analytics-lab');
  assert.ok(analytics.extensions.includes('py'));
  assert.ok(!analytics.extensions.includes('parquet'));

  const datascience = getLabExtensionRules('Data Science-I', 'data-science-lab');
  assert.equal(datascience.defaultFileName, 'main.py');
  assert.ok(datascience.extensions.includes('py'));
  assert.ok(datascience.extensions.includes('csv'));

  for (const id of ['mysql-lab', 'postgres-lab', 'oracle-lab', 'dbms-lab', 'dbms']) {
    const dbRules = getLabExtensionRules('DBMS & SQL Lab', id);
    assert.equal(dbRules.defaultFileName, 'query.sql');
    assert.ok(dbRules.extensions.includes('sql'));
  }

  const docker = getLabExtensionRules('Docker & Containerization Lab', 'docker-lab');
  assert.equal(docker.defaultFileName, 'Dockerfile');
  assert.equal(isValidLabFileName('Dockerfile', docker.extensions), true);
  assert.equal(isValidLabFileName('Dockerfile.dev', docker.extensions), true);
  assert.equal(isValidLabFileName('.dockerignore', docker.extensions), true);
  assert.equal(isValidLabFileName('docker-compose.yml', docker.extensions), true);
  assert.equal(isValidLabFileName('script.py', docker.extensions), false);

  const jenkins = getLabExtensionRules('Jenkins Lab', 'jenkins-lab');
  assert.equal(jenkins.defaultFileName, 'Jenkinsfile');
  assert.equal(isValidLabFileName('Jenkinsfile', jenkins.extensions), true);

  const cRules = getLabExtensionRules('C Programming Lab', 'c-lab');
  assert.equal(isValidLabFileName('Makefile', cRules.extensions), true);
  assert.equal(isValidLabFileName('main.c', cRules.extensions), true);
  assert.equal(isValidLabFileName('main.cpp', cRules.extensions), false);
});

test('detectLanguage recognizes new lab extensions and special filenames', () => {
  assert.equal(detectLanguage('Dockerfile'), 'dockerfile');
  assert.equal(detectLanguage('Jenkinsfile'), 'groovy');
  assert.equal(detectLanguage('Makefile'), 'makefile');
  assert.equal(detectLanguage('main.c'), 'c');
  assert.equal(detectLanguage('main.cpp'), 'cpp');
  assert.equal(detectLanguage('index.php'), 'php');
  assert.equal(detectLanguage('server.ts'), 'typescript');
  assert.equal(detectLanguage('App.tsx'), 'typescript');
  assert.equal(detectLanguage('main.dart'), 'dart');
  assert.equal(detectLanguage('analysis.R'), 'r');
  assert.equal(detectLanguage('script.m'), 'matlab');
  assert.equal(detectLanguage('main.tf'), 'hcl');
  assert.equal(detectLanguage('deployment.yaml'), 'yaml');
  assert.equal(detectLanguage('query.sql'), 'sql');
});

test('getMultiLanguageOptions enables language switcher only for DSA and OOP labs', () => {
  const dsa = getMultiLanguageOptions('dsa-lab');
  assert.deepEqual(
    dsa?.map((o) => o.value),
    ['cpp', 'c', 'java', 'python'],
  );

  const oop = getMultiLanguageOptions('oop-lab');
  assert.deepEqual(
    oop?.map((o) => o.value),
    ['java', 'cpp', 'python'],
  );

  assert.equal(getMultiLanguageOptions('python-lab'), null);
  assert.equal(getMultiLanguageOptions('c-lab'), null);
});

test('supportsInteractiveConsoleStdin only triggers for interactive runtimes', () => {
  assert.equal(supportsInteractiveConsoleStdin('python', 'main.py'), true);
  assert.equal(supportsInteractiveConsoleStdin('java', 'Main.java'), true);
  assert.equal(supportsInteractiveConsoleStdin('csharp', 'Program.cs'), true);
  assert.equal(supportsInteractiveConsoleStdin('c', 'main.c'), false);
  assert.equal(supportsInteractiveConsoleStdin('cpp', 'main.cpp'), false);
  assert.equal(supportsInteractiveConsoleStdin('php', 'index.php'), false);
  assert.equal(supportsInteractiveConsoleStdin('dart', 'main.dart'), false);
  assert.equal(supportsInteractiveConsoleStdin('typescript', 'app.ts'), false);
});

test('resolveRunTarget builds accurate labType, language, and terminal command', () => {
  assert.deepEqual(
    resolveRunTarget({ labId: 'dsa-lab', fileName: 'main.py', selectedLanguage: 'python' }),
    { resolvedLabType: 'dsa', language: 'python', commandText: 'python3 main.py' },
  );
  assert.deepEqual(
    resolveRunTarget({ labId: 'oop-lab', fileName: 'Main.java', selectedLanguage: 'java' }),
    { resolvedLabType: 'oop', language: 'java', commandText: 'java Main.java' },
  );
  assert.deepEqual(
    resolveRunTarget({ labId: 'c-lab', fileName: 'sort.c' }),
    { resolvedLabType: 'c', language: 'c', commandText: 'gcc sort.c && ./a.out' },
  );
  assert.deepEqual(
    resolveRunTarget({ labId: 'csharp-lab', fileName: 'Program.cs' }),
    { resolvedLabType: 'csharp', language: 'csharp', commandText: 'dotnet run (Program.cs)' },
  );
  assert.deepEqual(
    resolveRunTarget({ labId: 'react-lab', fileName: 'src/App.jsx' }),
    { resolvedLabType: 'react', language: 'javascript', commandText: 'npm run build' },
  );
  assert.deepEqual(
    resolveRunTarget({ labId: 'react-lab', fileName: 'src/App.test.jsx' }),
    { resolvedLabType: 'react', language: 'javascript', commandText: 'npm test -- src/App.test.jsx' },
  );
  assert.deepEqual(
    resolveRunTarget({ labId: 'flutter-lab', fileName: 'lib/main.dart' }),
    { resolvedLabType: 'flutter', language: 'dart', commandText: 'flutter analyze --no-pub' },
  );
  assert.deepEqual(
    resolveRunTarget({ labId: 'flutter-lab', fileName: 'test/widget_test.dart' }),
    { resolvedLabType: 'flutter', language: 'dart', commandText: 'flutter test --no-pub test/widget_test.dart' },
  );
  assert.deepEqual(
    resolveRunTarget({ labId: 'nodejs-lab', fileName: 'app.ts' }),
    { resolvedLabType: 'nodejs', language: 'typescript', commandText: 'ts-node app.ts' },
  );
  assert.deepEqual(
    resolveRunTarget({ labId: 'r-programming-lab', fileName: 'stats.R' }),
    { resolvedLabType: 'r', language: 'r', commandText: 'Rscript stats.R' },
  );
  assert.deepEqual(
    resolveRunTarget({ labId: 'matlab-lab', fileName: 'matrix.m' }),
    { resolvedLabType: 'matlab', language: 'matlab', commandText: 'octave-cli matrix.m' },
  );
  assert.deepEqual(
    resolveRunTarget({ labId: 'docker-lab', fileName: 'Dockerfile' }),
    { resolvedLabType: 'docker', language: 'dockerfile', commandText: 'hadolint Dockerfile' },
  );
  assert.deepEqual(
    resolveRunTarget({ labId: 'android-emulator-lab', isAndroid: true }),
    { resolvedLabType: 'android-emulator', language: 'shell', commandText: './build.sh' },
  );
  assert.deepEqual(
    resolveRunTarget({ labId: 'data-science-lab', fileName: 'main.py' }),
    { resolvedLabType: 'datascience', language: 'python', commandText: 'python3 main.py' },
  );
  assert.deepEqual(
    resolveRunTarget({ labId: 'mysql-lab', fileName: 'query.sql' }),
    { resolvedLabType: 'mysql', language: 'sql', commandText: 'mysql < query.sql' },
  );
  assert.deepEqual(
    resolveRunTarget({ labId: 'postgres-lab', fileName: 'query.sql' }),
    { resolvedLabType: 'postgres', language: 'sql', commandText: 'postgres < query.sql' },
  );
  assert.deepEqual(
    resolveRunTarget({ labId: 'oracle-lab', fileName: 'query.sql' }),
    { resolvedLabType: 'oracle', language: 'sql', commandText: 'oracle < query.sql' },
  );
});

test('getDefaultStarterContent produces starter code for new extensions', () => {
  assert.match(getDefaultStarterContent('main.c'), /stdio\.h/);
  assert.match(getDefaultStarterContent('main.cpp'), /iostream/);
  assert.match(getDefaultStarterContent('index.php'), /<\?php/);
  assert.match(getDefaultStarterContent('Dockerfile'), /FROM python/);
  assert.match(getDefaultStarterContent('Jenkinsfile'), /pipeline \{/);
  assert.match(getDefaultStarterContent('main.tf'), /resource /);
});
