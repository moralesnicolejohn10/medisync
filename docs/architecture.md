
# Architecture Overview

This document describes the architecture of the Hospital Appointment Scheduling System, including its React frontend, Express API, Supabase services, security, and development environment.

## 1. Project Structure

The project is a monolithic React/Vite application with a Node.js/Express backend and Supabase authentication and database services.

```text
it109_emfv1/
├── docs/
├── public/
├── server/
│   ├── index.js
│   └── supabase.js
├── src/
│   ├── components/
│   ├── lib/
│   │   └── api.js
│   ├── pages/
│   └── style/
├── supabase/
│   ├── functions/
│   └── migration/
├── .env.example
├── .gitignore
├── package.json
└── vite.config.js
```

The React/Vite frontend calls the same-origin Express API. Supabase clients and credentials are only used by server-side code.

## 2. High-Level System Diagram

The Hospital Appointment Scheduling System uses a monolithic web application with a server-side API connected to Supabase services.

text
+-----------------------------------+
|              Users                |
|      Patient / Doctor / Staff     |
+----------------+------------------+
                 |
                 v
+-----------------------------------+
|       React + Vite Web App        |
|     Same-origin /api requests     |
+----------------+------------------+
                 |
                 v
+-----------------------------------+
|        Node.js + Express API      |
| Auth, validation, role checks     |
| HttpOnly cookie-backed sessions  |
+----------------+------------------+
                 |
          Supabase server client
          (publishable key + user session)
                 |
          +------+------+
          |             |
          v             v
+----------------+  +-------------------+
| Supabase Auth  |  | Supabase          |
|                |  | PostgreSQL + RLS  |
| Signup / Login |  | profiles          |
| Session refresh|  | doctors           |
+----------------+  | appointments      |
                    +-------------------+

The browser sends application requests to Express only. The server uses `@supabase/ssr` to manage Supabase Auth sessions in a server-side in-memory store and makes database requests with the signed-in user's session, so existing RLS policies remain effective. The browser receives only a random HttpOnly `medisync_session` identifier; Supabase access and refresh tokens are not sent to the browser. Sessions are process-local, expire after seven days without a Supabase session update, and are invalidated when the API process restarts, so production deployments with multiple API instances need a shared session store.

## 3. Core Components

### 3.1. Frontend

*Name:* Hospital Appointment Scheduling Web Application

*Description:* The frontend provides the user interface for the system. It is built using React and Vite and allows users to access the available pages and authentication features.

Current functionality includes user registration, login, logout, and profile viewing and editing. Doctor and appointment management pages may be developed further as the project progresses.

*Technologies:* React, Vite, JavaScript, HTML, CSS

*Deployment:* Local development environment. Production hosting has not been documented as completed.

### 3.2. Backend Services

The project follows a monolithic architecture. Express provides the application's API boundary, while Supabase provides authentication and database services. Patients sign up publicly; secretaries apply separately for one available doctor and cannot use staff features until an admin approves the application.

#### 3.2.1. Supabase Authentication

*Name:* Supabase Authentication

*Description:* Supabase Auth handles identity and password verification. The Express API handles browser login/signup requests and stores session cookies as HttpOnly.

*Technologies:* Supabase Auth, `@supabase/ssr`, Node.js, and Express

*Deployment:* Hosted and managed by Supabase.

#### 3.2.2. Supabase PostgreSQL Database

*Name:* Hospital Appointment Scheduling Database

*Description:* Stores user profiles, doctor information, doctor schedules, and appointment records.

*Technologies:* PostgreSQL and Supabase

*Deployment:* Hosted and managed by Supabase.

### Staff account application and approval

1. `/signup` creates patient accounts. The separate `/staff/apply` form collects an employee ID, email, password, and an available doctor.
2. The database creates the staff account as pending. The shared `/login` page offers only Patient and Staff; it signs pending and rejected staff back out, and only approved staff can enter `/staff-dashboard`.
3. Admin accounts are provisioned privately in Supabase, never through public signup. Admins use the separate `/admin-login` page, which has no role selector and accepts only profiles with the `admin` role. The Admin portal keeps `/admin-dashboard/doctors` and `/admin-dashboard/applications` as separate pages linked from its navigation; Admins manage the doctor directory and review staff applications independently.
4. Approval and the one-to-one doctor assignment happen atomically in the `review_staff_application` database function. A doctor with a pending or approved application cannot be selected by another applicant.
5. The assigned secretary adds each available appointment as a day/start/end interval. Multiple intervals can be saved on the same weekday with different hours, and overlapping times are rejected. The patient calendar marks future dates with available slots green and dates without available slots red.

