"""Student Management System - FastAPI application."""

from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import func, inspect, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import Base, SessionLocal, engine, get_db
from app.models import Student
from app.schemas import StudentCreate, StudentOut, StudentUpdate

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"

SEED_STUDENTS = [
    ("STU-1001", "Aarav Sharma", "CS-2101", "aarav.sharma@example.com", "+1 555 0101", "B.Sc Computer Science", "Computer Science"),
    ("STU-1002", "Emily Johnson", "EE-2102", "emily.johnson@example.com", "+1 555 0102", "B.E Electrical Engineering", "Electrical Engineering"),
    ("STU-1003", "Liam Patel", "ME-2103", "liam.patel@example.com", "+1 555 0103", "B.E Mechanical Engineering", "Mechanical Engineering"),
    ("STU-1004", "Sofia Martinez", "BA-2104", "sofia.martinez@example.com", "+1 555 0104", "B.A Business Administration", "Business"),
    ("STU-1005", "Noah Chen", "DS-2105", "noah.chen@example.com", "+1 555 0105", "B.Sc Data Science", "Computer Science"),
    ("STU-1006", "Olivia Brown", "BIO-2106", "olivia.brown@example.com", "+1 555 0106", "B.Sc Biology", "Life Sciences"),
]


def seed_database() -> None:
    """Insert demo students only when the students table was just created."""
    with SessionLocal() as db:
        now = datetime.now(timezone.utc)
        for index, (student_id, name, roll, email, phone, course, dept) in enumerate(
            SEED_STUDENTS
        ):
            db.add(
                Student(
                    student_id=student_id,
                    full_name=name,
                    roll_number=roll,
                    email=email,
                    phone=phone,
                    course=course,
                    department=dept,
                    # Stagger the creation dates so "recently added" is meaningful.
                    created_at=now - timedelta(days=index * 3),
                )
            )
        db.commit()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # The table is created once. Seeding is tied to that creation, not to the
    # row count, so students deleted by the user stay deleted after a restart.
    is_new_database = not inspect(engine).has_table(Student.__tablename__)
    Base.metadata.create_all(bind=engine)
    if is_new_database:
        seed_database()
    yield


app = FastAPI(title="Student Management System", version="1.0.0", lifespan=lifespan)


@app.middleware("http")
async def disable_api_caching(request, call_next):
    """Keep the dashboard from showing a cached copy of stale student data."""
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
        response.headers["Pragma"] = "no-cache"
    return response


@app.get("/api/students", response_model=list[StudentOut])
def list_students(
    search: str | None = Query(None, description="Search by name or roll number"),
    db: Session = Depends(get_db),
):
    stmt = select(Student)
    if search and search.strip():
        term = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Student.full_name.ilike(term),
                Student.roll_number.ilike(term),
            )
        )
    stmt = stmt.order_by(Student.created_at.desc(), Student.id.desc())
    return db.scalars(stmt).all()


@app.get("/api/students/{student_pk}", response_model=StudentOut)
def get_student(student_pk: int, db: Session = Depends(get_db)):
    student = db.get(Student, student_pk)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    return student


@app.post("/api/students", response_model=StudentOut, status_code=201)
def create_student(payload: StudentCreate, db: Session = Depends(get_db)):
    student = Student(**payload.model_dump())
    db.add(student)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="A student with this student ID, roll number or email already exists",
        )
    db.refresh(student)
    return student


@app.put("/api/students/{student_pk}", response_model=StudentOut)
def update_student(
    student_pk: int, payload: StudentUpdate, db: Session = Depends(get_db)
):
    student = db.get(Student, student_pk)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    for field, value in payload.model_dump(exclude_unset=True, exclude_none=True).items():
        setattr(student, field, value)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="A student with this student ID, roll number or email already exists",
        )
    db.refresh(student)
    return student


@app.delete("/api/students/{student_pk}", status_code=204)
def delete_student(student_pk: int, db: Session = Depends(get_db)):
    student = db.get(Student, student_pk)
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    db.delete(student)
    db.commit()


@app.get("/api/stats")
def get_stats(db: Session = Depends(get_db)):
    week_ago = datetime.now(timezone.utc) - timedelta(days=7)
    total = db.scalar(select(func.count()).select_from(Student)) or 0
    recent = (
        db.scalar(
            select(func.count()).select_from(Student).where(Student.created_at >= week_ago)
        )
        or 0
    )
    departments = (
        db.scalar(select(func.count(func.distinct(Student.department)))) or 0
    )
    courses = db.scalar(select(func.count(func.distinct(Student.course)))) or 0
    return {
        "total_students": total,
        "recent_students": recent,
        "total_departments": departments,
        "total_courses": courses,
    }


@app.get("/", include_in_schema=False)
def index():
    return FileResponse(STATIC_DIR / "index.html")


app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
