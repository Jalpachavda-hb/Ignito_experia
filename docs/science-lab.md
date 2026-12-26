# 3D Science Lab (Chemistry, Physics, Mathematics)

Interactive WebGL simulations for chemistry and physics. They run **entirely in the student's browser**: no containers, no backend execution and no new database engine. The server stores only the owner's per-simulation overrides (active flag, description) in one additive MySQL table.

## Where things live

| Part | Path |
|---|---|
| Experiment definitions: id, params, equations, apparatus, safety, learn text | `backend/science/{chemistry,physics,catalog}.js` (shared by the student UI, student API and owner dashboard) |
| Shared engine: clock, params, layout, UI controls, graphs, 3D helpers | `vlab_admin/src/features/science-lab/engine/` |
| Chemistry calculations (pure TS, no UI) | `vlab_admin/src/features/science-lab/chemistry/science/*.ts` |
| Physics calculations (pure TS, no UI) | `vlab_admin/src/features/science-lab/physics/science/*.ts` |
| Simulations (one lazily loaded chunk each) | `…/chemistry/sims/*.tsx`, `…/physics/sims/*.tsx` |
| id → simulation loader | `vlab_admin/src/features/science-lab/registry.ts` |
| Student route | `/student/science-lab?subject=chemistry\|physics&sim=<id>` |
| Student API | `GET /science/simulations` (signed in): owner overrides |
| Owner API (student backend) | `GET /science/admin/simulations`, `PUT /science/admin/simulations/:id` `{isActive?, description?}`, protected by `X-Internal-Service-Token` + `X-Owner-Id` |
| Owner proxy | `ignito_Experia_Main_Dashboard/Backend`: `/admin/science/*` → student `/science/admin/*` |
| Owner page | owner dashboard → **3D Science Lab** (`/science-lab`) |
| Table | `science_simulation_settings` (`backend/database/schema/009_science_simulations.sql`), created with `CREATE TABLE IF NOT EXISTS` at startup |

Entry points: **3D Simulations** in the chemistry lab header and **3D Interactive Simulations** in the physics lab sidebar.

## Adding a simulation

1. Add the definition to `backend/science/<subject>.js` (`sim({...})` with params `P(key, label, unit, default, min, max, step)`).
2. Put the calculations in `<subject>/science/*.ts` and add a `node --test` case.
3. Write `<subject>/sims/<Name>.tsx`: `useParams()` for the parameters, `useSimFrame` for time stepping, `SimLayout` for the layout.
4. Register the id in `registry.ts`. Ids without a loader are hidden from students.

## Tests

```
cd vlab_admin && node --test src/features/science-lab/chemistry/science/chemistry.test.ts src/features/science-lab/physics/science/physics.test.ts
cd backend && node --test test/unit/science-lab.test.mjs
```

## Optional configuration

- `VITE_STUDENT_APP_URL` (owner dashboard): base URL of the student app. When set, owners get working **Preview** links.
- `INTERNAL_SERVICE_TOKEN`: must match on both servers (the token used by the existing chemistry and physics admin proxies).

## Simulations

**Chemistry (14):** atomic structure, electron orbitals, periodic table, molecular shapes (VSEPR), real molecules, chemical bonding, chemical reactions, acid–base titration, solutions and solubility, heating and cooling, flame test, separation techniques, gas laws, electrochemistry.

**Physics (26):** forces and Newton's laws, collisions, energy conservation, circular motion, projectile motion, kinematics graphs, gravity and orbits, simple machines, wave lab, interference and Doppler, ray optics, refraction and prism, circuit builder, electric field, magnetic fields, electromagnetic induction, heat transfer, thermal properties, heat engines, fluid statics, fluid dynamics, oscillations, photoelectric effect, atomic spectra, radioactivity, wave–particle duality.

Each simulation's stated simplifications appear in its `limitations` field and on screen.

## Physics Lab v2: university laboratory experiments

