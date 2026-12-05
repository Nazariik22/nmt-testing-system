
import { auth, db } from "../config/firebase.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
    collection,
    getDocs,
    getDoc,
    deleteDoc,
    doc
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

// =====================================================
// ЕЛЕМЕНТИ СТОРІНКИ
// =====================================================

const testsContainer = document.getElementById("testsContainer");

const searchInput = document.getElementById("searchInput");
const subjectFilter = document.getElementById("subjectFilter");
const statusFilter = document.getElementById("statusFilter");

const createTestBtn = document.getElementById("createTestBtn");
const refreshTestsBtn = document.getElementById("refreshTestsBtn");
const logoutBtn = document.getElementById("logoutBtn");

const sidebarUserName = document.getElementById("sidebar-user-name");
const headerUserName = document.getElementById("header-user-name");

const sidebarAvatar = document.getElementById("sidebar-avatar");
const headerAvatar = document.getElementById("header-avatar");

const statTotal = document.getElementById("stat-total");
const statDrafts = document.getElementById("stat-drafts");
const statPublished = document.getElementById("stat-published");

const resultsCount = document.getElementById("resultsCount");

// =====================================================
// ДАНІ
// =====================================================

let allTests = [];
let usersMap = new Map();

// =====================================================
// АВТОРИЗАЦІЯ АДМІНІСТРАТОРА
// =====================================================

onAuthStateChanged(auth, async (user) => {

    if (!user) {
        window.location.href = "../index.html";
        return;
    }

    try {

        const userRef = doc(db, "users", user.uid);
        const userSnap = await getDoc(userRef);

        if (!userSnap.exists()) {
            await signOut(auth);
            window.location.href = "../index.html";
            return;
        }

        const userData = userSnap.data();

        if (userData.role !== "admin" || userData.isActive !== true) {
            await signOut(auth);
            window.location.href = "../index.html";
            return;
        }

        setAdminInfo(userData);

        await loadTests();

    } catch (error) {

        console.error("Помилка перевірки адміністратора:", error);

        showMessage(
            "Не вдалося перевірити доступ. Перевірте підключення до Firebase."
        );

    }

});

// =====================================================
// ІНФОРМАЦІЯ ПРО АДМІНІСТРАТОРА
// =====================================================

function setAdminInfo(userData) {

    const fullName = userData.fullName || "Адміністратор";

    const firstLetter = fullName.trim().charAt(0).toUpperCase() || "А";

    if (sidebarUserName) {
        sidebarUserName.textContent = fullName;
    }

    if (headerUserName) {
        headerUserName.textContent = fullName;
    }

    if (sidebarAvatar) {
        sidebarAvatar.textContent = firstLetter;
    }

    if (headerAvatar) {
        headerAvatar.textContent = firstLetter;
    }

}

// =====================================================
// ЗАВАНТАЖЕННЯ КОРИСТУВАЧІВ ДЛЯ ВИЗНАЧЕННЯ АВТОРІВ
// =====================================================

async function loadUsers() {

    try {

        const snapshot = await getDocs(collection(db, "users"));

        usersMap.clear();

        snapshot.forEach((document) => {

            const userData = document.data();

            usersMap.set(document.id, {
                fullName: userData.fullName || "Користувач",
                role: userData.role || ""
            });

        });

    } catch (error) {

        console.error("Не вдалося завантажити користувачів:", error);

        usersMap.clear();

    }

}

// =====================================================
// ЗАВАНТАЖЕННЯ ТЕСТІВ
// =====================================================

