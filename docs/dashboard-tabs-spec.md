# Apartment Management Dashboard — Tabs and Connections Spec

Build spec for the committee dashboard of a web-first apartment management platform for self-managed residential associations in India. Use this file as the single source of truth for navigation, tab responsibilities and the data links between tabs.

## 1. Build rules (apply to every tab)

1. **One owner per record.** Each record type is created and edited in exactly one tab (see "Owns" below). No other tab may create, edit or delete it.
2. **Reference, never copy.** When a tab uses another tab's output, it stores a link (ID) to the record and displays it read-only, with a link that opens the record in its owning tab.
3. **Updates flow back automatically.** When a linked record changes (e.g. a work order is completed), every tab referencing it shows the new state without manual re-entry.
4. **Home is read-only.** It only shows counts and activity from other tabs; every item links to its owning tab.
5. **Settings configures, never operates.** No day-to-day work happens in Settings.
6. **Permissions are enforced server-side** per role, per association. Hiding a button is not security.
7. **Every create/update/delete** writes an entry to the audit log (Settings → Audit log) with actor and timestamp.

## 2. Navigation

Left sidebar, in this order. Release column says when to build it.

| # | Tab | Route | Icon idea | Release |
|---|-----|-------|-----------|---------|
| 1 | Home | `/home` | home | MVP |
| 2 | Complaints | `/complaints` | alert / ticket | MVP |
| 3 | Maintenance | `/maintenance` | calendar-repeat | 1.1 |
| 4 | Vendors and staff | `/vendors` | tools | 1.1 |
| 5 | Finance | `/finance` | wallet | 1.2 |
| 6 | Notices | `/notices` | megaphone | MVP |
| 7 | Meetings | `/meetings` | users / gavel | 1.1 |
| 8 | Documents | `/documents` | folder | 1.1 |
| 9 | Residents | `/residents` | building / users | MVP |
| 10 | Settings | `/settings` | settings | MVP |

Tabs not in the current release are hidden (not disabled) from the sidebar.

## 3. Tabs

### 3.1 Home — `/home`
- **Owns:** nothing (view only)
- **Functions:** summary cards (open, unassigned, overdue complaints; dues collected this month; AMCs due in 30 days); recent activity feed; quick actions (New notice, Log complaint, Print QR codes) that open the relevant tab's create form
- **Produces:** nothing
- **Uses:** counts and activity events from every other tab

### 3.2 Complaints — `/complaints`
- **Owns:** `Complaint`, `ComplaintEvent`, `ComplaintComment`
- **Functions:** intake by link/QR; "me too" on open common-area issues; queue with filters (status, priority, category, block, assignee, date) and search; saved views (Mine, Unassigned, Overdue, Common areas); assign; set priority and target date; status changes (Open, Assigned, In progress, Waiting, Resolved, Closed, Reopened); SLA clock; internal notes vs resident-visible updates; resolution note + photo on close; reopen requests; full history
- **Produces:** complaint records; **work order requests** → Vendors and staff; resolution data → Home
- **Uses:** resident + flat (Residents); categories, SLA rules, locations (Settings); work order status (Vendors and staff)

### 3.3 Maintenance — `/maintenance`
- **Owns:** `MaintenanceSchedule`, `ScheduledTask`
- **Functions:** recurring schedules (lift, water tank, pump, fire safety, pest control); AMC expiry tracking; preventive task reminders; mark task done
- **Produces:** **work order requests** → Vendors and staff; compliance due dates → Home
- **Uses:** common areas/assets (Settings); AMC contract dates (Vendors and staff)

### 3.4 Vendors and staff — `/vendors`
- **Owns:** `Vendor`, `Staff`, `Contract`, `Quote`, `WorkOrder`
- **Functions:** vendor and staff directory; contracts and AMCs; quotes and side-by-side comparison; create work orders; send/revoke no-login job links; record completion proof; rate vendors
- **Produces:** work order status → Complaints / Maintenance; **vendor bills** → Finance; contracts → Documents; contract dates → Maintenance
- **Uses:** work order requests (Complaints, Maintenance); approved spend (Meetings)

