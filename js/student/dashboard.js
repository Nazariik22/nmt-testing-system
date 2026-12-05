import { auth, db } from "../config/firebase.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
    doc,
    getDoc,
    collection,
    getDocs,
    query,
    where
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

// =====================================================
// ЕЛЕМЕНТИ СТОРІНКИ
// =====================================================

const loadingElement = document.getElementById("page-loading");
const logoutButton = document.getElementById("logout-button");

const welcomeName = document.getElementById("welcome-name");
const profileName = document.getElementById("profile-name");
const profileClass = document.getElementById("profile-class");
const profileStatus = document.getElementById("profile-status");

const sidebarName = document.getElementById("sidebar-name");
const sidebarAvatar = document.getElementById("sidebar-avatar");
const headerAvatar = document.getElementById("header-avatar");

const sessionsList = document.getElementById("sessions-list");
const sessionsEmpty = document.getElementById("sessions-empty");

// =====================================================
// ПЕРЕХІД НА СТОРІНКУ ВХОДУ
// =====================================================

function goToLogin() {
    window.location.replace("../index.html");
}

// =====================================================
// ОТРИМАННЯ ПЕРШОЇ ЛІТЕРИ ІМЕНІ
// =====================================================

function getInitial(name) {
    return name ? name.trim().charAt(0).toUpperCase() : "У";
}

// =====================================================
// ВІДОБРАЖЕННЯ ДАНИХ УЧНЯ
// =====================================================

function displayStudentData(profile, className) {
    const fullName = profile.fullName || profile.username || "Учень";

    welcomeName.textContent = `Вітаємо, ${fullName}!`;
    profileName.textContent = fullName;
    profileClass.textContent = className;

    sidebarName.textContent = fullName;

    const initial = getInitial(fullName);

    sidebarAvatar.textContent = initial;
    headerAvatar.textContent = initial;

    profileStatus.textContent = "Активний";
}

// =====================================================
// ОТРИМАННЯ НАЗВИ КЛАСУ
// =====================================================

async function getStudentClass(classId) {
    if (!classId) {
        return "Клас не призначено";
    }

    try {
        const classRef = doc(db, "classes", classId);
        const classSnapshot = await getDoc(classRef);

        if (!classSnapshot.exists()) {
            return "Клас не знайдено";
        }

        const classData = classSnapshot.data();

        if (classData.isActive === false) {
            return "Клас неактивний";
        }

        return classData.name || "Клас не вказано";

    } catch (error) {
        console.error("Помилка завантаження класу:", error);
        return "Не вдалося завантажити клас";
    }
}

// =====================================================
// ФОРМАТУВАННЯ ДАТИ
// =====================================================

function formatDate(timestamp) {
    if (!timestamp) {
        return "Дату не визначено";
    }

    const date = timestamp.toDate
        ? timestamp.toDate()
        : new Date(timestamp);

    if (Number.isNaN(date.getTime())) {
        return "Дату не визначено";
    }

    return new Intl.DateTimeFormat("uk-UA", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    }).format(date);
}

// =====================================================
// ОТРИМАННЯ НАЗВ ПРЕДМЕТІВ
// =====================================================

function getSubjectNames(session) {
    if (Array.isArray(session.subjects) && session.subjects.length > 0) {
        return session.subjects.map(item => {
            return typeof item === "string"
                ? item
                : item.subject || item.title || "Предмет";
        });
    }

    if (Array.isArray(session.blocks)) {
        return session.blocks.flatMap(block =>
            (block.tests || []).map(test => test.subject || test.title)
        );
    }

    return [];
}

// =====================================================
// ВІДОБРАЖЕННЯ ОДНІЄЇ КАРТКИ ТЕСТУВАННЯ
// =====================================================

