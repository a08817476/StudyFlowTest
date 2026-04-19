StudyFlow (Web)

Web app for study planning: schedule sync, deadlines, calendar, profile, friends.

Tech
- Backend: Node.js + Express + PostgreSQL
- Frontend: plain HTML/CSS/JS (no framework)

==============================================================================
Quick Start (new machine)
==============================================================================

Prerequisites
- Node.js (LTS recommended)
- PostgreSQL (local or remote)

1) Install dependencies
Open a terminal in the `project/` folder:

  cd project
  npm install

2) Create the database (manually)
You create the DB yourself (the script does NOT create databases).
Example (psql):

  CREATE DATABASE "StudyFloww";

3) Configure DB connection
Option A (simplest): edit:
  project/server/db.js

Set your values:
- host
- port
- user
- password
- database

Option B (without changing code): set environment variables supported by node-postgres:
- PGHOST
- PGPORT
- PGUSER
- PGPASSWORD
- PGDATABASE
(or DATABASE_URL)

4) Create tables
Schema file:
  project/db/schema.sql

Init command (idempotent, safe to re-run):

  npm run db:init

5) Start the server

  npm start

Open in browser:
- http://localhost:3000

==============================================================================
Project Layout
==============================================================================

project/
  server/
    db.js               # PostgreSQL connection pool
    server.js           # Express entrypoint
    routes/             # API routes
  db/
    schema.sql          # DB schema (tables only)
  scripts/
    init-db.js          # Creates tables in an existing DB
  view/                 # Frontend (HTML/CSS/JS)

