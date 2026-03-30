// app.js — Full CRUD + Real-time collaboration logic
// Requires firebase.js loaded first (exposes `db` globally)
 
// ─── STATE ───────────────────────────────────────────────────────────────────
 
let currentUser = localStorage.getItem("checklist_username") || null;
let unsubscribe = null; // Firestore listener cleanup
 
// Firestore refs
const phasesRef  = db.collection("phases");
const stepsRef   = db.collection("steps");
 
// ─── BOOTSTRAP ───────────────────────────────────────────────────────────────
 
document.addEventListener("DOMContentLoaded", () => {
  if (!currentUser) {
    showUsernameModal();
  } else {
    init();
  }
});
 
function init() {
  renderUserTag();
  attachGlobalEvents();
  startRealtimeListener();
}
 
// ─── USERNAME MODAL ───────────────────────────────────────────────────────────
 
function showUsernameModal() {
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.id = "username-modal";
  overlay.innerHTML = `
    <div class="modal">
      <h2>👋 Welcome</h2>
      <p>Enter your name so teammates can see who made changes.</p>
      <input type="text" id="username-input" placeholder="Your name e.g. Shreeman" maxlength="32" autocomplete="off" />
      <button class="btn btn-primary" id="username-submit" style="width:100%">Continue →</button>
    </div>
  `;
  document.body.appendChild(overlay);
 
  const input = document.getElementById("username-input");
  const btn   = document.getElementById("username-submit");
 
  input.focus();
 
  const submit = () => {
    const val = input.value.trim();
    if (!val) { input.style.borderColor = "var(--coral)"; return; }
    currentUser = val;
    localStorage.setItem("checklist_username", val);
    overlay.remove();
    init();
  };
 
  btn.addEventListener("click", submit);
  input.addEventListener("keydown", e => { if (e.key === "Enter") submit(); });
}
 
// ─── USER TAG ────────────────────────────────────────────────────────────────
 
function renderUserTag() {
  document.getElementById("user-tag-name").textContent = currentUser;
}
 
// ─── GLOBAL EVENTS ───────────────────────────────────────────────────────────
 
function attachGlobalEvents() {
  // Reset button
  document.getElementById("resetBtn").addEventListener("click", async () => {
    if (!confirm("Reset ALL steps to incomplete? This affects everyone.")) return;
    await resetAllSteps();
  });
 
  // Change user
  document.getElementById("change-user-btn").addEventListener("click", () => {
    localStorage.removeItem("checklist_username");
    currentUser = null;
    if (unsubscribe) unsubscribe();
    document.getElementById("checklist-root").innerHTML = `<div id="loading"><div class="spinner"></div> Loading…</div>`;
    showUsernameModal();
  });
 
  // Global add step (phase selector driven)
  document.getElementById("global-add-btn").addEventListener("click", () => {
    const form = document.getElementById("global-add-form");
    form.classList.toggle("visible");
    if (form.classList.contains("visible")) {
      document.getElementById("new-step-title").focus();
    }
  });
 
  document.getElementById("global-add-save").addEventListener("click", saveNewStep);
  document.getElementById("global-add-cancel").addEventListener("click", () => {
    document.getElementById("global-add-form").classList.remove("visible");
    clearAddForm();
  });
 
  document.getElementById("new-step-title").addEventListener("keydown", e => {
    if (e.key === "Enter") saveNewStep();
  });
 
  // Add phase
  document.getElementById("add-phase-btn").addEventListener("click", saveNewPhase);
  document.getElementById("new-phase-name").addEventListener("keydown", e => {
    if (e.key === "Enter") saveNewPhase();
  });
}
 
// ─── REAL-TIME LISTENER ───────────────────────────────────────────────────────
 
function startRealtimeListener() {
  // Listen to both collections simultaneously
  // We use a simple approach: listen to steps, re-render when anything changes
 
  if (unsubscribe) unsubscribe();
 
  const loadingEl = document.getElementById("loading");
 
  // Use onSnapshot on steps collection (ordered by phase + order)
  unsubscribe = stepsRef.orderBy("phase").orderBy("order").onSnapshot(async (stepsSnap) => {
    try {
      // Also fetch phases (rarely changes, but needed for structure)
      const phasesSnap = await phasesRef.orderBy("order").get();
 
      const phases = [];
      phasesSnap.forEach(doc => phases.push({ id: doc.id, ...doc.data() }));
 
      const steps = [];
      stepsSnap.forEach(doc => steps.push({ id: doc.id, ...doc.data() }));
 
      if (loadingEl) loadingEl.remove();
 
      renderChecklist(phases, steps);
      updateProgress(steps);
      updatePhaseDropdown(phases);
    } catch (err) {
      console.error("Snapshot error:", err);
      showToast("Sync error: " + err.message, "error");
    }
  }, err => {
    console.error("Firestore listener error:", err);
    showToast("Connection error. Check Firestore rules.", "error");
  });
}
 
