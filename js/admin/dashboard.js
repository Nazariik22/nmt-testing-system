
// =====================================================
// NMT SYSTEM — ПАНЕЛЬ АДМІНІСТРАТОРА
// Завантаження профілю та статистики системи
// =====================================================

import { auth, db } from "../config/firebase.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
    doc,
    getDoc,
    collection,
    getDocs
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";


// =====================================================
// DOM — ПРОФІЛЬ
// =====================================================

const sidebarUserName = document.querySelector("#sidebar-user-name");
const headerUserName = document.querySelector("#header-user-name");
const welcomeName = document.querySelector("#welcome-name");
const logoutButton = document.querySelector("#logout-button");


// =====================================================
// DOM — СТАТИСТИКА
// =====================================================

const statUsers = document.querySelector("#stat-users");
const statClasses = document.querySelector("#stat-classes");
const statTests = document.querySelector("#stat-tests");
const statTesting = document.querySelector("#stat-testing");


// =====================================================
// DOM — СТАН СИСТЕМИ
// =====================================================

const systemStatusTitle = document.querySelector("#system-status-title");
const systemStatusDescription = document.querySelector(
    "#system-status-description"
);
const systemStatusIndicator = document.querySelector(
    "#system-status-indicator"
);


// =====================================================
// ВИХІД ІЗ СИСТЕМИ
// =====================================================

logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;
    logoutButton.textContent = "Вихід...";

    try {
        await signOut(auth);
        window.location.href = "../index.html";

    } catch (error) {
        console.error("Помилка виходу:", error);

        alert("Не вдалося вийти із системи. Спробуйте ще раз.");

        logoutButton.disabled = false;
        logoutButton.innerHTML = "<span>↪</span> Вийти із системи";
    }
});


// =====================================================
// ОНОВЛЕННЯ СТАНУ СИСТЕМИ
// =====================================================

function setSystemStatus(title, description, isError = false) {
    systemStatusTitle.textContent = title;
    systemStatusDescription.textContent = description;

    if (systemStatusIndicator) {
        systemStatusIndicator.style.backgroundColor = isError
            ? "#d17b55"
            : "#35a36c";
    }
}


// =====================================================
// ЗАВАНТАЖЕННЯ СТАТИСТИКИ
// =====================================================

async function loadDashboardStatistics() {

    // Користувачі
    try {
        const usersSnapshot = await getDocs(
            collection(db, "users")
        );

        statUsers.textContent = usersSnapshot.size;

    } catch (error) {
        console.error("Помилка завантаження користувачів:", error);
        statUsers.textContent = "—";
    }


    // Класи
    try {
        const classesSnapshot = await getDocs(
            collection(db, "classes")
        );

        statClasses.textContent = classesSnapshot.size;

    } catch (error) {
        console.error("Помилка завантаження класів:", error);
        statClasses.textContent = "—";
    }


    // Тести
    try {
        const testsSnapshot = await getDocs(
            collection(db, "tests")
        );

        statTests.textContent = testsSnapshot.size;

    } catch (error) {
        console.error("Помилка завантаження тестів:", error);
        statTests.textContent = "—";
    }


    // Тестування
    // Модуль проведення тестувань ще не реалізований.
    statTesting.textContent = "—";
}


// =====================================================
// ПЕРЕВІРКА АВТОРИЗАЦІЇ ТА ПРОФІЛЮ
// =====================================================

onAuthStateChanged(auth, async (user) => {

    if (!user) {
        window.location.href = "../index.html";
        return;
    }

    try {

        // Отримання профілю адміністратора
        const userRef = doc(db, "users", user.uid);
        const userSnapshot = await getDoc(userRef);

        if (!userSnapshot.exists()) {
            await signOut(auth);
            window.location.href = "../index.html";
            return;
        }

        const userData = userSnapshot.data();

        // Перевірка ролі та активності
        if (
            userData.role !== "admin" ||
            userData.isActive !== true
        ) {
            await signOut(auth);
            window.location.href = "../index.html";
            return;
        }

        // Відображення імені адміністратора
        const fullName = userData.fullName || "Адміністратор";

        sidebarUserName.textContent = fullName;
        headerUserName.textContent = fullName;
        welcomeName.textContent = fullName;

        // Оновлення статусу
        setSystemStatus(
            "Авторизація активна",
            "Ви увійшли як адміністратор"
        );

        // Завантаження статистики
        await loadDashboardStatistics();

    } catch (error) {

        console.error(
            "Помилка завантаження панелі адміністратора:",
            error
        );

        setSystemStatus(
            "Помилка підключення",
            "Не вдалося завантажити дані системи",
            true
        );

        alert(
            "Не вдалося завантажити дані адміністратора. Перевірте підключення та спробуйте ще раз."
        );

        await signOut(auth);
        window.location.href = "../index.html";
    }

});
