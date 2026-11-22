# Time Costs Submission & Engagement Budget System — Complete Specification

## 1. System Overview & Excel Baseline Mapping

This application digitizes and automates the **Audit, Accounts & Finance Time Cost Guideline (`SS V4 & V5`)** workflow for a professional services firm (supporting 20 to unlimited users across **Audit**, **Accounts**, and **Finance** departments).

### Mapping from `SS V4 & V5 - Audit Time Cost Guideline.xls`

| Excel Worksheet | System Module & Business Logic | 
| ----- | ----- | 
| **`Fee Computation-new copy`** | **MIA RPG 7 Minimum Audit Fee Calculator**: Evaluates Gross Revenue (with industry classifications), Total Assets (excluding intangibles), and Operating Expenses (excluding direct cost of sales) against tiered sliding scales, flagging when a proposed/quoted fee falls below MIA guidelines. | 
| **`Recommended hour`** | **Fieldwork Hour & Milestone Engine**: Allocates **70%** of Active Engagement Fee (`Audit + Tax`) to fieldwork, divides by the Executor hourly rate to determine **Allowable Fieldwork Hours (**$C$**)**, reserves **10%** for Clear Review, caps section planning at **90%**, and auto-computes sequential next-working-day review milestones. | 
| **`Time Cost Budget - personnel`** | **Tiered Charge-Out Rate Engine**: Tracks planned vs. actual hours and cost (`RM`) across `Executor L1 (RM50)`, `Executor L2 (RM65)`, `Executor L3 (RM80)`, `Reviewer (RM90)`, and `Partner (RM100)`. | 
| **`Time Cost Budget - audit area`** | **26 Standardized Audit Sections**: Enforces section-level time planning (within the 90% allowable cap) and tracks actual timesheet hours per workpaper area. | 
| **`Sheet1` (Fee Increase Letter)** | **Automated `.docx` Letter Generator**: Generates a downloadable Microsoft Word (`.docx`) *Letter of Proposed Audit Fee* post-Level 2 approval for the Audit Admin handover queue. | 

---

## 2. UI/UX Brand Color System

The application interface strictly uses the following 4-color palette (`https://colorhunt.co/palette/efe8dd76abae303841ff5722`):

| Swatch | Hex Code | Role in Application UI |
| :--- | :--- | :--- |
| **Warm Cream / Sand** | `#EFE8DD` | Main page canvas background, subtle card surfaces, and table alternating row highlights. |
| **Muted Teal** | `#76ABAE` | Secondary navigation accents, progress bars (within 70%/90% budget limits), info badges, and active tab underlines. |
| **Deep Charcoal Slate** | `#303841` | Primary sidebar/header navigation, primary typography, table headers, and dark structural containers. |
| **Vibrant Coral Orange** | `#FF5722` | Primary Call-to-Action buttons (`Submit`, `Approve`, `Confirm & E-Sign`), active notification counters, and budget overrun / mismatch alerts. |

---

## 3. Authentication, Security & 6-Role Governance

### Security & Account Controls

* **Registration & 2FA:** Users sign up with their work email and a strong password, completing mandatory **6-digit 2FA verification** during **Sign-Up**, **Login**, and **Forgot Password** resets.

* **5-Attempt Password Lockout:** After **5 consecutive wrong password attempts**, the user ID is automatically locked (`Locked` status) and cannot log in until unlocked by a **System Admin**.

* **Default Onboarding Role:** Every newly registered user is automatically assigned **`Executor` (Level 1 — RM50/hr)** by default upon completing 2FA, unless modified by a **System Admin**.

* **Multi-Role Support:** A single user can belong to multiple departments (`Audit`, `Accounts`, `Finance`) and hold multiple roles simultaneously.

* **Self-Approval Prevention:** Users holding both `Executor` and `Manager`/`Partner` roles cannot approve their own submitted time costs.

### Role & Hourly Charge-Out Rate Matrix

