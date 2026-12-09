"""Pydantic request/response schemas."""

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class StudentBase(BaseModel):
    student_id: str = Field(..., min_length=1, max_length=32)
    full_name: str = Field(..., min_length=1, max_length=120)
    roll_number: str = Field(..., min_length=1, max_length=32)
    email: EmailStr
    phone: str = Field(..., min_length=3, max_length=32)
    course: str = Field(..., min_length=1, max_length=120)
    department: str = Field(..., min_length=1, max_length=120)


class StudentCreate(StudentBase):
    pass


class StudentUpdate(BaseModel):
    student_id: Optional[str] = Field(None, min_length=1, max_length=32)
    full_name: Optional[str] = Field(None, min_length=1, max_length=120)
    roll_number: Optional[str] = Field(None, min_length=1, max_length=32)
    email: Optional[EmailStr] = None
    phone: Optional[str] = Field(None, min_length=3, max_length=32)
    course: Optional[str] = Field(None, min_length=1, max_length=120)
    department: Optional[str] = Field(None, min_length=1, max_length=120)


class StudentOut(StudentBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    created_at: datetime


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=64)
    password: str = Field(..., min_length=1, max_length=128)


class SessionOut(BaseModel):
    username: str
    role: str = "Administrator"


class TokenOut(SessionOut):
    """Login response: the issued JWT plus who it belongs to."""

    access_token: str
    token_type: str = "bearer"