async function loadTests() {

    testsContainer.innerHTML = `
        <div class="tests-empty">
            Завантаження тестів...
        </div>
    `;

    if (refreshTestsBtn) {
        refreshTestsBtn.disabled = true;
        refreshTestsBtn.textContent = "Завантаження...";
    }

    try {

        const [testsSnapshot] = await Promise.all([
            getDocs(collection(db, "tests")),
            loadUsers()
        ]);

        allTests = testsSnapshot.docs.map((document) => ({
            id: document.id,
            ...document.data()
        }));

        // Сортування за датою створення
        allTests.sort((a, b) => {
            const dateA = a.createdAt?.toMillis
                ? a.createdAt.toMillis()
                : 0;

            const dateB = b.createdAt?.toMillis
                ? b.createdAt.toMillis()
                : 0;

            return dateB - dateA;
        });

        updateStatistics();
        renderTests();

    } catch (error) {

        console.error("Помилка завантаження тестів:", error);

        showMessage("Не вдалося завантажити тести. Перевірте підключення до Firebase.");

    } finally {

        if (refreshTestsBtn) {
            refreshTestsBtn.disabled = false;
            refreshTestsBtn.textContent = "↻ Оновити";
        }

    }

}

// =====================================================
// ВИЗНАЧЕННЯ АВТОРА ТЕСТУ
// =====================================================

function getTestAuthor(test) {

    const authorId =
        test.teacherId ||
        test.createdBy ||
        test.authorId ||
        "";

    if (authorId && usersMap.has(authorId)) {
        return usersMap.get(authorId).fullName;
    }

    return (
        test.teacherName ||
        test.createdByName ||
        test.authorName ||
        "Не вказано"
    );

}

// =====================================================
// КІЛЬКІСТЬ ЗАПИТАНЬ
// =====================================================

function getQuestionCount(test) {

    if (Number.isInteger(test.questionCount)) {
        return test.questionCount;
    }

    if (Array.isArray(test.questions)) {
        return test.questions.length;
    }

    return 0;

}

// =====================================================
// СТАТИСТИКА
// =====================================================

function updateStatistics() {

    const total = allTests.length;

    const drafts = allTests.filter(
        test => (test.status || "draft") === "draft"
    ).length;

    const published = allTests.filter(
        test => test.status === "published"
    ).length;

    if (statTotal) {
        statTotal.textContent = total;
    }

    if (statDrafts) {
        statDrafts.textContent = drafts;
    }

    if (statPublished) {
        statPublished.textContent = published;
    }

}

// =====================================================
// ФОРМАТУВАННЯ ДАТИ
// =====================================================

function formatDate(timestamp) {

    if (!timestamp?.toDate) {
        return "—";
    }

    return timestamp.toDate().toLocaleDateString("uk-UA", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
    });

}

// =====================================================
// ВІДОБРАЖЕННЯ ТЕСТІВ
// =====================================================

function renderTests() {

    const searchValue = searchInput.value.trim().toLowerCase();

    const selectedSubject = subjectFilter.value;
    const selectedStatus = statusFilter.value;

    const filteredTests = allTests.filter((test) => {

        const title = (test.title || "").toLowerCase();
        const subject = test.subject || "";
        const author = getTestAuthor(test).toLowerCase();

        const status = test.status || "draft";

        const matchesSearch =
            title.includes(searchValue) ||
            subject.toLowerCase().includes(searchValue) ||
            author.includes(searchValue);

        const matchesSubject =
            !selectedSubject || subject === selectedSubject;

        const matchesStatus =
            !selectedStatus || status === selectedStatus;

        return matchesSearch && matchesSubject && matchesStatus;

    });

    if (resultsCount) {
        resultsCount.textContent =
            `Знайдено тестів: ${filteredTests.length} із ${allTests.length}`;
    }

    if (filteredTests.length === 0) {

        testsContainer.innerHTML = `
            <div class="tests-empty">
                <div class="tests-empty-icon">▧</div>
                <strong>Тестів не знайдено</strong>
                <p>Спробуйте змінити параметри пошуку або фільтри.</p>
            </div>
        `;

        return;

    }

    testsContainer.innerHTML = filteredTests.map((test) => {

        const status = test.status || "draft";

        const statusText =
            status === "published"
                ? "Опублікований"
                : status === "draft"
                    ? "Чернетка"
                    : "Інший статус";

        const statusClass =
            status === "published"
                ? "published"
                : "draft";

        const questionCount = getQuestionCount(test);
        const author = getTestAuthor(test);
        const createdAt = formatDate(test.createdAt);

        return `
            <article class="test-card">

                <div class="test-card-info">

                    <div class="test-card-title-row">
                        <h3>${escapeHTML(test.title || "Без назви")}</h3>

                        <span class="test-status ${statusClass}">
                            ${statusText}
                        </span>
                    </div>

                    <div class="test-card-meta">

                        <span class="test-meta-item">
                            <span class="meta-icon">▤</span>
                            ${escapeHTML(test.subject || "Предмет не вказано")}
                        </span>

                        <span class="test-meta-item">
                            <span class="meta-icon">▧</span>
                            ${questionCount} запитань
                        </span>

                        <span class="test-meta-item">
                            <span class="meta-icon">♙</span>
                            ${escapeHTML(author)}
                        </span>

                        <span class="test-meta-item">
                            <span class="meta-icon">◷</span>
                            ${createdAt}
                        </span>

                    </div>

                </div>

                <div class="test-card-actions">

                    <button
                        class="test-action-btn"
                        data-action="open"
                        data-id="${escapeHTML(test.id)}"
                    >
                        Відкрити
                    </button>

                    <button
                        class="test-action-btn delete"
                        data-action="delete"
                        data-id="${escapeHTML(test.id)}"
                    >
                        Видалити
                    </button>

                </div>

            </article>
        `;

    }).join("");

}

