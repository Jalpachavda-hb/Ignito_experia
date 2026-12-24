/** Waves & Sound (20), Thermodynamics (28), Modern Physics (20), Electronics (25). */
import { makeExp } from "./experimentsPart1.js";

const p = (key, label, unit, def, min, max, step, inputType = "slider") => ({
  key, label, unit, inputType, defaultValue: def, minValue: min, maxValue: max, stepValue: step,
});

const g = (key, title, xKey, xLabel, xUnit, yKey, yLabel, yUnit, color = "#0B63CE", type = "line") => ({
  key, title, xKey, xLabel, xUnit, yKey, yLabel, yUnit, color, type,
});

// E. WAVES & SOUND (20)
const WAVE_P = [p("frequency", "Frequency f", "Hz", 256, 50, 1000, 2), p("amplitude", "Amplitude A", "m", 0.5, 0.1, 1.5, 0.05), p("temperatureC", "Air Temp", "°C", 20, -10, 50, 1)];
const STR_P = [p("harmonic", "Harmonic n", "", 2, 1, 7, 1), p("length", "String Length L", "m", 1.2, 0.4, 3.0, 0.1), p("tension", "Tension T", "N", 80, 10, 300, 5), p("amplitude", "Amplitude", "m", 0.5, 0.1, 1.2, 0.05)];

const WAVES_SPECS = [
  ["transverse-waves", "Transverse Waves", "transverse", "Foundation", WAVE_P, [["Wave Speed", "v = f·λ"]], [g("dt", "Displacement vs Time", "t", "Time", "s", "displacement", "y", "m")]],
  ["longitudinal-waves", "Longitudinal Waves", "longitudinal", "Foundation", WAVE_P, [["Speed", "v = 331.3 + 0.606 T_c"]], [g("dt", "Displacement vs Time", "t", "Time", "s", "displacement", "s", "m")]],
  ["wave-propagation", "Wave Propagation", "transverse", "Foundation", WAVE_P, [["Propagation", "y(x,t) = A sin(kx − ωt)"]], [g("dt", "Displacement", "t", "Time", "s", "displacement", "y", "m")]],
  ["wave-reflection", "Wave Reflection", "standing_wave", "Foundation", STR_P, [["Phase Inversion", "Fixed end reflects with π shift"]], [g("wl", "Wavelength", "t", "Time", "s", "wavelengthM", "λ", "m")]],
  ["wave-superposition", "Wave Superposition", "superposition", "Intermediate", [...WAVE_P, p("frequency2", "Frequency f₂", "Hz", 264, 50, 1000, 2)], [["Superposition", "y = y₁ + y₂"]], [g("y", "Resultant Amplitude", "t", "Time", "s", "resultantAmp", "y", "m")]],
  ["wave-interference", "Interference", "interference", "Intermediate", [...WAVE_P, p("frequency2", "Frequency f₂", "Hz", 262, 50, 1000, 2)], [["Beats/Interf.", "Δf = |f₂ − f₁|"]], [g("y", "Resultant", "t", "Time", "s", "resultantAmp", "y", "m")]],
  ["standing-waves", "Standing Waves", "standing_wave", "Foundation", STR_P, [["Harmonics", "f_n = n v / (2L)"]], [g("fn", "Harmonic Freq", "t", "Time", "s", "frequency", "f_n", "Hz")]],
  ["resonance", "Resonance", "resonance", "Intermediate", STR_P, [["Resonance", "f_drive = f_n"]], [g("fn", "Frequency", "t", "Time", "s", "frequency", "f", "Hz")]],
  ["doppler-effect", "Doppler Effect", "doppler", "Intermediate", [...WAVE_P, p("sourceSpeed", "Source Speed v_s", "m/s", 35, -120, 120, 5), p("observerSpeed", "Observer Speed v_o", "m/s", 0, -60, 60, 5)], [["Doppler", "f' = f (v ± v_o)/(v ∓ v_s)"]], [g("sh", "Doppler Shift", "t", "Time", "s", "shiftHz", "Δf", "Hz")]],
  ["sound-wave-propagation", "Sound Wave Propagation", "sound_wave", "Foundation", WAVE_P, [["Sound Speed", "v ≈ 331.3 + 0.606 T_c"]], [g("dt", "Displacement", "t", "Time", "s", "displacement", "s", "m")]],
  ["sound-intensity", "Sound Intensity", "sound_intensity", "Foundation", [p("acousticPower", "Source Power", "W", 0.05, 0.001, 2.0, 0.01), p("distance", "Distance r", "m", 2.0, 0.3, 30, 0.5)], [["Decibels", "β = 10 log₁₀(I / I₀)"]], [g("db", "SPL (dB)", "t", "Time", "s", "soundLevelDb", "β", "dB")]],
  ["frequency-and-wavelength", "Frequency and Wavelength", "transverse", "Foundation", WAVE_P, [["Relation", "λ = v / f"]], [g("wl", "Wavelength", "t", "Time", "s", "wavelengthM", "λ", "m")]],
  ["tuning-fork-experiment", "Tuning Fork Experiment", "tuning_fork", "Foundation", WAVE_P, [["Quarter-Wave", "L₁ ≈ λ/4"]], [g("l1", "First Resonance L₁", "t", "Time", "s", "firstResonanceCm", "L₁", "cm")]],
  ["resonance-tube", "Resonance Tube", "resonance_tube", "Intermediate", WAVE_P, [["Closed Pipe", "v = 2f(L₂ − L₁)"]], [g("l1", "L₁ Position", "t", "Time", "s", "firstResonanceCm", "L₁", "cm")]],
  ["vibrating-string", "Vibrating String", "vibrating_string", "Intermediate", STR_P, [["String Speed", "v = √(T/μ)"]], [g("fn", "Harmonic f_n", "t", "Time", "s", "frequency", "f", "Hz")]],
  ["beats", "Beats", "beats", "Foundation", [...WAVE_P, p("frequency2", "Frequency f₂", "Hz", 262, 50, 1000, 2)], [["Beat Frequency", "f_beat = |f₁ − f₂|"]], [g("y", "Beat Envelope", "t", "Time", "s", "resultantAmp", "y", "m")]],
  ["speed-of-sound", "Speed of Sound", "speed_sound", "Foundation", WAVE_P, [["Air Column", "v = fλ"]], [g("vs", "Speed of Sound", "t", "Time", "s", "soundSpeed", "v", "m/s")]],
  ["acoustic-resonance", "Acoustic Resonance", "acoustic_resonance", "Intermediate", WAVE_P, [["Resonance", "L₂ − L₁ = λ/2"]], [g("l2", "Second Resonance L₂", "t", "Time", "s", "secondResonanceCm", "L₂", "cm")]],
  ["harmonics", "Harmonics", "harmonics", "Foundation", STR_P, [["Overtones", "f_n = n · f₁"]], [g("fn", "Frequency", "t", "Time", "s", "frequency", "f_n", "Hz")]],
  ["ripple-tank", "Ripple Tank", "ripple_tank", "Intermediate", [p("sourceSeparation", "Source Separation d", "m", 0.18, 0.06, 0.6, 0.02), p("wavelengthCm", "Wavelength λ", "cm", 4.0, 1.5, 10, 0.5), p("amplitude", "Amplitude", "", 0.6, 0.2, 1.0, 0.05)], [["Nodal Lines", "d sin θ = (m+½)λ"]], [g("nc", "Nodal Count", "t", "Time", "s", "nodalCount", "N", "")]],
];

