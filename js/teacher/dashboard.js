
import { auth, db } from "../config/firebase.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
    doc,
    getDoc
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

// Елементи сторінки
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

// Іконки для предметів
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

// Перехід на сторінку входу
function goToLogin() {
    window.location.replace("../index.html");
}

// Перша літера імені
function getInitial(name) {
    return name ? name.trim().charAt(0).toUpperCase() : "В";
}

// Відображення інформації про вчителя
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

// Створення карток предметів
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
        icon.textContent = subjectIcons[subject] || subject.charAt(0).toUpperCase();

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

// Перевірка авторизації та завантаження профілю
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

        // Перевірка активності облікового запису
        if (profile.isActive !== true) {
            alert("Ваш обліковий запис деактивовано. Зверніться до адміністратора.");
            await signOut(auth);
            goToLogin();
            return;
        }

        // Відображення інформації
        displayTeacherProfile(profile);
        displaySubjects(profile.subjects);

        // Поки що банк тестів ще не реалізований
        testsCount.textContent = "0";
        publishedCount.textContent = "0";

        loadingElement.style.display = "none";

    } catch (error) {
        console.error("Помилка завантаження кабінету вчителя:", error);

        alert("Не вдалося завантажити кабінет. Спробуйте увійти ще раз.");

        await signOut(auth);
        goToLogin();
    }
});

// Вихід із системи
logoutButton.addEventListener("click", async () => {
    try {
        await signOut(auth);
        goToLogin();
    } catch (error) {
        console.error("Помилка виходу:", error);
        alert("Не вдалося вийти із системи.");
    }
});
