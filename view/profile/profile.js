// ============================================================================
// ФАЙЛ: Профиль пользователя
// Здесь находятся профиль, друзья, заявки в друзья и настройки страницы.
// ============================================================================

// БЛОК: Глобальное состояние профиля, друзей и вкладок заявок.
let currentUser = null;
let friends = [];
let friendRequests = [];
let outgoingFriendRequests = [];
let activeFriendRequestsTab = 'incoming';

document.addEventListener('DOMContentLoaded', initProfile);

// БЛОК: Вспомогательные функции для текущего пользователя.
function getCurrentUserId() {
    return currentUser?.id ?? currentUser?.userId ?? null;
}

function normalizeStoredUser(user) {
    if (!user) return user;
    return {
        ...user,
        id: user.id ?? user.userId ?? null,
        userId: user.userId ?? user.id ?? null
    };
}

// БЛОК: Первая инициализация страницы профиля.
async function initProfile() {
    const userStr = localStorage.getItem('deadlinehub_current_user');
    if (!userStr) {
        window.location.href = '../auth/auth.html';
        return;
    }

    currentUser = normalizeStoredUser(JSON.parse(userStr));
    localStorage.setItem('deadlinehub_current_user', JSON.stringify(currentUser));

    renderUserData(currentUser);
    await fetchUserProfile();
    await loadFriends();
    await loadFriendRequests();
    updateStats();

    applyDeepLinkFromUrl();
    initAvatarPicker();
}

function applyDeepLinkFromUrl() {
    try {
        const params = new URLSearchParams(window.location.search);
        const focus = params.get('focus');
        const tab = params.get('tab');

        if (focus === 'requests') {
            if (tab) switchFriendRequestsTab(tab);
            const el = document.getElementById('friend-requests-list');
            el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            return;
        }

        if (focus === 'friends') {
            const el = document.getElementById('friends-list');
            el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    } catch (e) {
        // ignore
    }
}

function initAvatarPicker() {
    renderAvatarPresets();
    bindAvatarUpload();
    bindCropperInteractions();
}

// БЛОК: Загрузка свежих данных профиля с сервера.
async function fetchUserProfile() {
    try {
        const response = await fetch('/api/auth/me', {
            credentials: 'include'
        });
        if (!response.ok) throw new Error('Ошибка сети');

        const user = normalizeStoredUser(await response.json());
        renderUserData(user);
        currentUser = user;
        localStorage.setItem('deadlinehub_current_user', JSON.stringify(user));
    } catch (err) {
        console.error('Ошибка загрузки профиля:', err);
    }
}

// БЛОК: Отрисовка основной информации пользователя.
function renderUserData(user) {
    if (!user) return;

    const nameEl = document.getElementById('profile-name');
    const usernameEl = document.getElementById('profile-username');
    const emailEl = document.getElementById('profile-email');
    const avatarEl = document.getElementById('profile-avatar');
    const groupSelect = document.getElementById('group-select');
    const groupInfo = document.getElementById('group-info');

    if (nameEl) nameEl.textContent = user.name || user.login;
    if (usernameEl) usernameEl.textContent = `@${user.login}`;
    if (emailEl) emailEl.textContent = user.email;
    if (avatarEl) avatarEl.src = user.avatar || 'https://i.pravatar.cc/150?u=student';

    if (user.group) {
        if (groupSelect) groupSelect.value = user.group;
        if (groupInfo) groupInfo.textContent = `Текущая группа: ${user.group}`;
    }
}

// БЛОК: Сохранение выбранной группы пользователя.
async function saveGroup() {
    const groupSelect = document.getElementById('group-select');
    const group = groupSelect.value;
    const userId = getCurrentUserId();

    if (!group) return alert('Пожалуйста, выберите группу');
    if (!userId) return alert('Не удалось определить пользователя');

    try {
        const response = await fetch(`/api/user/${userId}/group`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ group })
        });

        if (response.ok) {
            currentUser.group = group;
            localStorage.setItem('deadlinehub_current_user', JSON.stringify(currentUser));

            const groupInfo = document.getElementById('group-info');
            if (groupInfo) groupInfo.textContent = `Текущая группа: ${group}`;

            alert('✅ Группа сохранена!');
        } else {
            alert('Ошибка при сохранении группы на сервере');
        }
    } catch (err) {
        console.error(err);
        alert('❌ Не удалось сохранить группу');
    }
}