| Role / Tier | Hourly Rate (RM) | Access Level & Responsibilities | 
| ----- | ----- | ----- | 
| **Executor — Level 1** *(Default)* | **RM 50 / hr** | Job PIC & submitter. Sets up job commencement, uploads supporting docs, plans section hours & team (Audit), and submits time costs. | 
| **Executor — Level 2** | **RM 65 / hr** | Intermediate/Senior PIC & submitter (assigned by System Admin). | 
| **Executor — Level 3** | **RM 80 / hr** | Assistant Manager / Lead PIC & submitter (assigned by System Admin). | 
| **Reviewer** | **RM 90 / hr** | Job reviewer (1st / 2nd Reviewer). Reviews workpaper time entries and e-signs the Letter of Independence Declaration. | 
| **Manager** *(Level 1 Approver)* | *Via Executor/Reviewer Tier* | **Level 1 Approver (Audit Only)**. Reviews Audit submissions, verifies figures against uploaded documents, approves or returns with comments. *(Bypassed for Accounts & Finance).* | 
| **Partner** *(Level 2 Approver)* | **RM 100 / hr** | **Level 2 Approver (All Departments)**. Final approval on Audit, Accounts & Finance submissions; decides and keys in **Current Year Audit Fee** and **MBRS Conversion Fee**. | 
| **Audit Admin** | *Non-Billable Viewer* | **Stage-Gated Read-Only Viewer & Handover Coordinator**. Sees **only** completed (Level-2-approved) **Audit** submissions; downloads auto-generated `.docx` fee letters and ticks completion checkbox. *(Excludes Accounts & Finance).* | 
| **System Admin** | *Non-Billable Admin* | Activates/deactivates users (`Active` / `Non-Active`), unlocks locked IDs, resets passwords, assigns/changes roles and Executor rate tiers, and views the immutable **Audit Trail**. | 

---

## 4. Job Commencement Setup & Department Rules

Before submitting time costs on a new engagement, the **Executor** completes the **Job Commencement Form** and uploads supporting documents (`Current Year Draft FS / Mgmt Accounts`, `Previous Year Audited FS`, `Prior Year Invoice / Fee Note`, `Current Year Quotation`, etc.).

### Core Financial & Fee Inputs

1. **Company’s Name** *(Required)*

2. **Financial Year End (FYE)** *(Required)*

3. **Total Revenue** *(2 years: Current Year & Previous Year)*

4. **Total Assets** *(2 years: Current Year & Previous Year)*

5. **Total Operating Expenses** *(2 years: Current Year & Previous Year)*

6. **Last Year Audit Fee (RM)** — Toggle: **`Newly Incorporated Company`** $\rightarrow$ sets to `N/A (RM 0)` and makes Previous Year financials optional.

7. **Last Year Tax Fee (RM)** — Toggle: **`Tax Agent Not Us / External`** $\rightarrow$ sets to `N/A (RM 0)`.

8. **Current Year Quotation Issued? (`Yes` / `No`)** — **Audit & Accounts ONLY** *(completely excluded/hidden for **Finance** Executors)*. If `Yes`, Executor keys in Quoted Audit & Tax Fees (`RM`).

### Audit-Only Setup Modules *(Excluded for Accounts & Finance Executors)*

* **A. Engagement Team Builder & Strict Row-Level Visibility:**

  * Executor assigns **Job PIC(s)** (multi-select Executors for shared jobs), **1st Reviewer(s)**, and **2nd Reviewer(s)**.

  * **Strict Visibility Rule:** Only the assigned Job PIC(s), 1st Reviewer(s), 2nd Reviewer(s), Level 1 Manager, Level 2 Partner, and (post-approval) Audit Admin can view the engagement and its time cost submissions.

* **B. Section Time Budget Planner (90% Cap / 10% Clear Review Reserve):**

  * **Total Allowable Fieldwork Hours (**$C$**):** `(Active Engagement Fee × 70%) ÷ Executor Hourly Rate`.

  * **Clear Review Reserve (**$10\%$**):** Automatically locked (`10% × C`).

  * **Plannable Section Cap (**$90\%$**):** Executor allocates estimated hours across the **26 standardized audit sections** (`Audit plan`, `Internal control`, `PPE`, `Inventories`, `Receivables`, `Cash management`, `Payables`, `Revenue`, `Cost of sales`, `Operating expenses`, `Tax expenses`, etc.). Saving/submission is blocked if planned hours exceed **90% of** $C$.

* **C. Auto-Milestone Working-Day Planner:**

  * Executor inputs **Job Commence Date** and **Target Completion Date**.

  * System automatically computes sequential **Next Working Days** (excluding weekends):

    1. **1st Review Date** = Next working day after Target Completion Date

    2. **Clear 1st Review Date** = Next working day after 1st Review Date

    3. **2nd Review Date** = Next working day after Clear 1st Review Date

    4. **Clear 2nd Review Date** = Next working day after 2nd Review Date

    5. **Send Out Draft Date** = Next working day after Clear 2nd Review Date

---

## 5. Approval Workflow, Notifications & Document Generation

### End-to-End Routing & Email Notifications