// F. THERMODYNAMICS (28)
const GAS_P = [p("moles", "Moles n", "mol", 1.0, 0.2, 5.0, 0.1), p("temperatureK", "Temperature T", "K", 320, 150, 900, 10), p("volumeL", "Initial Volume V₀", "L", 22.4, 5, 60, 0.5)];
const HEAT_P = [p("hotTempK", "Hot Temp T_h", "K", 400, 310, 1000, 10), p("ambientTempK", "Ambient T_c", "K", 295, 250, 340, 5), p("kCond", "Conductivity k", "W/(m·K)", 205, 10, 405, 5)];
const ENG_P = [p("hotTempK", "Hot Reservoir T_h", "K", 600, 350, 1200, 10), p("coldTempK", "Cold Reservoir T_c", "K", 300, 200, 500, 10), p("heatPower", "Heat Rate", "W", 120, 20, 1000, 10)];

const THERMO_SPECS = [
  ["thermal-expansion", "Thermal Expansion", "thermal_expansion", "Foundation", [p("length", "Rod Length L₀", "m", 1.0, 0.2, 4.0, 0.1), p("alphaPpm", "Coeff α", "ppm/K", 23, 2, 80, 1), p("deltaT", "Target ΔT", "K", 100, 10, 350, 10)], [["Linear", "ΔL = αL₀ΔT"]], [g("dl", "ΔL vs Time", "t", "Time", "s", "deltaLMm", "ΔL", "mm")]],
  ["linear-expansion", "Linear Expansion", "linear_expansion", "Foundation", [p("length", "Length L₀", "m", 1.2, 0.2, 4.0, 0.1), p("alphaPpm", "α (ppm/K)", "ppm/K", 17, 2, 80, 1), p("deltaT", "ΔT", "K", 100, 10, 300, 10)], [["Linear", "ΔL = αL₀ΔT"]], [g("dl", "ΔL", "t", "Time", "s", "deltaLMm", "ΔL", "mm")]],
  ["area-expansion", "Area Expansion", "area_expansion", "Foundation", [p("length", "Side L₀", "m", 1.0, 0.2, 3.0, 0.1), p("alphaPpm", "α (ppm/K)", "ppm/K", 23, 2, 80, 1), p("deltaT", "ΔT", "K", 100, 10, 300, 10)], [["Superficial", "ΔA = 2αA₀ΔT"]], [g("da", "ΔA", "t", "Time", "s", "deltaACm2", "ΔA", "cm²")]],
  ["volume-expansion", "Volume Expansion", "volume_expansion", "Foundation", [p("length", "Side L₀", "m", 1.0, 0.2, 3.0, 0.1), p("alphaPpm", "α (ppm/K)", "ppm/K", 23, 2, 80, 1), p("deltaT", "ΔT", "K", 100, 10, 300, 10)], [["Cubical", "ΔV = 3αV₀ΔT"]], [g("dv", "ΔV", "t", "Time", "s", "deltaVCm3", "ΔV", "cm³")]],
  ["specific-heat-capacity", "Specific Heat Capacity", "specific_heat", "Foundation", [p("mass", "Mass m", "kg", 0.5, 0.1, 5.0, 0.1), p("specificHeat", "Specific Heat c", "J/(kg·K)", 4186, 130, 4500, 50), p("heatPower", "Heater Power", "W", 200, 20, 1200, 20)], [["Calorimetry", "Q = mcΔT"]], [g("tt", "Temperature vs Time", "t", "Time", "s", "temperatureC", "T", "°C", "#DC2626")]],
  ["calorimetry", "Calorimetry", "calorimetry", "Foundation", [p("mass", "Sample Mass", "kg", 0.8, 0.1, 5.0, 0.1), p("specificHeat", "c", "J/(kg·K)", 900, 130, 4500, 50), p("heatPower", "Heat Rate", "W", 180, 20, 1000, 20)], [["Heat Balance", "Q_gained = Q_lost"]], [g("tt", "Temperature vs Time", "t", "Time", "s", "temperatureC", "T", "°C", "#DC2626")]],
  ["latent-heat", "Latent Heat", "latent_heat", "Intermediate", [p("mass", "Ice Mass", "kg", 0.4, 0.1, 3.0, 0.1), p("heatPower", "Heater Power", "W", 300, 50, 1500, 25)], [["Phase Change", "Q = m · L_f"]], [g("mf", "Melted Fraction", "t", "Time", "s", "meltedFractionPct", "Melted", "%")]],
  ["heat-transfer", "Heat Transfer", "heat_transfer", "Foundation", HEAT_P, [["Fourier Law", "dQ/dt = kAΔT / L"]], [g("tc", "Temp vs Time", "t", "Time", "s", "temperatureC", "T", "°C", "#DC2626")]],
  ["thermal-conduction", "Thermal Conduction", "conduction", "Foundation", HEAT_P, [["Conduction", "H = kA(T_h − T_c)/L"]], [g("q", "Conduction Rate", "t", "Time", "s", "conductionW", "H", "W")]],
  ["convection", "Convection", "convection", "Foundation", HEAT_P, [["Newton", "Q̇ = hAΔT"]], [g("tc", "Temperature", "t", "Time", "s", "temperatureC", "T", "°C")]],
  ["radiation", "Radiation", "radiation", "Intermediate", HEAT_P, [["Stefan–Boltzmann", "P = σA(T⁴ − T₀⁴)"]], [g("pr", "Radiated Power", "t", "Time", "s", "radiationW", "P", "W", "#DC2626")]],
  ["newtons-law-of-cooling", "Newton's Law of Cooling", "cooling", "Foundation", [...HEAT_P, p("coolRate", "Cooling k", "1/s", 0.08, 0.01, 0.4, 0.01)], [["Cooling", "T(t) = T_env + (T₀−T_env)e^(−kt)"]], [g("tc", "Temperature vs Time", "t", "Time", "s", "temperatureC", "T", "°C", "#DC2626")]],
  ["boyles-law", "Boyle's Law", "isothermal", "Foundation", GAS_P, [["Boyle", "PV = constant (T fixed)"]], [g("pv", "P–V Diagram", "volumeL", "Volume", "L", "pressureKPa", "Pressure", "kPa")]],
  ["charles-law", "Charles's Law", "isobaric", "Foundation", GAS_P, [["Charles", "V/T = constant (P fixed)"]], [g("vt", "V vs T", "temperatureK", "Temperature", "K", "volumeL", "Volume", "L", "#059669")]],
  ["gay-lussacs-law", "Gay-Lussac's Law", "isochoric", "Foundation", [...GAS_P, p("heatPower", "Heat Rate", "W", 200, 0, 1200, 20)], [["Gay-Lussac", "P/T = constant"]], [g("pt", "P vs T", "temperatureK", "Temperature", "K", "pressureKPa", "Pressure", "kPa", "#DC2626")]],
  ["ideal-gas-law", "Ideal Gas Law", "ideal_gas", "Foundation", GAS_P, [["Ideal Gas", "PV = nRT"]], [g("pv", "Pressure vs Volume", "volumeL", "Volume", "L", "pressureKPa", "Pressure", "kPa")]],
  ["kinetic-theory-of-gases", "Kinetic Theory of Gases", "kinetic", "Intermediate", GAS_P, [["RMS Speed", "v_rms = √(3RT/M)"]], [g("vr", "v_rms vs Time", "t", "Time", "s", "vRms", "v_rms", "m/s")]],
  ["first-law-thermodynamics", "First Law of Thermodynamics", "isothermal", "Intermediate", GAS_P, [["First Law", "ΔU = Q − W"]], [g("wt", "Work vs Time", "t", "Time", "s", "workJ", "W", "J")]],
  ["second-law-thermodynamics", "Second Law of Thermodynamics", "second_law", "Intermediate", ENG_P, [["Entropy", "ΔS_universe ≥ 0"]], [g("ds", "Entropy Change", "t", "Time", "s", "entropyChangeJK", "ΔS", "J/K")]],
  ["isothermal-process", "Isothermal Process", "isothermal", "Intermediate", GAS_P, [["Work", "W = nRT ln(V₂/V₁)"]], [g("pv", "P–V Isotherm", "volumeL", "Volume", "L", "pressureKPa", "Pressure", "kPa")]],
  ["adiabatic-process", "Adiabatic Process", "adiabatic", "Advanced", [...GAS_P, p("gamma", "Ratio γ = C_p/C_v", "", 1.4, 1.2, 1.67, 0.01)], [["Adiabat", "PV^γ = constant"]], [g("pv", "P–V Adiabat", "volumeL", "Volume", "L", "pressureKPa", "Pressure", "kPa", "#7C3AED")]],
  ["isobaric-process", "Isobaric Process", "isobaric", "Foundation", GAS_P, [["Work", "W = P·ΔV"]], [g("vt", "Volume vs Temp", "temperatureK", "Temperature", "K", "volumeL", "Volume", "L")]],
  ["isochoric-process", "Isochoric Process", "isochoric", "Foundation", [...GAS_P, p("heatPower", "Heat Rate", "W", 220, 0, 1200, 20)], [["Constant V", "W = 0, ΔU = Q"]], [g("pt", "Pressure vs Time", "t", "Time", "s", "pressureKPa", "Pressure", "kPa", "#DC2626")]],
  ["carnot-engine", "Carnot Engine", "carnot", "Intermediate", ENG_P, [["Carnot Eff.", "η = 1 − T_c / T_h"]], [g("ef", "Efficiency %", "t", "Time", "s", "efficiencyPct", "η", "%", "#059669")]],
  ["heat-engine", "Heat Engine", "heat_engine", "Intermediate", ENG_P, [["Efficiency", "η = W / Q_h"]], [g("w", "Work Output", "t", "Time", "s", "workW", "W", "W")]],
  ["refrigerator", "Refrigerator", "refrigerator", "Intermediate", ENG_P, [["COP", "COP = T_c / (T_h − T_c)"]], [g("cop", "COP", "t", "Time", "s", "cop", "COP", "")]],
  ["entropy", "Entropy", "entropy", "Advanced", ENG_P, [["Entropy", "dS = δQ_rev / T"]], [g("ds", "ΔS", "t", "Time", "s", "entropyChangeJK", "ΔS", "J/K")]],
  ["thermal-conductivity", "Thermal Conductivity", "thermal_conductivity", "Intermediate", HEAT_P, [["Fourier", "k = QL / (AΔTt)"]], [g("q", "Heat Flux", "t", "Time", "s", "conductionW", "Q̇", "W")]],
];