// БЛОК: Смена аватара пользователя.
async function setAvatar(url) {
    const userId = getCurrentUserId();
    if (!userId) {
        alert('Не удалось определить пользователя');
        return;
    }

    try {
        const response = await fetch(`/api/user/${userId}/avatar`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ avatarUrl: url })
        });

        if (response.ok) {
            currentUser.avatar = url;
            localStorage.setItem('deadlinehub_current_user', JSON.stringify(currentUser));

            const profileImg = document.getElementById('profile-avatar');
            if (profileImg) profileImg.src = url;

            const headerImg = document.querySelector('.avatar img');
            if (headerImg) headerImg.src = url;

            closeAvatarModal();
        }
    } catch (err) {
        console.error(err);
        alert('Ошибка смены аватара');
    }
}

// БЛОК: Глобальные функции для кнопок и модальных окон.
function getPresetAvatars() {
    return [
        "../img/avatars/apple.svg",
        "../img/avatars/banana.svg",
        "../img/avatars/carrot.svg",
        "../img/avatars/broccoli.svg",
        "../img/avatars/tomato.svg",
        "../img/avatars/avocado.svg",
        "../img/avatars/lemon.svg",
        "../img/avatars/grapes.svg",
    ];
}

function renderAvatarPresets() {
    const container = document.getElementById("avatar-presets");
    if (!container) return;

    const presets = getPresetAvatars();
    container.innerHTML = presets.map((src) => `
        <div class="avatar-option" role="button" tabindex="0" data-src="${src}">
            <img src="${src}" alt="avatar">
        </div>
    `).join("");

    container.querySelectorAll(".avatar-option").forEach((el) => {
        const src = el.getAttribute("data-src");
        const onPick = () => src && setAvatar(src);
        el.addEventListener("click", onPick);
        el.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onPick();
            }
        });
    });
}

async function resizeToAvatarDataUrl(file, size = 256) {
    if (!file) throw new Error("no file");

    const fileUrl = URL.createObjectURL(file);
    try {
        const img = new Image();
        img.decoding = "async";
        img.src = fileUrl;
        await img.decode();

        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("no canvas context");

        const sw = img.naturalWidth || img.width;
        const sh = img.naturalHeight || img.height;

        const scale = Math.max(size / sw, size / sh);
        const dw = Math.round(sw * scale);
        const dh = Math.round(sh * scale);
        const dx = Math.round((size - dw) / 2);
        const dy = Math.round((size - dh) / 2);

        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(img, dx, dy, dw, dh);

        let dataUrl = "";
        try {
            dataUrl = canvas.toDataURL("image/webp", 0.86);
        } catch (e) {
            dataUrl = "";
        }
        if (!dataUrl || !dataUrl.startsWith("data:image/webp")) {
            dataUrl = canvas.toDataURL("image/jpeg", 0.9);
        }

        return dataUrl;
    } finally {
        URL.revokeObjectURL(fileUrl);
    }
}

const avatarCropperState = {
    img: null,
    imgUrl: null,
    scale: 0,
    tx: 0,
    ty: 0,
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    dragStartTx: 0,
    dragStartTy: 0,
};
const AVATAR_CROP_RATIO = 0.78;

function getCropperEls() {
    return {
        root: document.getElementById("avatar-cropper"),
        canvas: document.getElementById("avatar-cropper-canvas"),
        zoom: document.getElementById("avatar-zoom"),
        apply: document.getElementById("avatar-cropper-apply"),
        cancel: document.getElementById("avatar-cropper-cancel"),
    };
}

function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
}

function drawCropper() {
    const { canvas } = getCropperEls();
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { img, scale, tx, ty } = avatarCropperState;
    const w = canvas.width;
    const h = canvas.height;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#0b1020";
    ctx.fillRect(0, 0, w, h);

    if (!img) return;

    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;

    const cropSize = Math.min(w, h) * AVATAR_CROP_RATIO;
    const base = Math.max(cropSize / iw, cropSize / ih);
    const s = base * (1 + scale);
    const dw = iw * s;
    const dh = ih * s;
    const dx = (w - dw) / 2 + tx;
    const dy = (h - dh) / 2 + ty;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, dx, dy, dw, dh);
}

