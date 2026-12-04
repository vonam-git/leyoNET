---
titel: Running exams
kurz: Exam file and key, variants per seat, exam mode, Safe Exam Browser, web version with seat codes and automatic evaluation.
---
## Principle

An exam consists of two files: the **exam file** for the learners (task, starting network, points per part, without check blocks and solutions) and the **key** for you (all check blocks, solutions, code to end the exam). Evaluation uses the key.

## Creating an exam

- **Generator:** Tools → Create exam generates a company network with three sites, 84 points (21 per site, transit networks 9, network services 12), grade = 5 × points / 84 + 1. For the transit networks, the addresses count and whether the right routers are connected, not the port number. A separate variant per seat is possible.
- **Any task as an exam:** Tools → Save as exam, with an empty starting network, devices only, the current network or as **troubleshooting** with random faults per seat.
- **With an AI** (web version only, after signing in with the admin password): Tools → Tasks with AI creates instructions with rules, the schema of all checks and the open task as an example. You paste the AI's reply back; leyoNET checks it strictly and opens it in the task editor. Solve it once yourself, then save it as an exam. leyoNET sends nothing to an AI; do not give it personal data.
- **Fairer marking:** partial points, follow-on errors (gateway “a router in its own network”), questions directly in leyoNET, “manual” blocks.

## During the exam

Opening the exam file starts the **exam mode**: catalog, demos, task editor and opening other files are locked, a bar shows title, seat and time. It survives a reload and only ends with your code. For locked-down computers leyoNET generates a configuration for the **Safe Exam Browser**.

## In the web version

In the admin console (`/admin`) → Exams → **New exam**, either **create it here** or upload the exam file and key. «Create here» offers two templates: **troubleshooting** (a finished company network with three sites and different faults at every seat; number and kinds selectable, the goals optionally do not reveal where the fault is) and **build (M117)** (each seat its own variant). In the web version only signed-in admins create exams. Then **enter the exam time** (required), create the **exam sheets as PDF** (one sheet per seat with seat code, link and QR code, time, procedure, task and optionally a declaration of independent work with place, date and signature) and hand them out, copy the short **text for the class** and post it e.g. in Teams (with Safe Exam Browser: “Here is the SEB file …”, start only after your release, monitors allowed; no seat codes), start. The cockpit colours every seat: green connected, red not connected, blue submitted, grey not joined. The cockpit shows the exit code and the passwords of the distributed SEB file (start, admin, quit) on click under “Codes and passwords” (saved encrypted on the server when the SEB file is downloaded); the server checks it with **allowed attempts** and a **lock** (adjustable, release locked seats in the cockpit). For the **Safe Exam Browser**, admin and quit password can also be entered as a SHA-256 hash, and further SEB settings can be chosen, e.g. a «Quit Safe Exam Browser» button after submitting. Work is saved every 20 seconds. With **“Submit”** in the exam bar learners submit themselves: the seat is closed at once, the cockpit shows “submitted 10:42”, and learners get an empty canvas without a link to the submission. When time is up leyoNET submits automatically. Submitted by mistake: “Reopen” in the cockpit frees the seat with the remaining regular time, and the device reloads the work by itself. While an exam is running, the admin console shows a red bar at the top with “working · submitted · seats” and the time left. The exam cockpit shows per seat whether it is connected, allows extra time (+5′, +15′) and live “watching”. At the end leyoNET evaluates all seats, with manual correction and a report. **Back up exam** saves everything as `ExamName_Date.json`, and “Back up with results” in the evaluation includes your corrections; **Import backup** opens the file again later (a backup, also after the 60 days on the server).

### Groups, time factor and time window

An exam can be split into **groups**, e.g. three classes of 25 seats. All take the same exam; each group is collapsible in the cockpit and can be started, ended, evaluated and printed as seat cards separately. Each group has a **time factor** (e.g. ×1.5), each seat can get a factor as an accommodation; minutes (+5′, +15′) come on top. Instead of a common start, an exam can have a **time window** (e.g. one week): students join whenever they like and their time starts when they join. **Edit details** changes label, exam time and time window after creating. **View and simulate submission** opens a seat's session at any time: changes are locked, simulating works, nothing is saved. After submitting, the server accepts no more changes.

## Grading and checking

The evaluation colours every goal of every submission: **green** fully met, **yellow** partly, **red** not met, grey not assessable. **Orange** means “please check”: the automatic grading is unsure, for example because a device is called “pc-1” instead of “PC 1” (leyoNET then checks with the right name and suggests the points), a free-text answer is worded differently, the documentation writes values differently or the goal is graded by hand anyway. **Confirm**, **Accept suggestion** or your own points mark the item as checked (tick). “Next open item” walks through all orange cells; before CSV and reports leyoNET warns if any are still open.

Procedure, limits and what leyoNET can do against copying: [exams](https://github.com/vonam-git/leyoNET/blob/main/docs/pruefungen.md) (in German).