// G. MODERN PHYSICS (20)
const PHOTO_P = [p("wavelengthNm", "Wavelength λ", "nm", 420, 180, 720, 5), p("workFunctionEv", "Work Function Φ", "eV", 2.3, 1.5, 5.5, 0.1), p("intensity", "Intensity", "%", 60, 5, 100, 5), p("biasVoltage", "Bias Voltage", "V", 0, -4, 4, 0.1)];
const MODERN_SPECS = [
  ["photoelectric-effect", "Photoelectric Effect", "photoelectric", "Intermediate", PHOTO_P, [["Einstein Eq.", "K_max = hf − Φ = eV_s"]], [g("ic", "Photocurrent", "t", "Time", "s", "photocurrentUa", "I", "µA")]],
  ["plancks-constant", "Planck's Constant", "planck", "Intermediate", PHOTO_P, [["Slope", "eV_s = h·f − Φ"]], [g("vs", "Stopping Potential", "t", "Time", "s", "stoppingPotentialV", "V_s", "V")]],
  ["atomic-energy-levels", "Atomic Energy Levels", "atomic_levels", "Foundation", [p("nUpper", "Upper Level n_i", "", 3, 2, 7, 1), p("nLower", "Lower Level n_f", "", 2, 1, 6, 1)], [["Bohr Energy", "E_n = −13.6/n² eV"]], [g("ev", "Photon Energy", "t", "Time", "s", "photonEv", "ΔE", "eV")]],
  ["bohr-atomic-model", "Bohr Atomic Model", "bohr", "Foundation", [p("nUpper", "Upper n", "", 4, 2, 7, 1), p("nLower", "Lower n", "", 2, 1, 6, 1)], [["Radius", "r_n = n² a₀"]], [g("wl", "Emitted λ", "t", "Time", "s", "wavelengthNm", "λ", "nm")]],
  ["hydrogen-spectrum", "Hydrogen Spectrum", "hydrogen_spectrum", "Intermediate", [p("nUpper", "Upper n_i", "", 3, 2, 7, 1), p("nLower", "Lower n_f", "", 2, 1, 6, 1)], [["Rydberg", "1/λ = R(1/n_f² − 1/n_i²)"]], [g("wl", "Line Wavelength", "t", "Time", "s", "wavelengthNm", "λ", "nm")]],
  ["electron-diffraction", "Electron Diffraction", "electron_diffraction", "Advanced", [p("acceleratingV", "Accelerating V", "V", 3500, 500, 15000, 250)], [["de Broglie", "λ = h / √(2meV)"]], [g("db", "Wavelength (pm)", "t", "Time", "s", "deBrogliePm", "λ", "pm")]],
  ["wave-particle-duality", "Wave-Particle Duality", "wave_particle", "Intermediate", [p("acceleratingV", "Voltage V", "V", 2500, 100, 15000, 100)], [["Duality", "λ = h/p"]], [g("db", "de Broglie λ", "t", "Time", "s", "deBrogliePm", "λ", "pm")]],
  ["de-broglie-wavelength", "De Broglie Wavelength", "de_broglie", "Foundation", [p("acceleratingV", "Accelerating V", "V", 3000, 50, 20000, 100)], [["de Broglie", "λ = h / p"]], [g("db", "λ (pm)", "t", "Time", "s", "deBrogliePm", "λ", "pm")]],
  ["compton-effect", "Compton Effect", "compton", "Advanced", [p("scatterAngleDeg", "Scatter Angle θ", "°", 90, 0, 180, 5), p("xrayPm", "X-Ray λ₀", "pm", 71, 15, 200, 5)], [["Compton Shift", "Δλ = (h/m_ec)(1 − cos θ)"]], [g("dl", "Shift Δλ", "t", "Time", "s", "lambdaShiftPm", "Δλ", "pm")]],
  ["blackbody-radiation", "Blackbody Radiation", "blackbody", "Advanced", [p("temperatureK", "Temperature T", "K", 5500, 2000, 9500, 100), p("wavelengthNm", "Probe λ", "nm", 520, 150, 800, 10)], [["Wien", "λ_max · T = 2.898×10⁻³ m·K"]], [g("pk", "Peak Wavelength", "t", "Time", "s", "peakWavelengthNm", "λ_max", "nm")]],
  ["radioactive-decay", "Radioactive Decay", "radioactive_decay", "Foundation", [p("initialNuclei", "Initial N₀", "", 1000, 100, 5000, 100), p("halfLife", "Half-Life T½", "s", 10, 2, 60, 1)], [["Decay Law", "N(t) = N₀ e^(−λt)"]], [g("nt", "Remaining Nuclei vs Time", "t", "Time", "s", "remainingNuclei", "N(t)", "", "#4F46E5"), g("ac", "Activity vs Time", "t", "Time", "s", "activityBq", "A", "Bq", "#DC2626")]],
  ["half-life", "Half-Life", "half_life", "Foundation", [p("initialNuclei", "N₀", "", 1200, 100, 5000, 100), p("halfLife", "Half-Life T½", "s", 8, 2, 50, 1)], [["Half-Life", "T½ = ln(2) / λ"]], [g("nt", "N(t) vs Time", "t", "Time", "s", "remainingNuclei", "N(t)", "")]],
  ["nuclear-fission", "Nuclear Fission", "fission", "Intermediate", [p("massDefectU", "Mass Defect Δm", "u", 0.215, 0.01, 1.0, 0.01)], [["Energy", "E = Δm · c²"]], [g("en", "Released Energy", "t", "Time", "s", "energyMev", "E", "MeV")]],
  ["nuclear-fusion", "Nuclear Fusion", "fusion", "Intermediate", [p("massDefectU", "Mass Defect Δm", "u", 0.029, 0.005, 0.2, 0.005)], [["Fusion", "Q = Δm · 931.5 MeV"]], [g("en", "Energy Q", "t", "Time", "s", "energyMev", "E", "MeV")]],
  ["mass-energy-equivalence", "Mass-Energy Equivalence", "mass_energy", "Foundation", [p("massDefectU", "Mass Δm", "u", 0.1, 0.005, 2.0, 0.005)], [["Einstein", "E = mc²"]], [g("en", "Energy", "t", "Time", "s", "energyMev", "E", "MeV")]],
  ["x-ray-diffraction", "X-Ray Diffraction", "xray_diffraction", "Advanced", [p("latticeSpacingPm", "Spacing d", "pm", 282, 100, 500, 5), p("xrayPm", "X-Ray λ", "pm", 154, 40, 300, 5), p("order", "Order n", "", 1, 1, 3, 1)], [["Bragg Law", "2d sin θ = nλ"]], [g("ba", "Bragg Angle", "t", "Time", "s", "braggAngleDeg", "θ_B", "°")]],
  ["michelson-interferometer", "Michelson Interferometer", "interferometer", "Advanced", [p("mirrorShiftUm", "Mirror Shift Δd", "µm", 2.5, 0.2, 15, 0.2), p("wavelengthNm", "Wavelength λ", "nm", 632, 400, 700, 5)], [["Fringes", "m = 2Δd / λ"]], [g("fs", "Fringe Shift", "t", "Time", "s", "fringeShift", "m", "")]],
  ["electron-beam-deflection", "Electron Beam Deflection", "crt_deflection", "Intermediate", [p("deflectV", "Deflection V_d", "V", 120, -350, 350, 10), p("acceleratingV", "Anode V_a", "V", 2000, 500, 8000, 100)], [["CRT Deflection", "y = V_d l L / (2 d V_a)"]], [g("dy", "Deflection y", "t", "Time", "s", "deflectMm", "y", "mm")]],
  ["semiconductor-energy-bands", "Semiconductor Energy Bands", "semiconductor_bands", "Intermediate", [p("bandGapEv", "Band Gap E_g", "eV", 1.12, 0.3, 3.5, 0.05), p("temperatureK", "Temperature T", "K", 300, 150, 550, 10)], [["Intrinsic", "n_i ∝ exp(−E_g / 2k_BT)"]], [g("cf", "Carrier Factor", "t", "Time", "s", "carrierRel", "Rel. n_i", "")]],
  ["quantum-tunneling", "Quantum Tunneling (Educational Model)", "quantum_tunneling", "Advanced", [p("particleEv", "Particle Energy E", "eV", 4.0, 0.5, 10, 0.2), p("barrierEv", "Barrier V₀", "eV", 6.0, 2, 14, 0.2), p("barrierWidthNm", "Width a", "nm", 0.3, 0.05, 1.0, 0.05)], [["Transmission", "T ≈ [1 + V₀² sinh²(κa) / 4E(V₀−E)]⁻¹"]], [g("tr", "Transmission %", "t", "Time", "s", "transmissionPct", "T", "%")]],
];

