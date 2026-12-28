# IMM-26 Light Engineering Plant — Utility Concept Design Demo

**All 26 injection moulding machines, sized from the machine up — not from a rule of thumb.**

An editable, zero-dependency concept-design demo for a light-engineering injection moulding plant. Every one of the **26 IMMs** is included individually with its own clamp size, machine type, motor, shot weight, cycle time, utilisation, cooling load and air demand. The central utilities are calculated from the sum of all 26 machines:

- **Chilled-water plant** — water-cooled screw chillers, pumps, buffer tank and cooling tower
- **Compressed-air plant** — compressors, dryers, filters, receivers, ring main and room ventilation
- **Electrical system** — connected load, diversified demand, transformer, power-factor correction and standby generator
- **Energy, water & operating cost** — annual electricity, make-up water, cost and CO₂ indicator
- **Equipment schedule & budget** — vendor-enquiry equipment list and ±30% concept budget in USD and BDT

![IMM-26 dashboard](docs/dashboard.png)

## Baseline result (26 IMMs)

| Item | Baseline result |
| --- | --- |
| Machines in scope | **26 IMMs** · 80–550 T · 5,320 T total clamp · 205 T average |
| Machine mix | 6 all-electric · 12 servo-hydraulic · 8 hydraulic |
| Connected cooling load | 553.9 kW / **157.5 TR** (393.3 kW process + 160.6 kW hydraulic) |
| Design cooling load | 637.0 kW / **181.1 TR** incl. 15% margin |
| Chillers | **3 × 100 TR** water-cooled screw chillers (2 duty + 1 standby) · COP 5.0 · 70.3 kW input each |
| Cooling tower | **3 × 150 TR** induced-draft FRP cells (2 duty + 1 standby) · 90.7 m³/h rated each · 7.5 kW fan each |
| Chilled-water pumps | **3 × 65 m³/h @ 28 m** (2 duty + 1 standby) · 7.5 kW each · DN150 header |
| Condenser-water pumps | **3 × 95 m³/h @ 28 m** (2 duty + 1 standby) · 11 kW each · DN150 header |
| Buffer tank | **5,000 L** insulated · expansion vessel ~400 L |
| Cooling-tower make-up | **1.76 m³/h** · 28.2 m³/day · 5,068 m³/yr at 60% load factor · COC 4 |
| Compressed-air demand | **7.97 Nm³/min / 281 CFM** (6.30 running + 0.94 leakage + 0.72 future) |
| Compressors | **3 × 30 kW** oil-flooded rotary screw (2 duty + 1 standby) · 5.0 m³/min FAD each @ 7.5 bar |
| Air treatment | **3 × 6.5 m³/min** refrigerated dryers (2 duty + 1 standby) · 3°C PDP · ISO 8573-1:2010 Class 2.4.1 |
| Storage & piping | **2 × 3 m³** receivers · DN50 header → DN65 ring main · 16,119 m³/h room ventilation |
| Electrical | 1,889 kW connected · **1,133 kW maximum demand** · PF 0.88 → 0.97 · **350 kvar** APFC |
| Transformer | **1,600 kVA**, 11/0.415 kV · 73.0% loaded · 2,500 A incomer |
| Standby generator | **320 kVA / 256 kW** essential loads only (~73% loaded) |
| Annual utility energy & OPEX | 518 MWh/yr · **$54,845/yr** energy + water (≈ ৳65.8 lakh at ৳120/USD) |
| Utility budget | **$500,000 – $810,000** · midpoint **$655,000** (≈ ৳7.86 crore) · ±30% |

> All values are editable. The table above is the baseline; change any input or machine row in the dashboard and every result, table, cost and download updates.

## Quick start

Requirements: **Node.js 18+**. There are **no external package dependencies** and no `npm install` step is needed.

```powershell
cd light-engineering-demo
node scripts/build-report.mjs   # regenerate report + baseline CSV/JSON downloads
node --test test/model.test.mjs # or: npm test
node scripts/smoke.mjs          # or: npm run smoke
node src/server.mjs             # or: npm start
```

Open <http://127.0.0.1:4173>.

**Windows one-click option:** double-click [`start-demo.cmd`](start-demo.cmd). It rebuilds the report, starts the server in a minimised window and opens the dashboard in your default browser.

