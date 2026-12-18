# Smart Warden — Digital Hostel Gate Pass System

**Smart Warden** is a full-stack, role-based hostel gate pass management system for educational institutions. It replaces manual paper registers with a 4-tier digital approval workflow, tamper-resistant QR gate verification, a centralized outpass ledger, and role-scoped reporting.

---

## Live Deployment

- **Frontend:** [https://smart-warden.vercel.app](https://smart-warden.vercel.app)
- **Backend API:** [https://smart-warden.onrender.com](https://smart-warden.onrender.com)

---

## Technology Stack

### Frontend (`client/`)
- **Framework:** React 19 + Vite
- **Styling & Design System:** Tailwind CSS v4, **Public Sans** typography, neutral charcoal + teal/emerald palette, Lucide icons
- **State & Forms:** Zustand, React Hook Form + Zod
- **Charts & QR:** Recharts, `qrcode.react`, `html5-qrcode`
- **Hosting:** Vercel

### Backend (`server/`)
- **Runtime & Framework:** Node.js + Express 5
- **Database & ORM:** MySQL-compatible **TiDB Cloud (Serverless)** with TLS/SSL, Prisma ORM + `mysql2`
- **Real-Time & Auth:** Socket.IO, JWT, `bcryptjs`
- **Exports & Storage:** Native CSV & OOXML Excel (`.xlsx`) builder, Cloudinary (uploads)
- **Hosting:** Render

---

## Role-Based Access Control (6 Roles)

1. **STUDENT**
   - Submit gate pass requests with **Out Time**, **Expected In Time**, reason, and optional supporting document.
   - Track real-time status (`Pending Mentor`, `Pending HOD`, `Pending Warden`, `Approved`, `Checked Out`, `Returned`, `Expired`, `Overdue`, `Rejected` with rejection reason).
   - View server-verified QR code upon final Warden approval and export personal pass history (CSV / `.xlsx`).

2. **MENTOR (Class Incharge)**
   - First-level review for assigned students (~60–65 students per mentor).
   - Forward approved requests to HOD (`PENDING_HOD`) or reject with a mandatory rejection reason.

3. **HOD (Head of Department)**
   - Department-scoped review for mentor-approved passes.
   - Forward to Warden (`PENDING_WARDEN`) or reject with a mandatory rejection reason.

4. **WARDEN**
   - Hostel-block-scoped final approval (`APPROVED`) with automatic generation of an **HMAC-SHA256 signed QR token**.
   - Access the **Central Outpass Ledger**, inspect per-pass **Audit History**, and perform authorized timing updates (`PATCH /api/gatepass/:id/timings`).

5. **SECURITY**
   - Scan student QR codes via camera or manual lookup—every scan is verified against the backend (`POST /api/gatepass/verify-qr`).
   - Record actual exit and return timestamps with Security Officer identity; duplicate scans, QR reuse, and expired/unauthorized passes are blocked and logged.
   - Access the **Central Outpass Ledger** (gate-authorized statuses).

6. **ADMIN**
   - Manage users, assign `MENTOR` / `HOD` / `WARDEN` / `SECURITY` / `ADMIN` roles, and assign students to Mentors.
   - Manage departments and hostel blocks, view system analytics and audit logs, export reports, and archive records older than 6 months (`POST /api/gatepass/archive-old`).

---

## Outpass Lifecycle & Data Management

- **Approval & Transit Flow:**
  `PENDING_MENTOR` → `PENDING_HOD` → `PENDING_WARDEN` → `APPROVED` → `EXITED` (Checked Out) → `RETURNED`
  *(Automatically synchronized to `EXPIRED` if unexited past expected return time, or `OVERDUE` if checked out past expected return time.)*
- **Weekly Structure & Retention:**
  Every pass stores an ISO `week_key` (e.g. `2026-W51`) alongside full transaction timestamps, with a 6-month active window and non-destructive archival (`archived_at`).
- **Role-Scoped Exports:**
  All 6 roles can filter by week, month, 6-month window, or custom date range and export their respective ledger as **CSV** or **Excel (`.xlsx`)**. Every export is recorded in `AuditLog`.

---

## Local Setup

### 1. Backend (`server/`)
```bash
cd server
npm install
npx prisma generate
npx prisma db push
node seed.js
npm run dev
```

Required `server/.env` variables:
- `DATABASE_URL` (TiDB Cloud / MySQL connection string)
- `JWT_SECRET`
- `CLIENT_URL`
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (optional for file uploads)

### 2. Frontend (`client/`)
```bash
cd client
npm install
npm run dev
```