Approval email notifications are not configured yet. Applicants can try the shared login again after admin review; Supabase email confirmation may still be required if enabled for Auth. The `/admin-login` route is not a security boundary by itself; Supabase authentication and role checks provide access control.

### Supabase setup

Run migrations `002_patient_accounts.sql`, `003_protect_profile_roles.sql`, `004_staff_approval.sql`, `005_staff_doctor_workflow.sql`, `006_admin_doctor_catalog.sql`, `007_manual_availability_slots.sql`, `008_admin_doctor_delete.sql`, `009_admin_doctor_update_permissions.sql`, `010_staff_appointment_status_rpc.sql`, `011_patient_appointment_cancellation.sql`, `012_patient_appointment_list_rpc.sql`, `013_prevent_past_appointment_bookings.sql`, `014_doctor_calendar_availability.sql`, and `015_doctor_public_details.sql` in order in the Supabase SQL Editor (skip migrations already applied). Migration 007 converts existing weekly ranges into individual appointment intervals. Admins can add and edit doctor names and specializations in `/admin-dashboard/doctors`; assigned approved staff can update only the contact number and room location for their assigned doctor from the `Doctor details` staff-dashboard section. Doctors do not need Auth accounts. Migration 015 adds optional public contact and room details to doctor records and restricts staff updates to their assigned doctor. Patients can see the contact number on doctor cards and the room location and available-time link in doctor details. Staff applications are reviewed separately at `/admin-dashboard/applications`. Migration 008 enables Admin-only deletion for doctors without linked staff applications, assignments, or appointments; linked clinical and application history is retained. Migration 009 grants Admin editing only the doctor ID needed for the row filter and the doctor name/specialization columns being changed. Migration 010 authorizes staff appointment status changes through a database RPC that verifies approval, doctor assignment, and valid transitions. Migration 011 lets patients cancel their own pending or confirmed appointments through a role-checked RPC. Migration 012 lists the signed-in patient's own appointments and doctor details through a role-checked RPC. Migration 013 prevents booking past dates and times, using the Asia/Manila timezone, on both the database and booking interface. Migration 014 returns public per-day bookable slot counts for the patient calendar, excluding past slots, partial/full-day leave, and non-cancelled appointments.

### Appointment-created webhook

The Express receiver at `/webhooks/supabase/appointment-created` accepts Supabase Database Webhook `INSERT` events for `public.appointments`. It verifies the `x-medisync-webhook-secret` header using a timing-safe comparison, validates the event type and appointment UUID, and logs only the event name and appointment ID. It deliberately does not log or return patient data. Set a long random `APPOINTMENT_WEBHOOK_SECRET` in the server environment and configure a Supabase Database Webhook for the `public.appointments` table, `INSERT` event, with this HTTPS URL and custom header. Use the `x-medisync-webhook-secret` header whose value matches the server secret. Configure the deployed Express URL; Supabase cannot reach a developer's `localhost`. The receiver is inactive until its server secret and the Supabase webhook are both configured. Verify delivery through the Express logs and a `202` response. Never put the secret in frontend variables or source control.

### Authentication and server-side authorization

The frontend sends credentials to the same-origin Express API. Express calls Supabase Auth and stores the Supabase session in a server-side in-memory store; the browser receives only a random HttpOnly `medisync_session` identifier. Supabase access and refresh tokens are not sent to the browser or stored in browser storage. The `/api/auth/session` endpoint verifies the session and returns only the account role and non-secret user details needed for page routing. Protected API routes verify the user and role on every request. Sessions expire after seven days without a Supabase session update. Because this store is process-local, sessions end when the API restarts and do not work across multiple API instances without a shared production session store.