On Windows PowerShell, if `npm` is blocked by the execution policy (`npm.ps1 cannot be loaded`), use `npm.cmd run build` / `npm.cmd test` or call `node` directly as shown above.

| URL | Description |
| --- | --- |
| `/` | Interactive dashboard: sizing, editable 26-IMM schedule, equipment and budget |
| `/report.html` | Printable engineering report (use **Print / Save as PDF**) |
| `/api/health` | Health check JSON |
| `/api/model` | Baseline inputs, 26 machines and complete calculated result |
| `POST /api/calculate` | Recalculate with `{ "machines": [...], "inputs": {...} }` |
| `/downloads/IMM-26_machine_schedule.csv` | Baseline 26-row machine schedule |
| `/downloads/IMM-26_equipment_schedule.csv` | Baseline equipment schedule |
| `/downloads/IMM-26_budget_bom.csv` | Baseline budget BOM |
| `/downloads/IMM-26_electrical_load_schedule.csv` | Baseline electrical load schedule |
| `/downloads/IMM-26_design_scenario.json` | Baseline inputs + result as JSON |

The server binds to `127.0.0.1:4173` by default. Override with environment variables, e.g. `PORT=4180 HOST=0.0.0.0 node src/server.mjs`.

## What is in the dashboard

![Report preview](docs/report-top.png)

1. **Overview & utility flow** — four headline KPI cards, design-basis card, design checks and a four-row flow board (chilled water, heat rejection, compressed air, power distribution including essential-load DG).
2. **Chiller plant sizing** — live inputs for CHW temperatures, process energy, design margin, chiller COP, tower cycles and condenser temperatures; a 12-step calculation trail; selected chiller/pump/tower/buffer equipment cards; and a cooling-tower water balance.
3. **Compressor & air-treatment sizing** — live inputs for leakage, future expansion and pressure; demand-vs-capacity waterfall; 7-step calculation trail; compressor/dryer/receiver/ventilation cards.
4. **Electrical demand & transformer sizing** — live inputs for building load, PF before/after, transformer spare allowance; load schedule table; transformer, APFC and standby-DG single-line summary.
5. **Energy, water & annual OPEX** — operating hours, days/year, average load factor and tariff inputs; annual electricity, cost and water estimate; breakdown bars.
6. **The 26 IMMs** — every machine is listed individually. Edit clamp size, type, utilisation, motor kW, shot weight, cycle time and air demand per machine. Changing clamp size auto-fills typical motor/shot/cycle/air/heater/MTC/dryer/robot values for that size; every other section recalculates immediately.
7. **Equipment & budget** — tabbed major-equipment schedule and budget BOM, with low/mid/high summary in USD and BDT.

### Editing and saving

- **Dashboard edits** (inputs and machine rows) are saved in your browser's `localStorage`, so a reload keeps your scenario. **Reset basis** restores the default 26-IMM baseline.
- **Source edits** live in `src/model.mjs` (see below). Edit, then run `node scripts/build-report.mjs` to regenerate `public/report.html` and the baseline downloads.
- **Downloads** from the dashboard always reflect your current edited scenario:
  - machine schedule CSV
  - equipment schedule CSV
  - budget BOM CSV
  - electrical load schedule CSV
  - scenario JSON (inputs + machine rows + full result)
  - `Download CSV pack` — a `.zip` containing all four CSVs plus the scenario JSON

## How the model works

```text
light-engineering-demo/
├─ src/
│  ├─ model.mjs              Single source of truth: machine catalogue, 26-machine mix, assumptions, calculations, equipment schedule, budget, CSV writers
│  └─ server.mjs             Zero-dependency Node HTTP server + JSON API + security headers
├─ public/
│  ├─ index.html             Dashboard structure
│  ├─ styles.css             Dark industrial dashboard theme, responsive/print CSS
│  ├─ app.js                 Live rendering, editing, localStorage, tabs, CSV/JSON/ZIP downloads
│  ├─ report.html            Generated printable engineering report
│  ├─ report.js              Print button handler for the report
│  └─ downloads/             Generated baseline CSV/JSON files
├─ scripts/
│  ├─ build-report.mjs       Generates report.html + baseline downloads from src/model.mjs
│  └─ smoke.mjs              End-to-end server/API/page/download checks
├─ test/model.test.mjs       15 automated model tests
├─ docs/                     Dashboard & report screenshots
├─ package.json
└─ README.md
```

### Calculation chain