1. **Submission & Letter of Independence (Audit Only):**

   * **Audit:** Executor clicks **Submit** $\rightarrow$ Status becomes `Pending Level 1 Approval` $\rightarrow$ Email sent to **Level 1 Approver (Manager)**. Simultaneously, the system generates the **Letter of Independence Declaration** and emails a **confirmation link** to every assigned engagement team member (**Job PICs, 1st Reviewers, 2nd Reviewers**) to tick and e-sign.

   * **Accounts & Finance:** Executor clicks **Submit** $\rightarrow$ **Bypasses Level 1 Approver** $\rightarrow$ Status becomes `Pending Level 2 Approval` $\rightarrow$ Email sent directly to **Level 2 Approver (Partner)**. *(Excludes Independence Letter).*

2. **Level 1 Review (Audit Only):**

   * **Approve:** Moves to `Pending Level 2 Approval` $\rightarrow$ Emails **Level 2 Approver (Partner)**.

   * **Return:** Level 1 writes comments $\rightarrow$ Status becomes `Returned by Level 1` $\rightarrow$ Emails **Submitter**. Submitter edits and clicks **Resubmit** $\rightarrow$ Routes back to `Pending Level 1 Approval` and re-emails **Level 1 Approver**.

3. **Level 2 Review & Fee Decision (All Departments):**

   * Level 2 Approver reviews figures against uploaded documents, decides and keys in **Current Year Audit Fee (RM)** and **MBRS Conversion Fee (RM)**.

   * **Return:** Level 2 writes comments $\rightarrow$ Status becomes `Returned by Level 2` $\rightarrow$ Emails **Submitter**. Submitter edits and clicks **Resubmit** $\rightarrow$ Routes **directly back to `Pending Level 2 Approval`** and re-emails **Level 2 Approver** (skipping Level 1).

   * **Final Approve:** Locks submission as `Approved (Completed)` $\rightarrow$ Emails **Submitter** confirming completion.

4. **Post-Approval Audit Admin Handover (Audit Only — Excludes Accounts & Finance):**

   * Emails **Audit Admin** upon Level 2 completion. Audit Admin sees **only** completed Audit submissions, downloads the auto-generated **Microsoft Word (`.docx`) Letter of Proposed Audit Fee**, and checks off the **`Work Completed`** box once done.

### Printable & Downloadable Documents (Available Anytime)

* **Printable Time Cost Sheet (PDF — Excel Format):** Can be generated at any stage; dynamically embeds digital signatures based on progress:

  * **Submitter Signature:** Included after Executor clicks **Submit**.

  * **Level 1 Approver Signature:** Included after Level 1 approval (**Audit only**; signature box completely omitted for **Accounts & Finance**).

  * **Level 2 Approver Signature:** Included after Level 2 approval.

* **Letter of Independence Declaration (Audit Only):** Can be generated anytime; dynamically displays each engagement team member's e-signature and timestamp once they click their email link, tick confirmation, and submit.

---

## 6. Master Prompt for Google AI Studio (Build)

Copy and paste the prompt below directly into **Google AI Studio (Build)** to generate the complete application:

