
// =====================================================
// NMT SYSTEM — ДОДАВАННЯ АДМІНІСТРАТОРА
// Створення облікового запису адміністратором
// =====================================================

import { auth, db, secondaryAuth } from "../config/firebase.js";

import {
    onAuthStateChanged,
    signOut,
    createUserWithEmailAndPassword,
    deleteUser,
    setPersistence,
    inMemoryPersistence
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
    collection,
    getDocs,
    doc,
    getDoc,
    setDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";


// =====================================================
// DOM
// =====================================================

const adminForm = document.querySelector("#admin-form");
const submitButton = document.querySelector("#submit-button");
const formMessage = document.querySelector("#form-message");


// =====================================================
// СТАН
// =====================================================

let currentAdmin = null;
let adminReady = false;


// =====================================================
// ПОВІДОМЛЕННЯ
// =====================================================

function showMessage(message, type = "error") {
    formMessage.textContent = message;
    formMessage.className = `form-message ${type}`;
    formMessage.hidden = false;
}

function hideMessage() {
    formMessage.textContent = "";
    formMessage.hidden = true;
}


// =====================================================
// ДОПОМІЖНІ ФУНКЦІЇ
// =====================================================

function normalizeUsername(value) {
    return value.trim().toLowerCase();
}


function getFullName() {
    const surname = document.querySelector("#surname").value.trim();
    const firstName = document.querySelector("#first-name").value.trim();
    const patronymic = document.querySelector("#patronymic").value.trim();

    return [surname, firstName, patronymic]
        .filter(Boolean)
        .join(" ");
}


// =====================================================
// ПЕРЕВІРКА УНІКАЛЬНОСТІ ЛОГІНА
// =====================================================

async function usernameExists(username) {
    const usersSnapshot = await getDocs(collection(db, "users"));

    return usersSnapshot.docs.some((userDoc) => {
        const userData = userDoc.data();

        return normalizeUsername(userData.username || "") === username;
    });
}


// =====================================================
// ПЕРЕВІРКА АДМІНІСТРАТОРА
// =====================================================

async function verifyAdmin(user) {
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

        if (
            userData.role !== "admin" ||
            userData.isActive !== true
        ) {
            await signOut(auth);
            window.location.href = "../index.html";
            return;
        }

        currentAdmin = user;
        adminReady = true;

        submitButton.disabled = false;

    } catch (error) {
        console.error("Помилка перевірки адміністратора:", error);

        showMessage(
            "Не вдалося перевірити права доступу. Спробуйте оновити сторінку."
        );
    }
}


// =====================================================
// АВТОРИЗАЦІЯ
// =====================================================

onAuthStateChanged(auth, async (user) => {
    await verifyAdmin(user);
});


// =====================================================
// СТВОРЕННЯ АДМІНІСТРАТОРА
// =====================================================

adminForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    hideMessage();

    if (!adminReady || !currentAdmin) {
        showMessage("Немає підтверджених прав адміністратора.");
        return;
    }

    const surname = document.querySelector("#surname").value.trim();
    const firstName = document.querySelector("#first-name").value.trim();
    const username = normalizeUsername(
        document.querySelector("#username").value
    );
    const password = document.querySelector("#password").value;

    const fullName = getFullName();

    // -------------------------------------------------
    // ВАЛІДАЦІЯ
    // -------------------------------------------------

    if (!surname || !firstName) {
        showMessage("Заповніть прізвище та ім'я адміністратора.");
        return;
    }

    if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
        showMessage(
            "Логін має містити від 3 до 30 символів: латинські літери, цифри, крапку, дефіс або нижнє підкреслення."
        );
        return;
    }

    if (password.length < 6) {
        showMessage("Пароль повинен містити щонайменше 6 символів.");
        return;
    }

    // -------------------------------------------------
    // БЛОКУВАННЯ ФОРМИ
    // -------------------------------------------------

    submitButton.disabled = true;
    submitButton.textContent = "Створення...";

    let createdUser = null;

    try {

        // ---------------------------------------------
        // ПЕРЕВІРКА ЛОГІНА
        // ---------------------------------------------

        const exists = await usernameExists(username);

        if (exists) {
            showMessage("Користувач із таким логіном уже існує.");
            return;
        }

        // ---------------------------------------------
        // НАЛАШТУВАННЯ ДОДАТКОВОЇ АВТОРИЗАЦІЇ
        // ---------------------------------------------

        await setPersistence(
            secondaryAuth,
            inMemoryPersistence
        );

        // ---------------------------------------------
        // СТВОРЕННЯ AUTH-АКАУНТА
        // ---------------------------------------------

        const email = `${username}@school.test`;

        const credential = await createUserWithEmailAndPassword(
            secondaryAuth,
            email,
            password
        );

        createdUser = credential.user;

        // ---------------------------------------------
        // СТВОРЕННЯ ПРОФІЛЮ У FIRESTORE
        // ---------------------------------------------

        await setDoc(
            doc(db, "users", createdUser.uid),
            {
                username: username,
                fullName: fullName,
                role: "admin",
                subjects: [],
                classId: null,
                isActive: true,
                createdAt: serverTimestamp(),
                createdBy: currentAdmin.uid
            }
        );

        // ---------------------------------------------
        // ЗАВЕРШЕННЯ ДОДАТКОВОЇ СЕСІЇ
        // ---------------------------------------------

        await signOut(secondaryAuth);

        // ---------------------------------------------
        // УСПІШНЕ СТВОРЕННЯ
        // ---------------------------------------------

        showMessage(
            `Адміністратора ${fullName} успішно створено.`,
            "success"
        );

        adminForm.reset();

    } catch (error) {

        console.error("Помилка створення адміністратора:", error);

        // ---------------------------------------------
        // ЯКЩО AUTH СТВОРЕНО, А FIRESTORE НЕ ВДАЛОСЯ
        // ---------------------------------------------

        if (createdUser) {
            try {
                await deleteUser(createdUser);
            } catch (deleteError) {
                console.error(
                    "Не вдалося видалити Auth-акаунт:",
                    deleteError
                );
            }
        }

        try {
            await signOut(secondaryAuth);
        } catch (signOutError) {
            console.error(
                "Помилка завершення додаткової сесії:",
                signOutError
            );
        }

        // ---------------------------------------------
        // ОБРОБКА ПОМИЛОК
        // ---------------------------------------------

        if (error.code === "auth/email-already-in-use") {
            showMessage("Такий логін уже використовується.");
        } else if (error.code === "auth/weak-password") {
            showMessage("Пароль занадто слабкий.");
        } else if (error.code === "auth/invalid-email") {
            showMessage("Некоректний формат логіна.");
        } else if (error.code === "permission-denied") {
            showMessage(
                "Firebase відхилив створення профілю. Перевірте права доступу."
            );
        } else {
            showMessage(
                "Не вдалося створити адміністратора. Перевірте дані та спробуйте ще раз."
            );
        }

    } finally {

        submitButton.disabled = !adminReady;
        submitButton.textContent = "Створити адміністратора";

    }
});
