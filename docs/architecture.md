
# Architecture Overview

This document describes the architecture of the Hospital Appointment Scheduling System. It explains the project structure, system components, database, authentication, security, and development environment. This document will be updated as the project develops.

## 1. Project Structure

The project follows a monolithic architecture using React and Vite for the web application and Supabase for authentication and database services.

text
it109_emfv1/
├── public/
├── docs/
│   ├── architecture.md
|── node_modules
├── src/
│   │── components
│   │           └── SupabaseTest.jsx
│   ├── lib/
│   │   └── supabase.js
│   ├── pages/
    |        └── appointment.jsx
    |        └── doctors.jsx
    |        └── home.jsx
    |        └── login.jsx
    |        └── profile.jsx
    |        └── signup.jsx
    ├── style/
    |        └── style.css
    |app.jsx
│   |main.jsx
    |testConnection.js
├── supabase/
│   └── migrations/
│       └── 001_init.sql
├── .env/
├── .env.example
├── .gitignore
├── index.html
├── package-lock.json
├── package.json
├── README.md

This is a high-level project structure. Additional files and folders may be added as development continues. The structure should be kept consistent with the actual repository.

## 2. High-Level System Diagram

The Hospital Appointment Scheduling System uses a monolithic web application connected to Supabase services.

text
+-----------------------------------+
|              Users                |
|      Patient / Doctor / Staff     |
+----------------+------------------+
                 |
                 v
+-----------------------------------+
|       React + Vite Web App        |
|                                   |
| Login and Registration            |
| Profile and Navigation            |
| Doctor and Appointment Pages      |
+----------------+------------------+
                 |
          Supabase JS Client
                 |
          +------+------+
          |             |
          v             v
+----------------+  +-------------------+
| Supabase Auth  |  | Supabase          |
|                |  | PostgreSQL        |
| Signup         |  | profiles          |
| Login / Logout |  | doctors           |
| User Sessions  |  | doctor_schedules  |
+----------------+  | appointments      |
                    +-------------------+

The web application uses the Supabase JavaScript client to communicate with Supabase. Supabase Authentication manages user sessions, while PostgreSQL stores application data.

## 3. Core Components

### 3.1. Frontend

*Name:* Hospital Appointment Scheduling Web Application

*Description:* The frontend provides the user interface for the system. It is built using React and Vite and allows users to access the available pages and authentication features.

Current functionality includes user registration, login, logout, and profile viewing and editing. Doctor and appointment management pages may be developed further as the project progresses.

*Technologies:* React, Vite, JavaScript, HTML, CSS

*Deployment:* Local development environment. Production hosting has not been documented as completed.

### 3.2. Backend Services

The project follows a monolithic architecture. It does not currently use separate custom backend microservices. Supabase provides the managed backend services used by the application.

#### 3.2.1. Supabase Authentication

*Name:* Supabase Authentication

*Description:* Handles user registration, login, logout, and session management.

*Technologies:* Supabase Auth and Supabase JavaScript client library

*Deployment:* Hosted and managed by Supabase.

#### 3.2.2. Supabase PostgreSQL Database

*Name:* Hospital Appointment Scheduling Database

*Description:* Stores user profiles, doctor information, doctor schedules, and appointment records.

*Technologies:* PostgreSQL and Supabase

*Deployment:* Hosted and managed by Supabase.

## 4. Data Stores

### 4.1. Primary Database

*Name:* Hospital Appointment Scheduling Database

*Type:* PostgreSQL

*Purpose:* Stores the application's persistent data, including profiles, doctors, doctor schedules, and appointments.

*Key Tables:*
- profiles
- doctors
- doctor_schedules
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

*Integration Method:* Supabase JavaScript client library (SDK).

The frontend uses environment variables to configure its Supabase project connection. No other external APIs are currently documented as integrated.

## 6. Deployment & Infrastructure

*Cloud Provider:* Supabase for managed authentication and database services.

*Key Services Used:*
- Supabase Authentication
- Supabase PostgreSQL Database
- React and Vite development server

*Web Application Hosting:* Production hosting is not yet documented as configured.

*CI/CD Pipeline: GitHub actions.

*Monitoring & Logging:* Supabase dashboard and available project logs may be used to inspect database and authentication activity.

## 7. Security Considerations

*Authentication:* Supabase Authentication manages user registration, login, logout, and sessions.

*Authorization:* The application uses user roles such as patient, doctor, and staff. Access to pages and data should follow the permissions configured for each role.

*Database Security:* Row Level Security (RLS) policies are configured on the Supabase tables to restrict data access.

*Environment Variables:* The Supabase project URL and publishable key are configured through environment variables. The actual .env file must not be committed to the repository.

*Secret Management:* A Supabase service_role key must never be exposed in frontend code or committed to the repository.

*Data Encryption:* Supabase manages security for its hosted services. Production security settings should be verified against the actual project configuration.

## 8. Development & Testing Environment

*Local Setup Instructions:*

1. Clone the project repository.
2. Open the project folder in Visual Studio Code.
3. Install dependencies using npm install.
4. Create a .env file using .env.example as a reference.
5. Add the correct Supabase project URL and publishable key.
6. Start the development server using npm run dev.
7. Open the local URL shown in the terminal.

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