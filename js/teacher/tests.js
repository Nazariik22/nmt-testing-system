
import { auth, db } from "../config/firebase.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
    collection,
    query,
    where,
    getDocs,
    getDoc,
    doc,
    deleteDoc
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";


const testsContainer = document.getElementById("testsContainer");
const searchInput = document.getElementById("searchInput");
const subjectFilter = document.getElementById("subjectFilter");
const statusFilter = document.getElementById("statusFilter");
const createTestBtn = document.getElementById("createTestBtn");
const testsCount = document.getElementById("testsCount");
const logoutButton = document.getElementById("logout-button");

createTestBtn.disabled = true;

let currentUser = null;
let teacherSubjects = [];
let allTests = [];


/* ==============================
   ДОПОМІЖНІ ФУНКЦІЇ
============================== */

function getInitials(name) {
    if (!name) return "В";

    const parts = name.trim().split(/\s+/);

    return parts
        .slice(0, 2)
        .map(part => part[0])
        .join("")
        .toUpperCase();
}


function formatDate(timestamp) {
    if (!timestamp) return "Дата невідома";

    let date;

    if (typeof timestamp.toDate === "function") {
        date = timestamp.toDate();
    } else {
        date = new Date(timestamp);
    }

    if (isNaN(date.getTime())) {
        return "Дата невідома";
    }

    return date.toLocaleDateString("uk-UA");
}


function getStatusLabel(status) {
    if (status === "published") return "Опублікований";
    return "Чернетка";
}


