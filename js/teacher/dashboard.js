
import { auth, db } from "../config/firebase.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
    doc,
    getDoc,
    collection,
    query,
    where,
    getDocs
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";


// ==============================
// ЕЛЕМЕНТИ СТОРІНКИ
// ==============================

const loadingElement = document.getElementById("page-loading");
const logoutButton = document.getElementById("logout-button");

const welcomeName = document.getElementById("welcome-name");
const profileName = document.getElementById("profile-name");
const profileUsername = document.getElementById("profile-username");
const profileStatus = document.getElementById("profile-status");

const sidebarName = document.getElementById("sidebar-name");
const sidebarAvatar = document.getElementById("sidebar-avatar");
const headerAvatar = document.getElementById("header-avatar");

const subjectsGrid = document.getElementById("subjects-grid");
const subjectsCount = document.getElementById("subjects-count");

const testsCount = document.getElementById("tests-count");
const publishedCount = document.getElementById("published-count");

const dashboardTestsContainer = document.getElementById(
    "dashboard-tests-container"
);


// ==============================
// ІКОНКИ ПРЕДМЕТІВ
// ==============================

const subjectIcons = {
    "Українська мова": "А",
    "Українська література": "К",
    "Математика": "∑",
    "Історія України": "І",
    "Англійська мова": "EN",
    "Біологія": "Б",
    "Географія": "Г",
    "Фізика": "Ф",
    "Хімія": "Х"
};


// ==============================
// ДОПОМІЖНІ ФУНКЦІЇ
// ==============================

function goToLogin() {
    window.location.replace("../index.html");
}