- **40 laboratory simulations** in `vlab_admin/src/features/science-lab/physics/sims/lab/`. Definitions are in `backend/science/physicsLab.js`; the calculation modules are `physics/science/{heatlab,emlab,waveslab,modernlab,laser,mechlab,solidstate}.ts`, tested by `lab.test.ts`. Shared instruments (meters, scope, thermometer, compass, pattern screen, observation table with CSV export) are in `physics/instruments.tsx`.
- **56 Physics Lab experiments** in `backend/physics/data/labExperiments.js`. They are seeded additively by `lib/physicsSchema.js` next to the 209 catalogue experiments, using the existing branches plus two new ones: `laser-optics` and `solid-state`. Each experiment's `MetadataJson` carries `simId` and `simMode`. The Physics Lab page (`features/physics/components/LabSimulationView.tsx`) opens that simulation with tabs: Overview, Theory, Procedure, 3D Simulator and Apparatus. These experiments use `SolverKey = "science-sim"`, and the server engine returns an empty state for them.
- Some experiments share a component and differ only in mode: coil magnetometer (tangent/axis), hysteresis (loop/Barkhausen), LC oscillators (Colpitts/Hartley), Michelson (wavelength/plate), Newton's rings (wavelength/liquid), flywheel (inertia/torque) and Zener (characteristics/regulator). `registry.ts` uses `withMode()` for the Melde and sonometer experiments.
- `/student/science-lab?subject=physics` now redirects to the Physics Lab. Chemistry stays there.
- Not done yet, deferred by the "simulations first" decision: the owner 7-step experiment form, PDF resources, assessments and quizzes, and saving or restoring the state of lab simulations.

## Mathematics Virtual Lab (3D)

- **30 simulations** in three categories: Linear Algebra (10), Probability & Statistics (10) and Queuing Theory (10 models: M/M/1, M/M/1/K, M/M/c, M/M/c/K, M/M/c/c, M/M/∞, M/M/c//N, M/G/1, M/D/1, M/Eₖ/1). The definitions are in `backend/science/mathematics.js`; every equation carries a `tex` string, rendered with KaTeX (`engine/Tex.tsx`, lazily loaded).
- **Student route:** `/student/math-lab?sim=<id>&category=<id>`. `/student/science-lab?subject=mathematics` redirects there. The catalogue card is `mathematics-virtual-lab` (`kind: "mathematics-virtual"`, from `backend/services/mathematics/catalogue.js`). It is skipped when a database lab already represents it.
- **Owner page:** the 3D Science Lab page has a Mathematics tab and uses the same `science_simulation_settings` table.
- **Calculations** are pure TypeScript in `mathematics/science/`, tested by `math.test.ts`:
  - `linalg.ts`: RREF, rank and null space, eigenvalues by the cubic formula with eigenspaces, linear systems, RK4.
  - `stats.ts`: seeded samplers, distribution pdf/cdf/quantiles, descriptive statistics, intervals and tests, regression.
  - `queue.ts`: steady-state formulas and a discrete-event simulation.
  - The queue tests check that the simulation converges to the analytic L, Lq and blocking probability, and that it satisfies Little's law.
- **3D toolkits:** `mathematics/scene.tsx` holds the linear-algebra toolkit and `mathematics/plots3d.tsx` the statistics plots.
  - Mathematical coordinates (x, y, z with z up) map to three.js through `M(v) = [x, z, −y]`; a matrix maps through `M4(A)`.
  - Animation uses per-frame damping. GSAP is not used.
- **Engine changes shared with chemistry and physics:**
  - Frame callbacks are relayed through `SimClock.frame()`. Experiments render the layout that contains the `<Canvas>`, so R3F's `useFrame` throws when called from them; use `useSimFrame`, or `useAnyFrame` for frames that run while paused.
  - The camera toolbar has smooth Front/Side/Top/3D views.
  - `SimLayout` accepts `background` and `cameraViews`.

```
cd vlab_admin/src/features/science-lab/mathematics/science && node --test math.test.ts
```