function resetCropperTransform() {
    avatarCropperState.tx = 0;
    avatarCropperState.ty = 0;
    avatarCropperState.scale = 0;
}

async function loadImageForCropper(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();

    if (avatarCropperState.imgUrl) URL.revokeObjectURL(avatarCropperState.imgUrl);
    avatarCropperState.imgUrl = url;
    avatarCropperState.img = img;
    resetCropperTransform();
}

function openCropper() {
    const { root, zoom } = getCropperEls();
    if (!root || !zoom) return;
    root.classList.remove("hidden");
    zoom.value = String(avatarCropperState.scale);
    drawCropper();
}

function closeCropper() {
    const { root } = getCropperEls();
    root?.classList.add("hidden");

    if (avatarCropperState.imgUrl) URL.revokeObjectURL(avatarCropperState.imgUrl);
    avatarCropperState.imgUrl = null;
    avatarCropperState.img = null;
    avatarCropperState.dragging = false;
}

function renderCropToDataUrl(size = 256) {
    const { canvas } = getCropperEls();
    if (!canvas || !avatarCropperState.img) throw new Error("cropper not ready");

    const img = avatarCropperState.img;
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;

    const previewW = canvas.width;
    const previewH = canvas.height;
    const cropSize = Math.min(previewW, previewH) * AVATAR_CROP_RATIO;
    const base = Math.max(cropSize / iw, cropSize / ih);
    const s = base * (1 + avatarCropperState.scale);
    const dw = iw * s;
    const dh = ih * s;
    const dx = (previewW - dw) / 2 + avatarCropperState.tx;
    const dy = (previewH - dh) / 2 + avatarCropperState.ty;

    const cropLeft = (previewW - cropSize) / 2;
    const cropTop = (previewH - cropSize) / 2;

    const sx = (cropLeft - dx) / s;
    const sy = (cropTop - dy) / s;
    const sw = cropSize / s;
    const sh = cropSize / s;

    const out = document.createElement("canvas");
    out.width = size;
    out.height = size;
    const ctx = out.getContext("2d");
    if (!ctx) throw new Error("no canvas ctx");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);

    let dataUrl = "";
    try {
        dataUrl = out.toDataURL("image/webp", 0.86);
    } catch (e) {
        dataUrl = "";
    }
    if (!dataUrl || !dataUrl.startsWith("data:image/webp")) {
        dataUrl = out.toDataURL("image/jpeg", 0.9);
    }
    return dataUrl;
}

function bindCropperInteractions() {
    const { canvas, zoom, apply, cancel } = getCropperEls();
    if (!canvas || !zoom || !apply || !cancel) return;
    if (canvas.dataset.bound === "1") return;
    canvas.dataset.bound = "1";

    zoom.addEventListener("input", () => {
        avatarCropperState.scale = clamp(Number(zoom.value) || 0, 0, 2);
        drawCropper();
    });

    const pointerToCanvas = (ev) => {
        const rect = canvas.getBoundingClientRect();
        return {
            x: ev.clientX - rect.left,
            y: ev.clientY - rect.top,
        };
    };

    canvas.addEventListener("pointerdown", (ev) => {
        if (!avatarCropperState.img) return;
        canvas.setPointerCapture?.(ev.pointerId);
        avatarCropperState.dragging = true;
        const p = pointerToCanvas(ev);
        avatarCropperState.dragStartX = p.x;
        avatarCropperState.dragStartY = p.y;
        avatarCropperState.dragStartTx = avatarCropperState.tx;
        avatarCropperState.dragStartTy = avatarCropperState.ty;
    });

    canvas.addEventListener("pointermove", (ev) => {
        if (!avatarCropperState.dragging) return;
        const p = pointerToCanvas(ev);
        avatarCropperState.tx = avatarCropperState.dragStartTx + (p.x - avatarCropperState.dragStartX);
        avatarCropperState.ty = avatarCropperState.dragStartTy + (p.y - avatarCropperState.dragStartY);
        drawCropper();
    });

    const stopDrag = () => {
        avatarCropperState.dragging = false;
    };
    canvas.addEventListener("pointerup", stopDrag);
    canvas.addEventListener("pointercancel", stopDrag);
    canvas.addEventListener("pointerleave", stopDrag);

    cancel.addEventListener("click", () => {
        closeCropper();
    });

    apply.addEventListener("click", async () => {
        try {
            const dataUrl = renderCropToDataUrl(256);
            await setAvatar(dataUrl);
            closeCropper();
        } catch (e) {
            console.error("Avatar crop apply failed:", e);
            alert("Не удалось применить обрезку");
        }
    });
}

