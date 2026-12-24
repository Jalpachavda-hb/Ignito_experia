/**
 * All 118 elements. Values: IUPAC 2021 abridged atomic weights; CRC Handbook of Chemistry and
 * Physics (melting/boiling points in deg C, density in g/cm3, gases at 0 deg C and 1 atm);
 * Pauling electronegativity. null = not measured / not established. A mass in brackets in the
 * source tables (no stable isotope) is flagged with `massIsMostStable`.
 *
 * Row: Z|symbol|name|mass|category|configuration|group|period|state|mp|bp|density|EN|oxidation states|compounds|applications
 */
const RAW = `
1|H|Hydrogen|1.008|nonmetal|1s1|1|1|gas|-259.16|-252.88|0.00008988|2.20|-1,+1|H2O,HCl,NH3|Reducing gas; fuel cells; reference electrode
2|He|Helium|4.0026|noble-gas|1s2|18|1|gas||-268.93|0.0001785||0|No stable compounds|Gas chromatography carrier; cryogenics
3|Li|Lithium|6.94|alkali-metal|[He] 2s1|1|2|solid|180.50|1342|0.534|0.98|+1|Li2CO3,LiOH,LiCl|Batteries; crimson flame test
4|Be|Beryllium|9.0122|alkaline-earth|[He] 2s2|2|2|solid|1287|2469|1.85|1.57|+2|BeO,BeCl2|X-ray windows; light alloys
5|B|Boron|10.81|metalloid|[He] 2s2 2p1|13|2|solid|2076|3927|2.34|2.04|+3|H3BO3,Na2B4O7|Borosilicate glass; borax buffer
6|C|Carbon|12.011|nonmetal|[He] 2s2 2p2|14|2|solid|||2.267|2.55|-4,+2,+4|CO2,CH4,CaCO3|Graphite electrodes; activated charcoal
7|N|Nitrogen|14.007|nonmetal|[He] 2s2 2p3|15|2|gas|-210.00|-195.80|0.0012506|3.04|-3,+1,+2,+3,+4,+5|NH3,HNO3,N2O|Inert atmosphere; liquid nitrogen cooling
8|O|Oxygen|15.999|nonmetal|[He] 2s2 2p4|16|2|gas|-218.79|-182.96|0.001429|3.44|-2,-1|H2O,H2O2,CaO|Combustion analysis; oxidation
9|F|Fluorine|18.998|halogen|[He] 2s2 2p5|17|2|gas|-219.67|-188.11|0.001696|3.98|-1|HF,NaF,CaF2|Fluoride electrodes; fluoropolymers
10|Ne|Neon|20.180|noble-gas|[He] 2s2 2p6|18|2|gas|-248.59|-246.05|0.0008999||0|No stable compounds|Discharge lamps; emission spectra
11|Na|Sodium|22.990|alkali-metal|[Ne] 3s1|1|3|solid|97.79|882.94|0.971|0.93|+1|NaCl,NaOH,Na2CO3|Yellow flame test (589 nm); standard bases
12|Mg|Magnesium|24.305|alkaline-earth|[Ne] 3s2|2|3|solid|650|1090|1.738|1.31|+2|MgO,MgCl2,MgSO4|Metal-acid kinetics; drying agent (MgSO4)
13|Al|Aluminium|26.982|post-transition|[Ne] 3s2 3p1|13|3|solid|660.32|2470|2.70|1.61|+3|Al2O3,AlCl3,KAl(SO4)2|Amphoteric hydroxide; electrodes
14|Si|Silicon|28.085|metalloid|[Ne] 3s2 3p2|14|3|solid|1414|3265|2.3290|1.90|-4,+4|SiO2,SiCl4|Glassware; semiconductors; silica gel
15|P|Phosphorus|30.974|nonmetal|[Ne] 3s2 3p3|15|3|solid|44.15|280.5|1.823|2.19|-3,+3,+5|H3PO4,PCl5,Ca3(PO4)2|Phosphate buffers; fertilisers
16|S|Sulfur|32.06|nonmetal|[Ne] 3s2 3p4|16|3|solid|115.21|444.6|2.07|2.58|-2,+2,+4,+6|H2SO4,SO2,Na2S2O3|Thiosulfate kinetics; sulfuric acid
17|Cl|Chlorine|35.45|halogen|[Ne] 3s2 3p5|17|3|gas|-101.5|-34.04|0.003214|3.16|-1,+1,+3,+5,+7|HCl,NaCl,AgCl|Chloride analysis; disinfection
18|Ar|Argon|39.95|noble-gas|[Ne] 3s2 3p6|18|3|gas|-189.34|-185.85|0.0017837||0|No stable compounds|Inert blanket gas; ICP plasma
19|K|Potassium|39.098|alkali-metal|[Ar] 4s1|1|4|solid|63.5|759|0.862|0.82|+1|KOH,KNO3,KMnO4|Lilac flame test; recrystallisation of KNO3
20|Ca|Calcium|40.078|alkaline-earth|[Ar] 4s2|2|4|solid|842|1484|1.54|1.00|+2|CaCO3,Ca(OH)2,CaSO4|Limewater CO2 test; water hardness
21|Sc|Scandium|44.956|transition-metal|[Ar] 3d1 4s2|3|4|solid|1541|2836|2.989|1.36|+3|Sc2O3|Light alloys; metal halide lamps
22|Ti|Titanium|47.867|transition-metal|[Ar] 3d2 4s2|4|4|solid|1668|3287|4.506|1.54|+2,+3,+4|TiO2,TiCl4|White pigment; photocatalysis
23|V|Vanadium|50.942|transition-metal|[Ar] 3d3 4s2|5|4|solid|1910|3407|6.11|1.63|+2,+3,+4,+5|V2O5,VOSO4|Contact-process catalyst; redox colour series
24|Cr|Chromium|51.996|transition-metal|[Ar] 3d5 4s1|6|4|solid|1907|2671|7.15|1.66|+2,+3,+6|K2Cr2O7,Cr2O3|Dichromate titrations; plating
25|Mn|Manganese|54.938|transition-metal|[Ar] 3d5 4s2|7|4|solid|1246|2061|7.44|1.55|+2,+4,+7|KMnO4,MnO2|Permanganate titrations; MnO2 catalyst
26|Fe|Iron|55.845|transition-metal|[Ar] 3d6 4s2|8|4|solid|1538|2861|7.874|1.83|+2,+3|FeSO4,FeCl3,Fe2O3|Thiocyanate complex; redox titrations
27|Co|Cobalt|58.933|transition-metal|[Ar] 3d7 4s2|9|4|solid|1495|2927|8.90|1.88|+2,+3|CoCl2,Co2O3|Cobalt chloride equilibrium; humidity test
28|Ni|Nickel|58.693|transition-metal|[Ar] 3d8 4s2|10|4|solid|1455|2730|8.908|1.91|+2|NiSO4,NiO|Dimethylglyoxime test; hydrogenation catalyst
29|Cu|Copper|63.546|transition-metal|[Ar] 3d10 4s1|11|4|solid|1084.62|2562|8.96|1.90|+1,+2|CuSO4,CuO,CuCO3|Electrochemical cells; ammine complexes
30|Zn|Zinc|65.38|transition-metal|[Ar] 3d10 4s2|12|4|solid|419.53|907|7.14|1.65|+2|ZnSO4,ZnO,ZnCl2|Daniell cell anode; galvanising
31|Ga|Gallium|69.723|post-transition|[Ar] 3d10 4s2 4p1|13|4|solid|29.76|2400|5.91|1.81|+3|GaAs,Ga2O3|Semiconductors; low-melting metal
32|Ge|Germanium|72.630|metalloid|[Ar] 3d10 4s2 4p2|14|4|solid|938.25|2833|5.323|2.01|+2,+4|GeO2|Infrared optics
33|As|Arsenic|74.922|metalloid|[Ar] 3d10 4s2 4p3|15|4|solid|||5.727|2.18|-3,+3,+5|As2O3,GaAs|Semiconductor doping
34|Se|Selenium|78.971|nonmetal|[Ar] 3d10 4s2 4p4|16|4|solid|221|685|4.81|2.55|-2,+4,+6|SeO2,H2Se|Glass decolouring; photocells
35|Br|Bromine|79.904|halogen|[Ar] 3d10 4s2 4p5|17|4|liquid|-7.2|58.8|3.1028|2.96|-1,+1,+5|KBr,HBr,AgBr|Unsaturation test with bromine water
36|Kr|Krypton|83.798|noble-gas|[Ar] 3d10 4s2 4p6|18|4|gas|-157.37|-153.42|0.003749|3.00|0,+2|KrF2|Lamps; former length standard
37|Rb|Rubidium|85.468|alkali-metal|[Kr] 5s1|1|5|solid|39.30|688|1.532|0.82|+1|RbCl,RbOH|Atomic clocks
38|Sr|Strontium|87.62|alkaline-earth|[Kr] 5s2|2|5|solid|777|1377|2.64|0.95|+2|SrCO3,SrCl2|Crimson flame test; pyrotechnics
39|Y|Yttrium|88.906|transition-metal|[Kr] 4d1 5s2|3|5|solid|1526|2930|4.472|1.22|+3|Y2O3|Phosphors; superconductors
40|Zr|Zirconium|91.224|transition-metal|[Kr] 4d2 5s2|4|5|solid|1855|4377|6.52|1.33|+4|ZrO2|Crucibles; nuclear cladding
41|Nb|Niobium|92.906|transition-metal|[Kr] 4d4 5s1|5|5|solid|2477|4744|8.57|1.6|+3,+5|Nb2O5|Superconducting magnets
42|Mo|Molybdenum|95.95|transition-metal|[Kr] 4d5 5s1|6|5|solid|2623|4639|10.28|2.16|+4,+6|MoO3,MoS2|Phosphate test (molybdate); alloys
43|Tc|Technetium|97*|transition-metal|[Kr] 4d5 5s2|7|5|solid|2157|4265|11|1.9|+4,+7|Tc2O7|Medical imaging (Tc-99m)
44|Ru|Ruthenium|101.07|transition-metal|[Kr] 4d7 5s1|8|5|solid|2334|4150|12.45|2.2|+3,+4,+8|RuO4,RuCl3|Metathesis catalysts
45|Rh|Rhodium|102.91|transition-metal|[Kr] 4d8 5s1|9|5|solid|1964|3695|12.41|2.28|+3|RhCl3|Catalytic converters
46|Pd|Palladium|106.42|transition-metal|[Kr] 4d10|10|5|solid|1554.9|2963|12.023|2.20|+2,+4|PdCl2|Coupling catalysts; hydrogenation
47|Ag|Silver|107.87|transition-metal|[Kr] 4d10 5s1|11|5|solid|961.78|2162|10.49|1.93|+1|AgNO3,AgCl,Ag2O|Halide tests; Tollens test
48|Cd|Cadmium|112.41|transition-metal|[Kr] 4d10 5s2|12|5|solid|321.07|767|8.65|1.69|+2|CdS,CdSO4|Weston standard cell; batteries
49|In|Indium|114.82|post-transition|[Kr] 4d10 5s2 5p1|13|5|solid|156.60|2072|7.31|1.78|+1,+3|In2O3|DSC calibration standard; ITO films
50|Sn|Tin|118.71|post-transition|[Kr] 4d10 5s2 5p2|14|5|solid|231.93|2602|7.265|1.96|+2,+4|SnCl2,SnO2|Reducing agent (SnCl2); solder
51|Sb|Antimony|121.76|metalloid|[Kr] 4d10 5s2 5p3|15|5|solid|630.63|1635|6.697|2.05|-3,+3,+5|Sb2O3|Flame retardants
52|Te|Tellurium|127.60|metalloid|[Kr] 4d10 5s2 5p4|16|5|solid|449.51|988|6.24|2.1|-2,+4,+6|TeO2|Thermoelectrics
53|I|Iodine|126.90|halogen|[Kr] 4d10 5s2 5p5|17|5|solid|113.7|184.3|4.933|2.66|-1,+1,+5,+7|KI,I2,AgI|Iodometric titration; starch test
54|Xe|Xenon|131.29|noble-gas|[Kr] 4d10 5s2 5p6|18|5|gas|-111.75|-108.10|0.005894|2.6|0,+2,+4,+6|XeF2,XeF4|Arc lamps; VSEPR examples
55|Cs|Caesium|132.91|alkali-metal|[Xe] 6s1|1|6|solid|28.5|671|1.93|0.79|+1|CsCl,CsOH|Definition of the second; CsCl structure
56|Ba|Barium|137.33|alkaline-earth|[Xe] 6s2|2|6|solid|727|1845|3.51|0.89|+2|BaCl2,BaSO4|Sulfate test; apple-green flame
57|La|Lanthanum|138.91|lanthanide|[Xe] 5d1 6s2||6|solid|920|3464|6.162|1.10|+3|La2O3|Optical glass
58|Ce|Cerium|140.12|lanthanide|[Xe] 4f1 5d1 6s2||6|solid|795|3443|6.770|1.12|+3,+4|CeO2,Ce(SO4)2|Cerimetric titration
59|Pr|Praseodymium|140.91|lanthanide|[Xe] 4f3 6s2||6|solid|935|3520|6.77|1.13|+3|Pr2O3|Didymium glass
60|Nd|Neodymium|144.24|lanthanide|[Xe] 4f4 6s2||6|solid|1024|3074|7.01|1.14|+3|Nd2O3|Permanent magnets; lasers
61|Pm|Promethium|145*|lanthanide|[Xe] 4f5 6s2||6|solid|1042|3000|7.26||+3|Pm2O3|Beta source
62|Sm|Samarium|150.36|lanthanide|[Xe] 4f6 6s2||6|solid|1072|1794|7.52|1.17|+2,+3|SmI2|Reducing agent (SmI2); magnets
63|Eu|Europium|151.96|lanthanide|[Xe] 4f7 6s2||6|solid|822|1529|5.264||+2,+3|Eu2O3|Red phosphors
64|Gd|Gadolinium|157.25|lanthanide|[Xe] 4f7 5d1 6s2||6|solid|1313|3273|7.90|1.20|+3|Gd2O3|MRI contrast agents
65|Tb|Terbium|158.93|lanthanide|[Xe] 4f9 6s2||6|solid|1356|3230|8.23||+3,+4|Tb4O7|Green phosphors
66|Dy|Dysprosium|162.50|lanthanide|[Xe] 4f10 6s2||6|solid|1412|2567|8.540|1.22|+3|Dy2O3|High-temperature magnets
67|Ho|Holmium|164.93|lanthanide|[Xe] 4f11 6s2||6|solid|1474|2700|8.79|1.23|+3|Ho2O3|Wavelength calibration of spectrophotometers
68|Er|Erbium|167.26|lanthanide|[Xe] 4f12 6s2||6|solid|1529|2868|9.066|1.24|+3|Er2O3|Fibre amplifiers
69|Tm|Thulium|168.93|lanthanide|[Xe] 4f13 6s2||6|solid|1545|1950|9.32|1.25|+3|Tm2O3|Portable X-ray sources
70|Yb|Ytterbium|173.05|lanthanide|[Xe] 4f14 6s2||6|solid|824|1196|6.90||+2,+3|Yb2O3|Laser host dopant
71|Lu|Lutetium|174.97|lanthanide|[Xe] 4f14 5d1 6s2|3|6|solid|1663|3402|9.841|1.27|+3|Lu2O3|PET detectors
72|Hf|Hafnium|178.49|transition-metal|[Xe] 4f14 5d2 6s2|4|6|solid|2233|4603|13.31|1.3|+4|HfO2|Control rods; gate dielectrics
73|Ta|Tantalum|180.95|transition-metal|[Xe] 4f14 5d3 6s2|5|6|solid|3017|5458|16.69|1.5|+5|Ta2O5|Capacitors; corrosion-resistant ware
74|W|Tungsten|183.84|transition-metal|[Xe] 4f14 5d4 6s2|6|6|solid|3422|5930|19.25|2.36|+4,+6|WO3,WC|Filaments; cutting tools
75|Re|Rhenium|186.21|transition-metal|[Xe] 4f14 5d5 6s2|7|6|solid|3186|5630|21.02|1.9|+4,+7|Re2O7|Reforming catalysts
76|Os|Osmium|190.23|transition-metal|[Xe] 4f14 5d6 6s2|8|6|solid|3033|5012|22.59|2.2|+4,+8|OsO4|Dihydroxylation reagent (toxic)
77|Ir|Iridium|192.22|transition-metal|[Xe] 4f14 5d7 6s2|9|6|solid|2446|4130|22.56|2.20|+3,+4|IrCl3|Crucibles; mass-standard alloy
78|Pt|Platinum|195.08|transition-metal|[Xe] 4f14 5d9 6s1|10|6|solid|1768.3|3825|21.45|2.28|+2,+4|K2PtCl4,PtO2|Inert electrodes; flame-test wire
79|Au|Gold|196.97|transition-metal|[Xe] 4f14 5d10 6s1|11|6|solid|1064.18|2970|19.30|2.54|+1,+3|HAuCl4,AuCl3|Nanoparticles; contacts
80|Hg|Mercury|200.59|transition-metal|[Xe] 4f14 5d10 6s2|12|6|liquid|-38.83|356.73|13.534|2.00|+1,+2|HgCl2,HgO|Barometers; calomel electrode (toxic)
81|Tl|Thallium|204.38|post-transition|[Xe] 4f14 5d10 6s2 6p1|13|6|solid|304|1473|11.85|1.62|+1,+3|Tl2SO4|Infrared optics (toxic)
82|Pb|Lead|207.2|post-transition|[Xe] 4f14 5d10 6s2 6p2|14|6|solid|327.46|1749|11.34|1.87|+2,+4|Pb(NO3)2,PbI2,PbO2|Golden-rain precipitation; accumulators
83|Bi|Bismuth|208.98|post-transition|[Xe] 4f14 5d10 6s2 6p3|15|6|solid|271.5|1564|9.78|2.02|+3,+5|Bi2O3|Low-toxicity alloys
84|Po|Polonium|209*|post-transition|[Xe] 4f14 5d10 6s2 6p4|16|6|solid|254|962|9.196|2.0|-2,+2,+4|PoO2|Alpha source
85|At|Astatine|210*|halogen|[Xe] 4f14 5d10 6s2 6p5|17|6|solid||||2.2|-1,+1|No bulk compounds|Radiotherapy research
86|Rn|Radon|222*|noble-gas|[Xe] 4f14 5d10 6s2 6p6|18|6|gas|-71|-61.7|0.00973|2.2|0,+2|RnF2|Radiation monitoring
87|Fr|Francium|223*|alkali-metal|[Rn] 7s1|1|7|solid||||0.79|+1|No bulk compounds|Atomic physics research
88|Ra|Radium|226*|alkaline-earth|[Rn] 7s2|2|7|solid|700|1737|5.5|0.9|+2|RaCl2|Historical radiotherapy
89|Ac|Actinium|227*|actinide|[Rn] 6d1 7s2||7|solid|1050|3200|10|1.1|+3|Ac2O3|Neutron source
90|Th|Thorium|232.04|actinide|[Rn] 6d2 7s2||7|solid|1750|4788|11.7|1.3|+4|ThO2|High-temperature ceramics
91|Pa|Protactinium|231.04|actinide|[Rn] 5f2 6d1 7s2||7|solid|1568|4027|15.37|1.5|+4,+5|Pa2O5|Sediment dating
92|U|Uranium|238.03|actinide|[Rn] 5f3 6d1 7s2||7|solid|1132.2|4131|19.1|1.38|+4,+6|UO2,UF6|Nuclear fuel
93|Np|Neptunium|237*|actinide|[Rn] 5f4 6d1 7s2||7|solid|639|4174|20.45|1.36|+5|NpO2|Neutron detection
94|Pu|Plutonium|244*|actinide|[Rn] 5f6 7s2||7|solid|639.4|3228|19.85|1.28|+4|PuO2|Radioisotope generators
95|Am|Americium|243*|actinide|[Rn] 5f7 7s2||7|solid|1176|2607|12|1.13|+3|AmO2|Smoke detectors
96|Cm|Curium|247*|actinide|[Rn] 5f7 6d1 7s2||7|solid|1340|3110|13.51|1.28|+3|Cm2O3|Alpha source for spectrometers
97|Bk|Berkelium|247*|actinide|[Rn] 5f9 7s2||7|solid|986||14.78|1.3|+3,+4|BkO2|Heavy-element synthesis
98|Cf|Californium|251*|actinide|[Rn] 5f10 7s2||7|solid|900||15.1|1.3|+3|Cf2O3|Neutron source
99|Es|Einsteinium|252*|actinide|[Rn] 5f11 7s2||7|solid|860|||1.3|+3|Es2O3|Research only
100|Fm|Fermium|257*|actinide|[Rn] 5f12 7s2||7|solid||||1.3|+3|None isolated in bulk|Research only
101|Md|Mendelevium|258*|actinide|[Rn] 5f13 7s2||7|solid||||1.3|+3|None isolated in bulk|Research only
102|No|Nobelium|259*|actinide|[Rn] 5f14 7s2||7|solid||||1.3|+2,+3|None isolated in bulk|Research only
103|Lr|Lawrencium|262*|actinide|[Rn] 5f14 7s2 7p1|3|7|solid||||1.3|+3|None isolated in bulk|Research only
104|Rf|Rutherfordium|267*|transition-metal|[Rn] 5f14 6d2 7s2|4|7|solid|||||+4|None isolated in bulk|Research only
105|Db|Dubnium|268*|transition-metal|[Rn] 5f14 6d3 7s2|5|7|solid|||||+5|None isolated in bulk|Research only
106|Sg|Seaborgium|269*|transition-metal|[Rn] 5f14 6d4 7s2|6|7|solid|||||+6|None isolated in bulk|Research only
107|Bh|Bohrium|270*|transition-metal|[Rn] 5f14 6d5 7s2|7|7|solid|||||+7|None isolated in bulk|Research only
108|Hs|Hassium|269*|transition-metal|[Rn] 5f14 6d6 7s2|8|7|solid|||||+8|HsO4 (gas-phase studies)|Research only
109|Mt|Meitnerium|278*|transition-metal|[Rn] 5f14 6d7 7s2|9|7|unknown||||||None known|Research only
110|Ds|Darmstadtium|281*|transition-metal|[Rn] 5f14 6d8 7s2|10|7|unknown||||||None known|Research only
111|Rg|Roentgenium|282*|transition-metal|[Rn] 5f14 6d9 7s2|11|7|unknown||||||None known|Research only
112|Cn|Copernicium|285*|transition-metal|[Rn] 5f14 6d10 7s2|12|7|unknown|||||0|None known|Research only
113|Nh|Nihonium|286*|post-transition|[Rn] 5f14 6d10 7s2 7p1|13|7|unknown||||||None known|Research only
114|Fl|Flerovium|289*|post-transition|[Rn] 5f14 6d10 7s2 7p2|14|7|unknown||||||None known|Research only
115|Mc|Moscovium|290*|post-transition|[Rn] 5f14 6d10 7s2 7p3|15|7|unknown||||||None known|Research only
116|Lv|Livermorium|293*|post-transition|[Rn] 5f14 6d10 7s2 7p4|16|7|unknown||||||None known|Research only
117|Ts|Tennessine|294*|halogen|[Rn] 5f14 6d10 7s2 7p5|17|7|unknown||||||None known|Research only
118|Og|Oganesson|294*|noble-gas|[Rn] 5f14 6d10 7s2 7p6|18|7|unknown||||||None known|Research only`;