// H. ELECTRONICS (25)
const LOGIC_P = [p("inputA", "Input A", "", 1, 0, 1, 1, "toggle"), p("inputB", "Input B", "", 0, 0, 1, 1, "toggle")];
const RECT_P = [p("vPeak", "Peak AC V_p", "V", 12, 2, 40, 1), p("frequency", "Frequency f", "Hz", 50, 10, 200, 5)];
const BJT_P = [p("baseCurrentUa", "Base Current I_B", "µA", 40, 5, 180, 5), p("beta", "Gain β", "", 120, 30, 250, 5), p("vcc", "Supply V_CC", "V", 12, 5, 24, 1), p("rLoad", "Load R_C", "Ω", 1000, 200, 5000, 100)];
const OP_P = [p("vIn", "Input V_in", "V", 0.5, -5, 5, 0.1), p("rIn", "R_in", "Ω", 1000, 200, 20000, 200), p("rFeedback", "R_f", "Ω", 10000, 500, 100000, 500)];

const ELECTRONICS_SPECS = [
  ["pn-junction-diode", "PN Junction Diode", "pn_diode", "Foundation", [p("voltage", "Bias Voltage V", "V", 0.65, -5, 1.2, 0.05)], [["Shockley", "I = I_s (e^(V/nV_T) − 1)"]], [g("id", "Diode Current", "t", "Time", "s", "currentMa", "I_D", "mA")]],
  ["zener-diode", "Zener Diode", "zener_diode", "Intermediate", [p("voltage", "Bias Voltage V", "V", -6.0, -10, 1.2, 0.1)], [["Breakdown", "V_Z ≈ 5.1 V regulator"]], [g("iz", "Zener Current", "t", "Time", "s", "currentMa", "I_Z", "mA")]],
  ["half-wave-rectifier", "Half-Wave Rectifier", "half_wave", "Foundation", RECT_P, [["DC Avg", "V_dc = (V_p − 0.7)/π"]], [g("vo", "Output vs Time", "t", "Time", "s", "vOut", "V_out", "V"), g("vi", "Input AC", "t", "Time", "s", "vIn", "V_in", "V", "#94A3B8")]],
  ["full-wave-rectifier", "Full-Wave Rectifier", "full_wave", "Foundation", RECT_P, [["DC Avg", "V_dc = 2(V_p − 0.7)/π"]], [g("vo", "Rectified Output", "t", "Time", "s", "vOut", "V_out", "V"), g("vi", "Input AC", "t", "Time", "s", "vIn", "V_in", "V", "#94A3B8")]],
  ["bridge-rectifier", "Bridge Rectifier", "bridge_rectifier", "Intermediate", RECT_P, [["DC Avg", "V_dc = 2(V_p − 1.4)/π"]], [g("vo", "Bridge Output", "t", "Time", "s", "vOut", "V_out", "V")]],
  ["clipper-circuits", "Clipper Circuits", "clipper", "Intermediate", [...RECT_P, p("clipLevel", "Clip Level", "V", 5, 1, 20, 0.5)], [["Clipping", "V_out = min(V_in, V_clip)"]], [g("vo", "Clipped Output", "t", "Time", "s", "vOut", "V_out", "V")]],
  ["clamper-circuits", "Clamper Circuits", "clamper", "Intermediate", RECT_P, [["DC Shift", "V_out ≈ V_in + V_p"]], [g("vo", "Clamped Output", "t", "Time", "s", "vOut", "V_out", "V")]],
  ["transistor-characteristics", "Transistor Characteristics", "transistor_char", "Intermediate", BJT_P, [["Active Mode", "I_C = β · I_B"]], [g("ic", "Collector Current", "t", "Time", "s", "collectorCurrentMa", "I_C", "mA")]],
  ["common-emitter-amplifier", "Common Emitter Amplifier", "ce_amp", "Intermediate", BJT_P, [["Voltage Gain", "A_v ≈ −βR_C / r_in"]], [g("gn", "Gain", "t", "Time", "s", "gain", "A_v", "")]],
  ["common-base-amplifier", "Common Base Amplifier", "cb_amp", "Advanced", BJT_P, [["Gain", "A_v ≈ R_C / r_e"]], [g("gn", "Gain", "t", "Time", "s", "gain", "A_v", "")]],
  ["common-collector-amplifier", "Common Collector Amplifier", "cc_amp", "Intermediate", BJT_P, [["Emitter Follower", "A_v ≈ 1"]], [g("gn", "Gain", "t", "Time", "s", "gain", "A_v", "")]],
  ["logic-gates", "Logic Gates", "logic_gates", "Foundation", LOGIC_P, [["Boolean", "Y = A · B (default AND)"]], [g("y", "Output Logic", "t", "Time", "s", "outputY", "Y", "")]],
  ["and-gate", "AND Gate", "and_gate", "Foundation", LOGIC_P, [["AND", "Y = A · B"]], [g("y", "Output Y", "t", "Time", "s", "outputY", "Y", "")]],
  ["or-gate", "OR Gate", "or_gate", "Foundation", LOGIC_P, [["OR", "Y = A + B"]], [g("y", "Output Y", "t", "Time", "s", "outputY", "Y", "")]],
  ["not-gate", "NOT Gate", "not_gate", "Foundation", [p("inputA", "Input A", "", 1, 0, 1, 1, "toggle")], [["NOT", "Y = Ā"]], [g("y", "Output Y", "t", "Time", "s", "outputY", "Y", "")]],
  ["nand-gate", "NAND Gate", "nand_gate", "Foundation", LOGIC_P, [["NAND", "Y = ¬(A · B)"]], [g("y", "Output Y", "t", "Time", "s", "outputY", "Y", "")]],
  ["nor-gate", "NOR Gate", "nor_gate", "Foundation", LOGIC_P, [["NOR", "Y = ¬(A + B)"]], [g("y", "Output Y", "t", "Time", "s", "outputY", "Y", "")]],
  ["xor-gate", "XOR Gate", "xor_gate", "Foundation", LOGIC_P, [["XOR", "Y = A ⊕ B"]], [g("y", "Output Y", "t", "Time", "s", "outputY", "Y", "")]],
  ["xnor-gate", "XNOR Gate", "xnor_gate", "Foundation", LOGIC_P, [["XNOR", "Y = ¬(A ⊕ B)"]], [g("y", "Output Y", "t", "Time", "s", "outputY", "Y", "")]],
  ["operational-amplifier", "Operational Amplifier", "op_amp", "Intermediate", OP_P, [["Ideal Op-Amp", "V_+ = V_−"]], [g("vo", "Output V_out", "t", "Time", "s", "vOut", "V_out", "V")]],
  ["inverting-amplifier", "Inverting Amplifier", "inverting_amp", "Foundation", OP_P, [["Gain", "A_v = −R_f / R_in"]], [g("vo", "Output V_out", "t", "Time", "s", "vOut", "V_out", "V")]],
  ["non-inverting-amplifier", "Non-Inverting Amplifier", "non_inverting_amp", "Foundation", OP_P, [["Gain", "A_v = 1 + R_f / R_in"]], [g("vo", "Output V_out", "t", "Time", "s", "vOut", "V_out", "V")]],
  ["oscillator-circuits", "Oscillator Circuits", "oscillator", "Advanced", [p("resistance", "R", "Ω", 10000, 1000, 50000, 500), p("capacitanceUf", "C", "µF", 10, 1, 100, 1)], [["RC Frequency", "f = 1/(2πRC)"]], [g("vo", "Oscillator Output", "t", "Time", "s", "vOut", "V_out", "V")]],
  ["multivibrator", "Multivibrator", "multivibrator", "Advanced", [p("resistance", "R", "Ω", 10000, 1000, 50000, 500), p("capacitanceUf", "C", "µF", 10, 1, 100, 1)], [["Astable Freq", "f ≈ 1/(2πRC)"]], [g("vo", "Square Wave", "t", "Time", "s", "vOut", "V_out", "V")]],
  ["digital-circuit-simulation", "Digital Circuit Simulation", "digital_circuit", "Intermediate", [...LOGIC_P, p("inputC", "Input C", "", 0, 0, 1, 1, "toggle")], [["Combinational", "Y = (A · B) ⊕ C"]], [g("y", "Output Y", "t", "Time", "s", "outputY", "Y", "")]],
];

