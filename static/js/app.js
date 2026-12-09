/* ============================================================
   EduAdmin — dashboard logic
   ============================================================ */

const API = "/api";

const state = {
  students: [],       // students matching the current search
  allStudents: [],    // full list (for recent + stats)
  search: "",
  pendingDelete: null,
  editingId: null,
  viewingId: null,
};

const $ = (sel, root = document) => root.querySelector(sel);

const els = {
  table: $(".table"),
  tableBody: $("#tableBody"),
  emptyState: $("#emptyState"),
  emptyText: $("#emptyText"),
  loadingState: $("#loadingState"),
  resultCount: $("#resultCount"),
  navCount: $("#navCount"),
  searchInput: $("#searchInput"),
  searchClear: $("#searchClear"),
  recentGrid: $("#recentGrid"),
  formModal: $("#formModal"),
  viewModal: $("#viewModal"),
  deleteModal: $("#deleteModal"),
  studentForm: $("#studentForm"),
  formError: $("#formError"),
  formTitle: $("#formTitle"),
  formSub: $("#formSub"),
  formSubmit: $("#formSubmit"),
  viewBody: $("#viewBody"),
  deleteName: $("#deleteName"),
  toasts: $("#toasts"),
  app: $(".app"),
  userName: $("#sidebarUserName"),
  userRole: $("#sidebarUserRole"),
  userAvatar: $(".sidebar-footer .avatar"),
  logoutBtn: $("#logoutBtn"),
};

const FIELDS = ["student_id", "full_name", "roll_number", "email", "phone", "course", "department"];

/* ------------------------------ Helpers ------------------------------ */

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

