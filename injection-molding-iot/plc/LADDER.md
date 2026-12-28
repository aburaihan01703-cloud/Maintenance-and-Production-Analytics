# IMM-01 … IMM-15 — Delta DVP-10SX Single-Wire Ladder Program (WPLSoft 2.53)

**01 PLC per machine · 01 wire · only input X0 · 01 pulse per completed part · same program for all 15 machines.**

- **Controller:** Delta DVP-10SX (`DVP10SX11R` relay or `DVP10SX11T` transistor), 24 VDC — one per machine
- **Physical signals used:** **X0 only** — part-complete pulse. No X1–X3, no Y0–Y1, no analog channels.
- **Software:** WPLSoft 2.53, PLC type **SX**; machine *n* station = **n** (slave address 1…15)
- **Deliverable projects (15 variants):** [`machines/IMM-01_DVP10SX.dvp` … `machines/IMM-15_DVP10SX.dvp`](machines/) — compiled WPLSoft 2.53 projects (IMM-01 is the WPLSoft-saved base, IMM-02…15 are derived copies with the same 160-word layout and only the station / Machine-ID constants changed). Original single-machine base: [`IMM-01_DVP10SX.dvp`](IMM-01_DVP10SX.dvp).
- **Instruction lists (15 variants):** [`machines/IMM-01_DVP10SX.il` … `machines/IMM-15_DVP10SX.il`](machines/) — 45 lines, pure IL each
- **Rung source / encoder:** [`build-dvp.js`](build-dvp.js) — `npm run build:plc` (single staging) / `npm run build:plc:machines` (all 15 compiled variants)
- **Machine manifest:** [`machines/manifest.json`](machines/manifest.json) — machine no, name, Machine ID, slave ID, file URLs
- **Size:** **20 rungs · 160 instruction words** per machine
- **Proof of compile:** WPLSoft 2.53 reported *Diagram is complete!* (Instruction → Ladder) and *Compiling is complete!* (Ladder → Instruction); project reopens with the ladder visible, **160 / 15,872 steps** — see [`docs/wplsoft-ladder.png`](../docs/wplsoft-ladder.png)
- **Interactive version:** served by the dashboard at `http://localhost:3000/ladder.html`

> The dashboard is **read-only**. In PLC mode it only reads `D2000–D2009` (Modbus function 03) and `X0` (function 02). It has no write path. Only this ladder program writes the PLC registers.

---

## 1. What the program does

The logic is identical for all 15 machines. For machine number **n** (1…15) only two constants change:

| Variant | COM2 slave address (`D1121`, Modbus station) | Machine ID (`D2000`) | Program files |
| --- | --- | --- | --- |
| IMM-01 | `K1` | `K1` | `machines/IMM-01_DVP10SX.dvp` · `.il` |
| IMM-02 | `K2` | `K2` | `machines/IMM-02_DVP10SX.dvp` · `.il` |
| IMM-03 | `K3` | `K3` | `machines/IMM-03_DVP10SX.dvp` · `.il` |
| IMM-04 | `K4` | `K4` | `machines/IMM-04_DVP10SX.dvp` · `.il` |
| IMM-05 | `K5` | `K5` | `machines/IMM-05_DVP10SX.dvp` · `.il` |
| IMM-06 | `K6` | `K6` | `machines/IMM-06_DVP10SX.dvp` · `.il` |
| IMM-07 | `K7` | `K7` | `machines/IMM-07_DVP10SX.dvp` · `.il` |
| IMM-08 | `K8` | `K8` | `machines/IMM-08_DVP10SX.dvp` · `.il` |
| IMM-09 | `K9` | `K9` | `machines/IMM-09_DVP10SX.dvp` · `.il` |
| IMM-10 | `K10` | `K10` | `machines/IMM-10_DVP10SX.dvp` · `.il` |
| IMM-11 | `K11` | `K11` | `machines/IMM-11_DVP10SX.dvp` · `.il` |
| IMM-12 | `K12` | `K12` | `machines/IMM-12_DVP10SX.dvp` · `.il` |
| IMM-13 | `K13` | `K13` | `machines/IMM-13_DVP10SX.dvp` · `.il` |
| IMM-14 | `K14` | `K14` | `machines/IMM-14_DVP10SX.dvp` · `.il` |
| IMM-15 | `K15` | `K15` | `machines/IMM-15_DVP10SX.dvp` · `.il` |

