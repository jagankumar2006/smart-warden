# Smart Warden — Enterprise Hostel Gate Pass & Security System

**Smart Warden** is a production-grade, role-based hostel gate pass management and campus security platform built with **React 19, Node.js, Express 5, and MySQL / TiDB Cloud**. It replaces manual paper registers with a 4-tier digital approval workflow, cryptographic QR gate verification, offline-resilient student passes, risk-based parent verification, and an auditable central ledger.

---

## Why Smart Warden? (Problem & Solution)

| Campus Challenge | Smart Warden Solution |
| :--- | :--- |
| **Paper registers & forged permissions** | 4-tier digital approval chain (`Mentor → HOD → Warden → Security`) with immutable `AuditLog` tracking and HMAC-SHA256 signed QR codes. |
| **Mentor bottleneck (60+ students/mentor)** | Risk-based triage flags overnight/late-hour/overdue-history requests as **Call Recommended**, paired with one-click **English + Tamil WhatsApp** confirmation. |
| **No mobile signal at the hostel gate** | Service Worker (`sw.js`) caches the app shell and `localStorage` caches active `APPROVED`/`EXITED`/`OVERDUE` QR passes so students can still display their pass offline. |
| **Slow dashboards over 6 months of data** | Central ledger loads **1 week** by default (`includeActive=true` preserves active cross-week passes) and fetches 6-month/custom history on demand. |

---

## Live Deployment