function bindAvatarUpload() {
    const input = document.getElementById("avatar-file");
    if (!input) return;

    input.addEventListener("change", async () => {
        const file = input.files && input.files[0] ? input.files[0] : null;
        const nameEl = document.getElementById("avatar-file-name");
        if (nameEl) nameEl.textContent = file ? file.name : "Файл не выбран";
        if (!file) return;

        if (!String(file.type || "").startsWith("image/")) {
            alert("Выберите файл изображения");
            input.value = "";
            if (nameEl) nameEl.textContent = "Файл не выбран";
            return;
        }

        try {
            await loadImageForCropper(file);
            openCropper();
        } catch (e) {
            console.error("Avatar upload failed:", e);
            alert("Не удалось загрузить аватар");
        } finally {
            input.value = "";
            if (nameEl) nameEl.textContent = "Файл не выбран";
        }
    });
}

window.changeAvatar = () => {
    document.getElementById('avatar-modal')?.classList.add('active');
};
window.closeAvatarModal = () => {
    try { closeCropper(); } catch (e) {}
    const nameEl = document.getElementById("avatar-file-name");
    if (nameEl) nameEl.textContent = "Файл не выбран";
    document.getElementById('avatar-modal')?.classList.remove('active');
};
window.setAvatar = setAvatar;
window.saveGroup = saveGroup;
window.logout = logout;
window.openAddFriendModal = () => document.getElementById('add-friend-modal')?.classList.add('active');
window.closeAddFriendModal = () => document.getElementById('add-friend-modal')?.classList.remove('active');
window.searchFriends = searchFriends;
window.addFriend = addFriend;
window.removeFriend = removeFriend;
window.acceptFriendRequest = acceptFriendRequest;
window.declineFriendRequest = declineFriendRequest;
window.cancelFriendRequest = cancelFriendRequest;
window.switchFriendRequestsTab = switchFriendRequestsTab;

// БЛОК: Загрузка друзей пользователя.
async function loadFriends() {
    const container = document.getElementById('friends-list');
    const countEl = document.getElementById('friends-count');

    try {
        const response = await fetch('/api/friends', {
            credentials: 'include'
        });

        if (!response.ok) {
            throw new Error('Ошибка загрузки друзей');
        }

        friends = await response.json();
    } catch (err) {
        console.error('Ошибка загрузки друзей:', err);
        friends = [];
    }

    renderFriendsList(friends);
    if (countEl) countEl.textContent = friends.length;
    if (!container) return;
}

// БЛОК: Загрузка входящих и исходящих заявок в друзья.
async function loadFriendRequests() {
    const badgeEl = document.getElementById('incoming-friend-requests-count');
    const outgoingBadgeEl = document.getElementById('outgoing-friend-requests-count');

    try {
        const [incomingResponse, outgoingResponse] = await Promise.all([
            fetch('/api/friends/requests/incoming', {
                credentials: 'include'
            }),
            fetch('/api/friends/requests/outgoing', {
                credentials: 'include'
            })
        ]);

        if (!incomingResponse.ok) {
            throw new Error('Ошибка загрузки входящих заявок в друзья');
        }

        if (!outgoingResponse.ok) {
            throw new Error('Ошибка загрузки отправленных заявок в друзья');
        }

        friendRequests = await incomingResponse.json();
        outgoingFriendRequests = await outgoingResponse.json();
    } catch (err) {
        console.error('Ошибка загрузки заявок:', err);
        friendRequests = [];
        outgoingFriendRequests = [];
    }

    if (badgeEl) badgeEl.textContent = friendRequests.length;
    if (outgoingBadgeEl) outgoingBadgeEl.textContent = outgoingFriendRequests.length;
    renderActiveFriendRequestsTab();
}

