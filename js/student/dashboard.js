
import { auth, db } from "../config/firebase.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
    doc,
    getDoc
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

const loadingElement = document.getElementById("page-loading");
const logoutButton = document.getElementById("logout-button");

const welcomeName = document.getElementById("welcome-name");
const profileName = document.getElementById("profile-name");
const profileClass = document.getElementById("profile-class");
const profileStatus = document.getElementById("profile-status");

const sidebarName = document.getElementById("sidebar-name");
const sidebarAvatar = document.getElementById("sidebar-avatar");
const headerAvatar = document.getElementById("header-avatar");

// Перехід на сторінку входу
function goToLogin() {
    window.location.replace("../index.html");
}

// Отримання першої літери імені
function getInitial(name) {
    return name ? name.trim().charAt(0).toUpperCase() : "У";
}

// Відображення даних учня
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

// Отримання назви класу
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

// Перевірка авторизації та завантаження профілю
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

        // Перевірка ролі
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

        // Перевірка активності облікового запису
        if (profile.isActive !== true) {
            alert("Ваш обліковий запис деактивовано. Зверніться до адміністратора.");
            await signOut(auth);
            goToLogin();
            return;
        }

        const className = await getStudentClass(profile.classId);

        displayStudentData(profile, className);

        loadingElement.style.display = "none";

    } catch (error) {
        console.error("Помилка завантаження кабінету:", error);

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
