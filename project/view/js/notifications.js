function formatWhen(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function apiGetJson(url) {
  const res = await fetch(url, { credentials: "include" });
  if (res.status === 401) throw new Error("unauthorized");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function apiPost(url) {
  const res = await fetch(url, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
  });
  if (res.status === 401) throw new Error("unauthorized");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json().catch(() => ({}));
}

function setBadge(count) {
  const badge = document.getElementById("notification-badge");
  if (!badge) return;
  if (!count || count <= 0) {
    badge.textContent = "";
    badge.classList.add("hidden");
    return;
  }
  badge.textContent = count > 99 ? "99+" : String(count);
  badge.classList.remove("hidden");
}

function renderList(items) {
  const list = document.getElementById("notification-list");
  const empty = document.getElementById("notification-empty");
  if (!list || !empty) return;

  list.innerHTML = "";

  if (!items || items.length === 0) {
    empty.classList.remove("hidden");
    return;
  }

  empty.classList.add("hidden");

  items.forEach((n) => {
    const item = document.createElement("div");
    item.className = `notification-item ${n.read_at || n.status === "read" ? "" : "unread"}`.trim();
    item.dataset.id = n.id;
    if (n.type) item.dataset.type = n.type;
    if (n.deadline_id) item.dataset.deadlineId = n.deadline_id;
    if (n.payload) {
      try {
        item.dataset.payload = JSON.stringify(n.payload);
      } catch (e) {
        // ignore
      }
    }

    const message = document.createElement("div");
    message.className = "notification-message";
    message.textContent = n.message || "";

    const meta = document.createElement("div");
    meta.className = "notification-meta";
    meta.textContent = formatWhen(n.send_time || n.created_at);

    item.appendChild(message);
    item.appendChild(meta);
    list.appendChild(item);
  });
}

async function refreshUnreadCount() {
  const data = await apiGetJson("/api/notifications/unread-count");
  setBadge(data.count || 0);
}

async function refreshNotifications() {
  const items = await apiGetJson("/api/notifications?limit=25&offset=0");
  renderList(items);
}

function toggleDropdown(forceOpen) {
  const dropdown = document.getElementById("notification-dropdown");
  if (!dropdown) return;
  const isHidden = dropdown.classList.contains("hidden");
  const shouldOpen = typeof forceOpen === "boolean" ? forceOpen : isHidden;
  dropdown.classList.toggle("hidden", !shouldOpen);
}

export function initNotifications() {
  const bellBtn = document.getElementById("notification-bell-btn");
  const dropdown = document.getElementById("notification-dropdown");
  const readAllBtn = document.getElementById("notification-read-all");
  const list = document.getElementById("notification-list");

  if (!bellBtn || !dropdown || !readAllBtn || !list) return;

  let pollTimer = null;
  let sse = null;

  async function safeRefresh() {
    try {
      await refreshUnreadCount();
    } catch (e) {
      // ignore
    }
  }

  async function safeRefreshAll() {
    try {
      await refreshUnreadCount();
      await refreshNotifications();
    } catch (e) {
      // ignore
    }
  }

  bellBtn.addEventListener("click", async (ev) => {
    ev.stopPropagation();
    const willOpen = dropdown.classList.contains("hidden");
    toggleDropdown(willOpen);
    if (willOpen) await safeRefreshAll();
  });

  document.addEventListener("click", (ev) => {
    if (!dropdown.classList.contains("hidden")) {
      const wrap = dropdown.closest(".notification-wrap");
      if (wrap && !wrap.contains(ev.target)) toggleDropdown(false);
    }
  });

  readAllBtn.addEventListener("click", async (ev) => {
    ev.stopPropagation();
    try {
      await apiPost("/api/notifications/read-all");
    } catch (e) {
      return;
    }
    await safeRefreshAll();
  });

  list.addEventListener("click", async (ev) => {
    const item = ev.target.closest(".notification-item");
    if (!item) return;
    const id = Number(item.dataset.id);
    if (!id) return;

    try {
      await apiPost(`/api/notifications/${id}/read`);
    } catch (e) {
      return;
    }

    item.classList.remove("unread");
    await safeRefresh();

    // Navigate to relevant screen.
    const type = item.dataset.type || "";
    let payload = null;
    try {
      payload = item.dataset.payload ? JSON.parse(item.dataset.payload) : null;
    } catch (e) {
      payload = null;
    }

    if (type === "friend_invite") {
      const requestId = payload?.request_id;
      const url = requestId
        ? `profile/profile.html?focus=requests&tab=incoming&requestId=${encodeURIComponent(String(requestId))}`
        : "profile/profile.html?focus=requests&tab=incoming";
      window.location.href = url;
      return;
    }

    if (type === "friend_accept") {
      window.location.href = "profile/profile.html?focus=friends";
      return;
    }

    if (type === "deadline_reminder") {
      const deadlineId = item.dataset.deadlineId || payload?.deadline_id || payload?.deadlineId || "";
      try {
        localStorage.setItem("studyflow_open_tab", "deadlines-view");
        if (deadlineId) localStorage.setItem("studyflow_focus_deadline_id", String(deadlineId));
      } catch (e) {
        // ignore
      }
      window.location.href = "/";
      return;
    }

    if (type === "group_deadline_shared") {
      const deadlineId = item.dataset.deadlineId || payload?.deadline_id || payload?.deadlineId || "";
      try {
        localStorage.setItem("studyflow_open_tab", "deadlines-view");
        if (deadlineId) localStorage.setItem("studyflow_focus_deadline_id", String(deadlineId));
      } catch (e) {
        // ignore
      }
      window.location.href = "/";
    }
  });

  safeRefresh();
  pollTimer = window.setInterval(safeRefresh, 30000);

  // Realtime updates while user stays on the page.
  try {
    sse = new EventSource("/api/notifications/stream");
    sse.addEventListener("hello", () => {
      safeRefresh();
    });
    sse.addEventListener("changed", () => {
      safeRefresh();
      if (!dropdown.classList.contains("hidden")) {
        refreshNotifications().catch(() => {});
      }
    });
    sse.addEventListener("error", () => {
      // Browser will auto-reconnect.
    });
  } catch (e) {
    // ignore
  }

  window.addEventListener("beforeunload", () => {
    if (pollTimer) window.clearInterval(pollTimer);
    pollTimer = null;
    if (sse) sse.close();
    sse = null;
  });
}
