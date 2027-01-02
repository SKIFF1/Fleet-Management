# Fleet and Logistics App

Installable PWA for registering trucks, light vehicles and trailers, logging checklist faults and notes, tracking Control Technique expiry, and sending a report (PDF, WhatsApp, email, Excel, CSV).

Static site. Deploy the repository root as-is (Cloudflare Pages or Workers static assets). Data is stored on the device; use Data, Save backup file to keep a copy.

## Day plan and Faults (phase 2)

The Plan, Faults and Papers screens use the **fleet-manager-pro** Supabase project (public schema: your `assets`, `drivers`, `faults`). `phase2_dayplan.sql` has already been applied there (additive only).

- **Plan** tab: pick a day, add assignments (vehicle, trailer, day and night driver, trip description, km), mark drivers Off/Sick/Absent/Leave. Warns about absent or double-booked drivers and unfit vehicles. **Confirm** each trip (or Confirm all). **Driver log** lists confirmed trips per day (who drove, day and night) for any date range, to Excel with shifts per driver. **Washing**: set a wash interval per vehicle; due vehicles show on the Plan screen and in the WhatsApp text (reminders are in-app, not push notifications). Share via **WhatsApp** / **Copy text**, **Print or PDF**, or **Excel**.
- **Faults** tab: daily check per vehicle (OK / F / NA), log and close faults. Major open fault = unfit; a check dated the day before or the same day = fit.
- Vehicles are your register assets; drivers come from `drivers`. Add more with "Add vehicles or drivers" on the Plan tab. Mark trucks Horse or Rigid under "Truck types".

**Open mode (no login):** the login screen is bypassed and the app uses the anon key. The OPEN ACCESS section at the end of `phase2_dayplan.sql` allows that; the last lines show how to switch it off. **Papers** tab: record who is given or returns Carte Rose, Controle Technique, Insurance etc. for any truck, light vehicle or trailer, and updates to them.

**Screens:** Home (dashboard with reminders and module tiles), Dispatch (plan, confirm, driver log, reports), Health (daily checks, faults), Documents (expiry dates from the register, who holds documents), Maintenance (washing, breakdowns), Incidents (damage with photos, repaired or not). Register, Reports and Data are tiles on Home.

**Report centre:** 14 reports (fleet register, health, faults, document expiry, custody, daily plan, driver log, driver shifts, absences, daily checks, washing, breakdowns, incidents, vehicle history). Each prints or exports to Excel, with asset photos when ticked. Take asset photos under Home, Fleet and photos.

## Update: login, evidence, action items, safety

