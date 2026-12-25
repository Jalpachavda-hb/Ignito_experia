# Lab catalog: levels, topics and lab metadata

Audience: backend and frontend developers.

[`catalog/labs.json`](../catalog/labs.json) is the **single source of truth** for what each lab is: its level
(Foundation / Intermediate / Advanced), topics, what it does **not** cover, prerequisites, duration, how the UI opens
it, and which infrastructure it uses. CI runs [`catalog/validate.py`](../catalog/validate.py) on every push. It fails
if the catalog is malformed or if a container lab has no matching Terraform task definition.

Presentation fields (logo, rating, review count, semester, credits) stay in the backend's own config and are joined
on `id`.

## 1. Levels

| `level` | Badge label | Meaning |
|---|---|---|
| `foundation` | Foundation | First hands-on contact with the subject. Guided tasks, core commands and concepts |
| `intermediate` | Intermediate | Multi-step tasks, real tooling, troubleshooting |
| `advanced` | Advanced | Open-ended, multi-component or production-style scenarios |

`levels.<key>.order` (1–3) is for sorting. Labels and descriptions are in the file, so the UI doesn't hard-code them.

No lab is `advanced` today. The level describes **what the environment can support**, and none currently runs
multi-machine or production-style scenarios. When advanced labs are added (e.g. VM-based RHCSA, Kali with vulnerable
networks, multi-service AWS), they get their own catalog entries.

## 2. Labs at a glance

| id | Level | Kind | Notes |
|---|---|---|---|
| python-lab | Foundation | container | |
| java-lab | Intermediate | container | |
| linux-lab | Foundation | container | |
| mysql-lab | Intermediate | container | **Replaces `dbms-lab`** |
| postgres-lab | Intermediate | container | New |
| oracle-lab | Intermediate | container | New; slow start |
| data-science-lab | Intermediate | container | **Was "Advanced"** |
| big-data-lab | Intermediate | container | **Was "Advanced"; no Spark** |
| testing-lab | Intermediate | container | Extra tool: noVNC desktop |
| agile-lab | Foundation | container | |
| software-eng-lab | Intermediate | container | |
| mobile-app-lab | Intermediate | container | **Android/Java, not Flutter/React Native** |
| android-emulator-lab | Intermediate | container | New |
| dotnet-lab | Intermediate | container | |
| redhat-lab | Foundation | container | New; "RHCSA Part 1" |
| kali-lab | Foundation | container | New; restricted network |
| aws-ec2-lab | Foundation | aws-console | New; real AWS console |
| aws-s3-lab | Foundation | aws-console | New; real AWS console |
| aws-iam-lab | Foundation | aws-console | New; real AWS console |
| php-laravel-lab | Intermediate | container | New; PHP 8.3 + Composer + Laravel |
| c-lab | Foundation | container | New; GCC, GDB, Make, Valgrind |
| cpp-lab | Foundation | container | New; G++, GDB, Make, Valgrind |
| csharp-lab | Foundation | container | New; .NET 8 SDK console |
| dsa-lab | Intermediate | container | New; C, C++, Java, Python |
| oop-lab | Foundation | container | New; Java, C++, Python |
| react-lab | Intermediate | container | New; Node 20 + Vite + React |
| nodejs-lab | Intermediate | container | New; Node 20 + TypeScript |
| flutter-lab | Intermediate | container | New; Flutter + Dart SDK |
| shell-scripting-lab | Foundation | container | New; Bash, Zsh, ShellCheck, Bats |
| matlab-lab | Foundation | container | New; GNU Octave (.m compatible) |
| probability-statistics-lab | Intermediate | container | New; Python + SciPy/Statsmodels |
| ai-lab | Intermediate | container | New; scikit-learn, NLTK, NetworkX, Gymnasium |
| ml-lab | Intermediate | container | New; scikit-learn, XGBoost, LightGBM |
| deep-learning-lab | Intermediate | container | New; CPU-only PyTorch + torchvision |
| data-analytics-lab | Foundation | container | New; pandas, DuckDB, openpyxl, Plotly |
| r-programming-lab | Foundation | container | New; R (`Rscript`), ggplot2, dplyr, tidyr |
| apache-hadoop-lab | Intermediate | container | New; reuses `bigdata` HDFS image |
| apache-spark-lab | Intermediate | container | New; Spark 3.5.3 (`local[*]`, PySpark + Java) |
| apache-kafka-lab | Intermediate | container | New; Kafka 3.8.1 KRaft + CLI/Python/Java |
| data-visualization-lab | Foundation | container | New; Matplotlib, Seaborn, Plotly, Bokeh, Altair |
| statistical-computing-lab | Intermediate | container | New; reuses `probability-statistics` image |
| kubernetes-lab | Intermediate | container | New; kubectl, helm, kustomize, kubeconform (no live cluster in Fargate) |
| terraform-lab | Intermediate | container | New; Terraform 1.9.8 + tflint + pre-cached local/random/tls providers |
| jenkins-lab | Intermediate | container | New; Jenkins LTS on `127.0.0.1:8081` + Jenkinsfile linter |
| ansible-lab | Intermediate | container | New; Ansible + ansible-lint (local inventory) |
| cicd-lab | Foundation | container | New; actionlint, yamllint, yq, shellcheck, pytest |
| docker-lab | Foundation | container | New; hadolint, compose config, skopeo, crane (no Docker daemon in Fargate) |

