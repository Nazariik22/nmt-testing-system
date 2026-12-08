import { auth, db } from "../config/firebase.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
    collection,
    getDocs,
    doc,
    getDoc,
    updateDoc
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

// Елементи сторінки

const sidebarUserName = document.querySelector("#sidebar-user-name");
const headerUserName = document.querySelector("#header-user-name");
const logoutButton = document.querySelector("#logout-button");

const usersTableBody = document.querySelector("#users-table-body");
const usersMessage = document.querySelector("#users-message");
const usersEmpty = document.querySelector("#users-empty");

const searchInput = document.querySelector("#search-input");
const roleFilter = document.querySelector("#role-filter");
const statusFilter = document.querySelector("#status-filter");
const refreshButton = document.querySelector("#refresh-button");

const totalCount = document.querySelector("#total-count");
const studentsCount = document.querySelector("#students-count");
const teachersCount = document.querySelector("#teachers-count");
const inactiveCount = document.querySelector("#inactive-count");

const resultsCount = document.querySelector("#results-count");

let users = [];
let classes = new Map();
let currentAdminId = null;

function showMessage(message, type = "") {
    usersMessage.textContent = message;
    usersMessage.className = "users-message";

    if (type) {
        usersMessage.classList.add(type);
    }

    usersMessage.hidden = false;
}

function hideMessage() {
    usersMessage.hidden = true;
}

function getRoleName(role) {
    const roles = {
        admin: "Адміністратор",
        teacher: "Учитель",
        student: "Учень"
    };

    return roles[role] || "Не визначено";
}

function getInitials(fullName) {
    if (!fullName) return "?";

    const words = fullName.trim().split(/\s+/);

    return words
        .slice(0, 2)
        .map(word => word[0])
        .join("")
        .toUpperCase();
}

async function loadUsers() {
    refreshButton.disabled = true;
    refreshButton.textContent = "Завантаження...";

    showMessage("Завантаження користувачів...");

    try {
        const [usersSnapshot, classesSnapshot] = await Promise.all([
            getDocs(collection(db, "users")),
            getDocs(collection(db, "classes"))
        ]);

        users = usersSnapshot.docs.map(document => ({
            id: document.id,
            ...document.data()
        }));

        classes = new Map(
            classesSnapshot.docs.map(document => [
                document.id,
                document.data().name || "Без назви"
            ])
        );

        updateSummary();
        renderUsers();

        hideMessage();

    } catch (error) {
        console.error("Помилка завантаження користувачів:", error);

        showMessage(
            "Не вдалося завантажити список користувачів або класів. Перевірте правила Firestore.",
            "error"
        );

    } finally {
        refreshButton.disabled = false;
        refreshButton.textContent = "↻ Оновити";
    }
}

function updateSummary() {
    totalCount.textContent = users.length;

    studentsCount.textContent = users.filter(
        user => user.role === "student"
    ).length;

    teachersCount.textContent = users.filter(
        user => user.role === "teacher"
    ).length;

    inactiveCount.textContent = users.filter(
        user => user.isActive !== true
    ).length;
}

// Відображення таблиці