### 3.5 Finance — `/finance`
- **Owns:** `Due`, `Payment`, `Receipt`, `Expense`
- **Functions:** maintenance dues per flat; UPI payment links; receipts (immutable reference); expense recording with approval; defaulter list; Tally/CSV export
- **Produces:** payment status → Home; **financial reports** → Documents
- **Uses:** flats and occupants (Residents); vendor bills (Vendors and staff); approved budgets (Meetings)

### 3.6 Notices — `/notices`
- **Owns:** `Notice`, `NoticeDelivery`
- **Functions:** draft; choose audience (all / blocks); preview audience; publish; schedule; delivery status per recipient
- **Produces:** published notices, delivery records
- **Uses:** audience lists (Residents); decisions to announce (Meetings); notification channels (Settings)

### 3.7 Meetings — `/meetings`
- **Owns:** `Meeting`, `Decision`, `ActionItem`, `Poll`
- **Functions:** agenda; attendees; minutes (draft → approved); decisions; action items with owner and due date; polls with quorum record
- **Produces:** **decisions** → Notices; **approved spend** → Vendors and staff; **approved budgets** → Finance; **approved minutes** → Documents
- **Uses:** committee members (Settings); voter list (Residents); report figures (Complaints, Finance)

### 3.8 Documents — `/documents`
- **Owns:** `Document`, `DocumentVersion`
- **Functions:** upload; categorise; access by role/group; version history; search title and metadata
- **Produces:** stored, access-controlled files
- **Uses:** approved minutes (Meetings); contracts (Vendors and staff); reports (Finance)

### 3.9 Residents — `/residents`
- **Owns:** `Resident`, `Occupancy`
- **Functions:** registration; approve / reject / request correction; owner vs tenant; move-in and move-out; flat directory; invites
- **Produces:** **resident + flat records** → Complaints; **audience lists** → Notices; **dues per flat** → Finance; voter list → Meetings
- **Uses:** blocks and flats, resident rules (Settings)

### 3.10 Settings — `/settings` (admins only)
- **Owns:** `Association`, `Block`, `Flat`, `Location`, `Role`, `Category`, `SlaRule`, `NotificationRule`, `ConsentRecord`, `AuditLog`
- **Sections:** Association profile · Building structure (blocks, flats, common areas, QR codes) · Committee and roles (permissions, separation of duties, role transfer) · Complaint setup (categories, SLA, escalation) · Notifications (channels, events, quiet hours) · Resident rules · Privacy and compliance (notice, consent, retention, data requests) · Records and safety (audit log, handover pack, data export, support access) · Plan and billing
- **Produces:** configuration used by every tab
- **Uses:** nothing

## 4. Connections (complete list)

Every arrow is "output of source tab → used by target tab". Implement each as a foreign-key reference plus a read-only display in the target tab.

| # | From | To | What is passed | Implementation |
|---|------|----|----------------|----------------|
| C1 | Residents | Complaints | resident + flat of the complainant | `Complaint.residentId`, `Complaint.flatId` |
| C2 | Residents | Notices | audience lists by block | audience resolved at publish time |
| C3 | Residents | Finance | dues per flat | `Due.flatId` |
| C4 | Residents | Meetings | voter list | poll eligibility query |
| C5 | Complaints | Vendors and staff | work order request | `WorkOrder.sourceType = complaint`, `WorkOrder.sourceId` |
| C6 | Maintenance | Vendors and staff | work order request | `WorkOrder.sourceType = scheduledTask`, `WorkOrder.sourceId` |
| C7 | Vendors and staff | Complaints / Maintenance | work order status (back-update) | on `WorkOrder.status = completed`, set source to Resolved/Done |
| C8 | Vendors and staff | Maintenance | AMC contract dates | `MaintenanceSchedule.contractId` |
| C9 | Vendors and staff | Finance | vendor bills | `Expense.workOrderId` (status: pending approval) |
| C10 | Vendors and staff | Documents | contracts | `Document.sourceType = contract` |
| C11 | Meetings | Notices | decisions to announce | `Notice.decisionId` |
| C12 | Meetings | Vendors and staff | approved spend | `WorkOrder.approvalDecisionId` |
| C13 | Meetings | Finance | approved budgets | `Expense.budgetDecisionId` |
| C14 | Meetings | Documents | approved minutes | `Document.sourceType = minutes` |
| C15 | Finance | Documents | financial reports | `Document.sourceType = report` |
| C16 | Settings | all tabs | roles, flats, categories, rules | configuration lookups |
| C17 | all tabs | Home | counts + activity events | read-only aggregate queries |