// =====================================================
// ЗАХИСТ HTML
// =====================================================

function escapeHTML(value) {

    return String(value).replace(/[&<>"']/g, (char) => {

        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return entities[char];

    });

}

// =====================================================
// ПОВІДОМЛЕННЯ
// =====================================================

function showMessage(message) {

    testsContainer.innerHTML = `
        <div class="tests-empty">
            ${escapeHTML(message)}
        </div>
    `;

    if (resultsCount) {
        resultsCount.textContent = "Не вдалося завантажити список";
    }

}

// =====================================================
// ПОШУК І ФІЛЬТРИ
// =====================================================

searchInput.addEventListener("input", renderTests);

subjectFilter.addEventListener("change", renderTests);

statusFilter.addEventListener("change", renderTests);

// =====================================================
// СТВОРЕННЯ ТЕСТУ
// =====================================================

createTestBtn.addEventListener("click", () => {

    window.location.href = "create-test.html";

});

// =====================================================
// ОНОВЛЕННЯ СПИСКУ
// =====================================================

if (refreshTestsBtn) {

    refreshTestsBtn.addEventListener("click", async () => {
        await loadTests();
    });

}

// =====================================================
// ДІЇ З ТЕСТАМИ
// =====================================================

testsContainer.addEventListener("click", async (event) => {

    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const testId = button.dataset.id;
    const action = button.dataset.action;

    if (!testId) return;

    // Відкриття тесту
    if (action === "open") {

        window.location.href =
            `create-test.html?id=${encodeURIComponent(testId)}`;

        return;

    }

    // Видалення тесту
    if (action === "delete") {

        const confirmed = confirm(
            "Ви справді хочете видалити цей тест?\n\nЦю дію неможливо скасувати."
        );

        if (!confirmed) return;

        button.disabled = true;
        button.textContent = "Видалення...";

        try {

            await deleteDoc(doc(db, "tests", testId));

            allTests = allTests.filter(
                test => test.id !== testId
            );

            updateStatistics();
            renderTests();

        } catch (error) {

            console.error("Помилка видалення тесту:", error);

            alert("Не вдалося видалити тест. Перевірте підключення та права доступу.");

            button.disabled = false;
            button.textContent = "Видалити";

        }

    }

});

// =====================================================
// ВИХІД ІЗ СИСТЕМИ
// =====================================================

if (logoutBtn) {

    logoutBtn.addEventListener("click", async () => {

        logoutBtn.disabled = true;
        logoutBtn.textContent = "Вихід...";

        try {

            await signOut(auth);

            window.location.href = "../index.html";

        } catch (error) {

            console.error("Помилка виходу:", error);

            alert("Не вдалося вийти із системи.");

            logoutBtn.disabled = false;
            logoutBtn.innerHTML = "<span>↪</span> Вийти із системи";

        }

    });

}