function initials(name) {
  return String(name || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function colorClass(key) {
  const seed = String(key ?? "");
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) % 9973;
  return `avatar-c${(hash % 6) + 1}`;
}

function parseDate(iso) {
  // SQLite stores naive UTC timestamps; mark them as UTC so the browser
  // converts them to the local timezone correctly.
  const hasZone = /[zZ]$|[+-]\d{2}:?\d{2}$/.test(String(iso));
  return new Date(hasZone ? iso : `${iso}Z`);
}

function relativeTime(iso) {
  const date = parseDate(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const diff = Date.now() - date.getTime();
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diff < minute) return "Just now";
  if (diff < hour) return `${Math.floor(diff / minute)}m ago`;
  if (diff < day) return `${Math.floor(diff / hour)}h ago`;
  if (diff < 7 * day) return `${Math.floor(diff / day)}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function formatDate(iso) {
  const date = parseDate(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function errorMessage(payload, fallback) {
  if (!payload) return fallback;
  if (typeof payload.detail === "string") return payload.detail;
  if (Array.isArray(payload.detail) && payload.detail.length) {
    return payload.detail
      .map((item) => {
        const field = Array.isArray(item.loc) ? item.loc[item.loc.length - 1] : "";
        return field ? `${field.replaceAll("_", " ")}: ${item.msg}` : item.msg;
      })
      .join(" · ");
  }
  return fallback;
}

async function api(path, options = {}) {
  const res = await fetch(API + path, {
    // Always hit the database: a cached GET here is what makes an edit look
    // like it was never saved.
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (res.status === 401) {
    // The session cookie is gone or expired — send the user back to log in.
    window.location.replace("/login");
    throw new Error("Your session has expired. Please sign in again.");
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const error = new Error(errorMessage(data, `Request failed (${res.status})`));
    error.status = res.status;
    throw error;
  }
  return data;
}

function toast(message, type = "success") {
  const node = document.createElement("div");
  node.className = `toast ${type}`;
  node.innerHTML = `<svg><use href="#i-${type === "error" ? "alert" : "check"}"/></svg><span>${esc(message)}</span>`;
  els.toasts.appendChild(node);
  setTimeout(() => {
    node.classList.add("hide");
    setTimeout(() => node.remove(), 260);
  }, 3200);
}

/* ------------------------------ Rendering ---------------------------- */

function renderStats(stats) {
  $("#statTotal").textContent = stats.total_students;
  $("#statRecent").textContent = stats.recent_students;
  $("#statDepts").textContent = stats.total_departments;
  $("#statCourses").textContent = stats.total_courses;
  els.navCount.textContent = stats.total_students;
}

function renderRecent() {
  const recent = state.allStudents.slice(0, 4);
  if (!recent.length) {
    els.recentGrid.innerHTML = `<p class="panel-sub" style="padding: 6px 2px">No students added yet.</p>`;
    return;
  }
  els.recentGrid.innerHTML = recent
    .map(
      (s) => `
      <button class="recent-card" type="button" data-view="${s.id}" style="text-align:left">
        <div class="avatar ${colorClass(s.student_id)}">${esc(initials(s.full_name))}</div>
        <div class="recent-info">
          <div class="recent-name">${esc(s.full_name)}</div>
          <div class="recent-meta">${esc(s.department)} · ${esc(s.roll_number)}</div>
          <div class="recent-time"><svg><use href="#i-clock"/></svg>${esc(relativeTime(s.created_at))}</div>
        </div>
      </button>`
    )
    .join("");
}

function renderTable() {
  const students = state.students;
  els.resultCount.textContent = students.length;
  els.table.style.display = students.length ? "" : "none";

  if (!students.length) {
    els.tableBody.innerHTML = "";
    els.emptyState.hidden = false;
    els.emptyText.textContent = state.search
      ? `No results for “${state.search}”. Try a different name or roll number.`
      : "Add your first student to get started.";
    return;
  }

  els.emptyState.hidden = true;
  els.tableBody.innerHTML = students
    .map(
      (s) => `
    <tr>
      <td data-label="Student ID"><span class="cell-id">${esc(s.student_id)}</span></td>
      <td data-label="Full Name">
        <div class="cell-name">
          <div class="avatar ${colorClass(s.student_id)}">${esc(initials(s.full_name))}</div>
          <div class="name-text">${esc(s.full_name)}</div>
        </div>
      </td>
      <td data-label="Roll Number">${esc(s.roll_number)}</td>
      <td data-label="Email" class="cell-email"><a href="mailto:${esc(s.email)}">${esc(s.email)}</a></td>
      <td data-label="Phone" class="cell-phone"><a href="tel:${esc(s.phone)}">${esc(s.phone)}</a></td>
      <td data-label="Course" class="cell-course" title="${esc(s.course)}">${esc(s.course)}</td>
      <td data-label="Department"><span class="badge">${esc(s.department)}</span></td>
      <td data-label="Actions" class="td-actions">
        <div class="row-actions">
          <button class="action-btn view" type="button" title="View student" data-view="${s.id}">
            <svg><use href="#i-eye"/></svg>
          </button>
          <button class="action-btn edit" type="button" title="Update student" data-edit="${s.id}">
            <svg><use href="#i-pencil"/></svg>
          </button>
          <button class="action-btn delete" type="button" title="Delete student" data-delete="${s.id}">
            <svg><use href="#i-trash"/></svg>
          </button>
        </div>
      </td>
    </tr>`
    )
    .join("");
}

/* ------------------------------- Loading ----------------------------- */

async function loadStudents() {
  const query = state.search ? `?search=${encodeURIComponent(state.search)}` : "";
  state.students = await api(`/students${query}`);
  renderTable();
}

async function loadAll() {
  const [stats, students] = await Promise.all([api("/stats"), api("/students")]);
  renderStats(stats);
  state.allStudents = students;
  renderRecent();
  if (!state.search) {
    state.students = students;
    renderTable();
  } else {
    await loadStudents();
  }
}

async function refresh() {
  try {
    await loadAll();
  } catch (err) {
    toast(err.message || "Could not load data", "error");
  }
}

/* -------------------------------- Search ----------------------------- */

let searchTimer;
els.searchInput.addEventListener("input", (event) => {
  const value = event.target.value;
  els.searchInput.closest(".search-wrap").classList.toggle("has-value", value.length > 0);
  clearTimeout(searchTimer);
  searchTimer = setTimeout(async () => {
    state.search = value.trim();
    try {
      await loadStudents();
    } catch (err) {
      toast(err.message || "Search failed", "error");
    }
  }, 220);
});

els.searchClear.addEventListener("click", () => {
  els.searchInput.value = "";
  els.searchInput.closest(".search-wrap").classList.remove("has-value");
  state.search = "";
  els.searchInput.focus();
  loadStudents().catch((err) => toast(err.message, "error"));
});

/* -------------------------------- Modals ----------------------------- */

function openModal(modal) {
  modal.classList.add("open");
  document.body.classList.add("modal-open");
}

function closeModal(modal) {
  modal.classList.remove("open");
  if (!$(".modal.open")) document.body.classList.remove("modal-open");
}

// Delegated so close buttons inside dynamically rendered content also work.
document.addEventListener("click", (event) => {
  const btn = event.target.closest("[data-close]");
  if (!btn) return;
  const modal = document.getElementById(btn.dataset.close);
  if (modal) closeModal(modal);
});

document.querySelectorAll(".modal").forEach((modal) => {
  modal.addEventListener("mousedown", (event) => {
    if (event.target === modal) closeModal(modal);
  });
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  const open = $(".modal.open");
  if (open) closeModal(open);
});

/* ----------------------------- Add / Edit ---------------------------- */

function openForm(student = null) {
  state.editingId = student ? student.id : null;
  els.formTitle.textContent = student ? "Update Student" : "Add Student";
  els.formSub.textContent = student
    ? "Edit the details and save your changes"
    : "Fill in the student details below";
  els.formSubmit.textContent = student ? "Save Changes" : "Save Student";
  els.formError.hidden = true;

  FIELDS.forEach((field) => {
    const input = document.getElementById(field);
    input.value = student ? student[field] : "";
    input.classList.remove("invalid");
  });
  $("#studentPk").value = student ? student.id : "";

  openModal(els.formModal);
  setTimeout(() => document.getElementById("student_id").focus(), 60);
}

document.querySelectorAll('[data-action="add"]').forEach((btn) =>
  btn.addEventListener("click", () => openForm())
);

els.studentForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  els.formError.hidden = true;

  const payload = {};
  let valid = true;
  FIELDS.forEach((field) => {
    const input = document.getElementById(field);
    const value = input.value.trim();
    payload[field] = value;
    input.classList.toggle("invalid", !value);
    if (!value) valid = false;
  });

  if (!valid) {
    els.formError.textContent = "Please fill in every field.";
    els.formError.hidden = false;
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
    document.getElementById("email").classList.add("invalid");
    els.formError.textContent = "Please enter a valid email address.";
    els.formError.hidden = false;
    return;
  }

  const editing = state.editingId;
  els.formSubmit.disabled = true;
  els.formSubmit.textContent = "Saving…";

  try {
    if (editing) {
      await api(`/students/${editing}`, { method: "PUT", body: JSON.stringify(payload) });
      toast("Student updated successfully");
    } else {
      await api("/students", { method: "POST", body: JSON.stringify(payload) });
      toast("Student added successfully");
    }
    closeModal(els.formModal);
    await refresh();
  } catch (err) {
    els.formError.textContent = err.message || "Something went wrong.";
    els.formError.hidden = false;
  } finally {
    els.formSubmit.disabled = false;
    els.formSubmit.textContent = editing ? "Save Changes" : "Save Student";
  }
});

/* -------------------------------- View ------------------------------- */

function openView(student) {
  state.viewingId = student.id;
  els.viewBody.innerHTML = `
    <div class="profile-head">
      <div class="avatar">${esc(initials(student.full_name))}</div>
      <div>
        <div class="profile-name">${esc(student.full_name)}</div>
        <div class="profile-id">${esc(student.student_id)} · ${esc(student.roll_number)}</div>
      </div>
    </div>
    <div class="detail-grid">
      <div class="detail"><div class="detail-label">Email</div><div class="detail-value">${esc(student.email)}</div></div>
      <div class="detail"><div class="detail-label">Phone</div><div class="detail-value">${esc(student.phone)}</div></div>
      <div class="detail"><div class="detail-label">Department</div><div class="detail-value">${esc(student.department)}</div></div>
      <div class="detail"><div class="detail-label">Course</div><div class="detail-value">${esc(student.course)}</div></div>
      <div class="detail detail-full"><div class="detail-label">Enrolled On</div><div class="detail-value">${esc(formatDate(student.created_at))}</div></div>
    </div>
    <div class="modal-actions">
      <button class="btn btn-ghost" type="button" data-close="viewModal">Close</button>
      <button class="btn btn-primary" type="button" id="viewEditBtn">
        <svg><use href="#i-pencil"/></svg><span>Update Student</span>
      </button>
    </div>`;

  $("#viewEditBtn").addEventListener("click", () => {
    closeModal(els.viewModal);
    openForm(student);
  });
  openModal(els.viewModal);
}

/* ------------------------------- Delete ------------------------------ */

function openDelete(student) {
  state.pendingDelete = student;
  els.deleteName.textContent = student.full_name;
  openModal(els.deleteModal);
}

$("#confirmDelete").addEventListener("click", async (event) => {
  const student = state.pendingDelete;
  if (!student) return;
  const btn = event.currentTarget;
  btn.disabled = true;
  btn.textContent = "Deleting…";
  try {
    await api(`/students/${student.id}`, { method: "DELETE" });
    closeModal(els.deleteModal);
    state.pendingDelete = null;
    if (state.viewingId === student.id) closeModal(els.viewModal);
    toast("Student deleted");
    await refresh();
  } catch (err) {
    toast(err.message || "Could not delete student", "error");
  } finally {
    btn.disabled = false;
    btn.textContent = "Delete Student";
  }
});

/* ---------------------------- Event delegation ----------------------- */

document.addEventListener("click", (event) => {
  const target = event.target.closest("[data-view], [data-edit], [data-delete]");
  if (!target) return;

  const id = Number(target.dataset.view ?? target.dataset.edit ?? target.dataset.delete);
  const student = state.allStudents.find((s) => s.id === id)
    || state.students.find((s) => s.id === id);
  if (!student) return;

  if ("view" in target.dataset) openView(student);
  else if ("edit" in target.dataset) openForm(student);
  else openDelete(student);
});

/* ------------------------------- Sidebar ----------------------------- */

const closeSidebar = () => els.app.classList.remove("sidebar-open");
$("#menuBtn").addEventListener("click", () => els.app.classList.toggle("sidebar-open"));
$("#sidebarClose").addEventListener("click", closeSidebar);
$("#sidebarBackdrop").addEventListener("click", closeSidebar);

document.querySelectorAll(".nav-item").forEach((item) => {
  item.addEventListener("click", () => {
    if (item.classList.contains("active")) return;
    document.querySelectorAll(".nav-item").forEach((i) => i.classList.remove("active"));
    item.classList.add("active");
    closeSidebar();
  });
});

/* ------------------------------- Session ----------------------------- */

async function loadSession() {
  try {
    const session = await api("/session");
    els.userName.textContent = session.username;
    els.userAvatar.textContent = initials(session.username) || "A";
    els.userRole.textContent = session.role || "Administrator";
  } catch (err) {
    // api() already redirected to the login page on 401.
  }
}

els.logoutBtn.addEventListener("click", async () => {
  els.logoutBtn.disabled = true;
  try {
    await fetch(`${API}/logout`, { method: "POST", cache: "no-store" });
  } finally {
    window.location.replace("/login");
  }
});

/* -------------------------------- Init ------------------------------- */

$("#today").textContent = new Date().toLocaleDateString(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
});

loadSession();
refresh().finally(() => {
  els.loadingState.hidden = true;
});

// Pick up changes made in another tab, another browser or straight in the
// database once the dashboard is looked at again.
let lastRefresh = Date.now();
function refreshIfIdle() {
  if (document.hidden) return;
  if ($(".modal.open")) return;
  if (document.activeElement?.closest?.(".search-wrap, .modal")) return;
  if (Date.now() - lastRefresh < 1500) return;
  lastRefresh = Date.now();
  refresh();
}

document.addEventListener("visibilitychange", refreshIfIdle);
window.addEventListener("focus", refreshIfIdle);