For each of the 26 machines:

```text
rated throughput   = shot (g) / 1000 × 3600 / cycle (s)                  [kg/h]
operating throughput = rated throughput × utilisation
process cooling    = operating throughput × 0.38 kWh/kg                  [kW]
hydraulic cooling  = motor kW × type factor × utilisation               [kW]
  type factors: hydraulic 0.38 · servo-hydraulic 0.22 · all-electric 0.08
connected cooling  = Σ process + Σ hydraulic                             [kW]
design cooling     = connected cooling × (1 + 15% margin)                [kW → TR at 3.51685 kW/TR]
```

Chilled-water plant:

- N+1 chiller selection from standard sizes, minimising installed capacity and preferring fewer units on ties; at the baseline this selects **3 × 100 TR (2 duty + 1 standby)**.
- Chilled-water flow from `Q × 3600 / (4.186 × ΔT × 1000)`; pump shaft power from `9.81 × Q × H / (3600 × η)`; motor chosen from standard kW sizes.
- Buffer tank from `7 L/kW` design cooling, rounded up to a standard tank.
- Condenser heat rejection `Q_cond = Q_evap × (1 + 1/COP)`; condenser-water flow at 37/32°C; cooling-tower cells selected from `Q_cond,full × 1.10` with N+1 cells; fans and condenser pumps matched to tower cells.
- Tower make-up water from evaporation, drift and blowdown at the chosen cycles of concentration (default COC 4).
- Pipe sizes chosen from flow and velocity targets (water ≤ 2.4 m/s; air target 10 m/s).

Compressed air:

- `Q_design = Σ(machine air × utilisation) × (1 + leakage) × (1 + future)`
- Duty compressors `= ceil(Q_design / FAD per compressor)`, plus one standby; dryers sized on full-duty compressor FAD, plus one standby.
- Receivers, pipe ID from actual flow at working pressure, and compressor-room ventilation from heat rejection with N+1 fans.

Electrical:

- Load schedule with demand factors for IMM motors, barrel heaters, MTC heaters, machine auxiliaries and provisional building services; chiller plant at full-duty rated input; air plant at design operating power.
- APFC from `P × (tan φ₁ − tan φ₂)`; transformer from corrected kVA plus spare allowance; main incomer from transformer full-load current; standby DG from essential building load + one chiller train + one compressor/dryer with a 1.25 sizing margin.

Energy:

- Annual kWh = design plant kW × annual hours × average load factor × part-load factor (0.88 cooling, 0.90 air); water from make-up flow × annual hours × average load factor.

### Where to modify

| What you want to change | Where |
| --- | --- |
| Tonnage list, motor/shot/cycle/air/heater/MTC/dryer/robot defaults per clamp size | `SIZE_CATALOG` in `src/model.mjs` |
| Default 26-machine tonnage and drive-type mix | `DEFAULT_MIX` in `src/model.mjs` |
| Climate, CHW/condenser temperatures, design margin, COPs, tower COC, pump head/efficiency, air leakage/future, compressor/dryer sizes, building load, power factors, transformer spare, DG margin, tariffs, FX, contingency | `DEFAULT_INPUTS` in `src/model.mjs` |
| Standard size tables (chillers, tower cells, pumps, motors, tanks, transformer, DG, APFC, pipes) | `STANDARD_*` and `TOWER_FAN_KW_BY_TR` in `src/model.mjs` |
| Equipment selection rules | `selectNPlusOne`, chiller/air/electrical sections in `calculate()` |
| Equipment schedule tags/specifications | `coolingEquipment`, `airEquipment`, `electricalEquipment` in `calculate()` |
| Budget line items and unit ranges | `budgetBom` in `calculate()` |
| Dashboard layout and text | `public/index.html`, `public/app.js`, `public/styles.css` |
| Report wording and layout | `scripts/build-report.mjs` |

The default 26-machine schedule is a **demo mix** of typical catalogue values. To use real data, either edit machine rows in the dashboard (for quick scenario work) or replace `SIZE_CATALOG` / `DEFAULT_MIX` with your actual machine list and run `node scripts/build-report.mjs`.

## Testing

```powershell
node --test test/model.test.mjs   # 15 model tests
node scripts/smoke.mjs            # 28 end-to-end checks
```

