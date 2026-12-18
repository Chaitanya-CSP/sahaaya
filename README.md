# SAHAAYA

**Human-Centred Crash Alert & Emergency Response Coordination Platform**

> *Technology may detect the emergency. Humanity makes the difference.*

SAHAAYA is a responsive, mobile-first public-safety proof of concept designed to help citizens report road emergencies with consent-based GPS location, manage trusted contacts, test a transparent rule-based crash-detection prototype, and coordinate demo responses through role-protected Responder and Admin dashboards.

---

## Honest Capability Statement

SAHAAYA is currently a **proof of concept / hackathon demonstration**. It does **not**:
- Dispatch ambulances or contact hospitals.
- Connect to India's 112 or any government emergency service (it only provides a direct `tel:112` phone shortcut).
- Send real SMS/WhatsApp alerts to trusted contacts.
- Provide certified or medical-grade automatic crash detection.
- Guarantee continuous background sensor monitoring inside a web browser.

---

## Feature Status

### Implemented
- **Citizen App (`src/App.jsx`)**
  - Supabase Auth: signup (with `full_name`), email verification flow, login, session restore, safe logout.
  - Manual demo SOS with confirmation dialog, GPS capture + accuracy (`latitude`, `longitude`, `location_accuracy`), graceful handling when GPS is denied/unavailable, incident reference, status display, and cancellation.
  - Restores active `pending` incident on page refresh.
  - **Recent incidents** history with expandable details, status badges, external OpenStreetMap links, and cancel action.
  - **Trusted contacts** CRUD (add, edit, delete) with 10-digit mobile validation.
  - Direct India `112` call shortcut (`tel:112`).
  - Browser online/offline connectivity indicator.
- **Interactive Maps (`src/components/IncidentMap.jsx`)**
  - Real **Leaflet + OpenStreetMap** maps with accuracy radius circles and safe popups.
- **Responder Dashboard (`src/components/ResponderDashboard.jsx`)**
  - Lazy-loaded, role-gated (`responder` + `verified = true`, or `admin`).
  - Live incoming incidents via **Supabase Realtime**.
  - Search & filters (status, priority, Ref ID/description).
  - Incident acknowledgement, responder assignment (`incident_assignments`), status updates & resolution notes (`incident_updates`), activity timeline, and responder availability status.
- **Admin Dashboard (`src/components/AdminDashboard.jsx`)**
  - Lazy-loaded, strictly `admin`-only.
  - Live database metrics (citizens, total/pending/acknowledged/resolved incidents).
  - Honest operational analytics (GPS acquisition rate, average acknowledgement & resolution times calculated from database timestamps).
  - Live system health indicators (network, Supabase query latency, audit log access).
  - Responder verification & creation, user role management, incident monitoring, and append-only `audit_logs` viewer.
- **Crash Detection Prototype (`src/components/CrashDetectionPanel.jsx`)**
  - Transparent, configurable rule-based signal scoring (`peak acceleration`, `deceleration`, `tilt`, `repeated hits`).
  - Browser `DeviceMotionEvent` / `DeviceOrientationEvent` listener (with iOS permission support).
  - Countdown confirmation modal with **"I'm OK — Cancel false alarm"** flow.
  - Confirmed demo incidents save readings to `sensor_events`.

### Simulated (Demo Only)
- SOS incident submission creates database records only (no real emergency dispatch).
- Crash detection simulator buttons generate labeled test signal events (`SIMULATED`).

### Planned / Future Architecture
- **Native Android App:** Foreground service for reliable background accelerometer/motion monitoring and Firebase Cloud Messaging (FCM) push notifications.
- **Hospital Integration (Module E):** Verified hospital directory (`hospitals` table), availability APIs, consent-based incident sharing, and authorized hospital dashboard.
- **Authorized Emergency Integrations:** Verified connections with public-safety agencies and SMS/notification gateways after approvals.
- **AI Decision Support:** Multi-sensor anomaly classification trained on labeled test datasets (supporting human responders, never replacing them).

---

## Architecture Overview

```mermaid
flowchart LR
    Citizen["Citizen Browser / Mobile"] -->|"Supabase Auth + RLS"| Supa["Supabase (PostgreSQL + Realtime)"]
    Responder["Verified Responder Dashboard"] -->|"RLS-Protected Queries + Realtime"| Supa
    Admin["Admin Dashboard"] -->|"Admin-Only Policies + Audit Logs"| Supa
    Citizen -->|"Tiles Only"| OSM["Leaflet + OpenStreetMap"]
    Responder -->|"Tiles Only"| OSM
    FutureHosp["Future: Verified Hospitals"] -.->|"Planned API"| Supa
```

---

## Database Schema (PostgreSQL / Supabase)

- `profiles` — User identity & `role` (`citizen`, `responder`, `admin`). Default `citizen`. Trigger blocks self-promotion.
- `emergency_contacts` — Citizen-owned trusted contacts (`user_id` RLS).
- `incidents` — Reports with `status`, `source`, `priority`, `latitude`, `longitude`, `location_accuracy`, `description`, timestamps.
- `sensor_events` — Trigger readings linked to confirmed crash-detection demo incidents.
- `responders` — Responder metadata, `availability`, and `verified` flag. Trigger blocks self-verification.
- `incident_assignments` — Responder assignment history.
- `incident_updates` — Status transitions & resolution notes timeline.
- `audit_logs` — Append-only automatic audit trail (admin-only read, no raw GPS/phone data logged).

---

## Local Setup (Windows PowerShell)

1. Install dependencies:
   ```powershell
   cd C:\Users\asus\sahaaya
   npm install
   ```

2. Create `.env.local` (never commit this file — ignored by `.gitignore`):
   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
   ```
   > Never place a Supabase `service_role` key in frontend code.

3. Start the dev server:
   ```powershell
   npm run dev
   ```

4. Run lint and production build:
   ```powershell
   npm run lint
   npm run build
   ```

---

## Promoting Test Responder & Admin Accounts

For security, users cannot promote themselves in the browser. Use **Supabase Dashboard → SQL Editor**:

```sql
-- Promote a responder
UPDATE public.profiles SET role = 'responder' WHERE LOWER(email) = LOWER('responder@example.com');
INSERT INTO public.responders (user_id, name, organization, availability, verified)
SELECT id, COALESCE(full_name, 'Demo Responder'), 'SAHAAYA Pilot Response Team', 'available', true
FROM public.profiles WHERE LOWER(email) = LOWER('responder@example.com')
ON CONFLICT (user_id) DO UPDATE SET verified = true;

-- Promote an admin
UPDATE public.profiles SET role = 'admin' WHERE LOWER(email) = LOWER('admin@example.com');
```

---

## Git & Deployment (Vercel)

```powershell
cd C:\Users\asus\sahaaya
git init
git add .
git commit -m "Initial SAHAAYA platform"
```

Push to GitHub, then import the repository in **Vercel**:
- Framework Preset: **Vite**
- Build Command: `npm run build`
- Output Directory: `dist`
- Environment Variables: add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.

---

## Tech Stack

- **Frontend:** React 19, Vite 8, CSS
- **Backend:** Supabase (PostgreSQL, Auth, Row Level Security, Realtime)
- **Maps:** Leaflet + OpenStreetMap
- **Linting:** ESLint 10