function createSessionCard(session, sessionId) {
    const card = document.createElement("article");
    card.className = "testing-card";

    const title = document.createElement("h3");
    title.textContent = session.title || "Тестування";

    const date = document.createElement("p");
    date.className = "testing-card-date";
    date.textContent = `Дата проведення: ${formatDate(session.plannedAt)}`;

    const subjects = document.createElement("p");
    subjects.className = "testing-card-subjects";

    const subjectNames = getSubjectNames(session);

    subjects.textContent = subjectNames.length
        ? `Предмети: ${subjectNames.join(", ")}`
        : "Предмети: інформація уточнюється";

    const status = document.createElement("span");
    status.className = "testing-card-status";

    const statusLabels = {
        scheduled: "Заплановано",
        active: "Доступне",
        completed: "Завершено",
        cancelled: "Скасовано"
    };

    status.textContent = statusLabels[session.status] || "Призначено";

    const button = document.createElement("a");
    button.className = "testing-card-button";
    button.href = `session-entry.html?sessionId=${encodeURIComponent(sessionId)}`;
    button.textContent = "Відкрити тестування";

    if (session.status === "completed" || session.status === "cancelled") {
        button.classList.add("disabled");
        button.setAttribute("aria-disabled", "true");
        button.removeAttribute("href");
    }

    card.append(
        title,
        date,
        subjects,
        status,
        button
    );

    return card;
}

// =====================================================
// ЗАВАНТАЖЕННЯ ПРИЗНАЧЕНИХ ТЕСТУВАНЬ
// =====================================================

async function loadStudentSessions(classId) {
    sessionsList.innerHTML = "";

    if (!classId) {
        sessionsEmpty.style.display = "block";
        return;
    }

    try {
        const sessionsRef = collection(db, "studentSessions");

        // Завантажуємо лише тестування свого класу.
        const sessionsQuery = query(
            sessionsRef,
            where("classId", "==", classId)
        );

        const snapshot = await getDocs(sessionsQuery);

        const sessions = [];

        snapshot.forEach(documentSnapshot => {
            sessions.push({
                id: documentSnapshot.id,
                ...documentSnapshot.data()
            });
        });

        // Сортуємо за датою проведення.
        sessions.sort((a, b) => {
            const dateA = a.plannedAt?.toMillis
                ? a.plannedAt.toMillis()
                : new Date(a.plannedAt || 0).getTime();

            const dateB = b.plannedAt?.toMillis
                ? b.plannedAt.toMillis()
                : new Date(b.plannedAt || 0).getTime();

            return dateA - dateB;
        });

        if (sessions.length === 0) {
            sessionsEmpty.style.display = "block";
            return;
        }

        sessionsEmpty.style.display = "none";

        sessions.forEach(session => {
            const card = createSessionCard(session, session.id);
            sessionsList.appendChild(card);
        });

    } catch (error) {
        console.error("Помилка завантаження тестувань:", error);

        sessionsEmpty.style.display = "block";
        sessionsEmpty.innerHTML = `
            <div class="empty-icon">!</div>
            <h3>Не вдалося завантажити тестування</h3>
            <p>Спробуйте оновити сторінку або зверніться до адміністратора.</p>
        `;
    }
}

// =====================================================
// ПЕРЕВІРКА АВТОРИЗАЦІЇ ТА ЗАВАНТАЖЕННЯ ПРОФІЛЮ
// =====================================================

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        goToLogin();
        return;
    }

    try {
        const userRef = doc(db, "users", user.uid);
        const userSnapshot = await getDoc(userRef);

        if (!userSnapshot.exists()) {
            alert("Профіль користувача не знайдено.");
            await signOut(auth);
            goToLogin();
            return;
        }

        const profile = userSnapshot.data();

        // Перевірка ролі.
        if (profile.role !== "student") {
            if (profile.role === "admin") {
                window.location.replace("../admin/dashboard.html");
                return;
            }

            alert("У вас немає доступу до кабінету учня.");
            await signOut(auth);
            goToLogin();
            return;
        }

        // Перевірка активності облікового запису.
        if (profile.isActive !== true) {
            alert("Ваш обліковий запис деактивовано. Зверніться до адміністратора.");
            await signOut(auth);
            goToLogin();
            return;
        }

        const className = await getStudentClass(profile.classId);

        displayStudentData(profile, className);

        await loadStudentSessions(profile.classId);

        loadingElement.style.display = "none";

    } catch (error) {
        console.error("Помилка завантаження кабінету:", error);

        alert("Не вдалося завантажити кабінет. Спробуйте увійти ще раз.");

        await signOut(auth);
        goToLogin();
    }
});

// =====================================================
// ВИХІД ІЗ СИСТЕМИ
// =====================================================

logoutButton.addEventListener("click", async () => {
    try {
        await signOut(auth);
        goToLogin();
    } catch (error) {
        console.error("Помилка виходу:", error);
        alert("Не вдалося вийти із системи.");
    }
});