export const EXPERIMENTS_PART_2 = [
  ...WAVES_SPECS.map(([id, title, solverKey, difficulty, params, equations, graphs], i) =>
    makeExp({
      id, categoryId: "waves", number: i + 1, title, solverKey, difficulty, params, equations, graphs,
      summary: `Interactive 3D Waves & Sound simulation of ${title} with oscilloscope traces and live acoustics.`,
      equipment: ["wave-generator", "oscilloscope", "speaker", "microphone", "vibrating-string"],
      instruments: ["oscilloscope", "frequency-meter", "sound-level-meter"],
      featured: ["standing-waves", "doppler-effect", "beats", "ripple-tank"].includes(id),
    })
  ),
  ...THERMO_SPECS.map(([id, title, solverKey, difficulty, params, equations, graphs], i) =>
    makeExp({
      id, categoryId: "thermodynamics", number: i + 1, title, solverKey, difficulty, params, equations, graphs,
      summary: `Interactive 3D Thermodynamics simulation of ${title} with piston motion, heat flow, and PV/T graphs.`,
      equipment: ["piston-cylinder", "gas-chamber", "digital-thermometer", "pressure-gauge", "heating-plate"],
      instruments: ["thermometer", "pressure-gauge", "stopwatch"],
      featured: ["ideal-gas-law", "carnot-engine", "newtons-law-of-cooling", "adiabatic-process"].includes(id),
    })
  ),
  ...MODERN_SPECS.map(([id, title, solverKey, difficulty, params, equations, graphs], i) =>
    makeExp({
      id, categoryId: "modern", number: i + 1, title, solverKey, difficulty, params, equations, graphs,
      summary: `Interactive 3D Modern Physics simulation of ${title} with quantum/atomic visualizations and SI calculations.`,
      equipment: ["photoelectric-apparatus", "spectral-tube", "optical-detector", "crt-tube", "radioactive-decay"],
      instruments: ["voltmeter", "ammeter", "light-meter"],
      modelType: ["radioactive-decay", "half-life", "quantum-tunneling", "bohr-atomic-model"].includes(id) ? "CONCEPTUAL_MODEL" : "EXACT_ANALYTICAL",
      featured: ["photoelectric-effect", "bohr-atomic-model", "radioactive-decay", "quantum-tunneling"].includes(id),
    })
  ),
  ...ELECTRONICS_SPECS.map(([id, title, solverKey, difficulty, params, equations, graphs], i) =>
    makeExp({
      id, categoryId: "electronics", number: i + 1, title, solverKey, difficulty, params, equations, graphs,
      summary: `Interactive 3D Electronics simulation of ${title} with breadboard components, waveforms, and logic states.`,
      equipment: ["elec-breadboard", "diode", "transistor", "logic-gate-board", "op-amp"],
      instruments: ["oscilloscope", "multimeter", "voltmeter"],
      featured: ["bridge-rectifier", "logic-gates", "inverting-amplifier", "transistor-characteristics"].includes(id),
    })
  ),
];