export const ELEMENT_CATEGORIES = {
  "alkali-metal": { label: "Alkali metals", color: "#f28b82" },
  "alkaline-earth": { label: "Alkaline earth metals", color: "#fbc78d" },
  "transition-metal": { label: "Transition metals", color: "#f7dc8b" },
  "post-transition": { label: "Post-transition metals", color: "#b9d3c2" },
  metalloid: { label: "Metalloids", color: "#a5d6a7" },
  nonmetal: { label: "Nonmetals", color: "#a7d3f5" },
  halogen: { label: "Halogens", color: "#8fdde0" },
  "noble-gas": { label: "Noble gases", color: "#cdb8ee" },
  lanthanide: { label: "Lanthanides", color: "#f5b5d2" },
  actinide: { label: "Actinides", color: "#dba9cf" },
};

/** Typical reactions by element (or category), written as balanced equations. */
const CATEGORY_REACTIONS = {
  "alkali-metal": (s) => [`2${s} + 2H2O -> 2${s}OH + H2`, `2${s} + Cl2 -> 2${s}Cl`],
  "alkaline-earth": (s) => [`2${s} + O2 -> 2${s}O`, `${s} + Cl2 -> ${s}Cl2`],
  halogen: (s) => [`H2 + ${s}2 -> 2H${s}`, `2Na + ${s}2 -> 2Na${s}`],
};
const ELEMENT_REACTIONS = {
  H: ["2H2 + O2 -> 2H2O", "N2 + 3H2 <=> 2NH3"], C: ["C + O2 -> CO2", "C + H2O -> CO + H2 (high temperature)"],
  N: ["N2 + 3H2 <=> 2NH3", "N2 + O2 -> 2NO (high temperature)"], O: ["2Mg + O2 -> 2MgO", "2H2 + O2 -> 2H2O"],
  Mg: ["Mg + 2HCl -> MgCl2 + H2", "2Mg + O2 -> 2MgO"], Al: ["2Al + 6HCl -> 2AlCl3 + 3H2", "4Al + 3O2 -> 2Al2O3"],
  Si: ["Si + O2 -> SiO2"], P: ["P4 + 5O2 -> P4O10"], S: ["S + O2 -> SO2", "Fe + S -> FeS (heat)"], Fe: ["Fe + 2HCl -> FeCl2 + H2", "Fe + CuSO4 -> FeSO4 + Cu"],
  Cu: ["Cu + 2AgNO3 -> Cu(NO3)2 + 2Ag", "2Cu + O2 -> 2CuO (heat)"], Zn: ["Zn + 2HCl -> ZnCl2 + H2", "Zn + CuSO4 -> ZnSO4 + Cu"],
  Ag: ["Ag+ + Cl- -> AgCl", "AgCl + 2NH3 -> [Ag(NH3)2]+ + Cl-"], Pb: ["Pb2+ + 2I- -> PbI2", "Pb2+ + SO4^2- -> PbSO4"], I: ["I2 + 2S2O3^2- -> 2I- + S4O6^2-", "I2 + I- <=> I3-"],
  Mn: ["MnO4- + 5Fe2+ + 8H+ -> Mn2+ + 5Fe3+ + 4H2O"], Cr: ["2CrO4^2- + 2H+ <=> Cr2O7^2- + H2O"], Ni: ["Ni2+ + 6NH3 <=> [Ni(NH3)6]2+"], Co: ["[Co(H2O)6]2+ + 4Cl- <=> [CoCl4]2- + 6H2O"], Sn: ["Sn + 2HCl -> SnCl2 + H2"],
};

const num = (v) => (v === "" || v == null ? null : Number(v));

export const ELEMENTS = RAW.trim().split("\n").map((line) => {
  const [z, symbol, name, mass, category, config, group, period, state, mp, bp, density, en, ox, compounds, uses] = line.split("|");
  const make = CATEGORY_REACTIONS[category];
  return {
    atomicNumber: Number(z), symbol, name,
    atomicMass: Number(mass.replace("*", "")), massIsMostStable: mass.endsWith("*"),
    category, categoryLabel: ELEMENT_CATEGORIES[category].label,
    electronConfiguration: config, group: num(group), period: Number(period), state,
    meltingPointC: num(mp), boilingPointC: num(bp), densityGcm3: num(density), electronegativity: num(en),
    oxidationStates: ox ? ox.split(",") : [],
    compounds: compounds ? compounds.split(",") : [],
    reactions: ELEMENT_REACTIONS[symbol] || (make && Number(z) <= 56 ? make(symbol) : []),
    applications: uses ? uses.split("; ") : [],
  };
});

export const ELEMENT_BY_SYMBOL = Object.fromEntries(ELEMENTS.map((e) => [e.symbol, e]));