**Pulse input per machine (the 5 `LDP Xk` contacts):** IMM-01 → `X0`, IMM-02 → `X1`, IMM-03 → `X2`, IMM-04 → `X3`, IMM-05 → `X4`, IMM-06 → `X5`, IMM-07 → `X6`, IMM-08 → `X7`, IMM-09 → `X10`, IMM-10 → `X11`, IMM-11 → `X12`, IMM-12 → `X13`, IMM-13 → `X14`, IMM-14 → `X15`, IMM-15 → `X16`. Delta X addresses are octal (there is no X8/X9). **X0–X3 are the DVP-10SX onboard inputs**; X4 and above require input expansion modules. The dashboard polls the matching discrete input `0x0400 + (n − 1)` for machine *n*.

All 15 PLCs share the same register block `D2000–D2009`, so the dashboard tells them apart by their Modbus slave address (1…15) and verifies the returned Machine ID. The table below shows the program for IMM-01 (`K1`, input `X0`); variant *n* uses `Kn` for the two marked rungs and `LDP Xk` with its own input Xk.

With just one wire on X0, the PLC derives everything from the **timing between X0 pulses**:

1. **COM2 slave setup (first scan):** COM2 RS-485 is configured as `9600 8N1`, Modbus RTU, slave ID *n* (`D1120 = K129`, `SET M1120`, `SET M1143`, `D1121 = Kn`).
2. **01 pulse = 01 part:** every rising edge of `X0` increments the 32-bit parts counter `D2003:D2004`.
3. **Cycle timing:** 10 ms timer `T200` runs continuously and saturates at 327.67 s. Each X0 rising edge captures `T200` into `D2005` (last cycle, 0.01 s units) and resets `T200` to measure the next cycle. `D2006` publishes the live time since the last pulse.
4. **Pulse-seen memory:** `D2007` becomes 1 on the first X0 pulse. Before that, state is `Idle`.
5. **Two alarms:**
   - `D2008` = 1 when a pulse has been seen and no X0 pulse arrives for 20 s (`D2006 ≥ 2000`).
   - `D2009` = 1 when the last cycle exceeds 18.00 s (`D2005 > 1800`).
6. **State `D2002`:** `0 Idle` (no pulse yet), `2 Producing` (pulse seen and less than 20 s since last pulse), `7 Stalled` (pulse seen and ≥ 20 s without a pulse).
7. **Dashboard block:** all results are published in `D2000–D2009`; the dashboard also reads X0.

> **Not a safety function:** this program does not read E-stop, door, guard, pressure, temperature or any other machine signal. Those safety and control functions must remain in the machine's independent hardwired/PLC safety circuit.

---

## 2. Wiring and device map

### Only physical input

| Address | Symbol | Meaning (1 = ON) |
| --- | --- | --- |
| Xk (machine input) | `PART_PULSE` | Part-complete pulse — **01 pulse per completed part** (dry contact/sensor; pulse > ~30 ms). Machine n uses Xk: IMM-01→X0 … IMM-08→X7, IMM-09→X10 … IMM-15→X16; diagram shows IMM-01 = X0. X0–X3 onboard, X4+ via expansion inputs. |

Wiring: +24 V → machine cycle-complete dry contact → **X0**, with the DVP-10SX `S/S` common wired for sink or source according to your input circuit. Power the PLC with 24 VDC (20.4–28.8 VDC). For Modbus RTU, connect the RS-485 COM2 A/B terminals to the USB-RS485 adapter or serial device server.

### Not used

| Device group | Status |
| --- | --- |
| X1, X2, X3 | **Not used** — leave unconnected |
| Y0, Y1 | **Not used** — no outputs are driven |
| AI0, AI1, AO0, AO1 | **Not used** — no analog wiring or scaling |
| M relays | No M coils are used by the program (only special relays `M1000`, `M1002`, `M1120`, `M1143`) |

### Timers and communication registers

| Address | Function |
| --- | --- |
| T200 (10 ms) | Free-running cycle timer, `TMR T200 K32767`; saturates at 327.67 s; reset by each X0 pulse |
| D1120 | COM2 protocol (`K129` = `H0081` = 9600 8N1) |
| D1121 | PLC station / slave ID (latched, set to the machine number 1…15) |
| M1120 | Retain COM2 format |
| M1143 | COM2 mode: ON = Modbus RTU (OFF = ASCII) |

---

## 3. Holding-register map (read-only for the dashboard)

Modbus function 03, PDU start `0x17D0`, quantity **10** (D2000–D2009). Multi-word values are low word first.

