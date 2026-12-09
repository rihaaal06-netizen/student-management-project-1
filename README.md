# EduAdmin — Student Management System

A professional student management dashboard built with **FastAPI**, **SQLite** and a
vanilla **HTML/CSS/JS** frontend.

## Features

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
  main.py        FastAPI app, routes, static serving, seed data
  database.py    SQLite engine + session
  models.py      SQLAlchemy Student model
  schemas.py     Pydantic schemas
static/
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

Open http://127.0.0.1:8000. The SQLite database `students.db` is created on the
first start with six demo students. Demo data is only inserted when the file is
created, so deletions stick across restarts; delete `students.db` to start
fresh with the demo set again.

If the dashboard ever looks out of date, hard-reload the page (Ctrl+Shift+R):
the API is served with `Cache-Control: no-store`, so a reload always shows what
is actually in the database.

Interactive API docs: http://127.0.0.1:8000/docs

## API

| Method | Endpoint                 | Description                          |
| ------ | ------------------------ | ------------------------------------ |
| GET    | `/api/students?search=`  | List students (filter by name/roll)  |
| GET    | `/api/students/{id}`     | Get one student                      |
| POST   | `/api/students`          | Create a student                     |
| PUT    | `/api/students/{id}`     | Update a student                     |
| DELETE | `/api/students/{id}`     | Delete a student                     |
| GET    | `/api/stats`             | Dashboard statistics                 |
