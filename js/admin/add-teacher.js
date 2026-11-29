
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

const form = document.getElementById("teacher-form");
const submitButton = document.getElementById("submit-button");
const messageBox = document.getElementById("form-message");

let currentAdmin = null;
let adminReady = false;

function showMessage(message, type = "error") {
    messageBox.textContent = message;
    messageBox.className = `form-message ${type}`;
}

function hideMessage() {
    messageBox.textContent = "";
    messageBox.className = "form-message hidden";
}

function normalizeUsername(value) {
    return value.trim().toLowerCase();
}

function getFullName() {
    const surname = document.getElementById("surname").value.trim();
    const firstName = document.getElementById("first-name").value.trim();
    const patronymic = document.getElementById("patronymic").value.trim();

    return [surname, firstName, patronymic].filter(Boolean).join(" ");
}

function getSelectedSubjects() {
    return Array.from(
        document.querySelectorAll('input[name="subjects"]:checked')
    ).map(input => input.value);
}

async function usernameExists(username) {
    const snapshot = await getDocs(collection(db, "users"));

    return snapshot.docs.some(item =>
        (item.data().username || "").toLowerCase() === username
    );
}

async function verifyAdmin(user) {
    if (!user) {
        window.location.replace("../index.html");
        return false;
    }

    const profileSnapshot = await getDoc(doc(db, "users", user.uid));

    if (!profileSnapshot.exists()) {
        await signOut(auth);
        window.location.replace("../index.html");
        return false;
    }

    const profile = profileSnapshot.data();

    if (profile.role !== "admin" || profile.isActive !== true) {
        alert("Доступ дозволено лише адміністратору.");
        window.location.replace("../index.html");
        return false;
    }

    currentAdmin = user;
    adminReady = true;
    submitButton.disabled = false;

    return true;
}

// Перевірка адміністратора
submitButton.disabled = true;

onAuthStateChanged(auth, async user => {
    try {
        await verifyAdmin(user);
    } catch (error) {
        console.error("Помилка перевірки адміністратора:", error);
        alert("Не вдалося перевірити права доступу.");
        window.location.replace("../index.html");
    }
});

form.addEventListener("submit", async event => {
    event.preventDefault();
    hideMessage();

    if (!adminReady || !currentAdmin) {
        showMessage("Перевірка прав адміністратора ще не завершена.");
        return;
    }

    const surname = document.getElementById("surname").value.trim();
    const firstName = document.getElementById("first-name").value.trim();
    const username = normalizeUsername(
        document.getElementById("username").value
    );
    const password = document.getElementById("password").value;
    const subjects = getSelectedSubjects();
    const fullName = getFullName();

    if (!surname || !firstName) {
        showMessage("Заповніть прізвище та ім'я вчителя.");
        return;
    }

    if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
        showMessage(
            "Логін має містити від 3 до 30 символів: латинські літери, цифри, крапку, дефіс або підкреслення."
        );
        return;
    }

    if (password.length < 6) {
        showMessage("Пароль повинен містити щонайменше 6 символів.");
        return;
    }

    if (subjects.length === 0) {
        showMessage("Оберіть хоча б один предмет викладання.");
        return;
    }

    submitButton.disabled = true;
    submitButton.textContent = "Створення облікового запису...";

    let createdUser = null;

    try {
        if (await usernameExists(username)) {
            throw new Error("Користувач із таким логіном уже існує.");
        }

        // Не зберігаємо сесію додаткового Auth між відкриттями сторінок
        await setPersistence(secondaryAuth, inMemoryPersistence);

        const email = `${username}@school.test`;

        const credential = await createUserWithEmailAndPassword(
            secondaryAuth,
            email,
            password
        );

        createdUser = credential.user;

        // Запис профілю через основну Firestore-сесію адміністратора
        await setDoc(doc(db, "users", createdUser.uid), {
            username,
            fullName,
            role: "teacher",
            subjects,
            classId: null,
            isActive: true,
            createdAt: serverTimestamp(),
            createdBy: currentAdmin.uid
        });

        await signOut(secondaryAuth);

        showMessage(
            `Обліковий запис учителя «${fullName}» успішно створено.`,
            "success"
        );

        form.reset();

    } catch (error) {
        console.error("Помилка створення вчителя:", error);

        // Якщо Auth-акаунт створився, а профіль не записався — пробуємо видалити акаунт
        if (createdUser) {
            try {
                await deleteUser(createdUser);
            } catch (deleteError) {
                console.error("Не вдалося видалити неповний Auth-акаунт:", deleteError);
            }
        }

        try {
            if (secondaryAuth.currentUser) {
                await signOut(secondaryAuth);
            }
        } catch (signOutError) {
            console.error("Помилка виходу з додаткового Auth:", signOutError);
        }

        let message = "Не вдалося створити обліковий запис.";

        if (error.message === "Користувач із таким логіном уже існує.") {
            message = error.message;
        } else if (error.code === "auth/email-already-in-use") {
            message = "Такий логін уже зареєстрований у Firebase Authentication.";
        } else if (error.code === "auth/weak-password") {
            message = "Пароль занадто простий. Використайте щонайменше 6 символів.";
        } else if (error.code === "auth/invalid-email") {
            message = "Некоректний логін.";
        } else if (error.code === "permission-denied") {
            message = "Firebase не дозволив записати профіль. Перевірте Firestore Rules.";
        } else if (error.code) {
            message += ` Код помилки: ${error.code}`;
        }

        showMessage(message);

    } finally {
        submitButton.disabled = false;
        submitButton.textContent = "Створити обліковий запис";
    }
});