- **Login is back.** Email + password (Supabase Auth). Sign in once per device; the session refreshes itself and stays signed in on phone, tablet and PC. No app lock.
- **Action items**: log issues raised by drivers (Home, "+ Log driver issue"), then Start / Done (with outcome) / Reopen. Overdue items show on the dashboard.
- **Safety equipment audit** per vehicle (extinguisher with expiry, triangles, first aid and so on) with a "Missing" flag and a dashboard reminder. Truck status (Operational, Grounded, Awaiting parts...) is set on the Fleet and photos screen.
- **Not-seen flags**: assets with no sighting, trip, check or photo for N days (default 14). "Seen today" records a sighting.
- **Evidence**: every save is written to an append-only `activity_log` with a server timestamp. Reports "Work summary (evidence)" and "Activity log (evidence)".
- Report centre: 20 reports, each printable or exportable to Excel, with asset photos optional.
- Database: `phase2_dayplan.sql` holds the migrations. At the moment anon access is open on the new tables; revoke it once login is confirmed (see the end of that file).
- **Backup**: Home, "Backup everything" downloads every table as one Excel workbook plus a JSON file (photos kept as links).
- **Drivers**: Dispatch, "Add vehicles or drivers", Import from Excel/CSV (column A or a Name/Driver column, optional Phone); duplicates skipped. In an assignment you can also type a new driver name and it is created on save.
- **Washing log**: Maintenance, Wash log. Pick any day (past days too) and tick the vehicles washed; every wash is its own row, so the full history is kept. The schedule's "last washed" follows the latest wash. Report "Washing log (every wash)" shows each wash and the count per vehicle for a period.
- **Navigation**: grouped side menu on PC; on phone and tablet the bottom bar has Home, Dispatch, Health, Docs and a Menu button that opens every module. The Home screen now shows only stats and reminders.
- **Weekly washing target**: Maintenance, Set wash schedule, "Washes a week" per vehicle or "Apply to all". Washes are spread over the Monday to Sunday week (2 a week opens Monday, then Friday). Dispatch shows a colour-coded Washing card: Behind (red), Wash today (amber), Coming up (blue), Done this week (green), with a tick to mark washed today.
- **Fleet health** now shows each fault with its system (Brakes, Tyres and wheels, Lights, Engine...), severity, days open (amber after 7, red after 14), who reported it, filters by severity and system, and the vehicle's status and safety kit.
- **Safety equipment** (menu, Fleet): a checklist card per vehicle with every item coloured Present, Expiring, Expired, Missing or Not checked; Audit button; Excel export.
- **Trailer document handover** (Documents, Trailer handovers): choose the trailer, the horse it is paired with and the driver, tick only the documents given (unticked are recorded as NOT given), add photos as evidence. Return flow flags what is still with the driver. Print slip with signature lines. Needs sign-in (the table has no anonymous access).
- **Fault register** (menu, Fleet): every fault has a cause (Mechanical, Human error, Accident), who is accountable, the action taken or planned, a do-by date and an optional linked incident. Human error or accident: "Save and report incident" opens the incident form filled in and links the two. Overdue actions and faults with no one accountable show on Home. The Asset register no longer shows faults (use the Fault register). Full vehicle log (trips, faults, breakdowns, incidents): Reports, Vehicle history.

## Fleet and photos (31 Dec 2026)
- Asset tiles are square photo cards in an auto-fit grid: 2 across on a phone, 3-5 on tablet and laptop.
- Each asset has **Take** (camera) and **Upload** (gallery/files). Handover photo pickers also accept gallery files.
- Photo uploads refresh the sign-in first and show the real error if the upload fails.
- Every device reloads quietly when the app returns to the foreground and once a minute (not while typing or in a dialog). A Refresh link and "updated" time sit on the Fleet screen.

## Schedule (31 Dec 2026)
- New **Schedule** screen: pick tomorrow, next 3 days, weekend, next 7 days or any range (max 14 days).
- One card per day: planned trips, reserved vehicles, standby vehicles, standby drivers, off or sick, vehicles out.
- By vehicle and By driver grids. Click a Standby cell to plan that vehicle for that day. Driver grid sets off, sick, absent or leave per day and shows days worked in the last 14 days.
- Copy a day to other days with driver rotation (days that already have a plan are never touched). Fill empty day drivers picks the least-worked free driver, shown for approval first.
- New work type **Reserved** (vehicle held for an operation). The daily WhatsApp text, copy and print now list: Who goes where, Reserved vehicles, Standby vehicles and drivers, and Off, Sick, Leave, Absent by name.

## Send reports (2 Jan 2027)
- Every report on the Report centre has a **Send** button: WhatsApp message (organised text), Email (mail app, or the phone share sheet with the Excel attached), Share or download the Excel, Copy message.
- New **Consolidated fleet report**: per vehicle summary, open faults, repairs done, breakdowns and incidents for the period.
- Each Fleet tile has **Send report**: that vehicle's history with open faults and repairs done.
- Fault form: Accountable takes any typed name (past names are suggested) and Reported by can be changed.

## Dispatch sections
Dispatch, Schedule, WhatsApp text, print, Excel and the Plan report are split into Truck dispatch and LV dispatch. Each driver has a "Works on" setting (Both / Trucks / Light vehicles) in the People table. Run the last block of phase2_dayplan.sql once.