// БЛОК: Переключение вкладок входящих и отправленных заявок.
function switchFriendRequestsTab(tab) {
    activeFriendRequestsTab = tab === 'outgoing' ? 'outgoing' : 'incoming';
    renderActiveFriendRequestsTab();
}

function renderActiveFriendRequestsTab() {
    const incomingTab = document.getElementById('incoming-requests-tab');
    const outgoingTab = document.getElementById('outgoing-requests-tab');

    incomingTab?.classList.toggle('active', activeFriendRequestsTab === 'incoming');
    outgoingTab?.classList.toggle('active', activeFriendRequestsTab === 'outgoing');

    if (activeFriendRequestsTab === 'outgoing') {
        renderOutgoingFriendRequests(outgoingFriendRequests);
        return;
    }

    renderFriendRequests(friendRequests);
}

// БЛОК: Отрисовка списка друзей.
function renderFriendsList(items) {
    const container = document.getElementById('friends-list');
    const countEl = document.getElementById('friends-count');
    if (!container) return;

    if (countEl) countEl.textContent = friends.length;

    if (!items.length) {
        container.innerHTML = '<div class="empty-friends">👥 Друзей пока нет</div>';
        return;
    }

    container.innerHTML = items.map(friend => `
        <div class="friend-card">
            <img src="${friend.avatar || 'https://i.pravatar.cc/150?u=' + (friend.login || 'friend')}" class="friend-avatar">
            <div class="friend-info">
                <div class="friend-name">${friend.name || friend.login}</div>
                <div class="friend-username">@${friend.login}</div>
                <div class="friend-group">${friend.group || 'Группа не указана'}</div>
            </div>
            <button class="remove-friend-btn" onclick="removeFriend(${friend.id})" title="Удалить из друзей">×</button>
        </div>
    `).join('');
}

// БЛОК: Локальный поиск по уже загруженным друзьям.
function searchFriends() {
    const query = document.getElementById('friend-search')?.value.trim().toLowerCase() || '';
    if (!query) {
        renderFriendsList(friends);
        return;
    }

    const filtered = friends.filter(friend =>
        String(friend.login || '').toLowerCase().includes(query) ||
        String(friend.name || '').toLowerCase().includes(query) ||
        String(friend.group || '').toLowerCase().includes(query)
    );
    renderFriendsList(filtered);
}

// БЛОК: Отрисовка входящих заявок.
function renderFriendRequests(items) {
    const container = document.getElementById('friend-requests-list');
    const badgeEl = document.getElementById('incoming-friend-requests-count');
    if (!container) return;

    if (badgeEl) badgeEl.textContent = items.length;

    if (!items.length) {
        container.innerHTML = '<div class="empty-friends">Входящих заявок пока нет</div>';
        return;
    }

    container.innerHTML = items.map(request => `
        <div class="friend-card friend-request-card">
            <img src="${request.avatar || 'https://i.pravatar.cc/150?u=' + (request.login || 'request')}" class="friend-avatar">
            <div class="friend-info">
                <div class="friend-name">${request.name || request.login}</div>
                <div class="friend-username">@${request.login}</div>
                <div class="friend-group">${request.group || 'Группа не указана'}</div>
            </div>
            <div class="friend-request-actions">
                <button class="accept-friend-btn" onclick="acceptFriendRequest(${request.id})">Принять</button>
                <button class="decline-friend-btn" onclick="declineFriendRequest(${request.id})">Отклонить</button>
            </div>
        </div>
    `).join('');
}