Patient signup and staff applications show a live password checklist and require at least 8 characters, lowercase and uppercase letters, a number, and a symbol. Configure the matching minimum length and password requirements in the Supabase project's Auth settings as well; frontend checks improve feedback but can be bypassed by direct API calls.

Role checks in Express support the user experience and protect API routes; database RLS policies and role-checked RPCs remain authoritative for data access and changes. The server uses the Supabase publishable key with the user's cookie-backed session rather than a service-role key for normal application requests. Mutating API requests also require a same-origin custom header; the API does not enable cross-origin access. Production must use HTTPS; cookies are marked Secure when `NODE_ENV=production`. Never put a service-role key, Google private key, or other privileged credentials in frontend code or `VITE_*` variables. The Supabase publishable key is not a secret, but this application keeps it server-side to meet the backend-only connection design.

### Shared Google Calendar

The Patient booking and My Appointment pages and the Staff appointment dashboard call the Express `/api/calendar/sync` route after a booking, cancellation, or staff status change. Express invokes the `sync-hospital-calendar` Supabase Edge Function using the authenticated server-side session. The function verifies the signed-in user and checks that the patient owns the appointment or the approved staff member is assigned to its doctor before writing to the shared calendar. Google credentials remain in Edge Function secrets, not frontend environment variables. A database action can succeed even if Calendar is unavailable; the user sees an explicit sync warning.

To deploy and configure both Edge Functions:

1. Install the Supabase CLI, run `supabase login`, then from the repository run `supabase link --project-ref YOUR_PROJECT_REF`.
2. Deploy `sync-hospital-calendar`:

   ```powershell
   supabase functions deploy sync-hospital-calendar
   ```

3. Keep JWT verification enabled. Express invokes the function with the signed-in user's access token, and the function independently validates the caller and appointment authorization. The old `verify-account-access` function is no longer called by the app; session and role checks are handled through Express.
4. For Calendar sync, enable the Google Calendar API in Google Cloud, create a service account, then share the hospital calendar with its email with permission to edit events.
5. In Supabase Dashboard, open **Edge Functions → Secrets** and add `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`, and `GOOGLE_CALENDAR_ID`. Supabase supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions as runtime variables. Keep the Google private key and service-role key out of the repository and frontend environment.
6. Confirm the project's existing database migrations have been applied. Run `npm run build`, then test Patient, approved Staff, pending Staff, and Admin login, along with a Calendar booking/status change/cancellation in a test calendar.

Create the first Admin user privately in Supabase Authentication, then assign its profile role in the SQL Editor:

```sql
UPDATE public.profiles
SET role = 'admin'
WHERE id = (
  SELECT id FROM auth.users
  WHERE lower(email) = lower('ADMIN_EMAIL')
);
```

Replace `ADMIN_EMAIL` with the Admin's email before running. Never expose the Admin password or service-role key. Admins sign in at `/admin-login` and use `/admin-dashboard/applications` for reviews or `/admin-dashboard/doctors` for doctor records. Supabase project administrators may also update a pending application's `status` in SQL Editor; the database trigger applies the decision and creates the doctor assignment atomically. App users cannot update application statuses directly.

## 4. Data Stores

### 4.1. Primary Database

*Name:* Hospital Appointment Scheduling Database

*Type:* PostgreSQL

*Purpose:* Stores the application's persistent data, including profiles, doctors, doctor schedules, and appointments.

*Key Tables:*
- profiles
- doctors
- staff_applications
- staff_doctor_assignments
- doctor_schedules
- doctor_leaves
- appointments

The main record table is appointments, which contains exactly six fields:

| Field | Type | Description |
|---|---|---|
| id | UUID | Primary key for an appointment |
| patient_id | UUID | References the patient's profile |
| doctor_id | UUID | References the doctor |
| appointment_date | DATE | Date of the appointment |
| appointment_time | TIME | Time of the appointment |
| status | TEXT | Appointment status |

The patient_id references profiles.id, and doctor_id references doctors.id.

### 4.2. Other Data Stores

*Name:* None

*Type:* Not applicable

*Purpose:* No separate cache, message queue, or additional persistent data store is currently documented. Supabase Authentication manages authentication and session functionality.