> **Skipped from container Dockerfiles (no container needed):** **Calculus Visualization** and **Discrete Mathematics** are best built as interactive frontend widgets (e.g. Plotly.js/JSXGraph/truth tables/graph canvases) with zero container cost. **Linear Algebra** and **Engineering Mathematics** do not need separate images—use `matlab-lab` (GNU Octave) or `python-lab` / `probability-statistics-lab` (NumPy/SciPy/SymPy), or frontend visualizations.

### Corrections to the current backend config (`config/labs.js`)

These are mismatches between what the labs claim and what the environments actually contain:

| Lab | Current | Correct | Why |
|---|---|---|---|
| `dbms-lab` | `taskDefinition: vlab-dev-dbms-task` | `mysql-lab` / `postgres-lab` / `oracle-lab` | That task definition is not created by the infrastructure, so starting it fails |
| `data-science-lab` | `complexity: "Advanced"` | Intermediate | One notebook, pandas/scikit-learn, small CPU, no deep learning or big data |
| `big-data-lab` | "Advanced", "Hadoop, **Spark**" | Intermediate, no Spark | Single-node HDFS + Java libraries; Spark is not installed |
| `mobile-app-lab` | "React Native or Flutter" | Native Android (Java) | Image has Android SDK + Gradle + Java only |

## 3. Field reference

