# EduAdmin — Student Management System

A professional student management dashboard built with **FastAPI**, **SQLite** and a
vanilla **HTML/CSS/JS** frontend.

## Features

- **Login** — administrator sign-in that issues a JWT (httpOnly cookie for the browser, `Authorization: Bearer` for API clients); every page and API route other than the login screen requires it
- **Dashboard stats** — total students, recently added (last 7 days), departments, courses
- **Recently added students** panel with relative timestamps
- **Student table** — Student ID, Full Name, Roll Number, Email, Phone, Course, Department
- **Search** by student name or roll number (live, debounced)
- **Add / View / Update / Delete** students via modals with validation
- **Clean sidebar navigation** and a responsive layout (off-canvas sidebar + stacked table rows on mobile)
- Duplicate student ID / roll number / email protection (HTTP 409)

## Project structure

```
app/
  main.py        FastAPI app, routes, auth guard, static serving, seed data
  auth.py        Password hashing, DB-backed login, JWT issuing and verification
  database.py    SQLite engine + session
  models.py      SQLAlchemy Student and User models
  schemas.py     Pydantic schemas
static/
  login.html     Sign-in page
  index.html     Dashboard markup
  css/style.css  Styling and responsive rules
  js/app.js      Data fetching, rendering, modals, search
requirements.txt
```

## Run

```bash
python -m venv .venv
.venv\Scripts\activate      # Windows
# source .venv/bin/activate  # macOS / Linux
pip install -r requirements.txt
uvicorn app.main:app --reload
```

The project ships `.vscode/settings.json` and `pyrightconfig.json`, both pointing
at `.venv`, so the editor resolves FastAPI, SQLAlchemy and Pydantic instead of
flagging them as missing imports. Select `.venv\Scripts\python.exe` as the
interpreter (or reopen the folder) if your editor still shows import errors.

Open http://127.0.0.1:8000 and sign in with **admin / admin123**. Accounts and
their salted PBKDF2 password hashes live in the `users` table of `students.db`;
the table is created with that one account the first time the app starts, and
`ADMIN_USERNAME` / `ADMIN_PASSWORD` only control what that first account is:

```bash
ADMIN_USERNAME=your-user ADMIN_PASSWORD=your-password SECRET_KEY=some-long-random-string uvicorn app.main:app --reload
```

Changing those variables later does not reset an existing password — update the
row in `users` (set `password_hash` to the output of
`python -c "from app.auth import hash_password; print(hash_password('new-pass'))"`)
to change it.

Tokens are HS256-signed JWTs (`sub`, `role`, `iat`, `exp`, 8 hour lifetime), so
the signing key matters: set `SECRET_KEY` in production. If it is not set, a
random key is generated once and stored in `.secret_key` (git-ignored) so tokens
survive restarts. Without a valid token, requests are redirected to `/login` and
API calls return `401`. For scripting, send the `access_token` from the login
response as `Authorization: Bearer <token>`:

```bash
TOKEN=$(curl -s -X POST http://127.0.0.1:8000/api/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"admin123"}' | python -c 'import json,sys; print(json.load(sys.stdin)["access_token"])')
curl -s http://127.0.0.1:8000/api/students -H "Authorization: Bearer $TOKEN"
```

The SQLite database `students.db` is created on the
first start with six demo students and one dashboard user. Demo data is only
inserted when the database is created, so deletions stick across restarts;
delete `students.db` to start fresh with the demo set again.

If the dashboard ever looks out of date, hard-reload the page (Ctrl+Shift+R):
the API is served with `Cache-Control: no-store`, so a reload always shows what
is actually in the database.

Interactive API docs: http://127.0.0.1:8000/docs

## API

| Method | Endpoint                 | Description                          |
| ------ | ------------------------ | ------------------------------------ |
| POST   | `/api/login`             | Sign in; returns `access_token` JWT  |
| POST   | `/api/logout`            | Sign out, clearing the token cookie  |
| GET    | `/api/session`           | Currently signed-in username         |
| GET    | `/api/students?search=`  | List students (filter by name/roll)  |
| GET    | `/api/students/{id}`     | Get one student                      |
| POST   | `/api/students`          | Create a student                     |
| PUT    | `/api/students/{id}`     | Update a student                     |
| DELETE | `/api/students/{id}`     | Delete a student                     |
| GET    | `/api/stats`             | Dashboard statistics                 |