```
Build a corporate Time Costs Submission & Engagement Budget System for an accounting, audit, and finance firm (supporting 20 to unlimited users across Audit, Accounts, and Finance departments).

0. UI Design & Brand Color Palette:
- Style the entire interface cleanly using this exact 4-color palette:
  * Background / Canvas Surface: #EFE8DD (Warm Cream)
  * Secondary Accent / Progress Bars / Active Tabs / Info Badges: #76ABAE (Muted Teal)
  * Primary Navigation / Headers / Text / Structural Containers: #303841 (Deep Charcoal Slate)
  * Primary Action Buttons (Submit, Approve, E-Sign) & Alert Highlights: #FF5722 (Vibrant Coral Orange)

1. Authentication, Security & 6-Role Governance:
- Sign-Up & 2FA: Work email registration with strong password validation and mandatory 6-digit 2FA verification on Sign-Up, Login, and Forgot Password reset.
- 5-Attempt Lockout: Lock user ID after 5 consecutive wrong password attempts until unlocked by a System Admin.
- Default Role & Tiered Charge-Out Rates:
  - Every newly registered user is automatically assigned Executor (Level 1 — RM50/hr) by default.
  - A System Admin can toggle user status (Active / Non-Active), unlock locked IDs, reset user passwords, assign multiple roles per user, and set the user's Executor Tier and hourly rates:
    * Executor Level 1: RM50 / hour
    * Executor Level 2: RM65 / hour
    * Executor Level 3: RM80 / hour
    * Reviewer: RM90 / hour
    * Partner: RM100 / hour
  - The 6 system roles are:
    1. Executor (Job PIC & submitter)
    2. Reviewer (Job reviewer)
    3. Manager (Level 1 Approver — Audit only)
    4. Partner (Level 2 Approver — Audit, Accounts & Finance; decides Current Year Audit Fee & MBRS Conversion Fee)
    5. Audit Admin (Stage-Gated Read-Only Viewer & Handover Coordinator — sees ONLY completed/Level-2-approved Audit submissions; cannot edit/approve time costs, downloads auto-generated .docx fee letters, and checks off completion status)
    6. System Admin (User, role, rate & security governance + immutable audit trail)
- Enforce Self-Approval Prevention and include a top 'Demo User & Role Switcher' bar (plus an interactive Email Notification Outbox Drawer with clickable confirmation links) to test all 6 roles, rate tiers, locked users, engagement team privacy, independence e-signatures, and stage-gated Audit Admin access.

2. Job Commencement Setup, Team Privacy, Section Budget Cap & Auto-Milestones:
- Before an Executor can submit time costs on a new engagement, require them to complete the Job Commencement Form with a Supporting Documents Upload Zone (supporting PDF, Excel, CSV, and Images tagged as Current Year Draft FS/Mgmt Accounts, Previous Year Audited FS, Prior Year Invoice/Fee Note, Current Year Quotation, or Other Supporting Docs):
  1. Company’s Name
  2. Financial Year End (FYE)
  3. Total Revenue (2 years: Current Year & Previous Year)
  4. Total Assets (2 years: Current Year & Previous Year)
  5. Total Operating Expenses (2 years: Current Year & Previous Year)
  6. Last Year Audit Fee (RM) — include a 'Newly Incorporated Company' toggle which sets this to N/A (RM0) and makes Previous Year financials optional.
  7. Last Year Tax Fee (RM) — include a 'Tax Agent Not Us / External' toggle which sets this to N/A (RM0).
  8. Current Year Quotation Issued? (Yes / No) — show for Audit & Accounts departments ONLY; completely exclude/hide item 8 when the Executor's department is Finance. If Yes, allow entering Quoted Audit & Tax Fees (RM).
- Audit-Specific Setup Modules (Audit Department ONLY — completely exclude/hide ALL of these for Accounts & Finance Executors):
  - A. Engagement Team Builder & Strict Team-Only Visibility:
    * Assign Job PIC(s) (multi-select Executors, defaulting to creator for shared jobs), 1st Reviewer(s) (Reviewer role), and 2nd Reviewer(s) (Reviewer / Manager role).
    * Enforce strict row-level privacy: ONLY the assigned Job PIC(s), 1st Reviewer(s), 2nd Reviewer(s), Level 1 Manager, Level 2 Partner, and (post-approval) Audit Admin can view that engagement and its time cost submissions.
  - B. Audit Section Time Budget Planner (90% Cap / 10% Clear Review Reserve):
    * Calculate Total Allowable Fieldwork Hours (C) from the active engagement fee (Active Fee × 70% ÷ Executor Rate).
    * Automatically lock 10% of Total Allowable Hours for Clear Review (Auto-Allocated Reserve), leaving 90% of Total Allowable Hours as the maximum plannable section budget across the 26 standardized audit sections (Audit plan, Reporting & completion, Review of work papers, Admin matters, Internal control, Compliance test, PPE, Investments, Intangibles, Investment property, Inventories, Receivables, Cash management, Related party balances, Payables, Provisions, Current/deferred tax, Bank borrowings, Hire purchase/leases, Share capital, Reserves & dividends, Revenue, Cost of sales, Operating expenses, Other operating income, Payroll expenses, Tax expenses).
    * Display a live progress counter (Planned Section Hours vs. 90% Max Cap) and block saving/submission if total planned section hours exceed 90% of allowable hours.
  - C. Auto-Milestone Planner:
    * Require Job Commence Date and Target Completion Date, then auto-calculate sequential Next Working Days (skipping weekends) for: 1st Review Date, Clear 1st Review Date, 2nd Review Date, Clear 2nd Review Date, and Send Out Draft Date, tracking Expected Date, 1st Extension (requires reason & Manager approval), 2nd Extension (requires reason & Partner approval), and Actual Date.
- Gemini AI Integration (gemini-2.5-flash): One-click 'Auto-Fill from Uploaded Documents' to extract financial figures/fees, plus automatic 'Document Verified' / 'Value Mismatch Warning' flags for Approvers.
- MIA Fee Benchmark: Compute MIA RPG 7 Recommended Minimum Audit Fee (sliding scales for Gross Revenue, Total Assets, and Operating Expenses).

3. Department-Routed Approval Pipeline, Independence Declaration E-Sign & Audit Admin Handover:
- Executors submit time entries selecting Department, Client Engagement (filtered to team-assigned jobs), Acting Capacity/Rate, Work Area / Section, Date, Hours, Notes, and optional Timesheet Supporting Attachments, snapshotting the hourly rate (RM50, RM65, RM80, RM90, or RM100).
- Letter of Independence Declaration & E-Signature Workflow (Audit Department ONLY — completely exclude Accounts & Finance):
  - As soon as an Audit Executor clicks Submit, automatically generate the Letter of Independence Declaration for that client & FYE and send email notifications with a direct Confirmation Link to every assigned engagement team member (Job PIC(s), 1st Reviewer(s), and 2nd Reviewer(s)).
  - Clicking the confirmation link opens the Independence Declaration modal where each team member ticks the confirmation checkbox and clicks Confirm & E-Sign.
  - Allow generating/printing/downloading the Letter of Independence Declaration at any time; dynamically include each team member's digital e-signature and timestamp ONLY after they have confirmed, leaving unconfirmed members marked as Pending Signature. Show an X / Y Confirmed progress badge on the engagement.
- Exact Approval & Return Routing:
  - Initial Submission:
    * Audit: Status -> Pending Level 1 Approval; triggers email notification to Level 1 Approver (Manager).
    * Accounts & Finance: Bypass Level 1 Approver completely; status -> Pending Level 2 Approval; triggers email notification directly to Level 2 Approver (Partner).
  - Level 1 Approver Actions (Audit Only):
    * Approve: Status -> Pending Level 2 Approval; triggers email notification to Level 2 Approver (Partner).
    * Return: Writes mandatory comments -> status -> Returned by Level 1 -> triggers email notification to Submitter. When Submitter corrects and clicks Resubmit, status returns to Pending Level 1 Approval and re-sends email notification to Level 1 Approver.
  - Level 2 Approver Actions (Partner — All Departments):
    * Displays a side-by-side Document Viewer, MIA RPG 7 Benchmark, Independence Sign-off Status & Budget vs. Actual Panel, plus mandatory fee decision inputs where the Level 2 Approver decides and keys in:
      1. Current Year Audit Fee (RM)
      2. MBRS Conversion Fee (RM)
    * Return: Writes mandatory comments -> status -> Returned by Level 2 -> triggers email notification to Submitter. When Submitter corrects and clicks Resubmit, status goes directly back to Pending Level 2 Approval and re-sends email notification directly to Level 2 Approver.
    * Final Approve: Validates that Current Year Audit Fee & MBRS Conversion Fee are entered -> sets status to Approved (Completed) (permanently locked) -> triggers completion email notification to Submitter.
- Post-Approval Audit Admin Handover (Audit Department ONLY — completely exclude Accounts & Finance):
  - Upon final Level 2 approval of an Audit submission, trigger an email notification to the Audit Admin.
  - Stage-Gated Visibility: Audit Admin ONLY sees Audit submissions once they reach Approved (Completed) status.
  - Microsoft Word (.docx) Letter Generator: Automatically generate a real downloadable .docx file (Letter of Proposed Audit Fee) populated with Company Name, Financial Year End, MIA Recommended Minimum Fee, Partner-decided Current Year Audit Fee, MBRS Conversion Fee, and Approver sign-offs, with a Download .docx button and a Work Completed checkbox.

4. Printable PDF Time Cost Sheet Generator (Excel Format & Stage-Based Digital Signatures):
- Provide a 'Print / Download Time Cost PDF' button accessible at any stage of an engagement/submission, formatted cleanly to mirror the standard Excel guideline layout (Fee & Recommended Hour Computation, Job Milestone Schedule for Audit, Time Cost Breakdown by Personnel Tier, and Time Cost Breakdown by Audit Area / Section with Planned vs. Actual Hours & RM Cost).
- Dynamic Stage-Gated Signature Block:
  - Submitter Signature (Submitted By): Appears ONLY after the Executor clicks Submit (includes Submitter Name, Role/Tier, and Submission Timestamp; stays blank in Draft or Returned status).
  - Level 1 Approver Signature (Level 1 Approved By): Included for Audit submissions only and ONLY after Level 1 approval is completed. Completely exclude/omit the Level 1 Approver signature box for Accounts & Finance submissions.
  - Level 2 Approver Signature (Level 2 Approved By): Appears ONLY after Level 2 approval is completed (includes Partner Name, Timestamp, and Final Approved Fee summary).
- Provide System Admin with full user/rate management and an immutable Audit Trail.
```