## 5. External Integrations / APIs

*Service Name:* Supabase

*Purpose:* Provides authentication and PostgreSQL database services.

*Integration Method:* The Express API uses the Supabase JavaScript SDK on the server. The browser uses same-origin HTTP requests to `/api` and does not initialize a Supabase client.

The backend reads `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from its server environment. Google Calendar is integrated through the `sync-hospital-calendar` Supabase Edge Function; its service-account credentials are stored as Edge Function secrets.

## 6. Deployment & Infrastructure

*Cloud Provider:* Supabase for managed authentication and database services; Express must be hosted on a Node.js-capable server for production.

*Key Services Used:*
- Supabase Authentication
- Supabase PostgreSQL Database
- Node.js and Express API
- React and Vite development server

*Web Application Hosting:* Production hosting is not yet documented as configured.

*CI/CD Pipeline: GitHub actions.

*Monitoring & Logging:* Supabase dashboard and available project logs may be used to inspect database and authentication activity.

## 7. Security Considerations

*Authentication:* Supabase Authentication verifies users; Express manages browser requests and HttpOnly session cookies.

*Authorization:* The application uses user roles such as patient, doctor, and staff. Access to pages and data should follow the permissions configured for each role.

*Database Security:* RLS and role-specific policies protect profiles, staff assignments, schedules, leaves, appointments, and doctor-management actions. Express uses each authenticated user's Supabase session for database calls, so those policies remain active; privileged service-role access is not used by normal API routes.

*Environment Variables:* Keep the backend `.env` at the repository root for local development and never commit it. The Vite frontend must not contain `VITE_SUPABASE_*` variables or import the Supabase client.

*Secret Management:* Normal API routes use the publishable key and the authenticated user's session, preserving RLS. A service-role key is not required by the Express API and must never be exposed in frontend code. Keep Google private credentials in Supabase Edge Function secrets.

*Data Encryption:* Supabase manages security for its hosted services. Production security settings should be verified against the actual project configuration.

## 8. Development & Testing Environment

*Local Setup Instructions:*

1. Clone the project repository.
2. Open the project folder in Visual Studio Code.
3. Install dependencies using npm install.
4. Create the root `.env` using `.env.example`; set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `PORT`. Do not add a service-role key.
5. In one terminal, run `npm run dev:api` to start Express.
6. In another terminal, run `npm run dev` to start Vite; its `/api` requests are proxied to Express.
7. Open the Vite local URL shown in the terminal. For a production-style run, build with `npm run build`, then set `$env:NODE_ENV="production"` and run `npm start` in PowerShell.

*Testing Frameworks:* Manual testing of registration, login, logout, profile access, and database connection.

*Code Quality Tools:* No additional code quality tools are documented as configured.

*Environment Requirements:* Node.js, npm, Visual Studio Code, Git, and access to the configured Supabase project.

## 9. Future Considerations / Roadmap

Potential future improvements include:

- Completing doctor management and appointment management features.
- Adding appointment booking, viewing, and cancellation workflows.
- Improving doctor availability and appointment conflict handling.
- Strengthening role-based access control.
- Adding appointment reminders or notifications.

The system will remain monolithic for this project. These improvements do not require a migration to microservices.

## 10. Project Identification

*Project Name:* Hospital Appointment Scheduling System

*Repository URL:* [Insert the actual GitHub repository URL]

*Primary Contact/Team:* Team LeWenRyl

*Date of Last Update:* 2026-10-26

## 11. Glossary / Acronyms

*Monolithic Architecture:* An architecture in which the application's features are organized within one application.

*React:* A JavaScript library for building user interfaces.

*Vite:* A development tool used to run and build the frontend application.

*Supabase:* A backend platform providing authentication and a PostgreSQL database.

*Authentication:* The process of verifying a user's identity.

*Authorization:* The process of determining what an authenticated user is allowed to access.

*RLS:* Row Level Security, a PostgreSQL feature that restricts which rows users can access or modify.

*UUID:* Universally Unique Identifier, a type used to identify database records.

*SDK:* Software Development Kit, a library that helps an application communicate with a service.