function getInitial(name) {
    return name
        ? name.trim().charAt(0).toUpperCase()
        : "В";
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


// ==============================
// ПРОФІЛЬ УЧИТЕЛЯ
// ==============================

function displayTeacherProfile(profile) {
    const fullName = profile.fullName || profile.username || "Учитель";

    welcomeName.textContent = `Вітаємо, ${fullName}!`;
    profileName.textContent = fullName;
    profileUsername.textContent = profile.username || "Не вказано";

    sidebarName.textContent = fullName;

    const initial = getInitial(fullName);

    sidebarAvatar.textContent = initial;
    headerAvatar.textContent = initial;

    profileStatus.textContent = "Активний";
}


// ==============================
// ВІДОБРАЖЕННЯ ПРЕДМЕТІВ
// ==============================

function displaySubjects(subjects) {
    subjectsGrid.replaceChildren();

    const validSubjects = Array.isArray(subjects)
        ? [...new Set(
            subjects
                .filter(subject => typeof subject === "string")
                .map(subject => subject.trim())
                .filter(Boolean)
        )]
        : [];

    subjectsCount.textContent = validSubjects.length;

    if (validSubjects.length === 0) {
        const message = document.createElement("div");

        message.className = "no-subjects";
        message.textContent =
            "За вашим обліковим записом поки не закріплено жодного предмета. Зверніться до адміністратора.";

        subjectsGrid.appendChild(message);
        return;
    }

    validSubjects.forEach(subject => {
        const card = document.createElement("div");
        card.className = "subject-card";

        const icon = document.createElement("div");
        icon.className = "subject-icon";
        icon.textContent =
            subjectIcons[subject] || subject.charAt(0).toUpperCase();

        const content = document.createElement("div");

        const title = document.createElement("h3");
        title.textContent = subject;

        const subtitle = document.createElement("span");
        subtitle.textContent = "Предмет викладання";

        content.append(title, subtitle);
        card.append(icon, content);

        subjectsGrid.appendChild(card);
    });
}


// ==============================
// ЗАВАНТАЖЕННЯ ТЕСТІВ
// ==============================

async function loadTeacherTests(userId) {

    try {

        const testsQuery = query(
            collection(db, "tests"),
            where("teacherId", "==", userId)
        );

        const snapshot = await getDocs(testsQuery);

        const tests = snapshot.docs.map(document => ({
            id: document.id,
            ...document.data()
        }));

        // Сортування за датою створення
        tests.sort((a, b) => {

            const dateA = a.createdAt?.toMillis?.() || 0;
            const dateB = b.createdAt?.toMillis?.() || 0;

            return dateB - dateA;

        });

        // Загальна кількість тестів
        testsCount.textContent = tests.length;

        // Кількість опублікованих тестів
        const publishedTests = tests.filter(
            test => test.status === "published"
        );

        publishedCount.textContent = publishedTests.length;

        // Відображення останніх тестів
        displayDashboardTests(tests);

    } catch (error) {

        console.error("Помилка завантаження тестів:", error);

        testsCount.textContent = "—";
        publishedCount.textContent = "—";

        dashboardTestsContainer.innerHTML = `
            <div class="empty-state">
                <h3>Не вдалося завантажити тести</h3>
                <p>
                    Перевірте підключення та права доступу до банку тестів.
                </p>
            </div>
        `;
    }
}


// ==============================
// ВІДОБРАЖЕННЯ ТЕСТІВ НА ДАШБОРДІ
// ==============================

function displayDashboardTests(tests) {

    dashboardTestsContainer.replaceChildren();

    if (tests.length === 0) {

        dashboardTestsContainer.innerHTML = `
            <div class="empty-state">
                <div class="empty-icon">▤</div>

                <h3>Банк тестів поки порожній</h3>

                <p>
                    Створіть перший тест, щоб він з'явився у цьому списку.
                </p>

                <a href="tests.html" class="teacher-tests-link">
                    Перейти до банку тестів →
                </a>
            </div>
        `;

        return;
    }

    // Показуємо лише 5 останніх тестів
    const recentTests = tests.slice(0, 5);

    const list = document.createElement("div");
    list.className = "dashboard-tests-list";

    recentTests.forEach(test => {

        const status = test.status || "draft";
        const title = escapeHTML(test.title || "Без назви");
        const subject = escapeHTML(
            test.subject || "Предмет не вказано"
        );

        const date = formatDate(test.createdAt);

        const card = document.createElement("article");
        card.className = "dashboard-test-card";

        const info = document.createElement("div");
        info.className = "dashboard-test-info";

        const heading = document.createElement("h3");
        heading.textContent = title;

        const meta = document.createElement("div");
        meta.className = "dashboard-test-meta";

        const subjectElement = document.createElement("span");
        subjectElement.textContent = subject;

        const dateElement = document.createElement("span");
        dateElement.textContent = `Створено: ${date}`;

        const statusElement = document.createElement("span");
        statusElement.className = `test-status ${status}`;
        statusElement.textContent =
            status === "published" ? "Опублікований" : "Чернетка";

        meta.append(
            subjectElement,
            dateElement,
            statusElement
        );

        info.append(heading, meta);

        const actions = document.createElement("div");
        actions.className = "dashboard-test-actions";

        const actionLink = document.createElement("a");
        actionLink.className = "test-action-btn primary";

        if (status === "published") {

            actionLink.href =
                `preview-test.html?id=${encodeURIComponent(test.id)}`;

            actionLink.textContent = "Переглянути";

        } else {

            actionLink.href =
                `create-test.html?id=${encodeURIComponent(test.id)}`;

            actionLink.textContent = "Редагувати";

        }

        actions.appendChild(actionLink);

        card.append(info, actions);

        list.appendChild(card);

    });

    dashboardTestsContainer.appendChild(list);

    //// Посилання на повний список
    //const footer = document.createElement("div");
    //footer.className = "dashboard-tests-footer";

    //const allTestsLink = document.createElement("a");
    //allTestsLink.href = "tests.html";
    //allTestsLink.className = "teacher-tests-link";
    //allTestsLink.textContent = "Переглянути всі тести →";

    //footer.appendChild(allTestsLink);

    //dashboardTestsContainer.appendChild(footer);
}


// ==============================
// АВТОРИЗАЦІЯ ТА ЗАВАНТАЖЕННЯ КАБІНЕТУ
// ==============================

onAuthStateChanged(auth, async user => {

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

        // Перевірка ролі
        if (profile.role !== "teacher") {

            if (profile.role === "admin") {
                window.location.replace("../admin/dashboard.html");
                return;
            }

            if (profile.role === "student") {
                window.location.replace("../student/dashboard.html");
                return;
            }

            alert("У вас немає доступу до кабінету вчителя.");

            await signOut(auth);
            goToLogin();

            return;
        }

        // Перевірка активності
        if (profile.isActive !== true) {

            alert(
                "Ваш обліковий запис деактивовано. Зверніться до адміністратора."
            );

            await signOut(auth);
            goToLogin();

            return;
        }

        // Відображення профілю та предметів
        displayTeacherProfile(profile);
        displaySubjects(profile.subjects);

        // Завантаження тестів із Firestore
        await loadTeacherTests(user.uid);

        // Приховуємо екран завантаження
        loadingElement.style.display = "none";

    } catch (error) {

        console.error(
            "Помилка завантаження кабінету вчителя:",
            error
        );

        alert(
            "Не вдалося завантажити кабінет. Спробуйте увійти ще раз."
        );

        await signOut(auth);
        goToLogin();
    }

});


// ==============================
// ВИХІД ІЗ СИСТЕМИ
// ==============================

logoutButton.addEventListener("click", async () => {

    try {

        await signOut(auth);
        goToLogin();

    } catch (error) {

        console.error("Помилка виходу:", error);

        alert("Не вдалося вийти із системи.");
    }

});


// ==============================
// ДІЇ З КАРТКАМИ ТЕСТІВ
// ==============================

// Переходи реалізовані через посилання у картках.
// Додатковий обробник не потрібен.