// ─── RENDER ───────────────────────────────────────────────────────────────────
 
function renderChecklist(phases, steps) {
  const root = document.getElementById("checklist-root");
 
  if (phases.length === 0) {
    root.innerHTML = `
      <div class="empty-state">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <rect x="3" y="3" width="18" height="18" rx="3"/>
          <path d="M9 12l2 2 4-4"/>
        </svg>
        <div>No phases yet. Add a phase below to get started.</div>
      </div>
    `;
    return;
  }
 
  // Badge colors cycling
  const badgeClasses = ["pb-blue","pb-green","pb-amber","pb-coral","pb-purple"];
 
  let html = "";
 
  phases.forEach((phase, idx) => {
    const phaseSteps = steps.filter(s => s.phase === phase.id);
    const badgeClass = phase.badgeColor || badgeClasses[idx % badgeClasses.length];
 
    html += `
      <div class="phase" id="phase-${phase.id}" data-phase-id="${phase.id}">
        <div class="phase-header">
          <span class="phase-badge ${badgeClass}">Phase ${idx + 1}</span>
          <span class="phase-title">${escHtml(phase.name)}</span>
          <button class="btn btn-danger" style="margin-left:auto;opacity:0.5;font-size:11px;" onclick="deletePhase('${phase.id}')">✕ phase</button>
        </div>
    `;
 
    if (phaseSteps.length === 0) {
      html += `<div style="font-size:12px;color:var(--text-dim);padding:10px 0 6px 2px;">No steps in this phase yet.</div>`;
    } else {
      phaseSteps.forEach(step => {
        html += renderStep(step);
      });
    }
 
    html += `
        <button class="phase-add-btn" onclick="showInlineAddForm('${phase.id}')">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>
          Add step to this phase
        </button>
        <div class="add-form" id="inline-form-${phase.id}">
          <input type="text" placeholder="Step title *" id="inline-title-${phase.id}" maxlength="120" />
          <textarea placeholder="Description (optional)" id="inline-desc-${phase.id}"></textarea>
          <div class="add-form-actions">
            <button class="btn btn-save" onclick="saveInlineStep('${phase.id}')">Save Step</button>
            <button class="btn btn-cancel" onclick="hideInlineAddForm('${phase.id}')">Cancel</button>
          </div>
        </div>
      </div>
    `;
  });
 
  root.innerHTML = html;
}
 
function renderStep(step) {
  const doneClass = step.done ? "done" : "";
  const ts = step.updatedAt ? formatTimestamp(step.updatedAt) : "";
  const by = step.updatedBy ? step.updatedBy : "";
 
  return `
    <div class="step ${doneClass}" id="step-${step.id}" data-step-id="${step.id}">
      <div class="checkbox-wrap" onclick="toggleStep('${step.id}', ${step.done})">
        <div class="checkbox">
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
            <polyline points="1.5,5 4,7.5 8.5,2.5" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
      </div>
      <div class="step-body">
        <div class="step-meta">
          <div class="step-info">
            <div class="step-title">${escHtml(step.title)}</div>
            ${step.description ? `<div class="step-desc">${escHtml(step.description)}</div>` : ""}
          </div>
          <div class="step-actions">
            <button class="btn btn-edit" onclick="showEditForm('${step.id}')">✎ Edit</button>
            <button class="btn btn-danger" onclick="deleteStep('${step.id}')">✕</button>
          </div>
        </div>
 
        <!-- Edit form (hidden by default) -->
        <div class="edit-form" id="edit-form-${step.id}" style="display:none;">
          <input type="text" id="edit-title-${step.id}" value="${escAttr(step.title)}" maxlength="120" />
          <textarea id="edit-desc-${step.id}">${escHtml(step.description || "")}</textarea>
          <div class="edit-form-actions">
            <button class="btn btn-save" onclick="saveEditStep('${step.id}')">Save</button>
            <button class="btn btn-cancel" onclick="hideEditForm('${step.id}')">Cancel</button>
          </div>
        </div>
 
        ${(ts || by) ? `
        <div class="step-footer">
          ${ts ? `<span>${ts}</span>` : ""}
          ${by ? `<span class="updated-by">by ${escHtml(by)}</span>` : ""}
        </div>` : ""}
      </div>
    </div>
  `;
}
 