| Register | Name | Type | Description |
| --- | --- | --- | --- |
| D2000 | `machineId` | UINT16 | Machine number 1…15 (variant n writes n) |
| D2001 | `programVersion` | UINT16 | 102 = v1.02 |
| D2002 | `machineState` | UINT16 | 0 Idle · 2 Producing · 7 Stalled |
| D2003 | `totalPartsLo` | UINT16 | X0 pulse count, low word |
| D2004 | `totalPartsHi` | UINT16 | X0 pulse count, high word (`total = Hi × 65536 + Lo`) |
| D2005 | `lastCycleCs` | UINT16 | Last cycle time, 0.01 s units (`1375` = 13.75 s) |
| D2006 | `liveCycleCs` | UINT16 | Live time since last X0 pulse, 0.01 s units, 0–32767 |
| D2007 | `pulseSeen` | UINT16 | 0 before first X0 pulse, 1 after |
| D2008 | `alarmPulseStall` | UINT16 | 1 = no X0 pulse ≥ 20 s after first pulse |
| D2009 | `alarmCycleHigh` | UINT16 | 1 = last cycle > 18.00 s |

### Modbus reads used by the dashboard

| Group | Function | PDU start | Quantity | Devices |
| --- | --- | --- | --- | --- |
| Discrete input | 02 | `0x0400` | 1 | X0 |
| Holding registers | 03 | `0x17D0` | 10 | D2000–D2009 |

No coils/relays or other inputs are read.

---

## 4. Ladder networks (20 rungs)

`[ ... ]` is an applied instruction, `( ... )` is a coil/latch/reset, `┤↑X0 ├` is a rising-edge contact (`LDP X0`).

### Network 1 — COM2 Modbus RTU slave setup (4 rungs, first scan)

```text
  M1002
──┤ M1002 ├───────────────────────────────────────────[ MOV K129 D1120 ]  9600 bps, 8 data, no parity, 1 stop
──┤ M1002 ├───────────────────────────────────────────( SET M1120 )       retain COM2 format
──┤ M1002 ├───────────────────────────────────────────( SET M1143 )       COM2 = Modbus RTU
──┤ M1002 ├───────────────────────────────────────────[ MOV Kn D1121 ]    station / slave ID = n (1…15)
```

`K129` = `H0081`: baud code 8 = 9600 bps (bits 7–4), stop bit 1 (bit 3 = 0), parity none (bits 2–1 = 00), data length 8 bits (bit 0 = 1). `M1002` is ON for one scan after RUN. The dashboard reads `9600 8N1, Modbus RTU` and polls slave IDs 1…N (N = machines on the bus, default 15). Shown with `K1` for IMM-01; variant *n* contains `MOV Kn D1121`.

### Network 2 — Identity, free-running timer and live time (4 rungs)

```text
  M1000
──┤ M1000 ├───────────────────────────────────────────[ MOV Kn D2000 ]     machine ID = n (01…15; K1 for IMM-01)
──┤ M1000 ├───────────────────────────────────────────[ MOV K102 D2001 ]   program version = v1.02
──┤ M1000 ├───────────────────────────────────────────[ TMR T200 K32767 ]  free-running 10 ms timer, 327.67 s max
──┤ M1000 ├───────────────────────────────────────────[ MOV T200 D2006 ]   live time since last pulse × 0.01 s
```

`M1000` is the normally-ON special relay. `T200` runs continuously; when it reaches K32767 its contact turns ON and the current value stays at 32767 until reset by the next X0 pulse. `D2006` therefore shows an increasing "time since last pulse" and caps at 32,767 (327.67 s).

### Network 3 — X0 pulse handling: 01 pulse = 01 part (5 rungs)

```text
  X0 ↑
──┤↑X0 ├──────────────────────────────────────────────[ MOV T200 D2005 ]     last cycle time × 0.01 s
──┤↑X0 ├──────────────────────────────────────────────[ ADD D2003 K1 D2003 ] total parts low word + 1
──┤↑X0 ├──┤= D2003 K0 ├───────────────────────────────[ ADD D2004 K1 D2004 ] carry → total parts high word
──┤↑X0 ├──────────────────────────────────────────────[ MOV K1 D2007 ]       pulse seen = 1
──┤↑X0 ├──────────────────────────────────────────────( RST T200 )           restart cycle timer for next part
```

- `LDP Xk` reacts only to the rising edge, so a held contact counts once. Each variant uses its own input Xk (diagram shows `X0` = IMM-01).
- The 32-bit total is `D2004 × 65536 + D2003`; carry happens when the low word wraps to 0.
- `D2005 = 1375` means 13.75 s. Because T200 starts at RUN, the very first interval includes the time from RUN until the first pulse (capped at 327.67 s).
- `D2007` is written as 1 on every pulse; it stays 1 until PLC memory is cleared.