- **Model tests (15):** 26-machine count and mix; per-machine cooling/air formulas; connected and design cooling; chiller N+1 selection; CHW flow/pump/buffer energy balance; condenser/tower/pump/make-up water balance; compressed-air demand/selection/dryers/receiver/piping/ventilation; electrical load schedule/transformer/PF/DG; energy/water/OPEX; equipment and budget totals; CSV row counts; schedule and input editing; invalid-input clamping; input merge immutability.
- **Smoke checks (28):** API health/model/calculate; error handling (400/404/405); dashboard, CSS, JS, engine, report pages; baseline downloads and row counts; security headers; path-traversal protection; report download links.

The model was also checked in-browser at 1440 px desktop and 390 px mobile widths:

- no console errors, no horizontal page overflow at 390 px / 768 px / 1440 px;
- live input edits recalculate the KPIs and tables (e.g. CHW supply 12 → 10°C changes flow from 109.6 to 78.3 m³/h);
- editing IMM-01 from 80 T to 550 T auto-fills its typical data and raises the design cooling load to 193.5 TR while keeping 3 × 100 TR chiller duty valid;
- scenario persistence across reload and **Reset basis** verified;
- all five CSV/JSON downloads and the ZIP pack verified (ZIP extracted and contents checked).

## Assumptions & limitations

- **Concept / demo only — not for construction.** Every calculation is a transparent estimate based on typical catalogue values and engineering rules of thumb. It is not a substitute for machine nameplate data, OEM heat-rejection curves, vendor performance selections, site climate data, hydraulic calculations, electrical fault/coordination studies or a licensed engineer's stamped design.
- **Machine cooling model:** process heat uses 0.38 kWh/kg of polymer throughput; hydraulic/drive cooling uses 0.38 / 0.22 / 0.08 × motor kW for hydraulic / servo-hydraulic / all-electric machines. Replace with OEM cooling-water flow and allowable ΔT where available.
- **Default operating basis:** 16 h/day, 300 days/year, 85% machine utilisation, 60% average plant load factor for OPEX, 15% cooling design margin, 10% tower margin, 15% air leakage, 10% future air expansion, 20% transformer spare allowance.
- **Climate:** 35°C DB / 28°C WB design; condenser water 37/32°C; cooling tower 150 TR cells selected with 4 K approach at 28°C WB. Verify with site weather data and tower vendor curves.
- **Chiller selection:** 3 × 100 TR gives 200 TR duty capacity vs 181.1 TR design load (+10.4%) and +27.0% over connected load. If you expect growth beyond the 15% margin, increase the design margin or replace the chiller with the next standard size.
- **Air-cooled comparison** in the report is indicative only (COP 3.0 at 35°C ambient, same CHW pumps and load/part-load factors) to explain the water-cooled choice; obtain vendor quotes for both options before deciding.
- **Budget:** ±30% concept estimate in 2026 USD for a South-Asian light-engineering project, excluding VAT/customs/taxes, land, main factory building, the 26 IMMs, MTCs, hopper dryers/loaders/robots/granulators, HT connection/deposits, financing and owner's contingency. FX ৳120/USD is an editable assumption, not a live rate.
- **Scope:** central utility plant only. Building HVAC/lighting/office is a provisional 80 kW connected allowance. The standby generator backs up essential loads only (essential building + one chiller train + one compressor/dryer), not full production.
- **No authentication:** keep the local server on `127.0.0.1` or a trusted LAN; the API has no write capability and only serves the demo model/static files. The dashboard has no PLC or plant-network connection.
- **Not a safety or statutory design:** final design must follow applicable local codes (e.g. electrical, fire, pressure-equipment, refrigerant, water-treatment and environmental rules) and be reviewed by qualified engineers.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `npm.ps1 cannot be loaded` in PowerShell | Use `npm.cmd run build` / `npm.cmd start`, or run scripts with `node` directly. |
| Port 4173 already in use | `PORT=4180 node src/server.mjs` (PowerShell: `$env:PORT=4180; node src/server.mjs`). |
| Report looks like old numbers | Run `node scripts/build-report.mjs` again after editing `src/model.mjs`. |
| Dashboard still shows old edits | Click **Reset basis** or clear the site's local storage for `127.0.0.1:4173`. |
| PDF tables cut off | Use **Print / Save as PDF** in the report toolbar, A4 portrait, background graphics enabled, margins default. For very wide appendix tables use landscape or the CSV downloads. |