// БЛОК: Отрисовка отправленных заявок.
function renderOutgoingFriendRequests(items) {
    const container = document.getElementById('friend-requests-list');
    if (!container) return;

    if (!items.length) {
        container.innerHTML = '<div class="empty-friends">Отправленных заявок пока нет</div>';
        return;
    }

    container.innerHTML = items.map(request => `
        <div class="friend-card friend-request-card">
            <img src="${request.avatar || 'https://i.pravatar.cc/150?u=' + (request.login || 'request')}" class="friend-avatar">
            <div class="friend-info">
                <div class="friend-name">${request.name || request.login}</div>
                <div class="friend-username">@${request.login}</div>
                <div class="friend-group">${request.group || 'Группа не указана'}</div>
            </div>
            <div class="friend-request-actions">
                <button class="decline-friend-btn" onclick="cancelFriendRequest(${request.id})">Отменить</button>
            </div>
        </div>
    `).join('');
}

// БЛОК: Отправка новой заявки в друзья.
async function addFriend() {
    const input = document.getElementById('friend-username');
    const username = input?.value.trim();

    if (!username) {
        alert('Введите username пользователя');
        return;
    }

    try {
        const response = await fetch('/api/friends/requests', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ username })
        });

        const data = await response.json();
        if (!response.ok) {
            alert(data.error || 'Не удалось добавить в друзья');
            return;
        }

        input.value = '';
        closeAddFriendModal();
        await loadFriendRequests();
        switchFriendRequestsTab('outgoing');
        alert('Заявка в друзья отправлена');
    } catch (err) {
        console.error('Ошибка добавления друга:', err);
        alert('Не удалось добавить в друзья');
    }
}

// БЛОК: Удаление пользователя из друзей.
async function removeFriend(friendId) {
    if (!confirm('Удалить этого пользователя из друзей?')) {
        return;
    }

    try {
        const response = await fetch(`/api/friends/${friendId}`, {
            method: 'DELETE',
            credentials: 'include'
        });

        if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            alert(data.error || 'Не удалось удалить друга');
            return;
        }

        await loadFriends();
    } catch (err) {
        console.error('Ошибка удаления друга:', err);
        alert('Не удалось удалить друга');
    }
}

// БЛОК: Принятие, отклонение и отмена заявок в друзья.
async function acceptFriendRequest(requestId) {
    try {
        const response = await fetch(`/api/friends/requests/${requestId}/accept`, {
            method: 'POST',
            credentials: 'include'
        });

        if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            alert(data.error || 'Не удалось принять заявку');
            return;
        }

        await loadFriendRequests();
        await loadFriends();
    } catch (err) {
        console.error('Ошибка принятия заявки:', err);
        alert('Не удалось принять заявку');
    }
}

async function declineFriendRequest(requestId) {
    try {
        const response = await fetch(`/api/friends/requests/${requestId}/decline`, {
            method: 'POST',
            credentials: 'include'
        });

        if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            alert(data.error || 'Не удалось отклонить заявку');
            return;
        }

        await loadFriendRequests();
    } catch (err) {
        console.error('Ошибка отклонения заявки:', err);
        alert('Не удалось отклонить заявку');
    }
}

async function cancelFriendRequest(requestId) {
    if (!confirm('Отменить эту заявку в друзья?')) {
        return;
    }

    try {
        const response = await fetch(`/api/friends/requests/${requestId}`, {
            method: 'DELETE',
            credentials: 'include'
        });

        if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            alert(data.error || 'Не удалось отменить заявку');
            return;
        }

        await loadFriendRequests();
    } catch (err) {
        console.error('Ошибка отмены заявки:', err);
        alert('Не удалось отменить заявку');
    }
}

// БЛОК: Локальная статистика профиля и выход из аккаунта.
function updateStats() {
    const completedEl = document.getElementById('deadlines-completed');
    const activeEl = document.getElementById('active-deadlines');
    if (completedEl) completedEl.textContent = '0';
    if (activeEl) activeEl.textContent = '0';
}

function logout() {
    if (confirm('Вы уверены, что хотите выйти?')) {
        fetch('/api/auth/logout', {
            method: 'POST',
            credentials: 'include'
        })
            .catch(err => console.error('Ошибка выхода:', err))
            .finally(() => {
                localStorage.removeItem('deadlinehub_current_user');
                window.location.href = '../auth/auth.html';
            });
    }
}