- **Frontend (Vercel):** [https://smart-warden.vercel.app](https://smart-warden.vercel.app)
- **Backend API (Render):** [https://smart-warden.onrender.com](https://smart-warden.onrender.com)

---

## System Architecture

```mermaid
flowchart LR
    C[React 19 + Vite PWA<br/>Vercel CDN] -->|HTTPS REST + JWT| API[Express 5 API + Socket.IO<br/>Render]
    C -->|Service Worker + localStorage| OFF[Offline QR Pass Cache]
    API -->|TLS/SSL Pool| DB[(TiDB Cloud Serverless<br/>MySQL)]
    API -->|1MB Upload Cap| CLD[Cloudinary Storage]
    API -->|Password Recovery| RES[Resend Email]
```

### Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend (`client/`)** | React 19, Vite 8 (route-level `React.lazy` code splitting), Tailwind CSS v4, Framer Motion, Lucide Icons, Zustand, React Hook Form + Zod, Recharts, `qrcode.react`, `html5-qrcode`, Service Worker (`sw.js`) |
| **Backend (`server/`)** | Node.js, Express 5, `mysql2/promise` (TLS/SSL pool + retry wrapper), Prisma 5 schema, Socket.IO 4, JWT, `bcryptjs`, Helmet, Multer + Cloudinary, Resend, Swagger |
| **Quality & Testing** | Jest (25 unit & security tests), ESLint, Prettier, Husky + `lint-staged` pre-commit hooks |

---

## Capacity & Reliability

| Metric / Layer | Capacity & Reliability Features |
| :--- | :--- |
| **Supported Users** | Designed for **500–1,500+ campus users** (~50–150 concurrent active users on Render Free tier; scales higher on paid instances) and **100,000+ indexed gate pass records** in TiDB Cloud. |
| **Database & Pool** | `mysql2` pool (`connectionLimit: 10`) with TLS/SSL and automatic retry on `PROTOCOL_CONNECTION_LOST` / `ECONNRESET`; 1-week default ledger queries + 30s throttled status sync. |
| **Offline & Availability** | Service Worker (`sw.js`) app-shell cache + `localStorage` active QR cache keep student passes viewable offline at the gate; Vercel CDN serves static assets globally. |
| **Fault & Abuse Protection** | Per-user/IP rate limiting (`trust proxy` enabled), `1 MB` upload cap (`5 MB` bulk import), Error Boundaries, and non-destructive 6-month archival (`archived_at`). |

---

## Key Enterprise Features

### 1. Strict Account Provisioning Hierarchy
Public self-registration is disabled. Accounts are provisioned strictly along organizational authority, with **bulk `.csv` / `.xlsx` import** (partial-success validation, downloadable failed-row report, default `password123` with forced first-login password change):
- **ADMIN** $\rightarrow$ creates `HOD`, `WARDEN`, `SECURITY` (cannot self-edit or self-delete)
- **HOD** $\rightarrow$ creates `MENTOR` (and views department Mentors & Students)
- **MENTOR** $\rightarrow$ creates `STUDENT` (assigned to that Mentor)

### 2. 4-Tier Outpass Lifecycle & State Machine
```
PENDING_MENTOR ──▶ PENDING_HOD ──▶ PENDING_WARDEN ──▶ APPROVED ──▶ EXITED ──▶ RETURNED
      │                 │                │               │            │
      ▼                 ▼                ▼               ▼            ▼
  REJECTED          REJECTED         REJECTED         EXPIRED      OVERDUE
```
- **Mandatory Rejection Reasons:** Every rejection at Mentor, HOD, or Warden level requires a reason ($\ge 3$ characters), enforced in both the UI modal and backend Zod validation.
- **Cryptographic QR Verification:** Warden approval generates an **HMAC-SHA256 signed QR token** verified with `crypto.timingSafeEqual`.
- **Gate Security Controls:** Security scans QR codes (`POST /api/gatepass/verify-qr`) to record exit/return timestamps and officer identity; duplicate scans, tampered QRs, expired passes, and reuse of `RETURNED` passes are blocked and logged.

### 3. Mentor Risk Triage & Bilingual Parent Confirmation
- **Risk-Based Verification:** Pending requests are automatically evaluated and badged as:
  - **Call Recommended** (overnight/multi-day leave, late-hour transit, past overdue/late-return history, or $\ge 3$ requests in 7 days).
  - **Low Risk (Routine)** for standard daytime passes with clean history.
- **One-Click Bilingual WhatsApp (`wa.me`):** Opens a pre-filled **English + தமிழ் (Tamil)** confirmation message to the student's registered parent mobile number, alongside one-click **Call Parent** clipboard copy.

### 4. Security & Performance Engineering
- **RBAC & IDOR Protection:** Every endpoint enforces JWT verification (`protect`), role checks (`authorize`), and organizational scope (`isPassInScope` by student, mentor, department, or hostel block).
- **Rate Limiting & Proxy Trust:** `app.set('trust proxy', 1)` with per-IP/per-user rate limiters on login, password recovery, and QR verification (`verify-qr` keyed by officer `userId` so shared campus Wi-Fi NAT does not block guards).
- **Upload & Export Safety:** `1 MB` upload limit for profile images and gate-pass documents (`5 MB` for bulk account imports); CSV exports neutralize formula-injection prefixes (`=`, `+`, `-`, `@`).
- **Database Indexing & Retention:** Indexed on `GatePass` (`status`, `week_key`, `out_date`, `created_at`, `student_id`) and `User` (`department`, `hostel_block`, `mentor_id`), with non-destructive 6-month archival (`archived_at`).

---

## Core API Endpoints

| Group | Endpoint | Purpose |
| :--- | :--- | :--- |
| **Auth & Accounts** | `POST /api/auth/login` | Authenticate user and return JWT + profile payload |
| | `GET/POST /api/auth/accounts` | List or create role-scoped managed accounts |
| | `POST /api/auth/accounts/import` | Bulk `.csv`/`.xlsx` account import with partial-success report |
| | `PUT /api/auth/password`, `/profile`, `/profile-picture` | Update password, contact info, or `1 MB` avatar |
| **Gate Passes** | `POST /api/gatepass` | Student creates outpass request (optional `1 MB` document) |
| | `GET /api/gatepass` | Role-scoped ledger (`period=week`, `month`, `6months`, `custom`) |
| | `PATCH /api/gatepass/:id/status` | State-machine transition (Mentor, HOD, Warden, Security) |
| | `POST /api/gatepass/verify-qr` | HMAC-SHA256 QR verification & anti-replay check |
| | `GET /api/gatepass/export` | Role-scoped CSV / `.xlsx` export (logged in `AuditLog`) |
| **Admin** | `GET/PATCH/DELETE /api/admin/users/:id` | User management (self-edit & self-delete blocked) |
| | `GET /api/admin/stats`, `/analytics`, `/audit-logs` | System metrics, charts, and audit trail |
| **Recovery** | `POST /api/recovery/forgot-password`, `/reset-password/:token` | Resend-powered password reset flow |

---

## Project Structure

```text
Smart Warden/
├── client/                     # React 19 + Vite SPA
│   ├── public/sw.js            # Push notifications & offline app-shell cache
│   └── src/
│       ├── components/         # Layout, Ledger, ExportControls, AccountManagementPanel
│       ├── layouts/            # Responsive DashboardLayout & Sidebar
│       ├── pages/              # Role dashboards (Student, Mentor, HOD, Warden, Security, Admin)
│       └── store/              # Zustand stores (Auth, Notifications, Toast)
├── server/                     # Express 5 API + Socket.IO
│   ├── prisma/schema.prisma    # Database schema & indexes
│   ├── src/
│   │   ├── config/             # Secrets & environment guards
│   │   ├── controllers/        # Auth, Admin, GatePass, PasswordRecovery
│   │   ├── middleware/         # JWT protect, RBAC authorize, rateLimit, Multer, Zod validate
│   │   ├── routes/             # API route definitions
│   │   ├── utils/              # DB pool, auditLogger, exportBuilder, importParser, notifications
│   │   └── validations/        # Zod request schemas
│   ├── tests/                  # Jest security & lifecycle test suite (25 tests)
│   └── seed.js                 # Database seed script
└── .husky/                     # Pre-commit lint-staged hooks
```

---

## Local Setup & Testing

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
- `DATABASE_URL` — TiDB Cloud / MySQL connection string
- `JWT_SECRET` — Strong signing secret (required in production)
- `FRONTEND_URL` / `CLIENT_URL` — Frontend origin for CORS and password reset links
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` — Media uploads
- `RESEND_API_KEY` — Password recovery emails

### 2. Frontend (`client/`)
```bash
cd client
npm install
npm run dev
```

### 3. Verification Commands
```bash
# Backend unit & security tests + lint
cd server && npm test && npm run lint

# Frontend lint + production build
cd client && npm run lint && npm run build
```