| Field | Type | Used by | Meaning |
|---|---|---|---|
| `id` | string | both | Stable lab ID (matches the backend's existing IDs) |
| `labType` | string | backend | Value for `LAB_TYPE` / `labType`; for containers it equals the Terraform lab type |
| `kind` | `container` \| `aws-console` | both | Container lab (ECS) or real AWS console lab ([aws-console-labs.md](aws-console-labs.md)) |
| `title`, `category` | string | frontend | Display |
| `level` | `foundation` \| `intermediate` \| `advanced` | both | Badge + filtering |
| `levelNote` | string | frontend | One-line explanation shown in the tooltip / details |
| `topics` | string[] | frontend | "What you'll practise" list |
| `notCovered` | string[] | frontend | "Not included in this lab" list (sets expectations) |
| `prerequisites` | lab id[] | frontend | "Recommended before" links |
| `nextLabs` | lab id[] | frontend | "Continue with" links |
| `durationMinutes` | int | both | Session length / time-limit default |
| `ui.type` | `ide` \| `web` \| `jupyter` \| `aws-console` | both | How the main tool opens |
| `ui.port`, `ui.path` | | backend | Builds the tool URL (for `aws-console`, `path` is the console destination) |
| `extraTools[]` | `{type, port, path}` | both | Additional tools (e.g. `vnc` on 6080 for testing-lab) |
| `infra.taskDefinitionFamily` | string | backend | ECS task definition family for `RunTask` |
| `infra.securityGroup` | `default` \| `kali` | backend | Which Terraform output SG to use (`lab_task_security_group_ids[labType]`) |
| `infra.healthPort` | int | backend | Port the ECS health check probes |
| `infra.warmPool` | `yes` \| `class-hours` \| `no` | backend | Warm-pool policy ([lab-startup-optimization.md](lab-startup-optimization.md)) |
| `infra.consoleRole` | string | backend | AWS console labs: sandbox role to assume |
| `sessionEnv` | string[] | backend | Environment variables the backend **must** pass on `RunTask` |
| `status` | `ready` \| `new` \| `beta` \| `retired` | both | `new` → "New" ribbon; `retired` → hide from catalog |

## 4. Backend instructions

1. **Load the catalog** at build/deploy time (copy `catalog/labs.json` into the app bundle, or read it from the
   lab-files S3 bucket). Join it with the presentation fields in `config/labs.js` on `id`.
2. **Replace `complexity` with `level`.** Keep `complexity` in the API response for one release for old clients,
   derived from `level`: `foundation → "Beginner"`, `intermediate → "Intermediate"`, `advanced → "Advanced"`.
3. `GET /labs` returns, per lab: `id, title, category, level, levelLabel, levelNote, topics, notCovered,
   prerequisites, nextLabs, durationMinutes, kind, status` + the existing presentation fields. Support filters
   `?level=foundation` and `?kind=aws-console`. Return the `levels` map too (labels, order, descriptions).
4. **Starting a lab:**
   - `kind = container`: `RunTask` with `infra.taskDefinitionFamily`, the security group for `infra.securityGroup`, and
     **every variable in `sessionEnv`** (generate `SESSION_TOKEN`, `JUPYTER_TOKEN`, `VNC_PASSWORD` per session; see
     [lab-access-security.md](lab-access-security.md)).
   - `kind = aws-console`: use the AWS console flow with `infra.consoleRole` ([aws-console-labs.md](aws-console-labs.md)).
5. Apply the corrections in section 2 (dbms-lab, data science, big data, mobile).
6. Never trust `level` or other catalog values sent by the client; always read them from the catalog.

## 5. Frontend instructions

1. **Level badge** on every lab card and on the lab page header, from `levelLabel`:

   | Level | Suggested style |
   |---|---|
   | Foundation | Green / "1 bar" icon |
   | Intermediate | Amber / "2 bars" icon |
   | Advanced | Red or purple / "3 bars" icon |

   Use text **and** colour/icon (not colour alone) for accessibility. Tooltip = `levelNote`.
2. **Filters and sorting** on the catalog page: level (multi-select), category, kind ("Cloud console" vs "Hands-on
   environment"). Sort by `levels[level].order`, then title.
3. **Lab details page** sections:
   - "What you'll practise" → `topics`
   - "Not included" → `notCovered` (collapsed by default)
   - "Recommended before" → `prerequisites` (links); show a soft warning, not a block, if the student hasn't done them
   - "Continue with" → `nextLabs`
   - Duration → `durationMinutes`
4. **Ribbons:** `status = new` → "New"; `beta` → "Beta"; hide `retired`.
5. **Opening the lab** depends on `ui.type`:
   - `ide` / `web`: existing flow
   - `jupyter`: iframe the URL the backend returns (it contains `?token=`)
   - `aws-console`: new-tab flow from [aws-console-labs.md §6.4](aws-console-labs.md)
   - `extraTools` with `type = vnc`: second tab/panel "Browser desktop" with the backend-provided URL
6. Don't hard-code level names, topics or durations in the UI; everything comes from `GET /labs`.

## 6. Changing the catalog

1. Edit `catalog/labs.json`.
2. Run `python3 catalog/validate.py` (CI runs it too).
3. A new **container** lab also needs: an image under `lab-images/<labType>/`, the type in `terraform/variables.tf`
   `lab_types`, and the build entry in `.github/workflows/deploy.yml`. The validator fails until the Terraform type exists.
4. Tell the backend team: they redeploy to pick up the new catalog.

## 7. Lab execution & feature notes for backend/frontend teams

All container labs (except `data-science-lab` on port `8888` Jupyter) expose `lab_server.py` on port `8080` (`POST /execute`, `POST /api/run`, `POST /api/save`, `GET /health`).

| Lab group | `ui.type` | What `POST /execute` does | Special frontend / backend notes |
|---|---|---|---|
| `c-lab`, `cpp-lab`, `shell-scripting-lab`, `nodejs-lab`, `matlab-lab`, `probability-statistics-lab` | `ide` | Compiles/runs single-file code (`gcc`, `g++`, `bash`, `node`/`ts-node`, `octave-cli`, `python3`) and returns stdout/stderr | Standard editor + Run flow; `matlab-lab` runs GNU Octave (`.m`), not licensed MathWorks MATLAB |
| `csharp-lab` | `ide` | Runs console C# via `dotnet run` against `/opt/dotnet-snippet` (and builds ASP.NET code if detected) | No S3 bootstrap needed (unlike `dotnet-lab`); works with standard editor + Run |
| `dsa-lab`, `oop-lab` | `ide` | Multi-language runner (`c`, `cpp`, `java`, `python`) detected from file extension, `language` field, or code | Frontend should provide a language selector (`c`/`cpp`/`java`/`python` for DSA; `java`/`cpp`/`python` for OOP) and pass `language` or `path` extension |
| `php-laravel-lab` | `web` | Executes PHP scripts (`php <file>`); `/workspace/laravel-app` has Laravel + SQLite pre-installed | Provide starter file tree / terminal (`artisan`, `composer`) for multi-file Laravel workflows |
| `react-lab` | `web` | Writes file into `/workspace/react-app` and runs `npm run build` (Vite) or `npm test` for `*.test.*` | Multi-file React workspace; expose Vite dev/preview or build/test output in the UI |
| `flutter-lab` | `web` | Runs `dart run` for plain Dart scripts, `flutter analyze --no-pub` for Flutter UI (`lib/main.dart`), `flutter test --no-pub` for `*_test.dart` | No Android emulator installed; document as Dart + Flutter widget analysis/testing |
| `ai-lab`, `ml-lab`, `deep-learning-lab`, `data-analytics-lab`, `data-visualization-lab`, `statistical-computing-lab` | `ide` | Executes Python 3.11 scripts (`timeout=60` for `deep-learning-lab`) and returns stdout/stderr | Standard editor + Run; `deep-learning-lab` is CPU-only PyTorch (no GPU) |
| `r-programming-lab` | `ide` | Executes R scripts with `Rscript <file>` | Standard editor + Run (default file `script.R`) |
| `apache-hadoop-lab` | `ide` | Runs `hdfs`/`hadoop` bash scripts or Java HDFS/MapReduce code against local HDFS | Reuses `bigdata` image; HDFS starts in entrypoint |
| `apache-spark-lab` | `ide` | Runs PySpark (`python3`, `timeout=60`) or Spark Java code in `local[*]` mode | Standard editor + Run (`main.py` or `.java`) |
| `apache-kafka-lab` | `ide` | Runs `kafka-*` CLI bash scripts, Python (`kafka-python-ng`), or Java Kafka clients against `localhost:9092` | Single-node KRaft broker starts in entrypoint |
| `kubernetes-lab` | `ide` | Validates Kubernetes manifests with `kubeconform` or runs `helm`/`kustomize`/`kubectl` scripts | No live K8s cluster on Fargate; highlight `notCovered` |
| `terraform-lab` | `ide` | Runs `terraform init`, `validate`, and `plan` (or shell scripts) with pre-cached local providers | Works offline with `local`/`random`/`tls` providers |
| `jenkins-lab` | `ide` | Validates `Jenkinsfile` via local Jenkins `/pipeline-model-converter/validate` on `127.0.0.1:8081` | Jenkins runs on localhost only (not exposed publicly) |
| `ansible-lab` | `ide` | Runs `ansible-playbook` against local inventory `/workspace/hosts.ini` | Localhost execution (no multi-VM SSH fleet) |
| `cicd-lab` | `ide` | Runs `actionlint`, `yamllint`, `pytest`, or shell CI scripts | Workflow linting & local test/build pipelines (no DinD) |
| `docker-lab` | `ide` | Runs `hadolint` on Dockerfiles, `docker compose config` on YAML, or `skopeo`/`crane` scripts | No Docker daemon in Fargate; highlight `notCovered` |