### Network 4 — Alarms derived from X0 timing (4 rungs)

```text
──┤ M1000 ├──────────────────────────────────────────[ MOV K0 D2008 ]     default: stall alarm = 0
──┤= D2007 K1 ├──┤>= D2006 K2000 ├───────────────────[ MOV K1 D2008 ]     alarm 0: no X0 pulse ≥ 20 s

──┤ M1000 ├──────────────────────────────────────────[ MOV K0 D2009 ]     default: cycle-high alarm = 0
──┤> D2005 K1800 ├───────────────────────────────────[ MOV K1 D2009 ]     alarm 1: last cycle > 18.00 s
```

| Output | Alarm code | Trigger | Clears when |
| --- | --- | --- | --- |
| D2008 = 1 | `PULSE_STALL` | `D2007 = 1` and `D2006 ≥ 2000` (20 s without X0 pulse) | Next X0 pulse resets T200, so D2006 becomes < 2000 |
| D2009 = 1 | `CYCLE_TIME_HIGH` | `D2005 > 1800` (last cycle > 18.00 s) | A later cycle is ≤ 18.00 s |

The first pulse is not treated as a stall regardless of how long the PLC waited in Idle, because D2007 is 0 until then. If the very first pulse arrives later than 18.00 s after RUN, D2009 can turn on until the next normal cycle.

### Network 5 — Machine state encoder and END (3 rungs + END)

```text
──┤ M1000 ├──────────────────────────────────────────[ MOV K0 D2002 ]     state 0 = Idle (no pulse seen yet)
──┤= D2007 K1 ├──┤< D2006 K2000 ├────────────────────[ MOV K2 D2002 ]     state 2 = Producing
──┤= D2007 K1 ├──┤>= D2006 K2000 ├───────────────────[ MOV K7 D2002 ]     state 7 = Stalled
─────────────────────────────────────────────────────[ END ]
```

Rungs execute top-to-bottom; the last true MOVE wins. The always-true Idle MOVE clears stale state each scan.

---

## 5. WPLSoft 2.53 setup steps

1. **Open the project for this machine** in WPLSoft 2.53: `plc/machines/IMM-nn_DVP10SX.dvp` (machine *nn* = 01…15; IMM-01 is also the root `plc/IMM-01_DVP10SX.dvp`). Status bar: PLC type **SX**, station **nn**, **160 / 15,872 Steps**. All variants have the compiled ladder layout and device comments embedded; IMM-01 was saved by WPLSoft, IMM-02…15 are its compiled copies with `MOV Kn D1121`, `MOV Kn D2000` and the `Machine ID = nn` comment patched (equal-length, same 160 words).
2. **Source files:** `plc/machines/IMM-nn_DVP10SX.il` (pure IL), `plc/build-dvp.js` (rungs, comments and encoder), `plc/templates/DVP10SX_blank.dvp` (blank SX template saved from WPLSoft 2.53), `plc/machines/manifest.json` (machine list and file URLs).
3. **Rebuild from source (optional):**
   ```powershell
   npm run build:plc            # staging IMM-01 uncompiled .dvp + root IMM-01 .il
   npm run build:plc:machines   # all 15 compiled variants + .il + manifest in plc/machines/
   ```
   `npm run build:plc` writes `plc/build/IMM-01_DVP10SX_uncompiled.dvp` and refreshes `plc/IMM-01_DVP10SX.il` (open the staging `.dvp` in WPLSoft 2.53, run **Compiler → Instruction => Ladder**, then **Compiler → Ladder => Instruction**, then **File → Save As** over the IMM-01 deliverable after review). `npm run build:plc:machines` derives IMM-02…15 from the compiled IMM-01 project, verifies the 160-word program against the rung encoder, and writes the 15 `.dvp` + `.il` files.