// ─── PROGRESS ─────────────────────────────────────────────────────────────────
 
function updateProgress(steps) {
  const total = steps.length;
  const done  = steps.filter(s => s.done).length;
  const pct   = total === 0 ? 0 : (done / total * 100);
 
  document.getElementById("bar").style.width = pct + "%";
  document.getElementById("prog-count").textContent = done + " / " + total;
}
 
// ─── PHASE DROPDOWN ───────────────────────────────────────────────────────────
 
function updatePhaseDropdown(phases) {
  const sel = document.getElementById("new-step-phase");
  const cur = sel.value;
  sel.innerHTML = phases.map(p => `<option value="${p.id}">${escHtml(p.name)}</option>`).join("");
  if (cur) sel.value = cur;
}
 
// ─── CRUD: STEPS ──────────────────────────────────────────────────────────────
 
// Toggle completion
async function toggleStep(stepId, currentDone) {
  try {
    await stepsRef.doc(stepId).update({
      done: !currentDone,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy: currentUser
    });
  } catch (err) {
    showToast("Failed to update: " + err.message, "error");
  }
}
 
// Delete step
async function deleteStep(stepId) {
  if (!confirm("Delete this step?")) return;
  try {
    await stepsRef.doc(stepId).delete();
    showToast("Step deleted", "success");
  } catch (err) {
    showToast("Delete failed: " + err.message, "error");
  }
}
 
// Show / hide edit form
function showEditForm(stepId) {
  document.getElementById("edit-form-" + stepId).style.display = "flex";
  document.getElementById("edit-title-" + stepId).focus();
}
function hideEditForm(stepId) {
  document.getElementById("edit-form-" + stepId).style.display = "none";
}
 