function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => {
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


/* ==============================
   ДАНІ ПРОФІЛЮ
============================== */

function displayTeacherInfo(profile) {
    const fullName = profile.fullName || profile.username || "Учитель";
    const initials = getInitials(fullName);

    document.getElementById("sidebar-name").textContent = fullName;
    document.getElementById("sidebar-avatar").textContent = initials;
    document.getElementById("header-avatar").textContent = initials;
}


function displaySubjects() {
    subjectFilter.innerHTML = `
        <option value="">Усі мої предмети</option>
    `;

    teacherSubjects.forEach(subject => {
        const option = document.createElement("option");

        option.value = subject;
        option.textContent = subject;

        subjectFilter.appendChild(option);
    });

    createTestBtn.disabled = teacherSubjects.length === 0;

    if (teacherSubjects.length === 0) {
        createTestBtn.title = "Вам ще не призначено предметів";
    } else {
        createTestBtn.title = "";
    }
}


/* ==============================
   ЗАВАНТАЖЕННЯ ТЕСТІВ
============================== */

async function loadTeacherTests() {
    try {
        const testsQuery = query(
            collection(db, "tests"),
            where("teacherId", "==", currentUser.uid)
        );

        const snapshot = await getDocs(testsQuery);

        allTests = snapshot.docs.map(document => ({
            id: document.id,
            ...document.data()
        }));

        allTests.sort((a, b) => {
            const dateA = a.createdAt?.toMillis?.() || 0;
            const dateB = b.createdAt?.toMillis?.() || 0;

            return dateB - dateA;
        });

        renderTests();

    } catch (error) {
        console.error("Помилка завантаження тестів:", error);

        testsContainer.innerHTML = `
            <div class="tests-empty">
                <h3>Не вдалося завантажити тести</h3>
                <p>Перевірте з'єднання та спробуйте оновити сторінку.</p>
            </div>
        `;

        testsCount.textContent = "Помилка завантаження";
    }
}


/* ==============================
   ВІДОБРАЖЕННЯ ТЕСТІВ
============================== */

function renderTests() {
    const searchValue = searchInput.value.trim().toLowerCase();
    const selectedSubject = subjectFilter.value;
    const selectedStatus = statusFilter.value;

    const filteredTests = allTests.filter(test => {

        const title = (test.title || "").toLowerCase();
        const subject = test.subject || "";
        const status = test.status || "draft";

        const matchesSearch =
            title.includes(searchValue) ||
            subject.toLowerCase().includes(searchValue);

        const matchesSubject =
            !selectedSubject || subject === selectedSubject;

        const matchesStatus =
            !selectedStatus || status === selectedStatus;

        return matchesSearch && matchesSubject && matchesStatus;
    });

    testsCount.textContent =
        `Усього тестів: ${allTests.length} · Відображено: ${filteredTests.length}`;

    if (filteredTests.length === 0) {
        const hasFilters =
            searchValue || selectedSubject || selectedStatus;

        testsContainer.innerHTML = `
            <div class="tests-empty">
                <h3>
                    ${hasFilters
                        ? "Нічого не знайдено"
                        : "Банк тестів поки порожній"
                    }
                </h3>

                <p>
                    ${hasFilters
                        ? "Спробуйте змінити параметри пошуку або фільтри."
                        : "Створіть свій перший тест, щоб він з'явився у цьому списку."
                    }
                </p>
            </div>
        `;

        return;
    }

    testsContainer.innerHTML = filteredTests.map(test => {

        const status = test.status || "draft";
        const subject = escapeHTML(test.subject || "Предмет не вказано");
        const title = escapeHTML(test.title || "Без назви");
        const date = formatDate(test.createdAt);

        // Видалення доступне лише для чернеток
        const deleteButton = status === "draft"
            ? `
                <button
                    class="test-action-btn delete"
                    data-delete="${escapeHTML(test.id)}"
                    type="button"
                >
                    Видалити
                </button>
            `
            : "";

        // Чернетка — редагування.
        // Опублікований тест — попередній перегляд.
        const mainAction = status === "draft"
            ? `
                <button
                    class="test-action-btn primary"
                    data-edit="${escapeHTML(test.id)}"
                    type="button"
                >
                    Редагувати
                </button>
            `
            : `
                <button
                    class="test-action-btn primary"
                    data-preview="${escapeHTML(test.id)}"
                    type="button"
                >
                    Попередній перегляд
                </button>
            `;

        return `
            <article class="test-card">

                <div class="test-card-info">

                    <h3>${title}</h3>

                    <div class="test-card-meta">
                        <span>${subject}</span>

                        <span>Створено: ${date}</span>

                        <span class="test-status ${status}">
                            ${getStatusLabel(status)}
                        </span>
                    </div>

                </div>

                <div class="test-card-actions">

                    ${mainAction}

                    ${deleteButton}

                </div>

            </article>
        `;

    }).join("");
}


/* ==============================
   ДІЇ З ТЕСТАМИ
============================== */

testsContainer.addEventListener("click", async event => {

    // Попередній перегляд опублікованого тесту
    const previewButton = event.target.closest("[data-preview]");

    if (previewButton) {
        const testId = previewButton.dataset.preview;

        window.location.href =
            `preview-test.html?id=${encodeURIComponent(testId)}`;

        return;
    }

    // Редагування чернетки
    const editButton = event.target.closest("[data-edit]");

    if (editButton) {
        const testId = editButton.dataset.edit;

        window.location.href =
            `create-test.html?id=${encodeURIComponent(testId)}`;

        return;
    }

    // Видалення чернетки
    const deleteButton = event.target.closest("[data-delete]");

    if (deleteButton) {
        const testId = deleteButton.dataset.delete;

        const test = allTests.find(item => item.id === testId);

        if (!test || test.status !== "draft") {
            alert("Видаляти можна лише власні чернетки.");
            return;
        }

        const confirmed = confirm(
            "Ви справді хочете видалити цю чернетку?"
        );

        if (!confirmed) return;

        try {
            await deleteDoc(doc(db, "tests", testId));

            allTests = allTests.filter(item => item.id !== testId);

            renderTests();

        } catch (error) {
            console.error("Помилка видалення тесту:", error);
            alert("Не вдалося видалити тест.");
        }
    }

});


/* ==============================
   ПОШУК І ФІЛЬТРИ
============================== */

searchInput.addEventListener("input", renderTests);
subjectFilter.addEventListener("change", renderTests);
statusFilter.addEventListener("change", renderTests);


/* ==============================
   СТВОРЕННЯ ТЕСТУ
============================== */

createTestBtn.addEventListener("click", () => {

    if (teacherSubjects.length === 0) {
        alert("Вам ще не призначено жодного предмета.");
        return;
    }

    window.location.href = "create-test.html";

});


/* ==============================
   ВИХІД ІЗ СИСТЕМИ
============================== */

logoutButton.addEventListener("click", async () => {
    try {
        await signOut(auth);

        window.location.href = "../index.html";

    } catch (error) {
        console.error("Помилка виходу:", error);
        alert("Не вдалося вийти із системи.");
    }
});


/* ==============================
   ПЕРЕВІРКА АВТОРИЗАЦІЇ
============================== */

onAuthStateChanged(auth, async user => {

    if (!user) {
        window.location.href = "../index.html";
        return;
    }

    currentUser = user;

    try {
        const userRef = doc(db, "users", user.uid);
        const userSnapshot = await getDoc(userRef);

        if (!userSnapshot.exists()) {
            await signOut(auth);

            window.location.href = "../index.html";
            return;
        }

        const profile = userSnapshot.data();

        if (profile.role !== "teacher" || profile.isActive !== true) {
            await signOut(auth);

            window.location.href = "../index.html";
            return;
        }

        displayTeacherInfo(profile);

        teacherSubjects = Array.isArray(profile.subjects)
            ? profile.subjects
            : [];

        displaySubjects();

        await loadTeacherTests();

    } catch (error) {
        console.error("Помилка перевірки вчителя:", error);

        testsContainer.innerHTML = `
            <div class="tests-empty">
                <h3>Помилка завантаження кабінету</h3>
                <p>Не вдалося отримати дані облікового запису.</p>
            </div>
        `;
    }

});
