// ==========================================================================
// 👤 ЛОГИКА ПРОФИЛЯ (profile.js)
// ==========================================================================

let currentUser = null;
let friends = [];
let friendRequests = [];
let outgoingFriendRequests = [];
let activeFriendRequestsTab = 'incoming';

document.addEventListener('DOMContentLoaded', initProfile);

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

/**
 * Инициализация профиля
 */
async function initProfile() {
    const userStr = localStorage.getItem('deadlinehub_current_user');
    if (!userStr) {
        window.location.href = '../auth/auth.html';
        return;
    }
    currentUser = normalizeStoredUser(JSON.parse(userStr));
    localStorage.setItem('deadlinehub_current_user', JSON.stringify(currentUser));

    // 1. Отображаем данные из локального хранилища (мгновенно)
    renderUserData(currentUser);

    // 2. Загружаем свежие данные из БД
    await fetchUserProfile();

    // 3. Инициализируем друзей и статистику
    await loadFriends();
    await loadFriendRequests();
    updateStats();
}

/**
 * Получение свежих данных профиля из API
 */
async function fetchUserProfile() {
    try {
        const response = await fetch('/api/auth/me', {
            credentials: 'include'
        });
        if (!response.ok) throw new Error('Ошибка сети');

        const user = normalizeStoredUser(await response.json());

        // Обновляем UI и локальную сессию
        renderUserData(user);
        currentUser = user;
        localStorage.setItem('deadlinehub_current_user', JSON.stringify(user));
    } catch (err) {
        console.error("❌ Ошибка загрузки профиля:", err);
    }
}

/**
 * Отрисовка данных пользователя на странице
 */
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

    // Устанавливаем выбранную группу в списке
    if (user.group) {
        if (groupSelect) groupSelect.value = user.group;
        if (groupInfo) groupInfo.textContent = `Текущая группа: ${user.group}`;
    }
}

/**
 * СОХРАНЕНИЕ ГРУППЫ И СИНХРОНИЗАЦИЯ РАСПИСАНИЯ
 */
async function saveGroup() {
    const groupSelect = document.getElementById('group-select');
    const group = groupSelect.value;
    const userId = getCurrentUserId();

    if (!group) return alert('Пожалуйста, выберите группу');
    if (!userId) return alert('Не удалось определить пользователя');

    try {
        // 1. Отправляем запрос на обновление группы в профиле
        // Наш сервер в этот момент сам запустит fetchAndSaveScheduleByGroup
        const response = await fetch(`/api/user/${userId}/group`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ group: group })
        });

        if (response.ok) {
            // 2. Обновляем локальные данные, чтобы страница расписания видела новую группу
            currentUser.group = group;
            localStorage.setItem('deadlinehub_current_user', JSON.stringify(currentUser));

            // 3. Обновляем текст на странице
            const groupInfo = document.getElementById('group-info');
            if (groupInfo) groupInfo.textContent = `Текущая группа: ${group}`;

            alert('✅ Группа сохранена! Расписание обновится в течение нескольких секунд.');
        } else {
            alert('Ошибка при сохранении группы на сервере');
        }
    } catch (err) {
        console.error(err);
        alert('❌ Не удалось сохранить группу');
    }
}

/**
 * СМЕНА АВАТАРА
 */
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

// Утилиты для UI
window.changeAvatar = () => document.getElementById('avatar-modal')?.classList.add('active');
window.closeAvatarModal = () => document.getElementById('avatar-modal')?.classList.remove('active');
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

/**
 * ДРУЗЬЯ
 */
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

async function loadFriendRequests() {
    const badgeEl = document.getElementById('incoming-friend-requests-count');
    const outgoingBadgeEl = document.getElementById('outgoing-friend-requests-count');

    try {
        const [incomingResponse, outgoingResponse] = await Promise.all([
            fetch('/api/friend-requests', {
                credentials: 'include'
            }),
            fetch('/api/friend-requests/outgoing', {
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

function renderFriendsList(items) {
    const container = document.getElementById('friends-list');
    const countEl = document.getElementById('friends-count');
    if (!container) return;

    if (countEl) countEl.textContent = friends.length;

    if (!items.length) {
        container.innerHTML = '<div class="empty-friends">👥 Друзей пока нет</div>';
        return;
    }

    container.innerHTML = items.map(f => `
        <div class="friend-card">
            <img src="${f.avatar || 'https://i.pravatar.cc/150?u=' + (f.login || 'friend')}" class="friend-avatar">
            <div class="friend-info">
                <div class="friend-name">${f.name || f.login}</div>
                <div class="friend-username">@${f.login}</div>
                <div class="friend-group">${f.group || 'Группа не указана'}</div>
            </div>
            <button class="remove-friend-btn" onclick="removeFriend(${f.id})" title="Удалить из друзей">×</button>
        </div>
    `).join('');
}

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

async function addFriend() {
    const input = document.getElementById('friend-username');
    const username = input?.value.trim();

    if (!username) {
        alert('Введите username пользователя');
        return;
    }

    try {
        const response = await fetch('/api/friend-requests', {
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

async function acceptFriendRequest(requestId) {
    try {
        const response = await fetch(`/api/friend-requests/${requestId}/accept`, {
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
        const response = await fetch(`/api/friend-requests/${requestId}/decline`, {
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
        const response = await fetch(`/api/friend-requests/${requestId}`, {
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

function updateStats() {
    const completedEl = document.getElementById('deadlines-completed');
    const activeEl = document.getElementById('active-deadlines');
    if (completedEl) completedEl.textContent = "0";
    if (activeEl) activeEl.textContent = "0";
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
