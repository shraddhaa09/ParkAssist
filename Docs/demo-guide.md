# Faculty demo guide: ParkAssist mall parking

**Trying the hosted demo?** Go to [Public demo autofill](#5-public-demo-autofill) and skip the local setup. Visitors do not need SQL scripts, owner accounts or a private password.

Sections 1–4 describe a separate presentation using fictional mall data. Use an isolated database. The examples assume matching local staff accounts and, where relevant, additional mall data. If you also enable `public-demo`, scheduled cleanup can close older sample tickets, including the overnight example. For a prepared walkthrough, set `PARKASSIST_DEMO_MAINTENANCE_ENABLED=false` before starting the presentation backend and restore the intended setting afterwards.

## 1. Prepare a local walkthrough

Use one of the following methods on a dedicated local database. Visitors to the hosted site can skip this section. Before changing a populated demo database, take a backup. The examples use Windows Command Prompt at the repository root and assume that the local database is called `parkassist`.

```bat
pg_dump -U postgres -d parkassist -f "%USERPROFILE%\parkassist-before-demo.sql"
```

Keep the backup outside version control. The two seed methods have different prerequisites and can add or update records. Never run either method on a customer database.

### Option A. Start the backend with the demo profiles

Configure the [local backend](../backend/README.md) with its own database settings and JWT key. For a new demo facility, provide `PARKASSIST_DEMO_PASSWORD` privately to the backend before first startup. It must be at least eight characters long. Keep it separate from other environments. The public initializer skips existing usernames.

```bat
cd backend
set SPRING_PROFILES_ACTIVE=public-demo,mall-demo
set PARKASSIST_DEMO_PLATFORM=false
set PARKASSIST_DEMO_MAINTENANCE_ENABLED=false
mvnw.cmd spring-boot:run
```

Use `public-demo` to provision the shared facility and accounts. The `mall-demo` profile fills the selected facility with sample data. For an existing presentation facility, verify the target UUID and set `PARKASSIST_DEMO_FACILITY_ID` before running the mall seeder. The scheduled cleanup service selects by name independently, so leave it off for this walkthrough. A local presentation can use `mall-demo` alone if the facility and all three operator roles already exist.

For a multi-mall presentation only, enable `PARKASSIST_DEMO_PLATFORM=true` in the isolated environment and supply the demo bootstrap password. Additional malls and invitations depend on setup state and available accounts. Keep the platform owner's sign-in private.

Inspect the log for failed setup, history, live-demo or platform steps even if the final message says `Mall demo ready`. Check each example ticket before presenting. Remove the seeding profile when finished and restore your chosen maintenance settings.

### Option B. Use the SQL script

Start the matching backend once to create the schema. Verify the target facility and its active admin, entry staff and exit staff. The script searches by facility name and can fall back to the facility of the local `admin` account. Use only a disposable demonstration database.

Supply `PARKASSIST_DEMO_HASH` privately in the environment of the process running `psql`. The script expects a Spring-compatible BCrypt hash with the `{bcrypt}` prefix. A plaintext password or a frontend environment value is unsuitable. If the variable is missing, the script rolls back and exits.

```bat
psql -U postgres -d parkassist -f database\mall-demo-data.sql
```

Review the output and confirm the expected rows. This script also seeds platform examples independently of the Spring profile flags. Configure bank transfer in the local admin interface only with fictional data if needed.

### Select the right accounts

Use the active accounts assigned to the chosen facility. Existing local installations may use `admin`, `roshani1010` and `manas1010`. A fresh public demo uses `demo_admin`, `demo_entry` and `demo_exit`. Local seed examples do not imply those legacy users exist on the hosted site.

### What to check after setup

- **Layout.** Check basements B1 and B2, the two-wheeler area, loading dock, EV charging and valet. Existing layouts can affect which examples are available.
- **Pricing.** Check hourly rates, the EV zone, B2 slabs and the prepaid valet rule. Confirm the current fee before demonstrating it.
- **Operations.** Review blocked spaces, available amenities, sample transfer states, visit history and audit entries. Demonstrate payments using fictional records only.
- **Administration.** Additional malls, invitations and facility switching belong to the optional platform walkthrough. They require suitable accounts and assignments.

## 2. Example tickets to verify before the presentation

Look up these fictional plates after seeding. Availability depends on the facility layout, free spaces, earlier exits and maintenance. The 27-hour example and the four-hour commercial visit can disappear during cleanup.

| Plate | Where | What it shows |
|---|---|---|
| `MH12DE1001` | Basement B1 | Normal exit: fee from parked time, pay by UPI/cash/card, bay released |
| `MH12EV1002` | EV Charging Zone | Electric vehicle with EV pricing |
| `MH12VP1003` | Premium Valet | Paid ₹200 at entry; exit shows it already paid |
| `MH12LS1004` | Basement B2 | Parked overnight (27 h): slab pricing, then **admin override exit** |
| `MH14TW1005` | Ground · Two-Wheelers | Capacity-based area (no bay number) |
| `MH12BT1006` | Basement B1 | Bank transfer **DMUTR600601** waiting: **verify** it, then exit |
| `MH12BT1007` | Basement B1 | Bank transfer **DMUTR600702** waiting: **reject** it ("No matching credit") |
| `MH04CV1008` | Loading Dock | Commercial vehicle pricing |

## 3. Suggested demo script (about 15 minutes)

**Before you start:** show the language switcher (EN / हिं / म) at the top of any page. Switching it changes every page.

### Entry desk

1. **Issue a ticket.** Enter a new plate, e.g. `MH12AB4321`, choose a four-wheeler and press issue. The system picks the best bay and stamps the entry time.
2. **Validation.** Try an invalid plate such as `12`, or leave it empty, to show the clear error messages.
3. **Feature-based allocation.** Request a feature (EV charging or accessible parking): the bay changes, and the directions to the feature are shown.
4. **Prepaid valet.** Choose **Premium Valet**: the ₹200 entry fee is collected at entry.
5. **Duplicate prevention.** Try to issue a ticket for `MH12DE1001`: it is refused because that car is already parked.

### Exit desk

1. **Normal exit.** Look up `MH12DE1001`: the duration and fee are calculated. Record a simulated payment and complete the exit.
2. **Verify a transfer.** Open *Transfers to verify*. Verify `DMUTR600601` (MH12BT1006), then exit that car.
3. **Reject a transfer.** Reject `DMUTR600702` (MH12BT1007) with a reason. The customer must pay another way.
4. **Lost ticket.** Search by plate, e.g. `mh 12 vp 1003`: it shows the ₹200 already paid.

### Facility admin

1. **Reports & analytics.**
   - Change the period (7/30/90 days).
   - Show revenue, peak hours, the weekday heatmap, payment mix and area performance.
   - Export CSV.
2. **Override exit.** On the Exit console tab, look up `MH12LS1004` and **authorise the exit** with a reason. The waived amount is recorded.
3. **Parking areas.**
   - Show occupancy per area.
   - In Basement B2, open a blocked bay to show its reason and status history.
   - Block or reopen a bay.
4. **Parking features.** Show the chargers with connector and power, and a charger that is out of service.
5. **Pricing rules.** Show the hourly, EV, slab (B2) and flat pay-at-entry (valet) rules.
6. **Payments.** Show payment-method settings; the bank account number is masked.
7. **Staff.** Show the staff accounts (create one to show the form validation).
8. **Audit logs.** Every action is listed with who did it and when.
9. **Facility switcher.** This optional example requires an authorized local administrator assigned to multiple facilities.

### Optional private platform walkthrough

Use only the local platform owner account at `/super-admin/login` in a disposable environment with extra malls enabled. Skip this section for public presentations without that setup.

1. **Overview.** Review the sample malls and pending approvals.
2. **Facilities.**
   - Filter by status or city.
   - Open a facility to see its areas, staff, pricing, payments and activity.
   - Suspend and reactivate a facility (a reason is required).
3. **Registrations.**
   - **Approve "Orchid Mall Parking"**, then verify the approved account using its configured local credentials.
   - Reject "Harbour Point Mall Parking" with a reason.
4. **Invitations.** Show active, used, expired and revoked codes. Use a valid, unused local invitation for the onboarding walkthrough. Check its expiry and approval policy before the presentation.
5. **Facility admins.** Assign facilities, and activate or deactivate an admin.
6. **Analytics.** Compare malls; export CSV.
7. **Audit log.** Platform actions; entries cannot be edited or deleted.

### Public

Open `/find-parking` to show live free spaces at the active malls. A suspended mall does not appear.

## 4. Optional platform accounts

If additional malls were seeded, check the current account and facility status before presenting.

| Local example | Expected behaviour |
|---|---|
| `riverside.admin`, `skyline.admin` | Sign in to their assigned demo facilities when active. |
| `lakeview.admin` | Sign-in is denied while the facility is suspended. |
| `orchid.admin`, `harbour.admin` | Access depends on the registration decision and account state. |

Keep the platform sign-in and any active invitation codes private. These accounts are separate from the three visitor buttons.

---

## 5. Public demo autofill

Open [ParkAssist](https://parkassist-ijah.netlify.app). If the server has been inactive, the login page checks `GET /health` automatically and displays readiness status while waking up. When **Explore ParkAssist** is enabled, choose a role below **Sign In**. The selection fills the fields without sending a login request. Select **Sign In** yourself and complete any security prompt.

| Button | Username | Example |
|---|---|---|
| **Entry Staff** | `demo_entry` | Issue a ticket for a fictional vehicle and keep the ticket number. |
| **Exit Staff** | `demo_exit` | Look up that ticket, review the fee and record a sample payment to release the space. |
| **Admin** | `demo_admin` | Check occupancy, recent activity and reports. |

Sign out between roles. Other visitors can change shared records. Use fictional information only and never make a real payment. Super Admin access is private.

### For the operator

- [Frontend configuration](../frontend/README.md) lists the feature flag and the password key for each role. Missing or blank passwords hide the corresponding buttons.
- [Backend controls](../backend/README.md) cover login limits, challenges, account protection and parking session cleanup. The cleanup job can release older sessions. Availability depends on which sessions qualify.
- [Deployment and troubleshooting](deployment-guide.md) explains how to refresh a stale preset, pause sign-ins and check a new release.

A successful manual sign-in with the same username means the account already accepts that password. Check the matching Netlify production value and rebuild the frontend before considering account changes. Each enabled preset is public in the browser.

To pause demo sign-ins, set `PARKASSIST_DEMO_LOGIN_ENABLED=false` and redeploy the backend. To hide the buttons, set `VITE_ENABLE_DEMO_LOGIN=false` and rebuild the frontend. Test each change separately.