// Save edited step
async function saveEditStep(stepId) {
  const titleEl = document.getElementById("edit-title-" + stepId);
  const descEl  = document.getElementById("edit-desc-"  + stepId);
  const title   = titleEl.value.trim();
 
  if (!title) { titleEl.style.borderColor = "var(--coral)"; return; }
  titleEl.style.borderColor = "";
 
  try {
    await stepsRef.doc(stepId).update({
      title,
      description: descEl.value.trim(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy: currentUser
    });
    showToast("Step updated ✓", "success");
  } catch (err) {
    showToast("Update failed: " + err.message, "error");
  }
}
 
// Inline add form (per phase)
function showInlineAddForm(phaseId) {
  const form = document.getElementById("inline-form-" + phaseId);
  form.classList.add("visible");
  document.getElementById("inline-title-" + phaseId).focus();
}
function hideInlineAddForm(phaseId) {
  const form = document.getElementById("inline-form-" + phaseId);
  form.classList.remove("visible");
  document.getElementById("inline-title-" + phaseId).value = "";
  document.getElementById("inline-desc-" + phaseId).value = "";
}
 
async function saveInlineStep(phaseId) {
  const titleEl = document.getElementById("inline-title-" + phaseId);
  const descEl  = document.getElementById("inline-desc-"  + phaseId);
  const title   = titleEl.value.trim();
 
  if (!title) { titleEl.style.borderColor = "var(--coral)"; return; }
  titleEl.style.borderColor = "";
 
  try {
    // Count existing steps in this phase to determine order
    const snap = await stepsRef.where("phase", "==", phaseId).get();
    const order = snap.size;
 
    await stepsRef.add({
      title,
      description: descEl.value.trim(),
      phase: phaseId,
      order,
      done: false,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy: currentUser,
      createdBy: currentUser
    });
 
    hideInlineAddForm(phaseId);
    showToast("Step added ✓", "success");
  } catch (err) {
    showToast("Add failed: " + err.message, "error");
  }
}
 
// Global add form (top)
async function saveNewStep() {
  const titleEl = document.getElementById("new-step-title");
  const descEl  = document.getElementById("new-step-desc");
  const phaseEl = document.getElementById("new-step-phase");
 
  const title   = titleEl.value.trim();
  const phaseId = phaseEl.value;
 
  if (!title) { titleEl.style.borderColor = "var(--coral)"; return; }
  if (!phaseId) { showToast("Select a phase first", "error"); return; }
  titleEl.style.borderColor = "";
 
  try {
    const snap = await stepsRef.where("phase", "==", phaseId).get();
    await stepsRef.add({
      title,
      description: descEl.value.trim(),
      phase: phaseId,
      order: snap.size,
      done: false,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy: currentUser,
      createdBy: currentUser
    });
 
    document.getElementById("global-add-form").classList.remove("visible");
    clearAddForm();
    showToast("Step added ✓", "success");
  } catch (err) {
    showToast("Add failed: " + err.message, "error");
  }
}
 
function clearAddForm() {
  document.getElementById("new-step-title").value = "";
  document.getElementById("new-step-desc").value  = "";
}
 
// Reset all steps to incomplete
async function resetAllSteps() {
  try {
    const snap = await stepsRef.get();
    const batch = db.batch();
    snap.forEach(doc => {
      batch.update(doc.ref, {
        done: false,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedBy: currentUser
      });
    });
    await batch.commit();
    showToast("All steps reset ✓", "success");
  } catch (err) {
    showToast("Reset failed: " + err.message, "error");
  }
}
 
// ─── CRUD: PHASES ─────────────────────────────────────────────────────────────
 
const BADGE_OPTIONS = ["pb-blue","pb-green","pb-amber","pb-coral","pb-purple"];
 
async function saveNewPhase() {
  const nameEl  = document.getElementById("new-phase-name");
  const colorEl = document.getElementById("new-phase-color");
  const name    = nameEl.value.trim();
 
  if (!name) { nameEl.style.borderColor = "var(--coral)"; return; }
  nameEl.style.borderColor = "";
 
  try {
    const snap = await phasesRef.get();
    await phasesRef.add({
      name,
      badgeColor: colorEl.value || "pb-blue",
      order: snap.size,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      createdBy: currentUser
    });
    nameEl.value = "";
    showToast("Phase created ✓", "success");
  } catch (err) {
    showToast("Phase creation failed: " + err.message, "error");
  }
}
 
async function deletePhase(phaseId) {
  if (!confirm("Delete this phase AND all its steps? This cannot be undone.")) return;
  try {
    // Delete all steps in phase
    const stepsSnap = await stepsRef.where("phase", "==", phaseId).get();
    const batch = db.batch();
    stepsSnap.forEach(doc => batch.delete(doc.ref));
    batch.delete(phasesRef.doc(phaseId));
    await batch.commit();
    showToast("Phase deleted ✓", "success");
  } catch (err) {
    showToast("Delete failed: " + err.message, "error");
  }
}
 
// ─── HELPERS ─────────────────────────────────────────────────────────────────
 
function escHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
 
function escAttr(str) {
  if (!str) return "";
  return String(str).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
 
function formatTimestamp(ts) {
  if (!ts) return "";
  let date;
  if (ts.toDate) date = ts.toDate();
  else date = new Date(ts);
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
 
// ─── TOAST ───────────────────────────────────────────────────────────────────
 
function showToast(msg, type = "success") {
  const container = document.getElementById("toast-container");
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = msg;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}
 
// ─── SEED DATA (run once if Firestore is empty) ───────────────────────────────
// Uncomment and call seedFirestore() once in console if starting fresh.
/*
async function seedFirestore() {
  const phases = [
    { name: "Local machine — prep & SSH",           badgeColor: "pb-blue",   order: 0 },
    { name: "Server setup — Docker & dependencies", badgeColor: "pb-green",  order: 1 },
    { name: "Deploy code — clone & configure",      badgeColor: "pb-amber",  order: 2 },
    { name: "Build & run",                          badgeColor: "pb-coral",  order: 3 },
    { name: "Domain + HTTPS + Nginx config",        badgeColor: "pb-purple", order: 4 },
    { name: "Maintenance & updates",                badgeColor: "pb-blue",   order: 5 },
  ];
 
  const stepData = [
    // Phase 0
    { title: "Install SSH client (Windows only)", description: "Windows 10/11 includes OpenSSH. Open Settings → Apps → Optional Features → check 'OpenSSH Client'. Verify with: ssh -V", phase: 0, order: 0 },
    { title: "Generate SSH key pair",             description: "ssh-keygen -t ed25519 -C \"your@email.com\" — press Enter for defaults. Never share your private key.", phase: 0, order: 1 },
    { title: "Create AceCloud VM & add SSH key",  description: "Log into AceCloud → Create VM → Ubuntu 22.04 → 8GB+ RAM, 4+ vCPU → paste your public key into the SSH key field.", phase: 0, order: 2 },
    { title: "SSH into the AceCloud server",      description: "ssh ubuntu@YOUR_SERVER_IP — first time: type 'yes' to trust the host fingerprint.", phase: 0, order: 3 },
    // Phase 1
    { title: "Update packages & install Docker",  description: "sudo apt update && sudo apt upgrade -y; sudo apt install -y docker.io docker-compose git curl", phase: 1, order: 0 },
    { title: "Install Node.js 18+",               description: "curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash - && sudo apt install -y nodejs", phase: 1, order: 1 },
    { title: "Install Nginx",                     description: "sudo apt install -y nginx && sudo systemctl enable --now nginx", phase: 1, order: 2 },
    // Phase 2
    { title: "Clone your repository",             description: "cd /home/ubuntu && git clone https://github.com/yourname/DocIntel.git", phase: 2, order: 0 },
    { title: "Create backend Dockerfile",         description: "FROM python:3.11-slim — WORKDIR /app — COPY & RUN pip install — EXPOSE 8000 — CMD uvicorn main:app", phase: 2, order: 1 },
    { title: "Create frontend Dockerfile",        description: "Multi-stage build: node:18-alpine builder → npm ci → npm run build → production image.", phase: 2, order: 2 },
    { title: "Create docker-compose.yml",         description: "Defines: frontend, backend, db (postgres:15), qdrant. Set NEXT_PUBLIC_API_URL to your server IP.", phase: 2, order: 3 },
    { title: "Create .env file on server",        description: "nano .env — add OPENAI_API_KEY, DB_PASSWORD, etc. Never commit this to Git.", phase: 2, order: 4 },
    // Phase 3
    { title: "Open firewall ports",               description: "Open ports 22, 80, 443, 3000, 8000 in AceCloud Security/Firewall rules.", phase: 3, order: 0 },
    { title: "Build & start all containers",      description: "docker-compose up -d --build — check with docker-compose ps", phase: 3, order: 1 },
    { title: "Run Alembic DB migrations",         description: "docker-compose exec backend alembic upgrade head", phase: 3, order: 2 },
    { title: "Test app is live",                  description: "Visit http://YOUR_SERVER_IP:3000 (frontend) and :8000/docs (FastAPI Swagger UI)", phase: 3, order: 3 },
    // Phase 4
    { title: "Point domain DNS to server IP",     description: "Add A records: @ → YOUR_SERVER_IP, api → YOUR_SERVER_IP. Wait 5–30 min for propagation.", phase: 4, order: 0 },
    { title: "Configure Nginx reverse proxy",     description: "sudo nano /etc/nginx/sites-available/docintel — set proxy_pass to localhost:3000 and :8000", phase: 4, order: 1 },
    { title: "Install SSL certificate (HTTPS)",   description: "sudo apt install -y certbot python3-certbot-nginx && sudo certbot --nginx -d yourdomain.com -d api.yourdomain.com", phase: 4, order: 2 },
    // Phase 5
    { title: "Deploy code updates",               description: "cd /home/ubuntu/DocIntel && git pull origin main && docker-compose up -d --build", phase: 5, order: 0 },
    { title: "Useful maintenance commands",       description: "docker-compose down / restart backend / exec backend bash / system prune -f", phase: 5, order: 1 },
  ];
 
  // Insert phases and get their Firestore IDs
  const phaseIds = [];
  for (const p of phases) {
    const ref = await phasesRef.add({ ...p, createdAt: firebase.firestore.FieldValue.serverTimestamp(), createdBy: "seed" });
    phaseIds.push(ref.id);
  }
 
  // Insert steps using phase Firestore IDs
  for (const s of stepData) {
    await stepsRef.add({
      title: s.title,
      description: s.description,
      phase: phaseIds[s.phase],
      order: s.order,
      done: false,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      createdBy: "seed",
      updatedBy: "seed"
    });
  }
  console.log("✅ Seed complete");
}
*/
 