## 5. Diagram

```mermaid
flowchart TB
    Home["Home<br/>reads every tab"]

    Residents["Residents<br/>people and flats"]
    Complaints["Complaints<br/>resident issues"]
    Maintenance["Maintenance<br/>recurring work, AMCs"]
    Notices["Notices<br/>one-way broadcasts"]
    Vendors["Vendors and staff<br/>work orders, contracts"]
    Finance["Finance<br/>dues and expenses"]
    Meetings["Meetings<br/>decisions and polls"]
    Documents["Documents<br/>approved files"]
    Settings["Settings<br/>configures every tab"]

    Residents -- "C1 resident + flat" --> Complaints
    Residents -- "C2 audience" --> Notices
    Residents -- "C3 dues per flat" --> Finance
    Residents -- "C4 voter list" --> Meetings
    Complaints -- "C5 work order" --> Vendors
    Maintenance -- "C6 work order" --> Vendors
    Vendors -. "C7 status update" .-> Complaints
    Vendors -. "C8 AMC dates" .-> Maintenance
    Vendors -- "C9 bills" --> Finance
    Vendors -- "C10 contracts" --> Documents
    Meetings -- "C11 decisions" --> Notices
    Meetings -- "C12 approved spend" --> Vendors
    Meetings -- "C13 budgets" --> Finance
    Meetings -- "C14 minutes" --> Documents
    Finance -- "C15 reports" --> Documents
    Settings -. "C16 config" .-> Residents
    Settings -. "C16 config" .-> Complaints
    Settings -. "C16 config" .-> Notices
    Complaints -. "C17 counts" .-> Home
    Finance -. "C17 counts" .-> Home
    Maintenance -. "C17 counts" .-> Home

    classDef work fill:#E1F5EE,stroke:#0F6E56,color:#085041
    classDef info fill:#EEEDFE,stroke:#534AB7,color:#3C3489
    classDef people fill:#FAECE7,stroke:#993C1D,color:#712B13
    classDef neutral fill:#F1EFE8,stroke:#5F5E5A,color:#444441
    class Complaints,Maintenance,Vendors work
    class Notices,Meetings,Documents info
    class Residents,Finance people
    class Home,Settings neutral
```

Solid arrows = forward outputs. Dotted arrows = back-updates, configuration and read-only summaries.

## 6. Roles and tab access

| Tab | Committee admin | Committee member | Treasurer | Resident | Staff (job link) |
|-----|-----------------|------------------|-----------|----------|------------------|
| Home | full | full | full | — | — |
| Complaints | full | assigned + view | view | own complaints only (resident view) | assigned job only |
| Maintenance | full | view + mark done | view | — | assigned task only |
| Vendors and staff | full | view | view | — | — |
| Finance | view | — | full | own dues + receipts | — |
| Notices | full | draft | view | published, in-scope only | — |
| Meetings | full | attend + view | view | approved minutes only (if shared) | — |
| Documents | full | by access scope | by access scope | resident-scoped only | — |
| Residents | full | view directory | view flats | own profile only | — |
| Settings | full | — | — | — | — |

Residents use a separate mobile web view (Home, Raise a complaint, My complaints, Notices, Profile). Staff use a no-login job link. Neither sees this sidebar.

## 7. Acceptance checks for the builder

- [ ] Each record type can be created/edited in exactly one tab (section 3 "Owns").
- [ ] All 17 connections in section 4 exist as references, not copies.
- [ ] Closing a work order updates its source complaint or scheduled task (C7).
- [ ] A vendor bill appears in Finance as "pending approval" (C9).
- [ ] Home has no edit controls; every card links to its owning tab.
- [ ] A user cannot open another association's records by changing an ID in the URL.
- [ ] Every change writes an audit log entry.