4. **Wire one input per machine:** dry contact for the part-complete pulse → that machine's input **Xk** (IMM-01→X0 … IMM-08→X7, IMM-09→X10 … IMM-15→X16), plus 24 VDC power. X0–X3 are onboard on the DVP-10SX; X4 and above need expansion input modules. No outputs are used. Connect each PLC's RS-485 **COM2 A/B** to the common RS-485 bus (USB-RS485 adapter on the dashboard PC, or serial device server / Modbus TCP gateway). Observe A/B polarity and use 120 Ω termination at the bus ends.
5. **Download the matching variant** to each machine's PLC via its COM1 RS-232 programming port (DVPACAB2A30 or DVPACAB215/230 + USB-RS232 adapter): machine 01 gets `IMM-01_DVP10SX.dvp`, machine 02 gets `IMM-02_DVP10SX.dvp`, … machine 15 gets `IMM-15_DVP10SX.dvp`. Set RUN/STOP to RUN.
6. **Connect the dashboard:** `npm start` → <http://localhost:3000> → **⚙ Connection** → data source **Delta DVP-10SX PLC** → transport **Serial · Modbus RTU** → port (e.g. `COM4`), `9600`, `8`, `None`, `1`, **Machines on the bus = 15** → **Save & Apply**. The dashboard polls slave IDs 1…15 on that port; the fleet view shows **IMM-01 … IMM-15** and clicking a card opens the machine detail. For a serial device server choose **TCP · Modbus TCP gateway** (server in Modbus TCP mode).
7. **Test one pulse on each machine:** close X0 once on machine *n*. `D2003` increments by 1, `D2005` captures cycle time ×100, `D2006` resets to 0, `D2007` becomes 1, and `D2000` reads *n*. In the dashboard, IMM-*nn* Total Parts, Last/Avg Cycle, Throughput and the Signals table should update while the other machines keep their own readings.

### Communication notes

- COM2 is configured on first scan to 9600 8N1 Modbus RTU with slave address = machine number `n`. If you change `D1120`/`M1143` or `D1121` on a PLC, match the dashboard connection frame and the machine count / slave numbering.
- One machine read uses two Modbus requests (10 holding registers + 1 discrete input). On a shared 9600 bps RS-485 bus each online machine takes roughly 60–100 ms, so a full 15-machine round takes about 1–2 s; `POLL_MS` is the minimum pause between rounds. A powered-off machine adds `PLC_READ_TIMEOUT_MS` (default 500 ms) to each round and is shown as **Offline** while the rest of the fleet keeps updating.
- The dashboard never writes to the PLC: its Modbus client implements read functions 02 and 03 only.

---

## 6. Troubleshooting

| Symptom | Checks |
| --- | --- |
| `Could not open COM3` | Close WPLSoft or other tools holding the port; check the USB-RS485 COM number; install the adapter driver. |
| `PLC read timed out` / CRC error | Check RS-485 A/B polarity and termination; confirm the dashboard frame matches PLC `D1120` (9600 8N1 RTU) and that machine *n* has variant `IMM-nn_DVP10SX.dvp` (slave address `D1121 = Kn`); use 120 Ω termination on long runs. |
| One machine shows **Offline** in the fleet view | That slave did not answer (powered off, wrong `D1121` station, missing download, or A/B wiring to that PLC). Check the machine card title/error; the other machines remain online. |
| Machine *n* answers on the wrong slave ID | Variant mismatch: the PLC has another machine's program. Download `machines/IMM-nn_DVP10SX.dvp` where `nn = n` (D2000 should read n). |
| `Modbus exception 2 (Illegal data address)` | Confirm the downloaded project is the X0-only variant for that machine (e.g. `IMM-07_DVP10SX.dvp`); D2000 reads the machine number and D2001 reads 102. |
| Total Parts does not increment | X0 needs a clean rising edge > ~30 ms. Check the X0 LED, S/S sink/source wiring, and pulse duration. |
| Count is double | The machine is giving two pulses per part (bounce or two contacts). Use one clean dry contact/relay or adjust input filter `D1020/D1021`. |
| State stuck at `Idle` | No X0 pulse has been seen since PLC memory was cleared. Check wiring / contact closure. |
| State shows `Stalled` | No X0 pulse for 20 s. Alarms clear automatically on the next pulse; check the machine is actually cycling. |
| Cycle-high alarm stays on | Last cycle exceeded 18.00 s; it clears after the next cycle ≤ 18.00 s. |
| First cycle time is long | With one wire, T200 starts at RUN; the first interval includes the wait until the first pulse (max 327.67 s). |
| PLC LED ERROR blinks | Check `D1004` in WPLSoft; confirm the project was compiled for SX and downloaded completely. |

---

## 7. Hardware references

- Delta DVP-SX Instruction Sheet (`DVP10SX11R/T`): 10-point (4DI + 2DO + 2AI + 2AO), 24 VDC, built-in RS-232 (COM1) and RS-485 (COM2), Modbus ASCII/RTU, 12-bit bipolar analog.
- Delta DVP-PLC Application Manual: Programming — `D1120` COM2 protocol, `D1121` station, `M1120` retain, `M1143` RTU mode, timer numbering (T200–T239 = 10 ms), Modbus device address table.
- WPLSoft 2.53 (`C:\Program Files (x86)\Delta Industrial Automation\WPLSoft 2.53`) was used to create the SX template, compile the 20-rung project and save the final `.dvp`.
