
import { auth, db } from "../config/firebase.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
    collection,
    getDocs,
    getDoc,
    query,
    orderBy,
    deleteDoc,
    doc
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

const testsContainer = document.getElementById("testsContainer");
const searchInput = document.getElementById("searchInput");
const subjectFilter = document.getElementById("subjectFilter");
const statusFilter = document.getElementById("statusFilter");
const createTestBtn = document.getElementById("createTestBtn");
const logoutBtn = document.getElementById("logoutBtn");

let allTests = [];

// Перевірка авторизації та ролі адміністратора
onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = "../login.html";
        return;
    }

    try {
        const userRef = doc(db, "users", user.uid);
        const userSnap = await getDoc(userRef);

        if (!userSnap.exists()) {
            alert("Профіль користувача не знайдено.");
            await signOut(auth);
            window.location.href = "../login.html";
            return;
        }

        const userData = userSnap.data();

        if (userData.role !== "admin" || userData.isActive !== true) {
            alert("У вас немає доступу до цієї сторінки.");
            window.location.href = "../login.html";
            return;
        }

        await loadTests();

    } catch (error) {
        console.error("Помилка перевірки адміністратора:", error);
        testsContainer.innerHTML = `
            <div class="tests-empty">
                Не вдалося перевірити доступ. Перевірте підключення до Firebase.
            </div>
        `;
    }
});

// Завантаження тестів
async function loadTests() {
    try {
        const testsQuery = query(
            collection(db, "tests"),
            orderBy("createdAt", "desc")
        );

        const snapshot = await getDocs(testsQuery);

        allTests = snapshot.docs.map((document) => ({
            id: document.id,
            ...document.data()
        }));

        renderTests();

    } catch (error) {
        console.error("Помилка завантаження тестів:", error);

        testsContainer.innerHTML = `
            <div class="tests-empty">
                Не вдалося завантажити тести.
            </div>
        `;
    }
}

// Відображення тестів
function renderTests() {
    const searchValue = searchInput.value.trim().toLowerCase();
    const selectedSubject = subjectFilter.value;
    const selectedStatus = statusFilter.value;

    const filteredTests = allTests.filter((test) => {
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

    if (filteredTests.length === 0) {
        testsContainer.innerHTML = `
            <div class="tests-empty">
                Тестів не знайдено.
            </div>
        `;
        return;
    }

    testsContainer.innerHTML = filteredTests.map((test) => {
        const status = test.status || "draft";
        const statusText = status === "published" ? "Опублікований" : "Чернетка";

        const createdAt = test.createdAt?.toDate
            ? test.createdAt.toDate().toLocaleDateString("uk-UA")
            : "—";

        return `
            <div class="test-card">
                <div class="test-card-info">
                    <h3>${escapeHTML(test.title || "Без назви")}</h3>

                    <div class="test-card-meta">
                        <span>${escapeHTML(test.subject || "Предмет не вказано")}</span>
                        <span>Створено: ${createdAt}</span>
                        <span class="test-status ${status}">
                            ${statusText}
                        </span>
                    </div>
                </div>

                <div class="test-card-actions">
                    <button
                        class="test-action-btn"
                        data-action="open"
                        data-id="${test.id}"
                    >
                        Відкрити
                    </button>

                    <button
                        class="test-action-btn delete"
                        data-action="delete"
                        data-id="${test.id}"
                    >
                        Видалити
                    </button>
                </div>
            </div>
        `;
    }).join("");
}

// Захист від вставлення HTML у текстові поля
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

// Пошук і фільтри
searchInput.addEventListener("input", renderTests);
subjectFilter.addEventListener("change", renderTests);
statusFilter.addEventListener("change", renderTests);

// Перехід до створення тесту
createTestBtn.addEventListener("click", () => {
    window.location.href = "../tests/create-test.html";
});

// Обробка кнопок у картках
testsContainer.addEventListener("click", async (event) => {
    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const testId = button.dataset.id;
    const action = button.dataset.action;

    if (action === "open") {
        window.location.href = `../tests/create-test.html?id=${encodeURIComponent(testId)}`;
        return;
    }

    if (action === "delete") {
        const confirmed = confirm(
            "Ви справді хочете видалити цей тест?"
        );

        if (!confirmed) return;

        try {
            await deleteDoc(doc(db, "tests", testId));

            allTests = allTests.filter((test) => test.id !== testId);
            renderTests();

        } catch (error) {
            console.error("Помилка видалення тесту:", error);
            alert("Не вдалося видалити тест.");
        }
    }
});

// Вихід із системи
if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
        try {
            await signOut(auth);
            window.location.href = "../login.html";
        } catch (error) {
            console.error("Помилка виходу:", error);
            alert("Не вдалося вийти із системи.");
        }
    });
}