function renderUsers() {
    const searchValue = searchInput.value.trim().toLowerCase();
    const selectedRole = roleFilter.value;
    const selectedStatus = statusFilter.value;

    const filteredUsers = users.filter(user => {
        const fullName = (user.fullName || "").toLowerCase();
        const username = (user.username || "").toLowerCase();

        const matchesSearch =
            fullName.includes(searchValue) ||
            username.includes(searchValue);

        const matchesRole =
            selectedRole === "all" || user.role === selectedRole;

        const isActive = user.isActive === true;

        const matchesStatus =
            selectedStatus === "all" ||
            (selectedStatus === "active" && isActive) ||
            (selectedStatus === "inactive" && !isActive);

        return matchesSearch && matchesRole && matchesStatus;
    });

    usersTableBody.innerHTML = "";

    usersEmpty.hidden = filteredUsers.length > 0;

    resultsCount.textContent = `Показано: ${filteredUsers.length} із ${users.length}`;

    filteredUsers.sort((a, b) =>
        (a.fullName || "").localeCompare(
            b.fullName || "",
            "uk"
        )
    );

    filteredUsers.forEach(user => {
        const row = document.createElement("tr");

        const isActive = user.isActive === true;
        const isCurrentAdmin = user.id === currentAdminId;
        const isAdmin = user.role === "admin";

        const className = user.classId
    ? classes.get(user.classId) || "Клас не знайдено"
    : "—";

        row.innerHTML = `
            <td>
                <div class="user-name-cell">
                    <div class="user-table-avatar">
                        ${getInitials(user.fullName)}
                    </div>
                    <strong>${escapeHTML(user.fullName || "Без імені")}</strong>
                </div>
            </td>

            <td>${escapeHTML(user.username || "—")}</td>

            <td>
                <span class="user-role">
                    ${getRoleName(user.role)}
                </span>
            </td>

            <td>${escapeHTML(className)}</td>

            <td>
                <span class="user-status ${isActive ? "" : "inactive"}">
                    ${isActive ? "Активний" : "Неактивний"}
                </span>
            </td>

            <td>
                ${
                    isAdmin
                        ? `<span class="user-action-button" title="Статус адміністратора змінюється окремо">Захищено</span>`
                        : `
                            <button
                                class="user-action-button"
                                data-user-id="${user.id}"
                                ${isCurrentAdmin ? "disabled" : ""}
                            >
                                ${isActive ? "Деактивувати" : "Активувати"}
                            </button>
                        `
                }
            </td>
        `;

        usersTableBody.appendChild(row);
    });

    usersTableBody.querySelectorAll("[data-user-id]").forEach(button => {
        button.addEventListener("click", () => {
            changeUserStatus(button.dataset.userId);
        });
    });
}

// Захист від вставлення HTML із даних користувача

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => {
        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return entities[character];
    });
}

// Активація / деактивація

async function changeUserStatus(userId) {
    const user = users.find(item => item.id === userId);

    if (!user || user.role === "admin") {
        return;
    }

    const newStatus = user.isActive !== true;

    const action = newStatus ? "активувати" : "деактивувати";

    const confirmed = confirm(
        `Ви впевнені, що хочете ${action} обліковий запис користувача ${user.fullName || user.username}?`
    );

    if (!confirmed) return;

    try {
        const userRef = doc(db, "users", userId);

        await updateDoc(userRef, {
            isActive: newStatus
        });

        user.isActive = newStatus;

        updateSummary();
        renderUsers();

        showMessage(
            `Статус користувача успішно змінено.`,
            "success"
        );

    } catch (error) {
        console.error("Помилка зміни статусу:", error);

        showMessage(
            "Не вдалося змінити статус користувача. Перевірте дозволи Firestore.",
            "error"
        );
    }
}

// Фільтри

searchInput.addEventListener("input", renderUsers);
roleFilter.addEventListener("change", renderUsers);
statusFilter.addEventListener("change", renderUsers);

refreshButton.addEventListener("click", loadUsers);

// Вихід

logoutButton.addEventListener("click", async () => {
    try {
        await signOut(auth);
        window.location.href = "../index.html";
    } catch (error) {
        console.error("Помилка виходу:", error);
        alert("Не вдалося вийти із системи.");
    }
});

// Перевірка авторизації

onAuthStateChanged(auth, async user => {
    if (!user) {
        window.location.href = "../index.html";
        return;
    }

    try {
        const userRef = doc(db, "users", user.uid);
        const userSnapshot = await getDoc(userRef);

        if (!userSnapshot.exists()) {
            await signOut(auth);
            window.location.href = "../index.html";
            return;
        }

        const userData = userSnapshot.data();

        if (userData.role !== "admin" || userData.isActive !== true) {
            await signOut(auth);
            window.location.href = "../index.html";
            return;
        }

        currentAdminId = user.uid;

        const fullName = userData.fullName || "Адміністратор";

        sidebarUserName.textContent = fullName;
        headerUserName.textContent = fullName;

        await loadUsers();

    } catch (error) {
        console.error("Помилка перевірки адміністратора:", error);

        alert("Не вдалося перевірити права адміністратора.");

        await signOut(auth);
        window.location.href = "../index.html";
    }
});