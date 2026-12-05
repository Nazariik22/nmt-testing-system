
import { auth, db } from "../config/firebase.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
    doc,
    getDoc
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";


// =====================================================
// ЕЛЕМЕНТИ СТОРІНКИ
// =====================================================

const loadingElement = document.getElementById("session-loading");
const contentElement = document.getElementById("session-content");

const errorElement = document.getElementById("session-error");
const errorMessage = document.getElementById("session-error-message");

const titleElement = document.getElementById("session-title");
const classElement = document.getElementById("session-class");
const dateElement = document.getElementById("session-date");

const subjectCountElement = document.getElementById("session-subject-count");
const blockCountElement = document.getElementById("session-block-count");
const subjectsElement = document.getElementById("session-subjects");

const codeForm = document.getElementById("session-code-form");
const codeInput = document.getElementById("access-code-input");
const verifyButton = document.getElementById("verify-code-button");

const messageElement = document.getElementById("session-message");

const startSection = document.getElementById("session-start-section");
const startDescription = document.getElementById("session-start-description");
const continueButton = document.getElementById("continue-session-button");


// =====================================================
// СТАН
// =====================================================

let currentProfile = null;
let currentSession = null;
let currentSessionId = null;

let verifiedCode = null;
let codeVerified = false;

let availabilityInterval = null;


// =====================================================
// ПАРАМЕТРИ URL
// =====================================================

const urlParams = new URLSearchParams(window.location.search);
currentSessionId = urlParams.get("sessionId");


// =====================================================
// ПОВІДОМЛЕННЯ
// =====================================================

function showMessage(message, type = "error") {
    if (!messageElement) return;

    messageElement.textContent = message;
    messageElement.className = `session-message ${type}`;
    messageElement.hidden = false;
}

function hideMessage() {
    if (!messageElement) return;

    messageElement.hidden = true;
    messageElement.textContent = "";
}

function showPageError(message) {
    if (loadingElement) loadingElement.hidden = true;
    if (contentElement) contentElement.hidden = true;
    if (errorElement) errorElement.hidden = false;
    if (errorMessage) errorMessage.textContent = message;
}


// =====================================================
// ФОРМАТУВАННЯ ДАТИ
// =====================================================

function formatDate(timestamp) {
    if (!timestamp || typeof timestamp.toDate !== "function") {
        return "Дата не вказана";
    }

    return timestamp.toDate().toLocaleString("uk-UA", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}


// =====================================================
// ВІДОБРАЖЕННЯ ІНФОРМАЦІЇ
// =====================================================

function renderSession(session) {
    titleElement.textContent = session.title || "Тестування";
    classElement.textContent = session.className || "—";
    dateElement.textContent = formatDate(session.plannedAt);

    const subjects = Array.isArray(session.subjects)
        ? session.subjects
        : [];

    const blocks = Array.isArray(session.blocks)
        ? session.blocks
        : [];

    subjectCountElement.textContent = String(subjects.length);
    blockCountElement.textContent = String(blocks.length);

    subjectsElement.replaceChildren();

    subjects.forEach(subject => {
        const tag = document.createElement("span");

        tag.className = "session-subject-tag";
        tag.textContent =
            subject.subject || subject.title || "Предмет";

        subjectsElement.appendChild(tag);
    });

    if (subjects.length === 0) {
        subjectsElement.textContent = "Предмети не вказані";
    }
}


// =====================================================
// ПРОФІЛЬ УЧНЯ
// =====================================================

async function loadStudentProfile(user) {
    const profileSnapshot = await getDoc(
        doc(db, "users", user.uid)
    );

    if (!profileSnapshot.exists()) {
        throw new Error("Профіль користувача не знайдено.");
    }

    const profile = profileSnapshot.data();

    if (
        profile.role !== "student" ||
        profile.isActive !== true
    ) {
        throw new Error("Доступ дозволено лише активним учням.");
    }

    if (!profile.classId) {
        throw new Error("У вашому профілі не вказано клас.");
    }

    currentProfile = profile;

    return profile;
}


// =====================================================
// ЗАВАНТАЖЕННЯ ТЕСТУВАННЯ
// =====================================================

async function loadStudentSession() {
    if (!currentSessionId) {
        throw new Error(
            "У посиланні відсутній ідентифікатор тестування."
        );
    }

    const sessionSnapshot = await getDoc(
        doc(db, "studentSessions", currentSessionId)
    );

    if (!sessionSnapshot.exists()) {
        throw new Error(
            "Тестування не знайдено або воно більше недоступне."
        );
    }

    const session = sessionSnapshot.data();

    if (session.classId !== currentProfile.classId) {
        throw new Error(
            "Це тестування не призначене вашому класу."
        );
    }

    if (
        session.status !== "scheduled" &&
        session.status !== "active"
    ) {
        throw new Error(
            "Тестування завершено або скасовано."
        );
    }

    if (!session.plannedAt?.toDate) {
        throw new Error(
            "Не вдалося визначити дату проведення тестування."
        );
    }

    currentSession = {
        id: sessionSnapshot.id,
        ...session
    };

    renderSession(currentSession);
}


// =====================================================
// ПЕРЕВІРКА ДОСТУПНОСТІ
// =====================================================

function checkSessionAvailability() {
    if (!currentSession?.plannedAt?.toDate) {
        return false;
    }

    return Date.now() >= currentSession.plannedAt.toDate().getTime();
}

function updateAvailabilityMessage() {
    if (!codeVerified) return;

    startSection.hidden = false;

    const available = checkSessionAvailability();

    if (!available) {
        const plannedDate = currentSession.plannedAt.toDate();

        startDescription.textContent =
            `Тестування ще не розпочалося. Запланований початок: ${formatDate(currentSession.plannedAt)}. Після настання цього часу можна буде перейти до тестування.`;

        continueButton.disabled = true;

        showMessage(
            `Код підтверджено. Очікуйте початку тестування ${plannedDate.toLocaleString("uk-UA")}.`,
            "warning"
        );

        return;
    }

    startDescription.textContent =
        "Код підтверджено. Тестування доступне. Натисніть кнопку, щоб розпочати.";

    continueButton.disabled = false;

    showMessage(
        "Код доступу підтверджено. Тестування доступне.",
        "success"
    );
}


// =====================================================
// ПЕРЕВІРКА КОДУ
// =====================================================

codeForm.addEventListener("submit", async event => {
    event.preventDefault();

    hideMessage();

    if (codeVerified) {
        showMessage("Код уже підтверджено.", "info");
        return;
    }

    const enteredCode = codeInput.value.trim().toUpperCase();

    if (!/^[A-HJ-NP-Z2-9]{8}$/.test(enteredCode)) {
        showMessage("Введіть коректний восьмизначний код доступу.");
        codeInput.focus();
        return;
    }

    verifyButton.disabled = true;
    verifyButton.textContent = "Перевірка...";

    try {
        // Перевіряємо документ коду доступу.

        const accessSnapshot = await getDoc(
            doc(db, "sessionAccess", enteredCode)
        );

        if (!accessSnapshot.exists()) {
            throw new Error(
                "Неправильний код доступу або тестування недоступне."
            );
        }

        const accessData = accessSnapshot.data();

        if (accessData.classId !== currentProfile.classId) {
            throw new Error(
                "Цей код не призначений вашому класу."
            );
        }

        if (accessData.sessionId !== currentSessionId) {
            throw new Error(
                "Цей код належить до іншого тестування."
            );
        }

        // Повторно перевіряємо призначення.

        const sessionSnapshot = await getDoc(
            doc(db, "studentSessions", currentSessionId)
        );

        if (!sessionSnapshot.exists()) {
            throw new Error("Тестування більше недоступне.");
        }

        const latestSession = sessionSnapshot.data();

        if (
            latestSession.classId !== currentProfile.classId ||
            !["scheduled", "active"].includes(latestSession.status)
        ) {
            throw new Error(
                "Тестування не призначене вашому класу або вже недоступне."
            );
        }

        if (!latestSession.plannedAt?.toDate) {
            throw new Error("Не визначено дату тестування.");
        }

        currentSession = {
            id: sessionSnapshot.id,
            ...latestSession
        };

        verifiedCode = enteredCode;
        codeVerified = true;

        codeInput.disabled = true;
        verifyButton.disabled = true;
        verifyButton.textContent = "Код підтверджено";

        updateAvailabilityMessage();

        // Якщо початок заплановано на пізніше,
        // автоматично оновлюємо доступність.

        availabilityInterval = setInterval(() => {
            if (!codeVerified) return;

            updateAvailabilityMessage();

            if (checkSessionAvailability()) {
                clearInterval(availabilityInterval);
                availabilityInterval = null;
            }
        }, 1000);

    } catch (error) {
        console.error("Помилка перевірки коду:", error);

        showMessage(
            error.message ||
            "Не вдалося перевірити код доступу."
        );

    } finally {
        if (!codeVerified) {
            verifyButton.disabled = false;
            verifyButton.textContent = "Перевірити код";
        }
    }
});


// =====================================================
// АВТОМАТИЧНЕ ФОРМАТУВАННЯ КОДУ
// =====================================================

codeInput.addEventListener("input", () => {
    const oldPosition = codeInput.selectionStart ?? 0;

    codeInput.value = codeInput.value
        .toUpperCase()
        .replace(/[^A-HJ-NP-Z2-9]/g, "")
        .slice(0, 8);

    const position = Math.min(oldPosition, codeInput.value.length);

    codeInput.setSelectionRange(position, position);
});


// =====================================================
// ПЕРЕХІД ДО ТЕСТУВАННЯ
// =====================================================

continueButton.addEventListener("click", () => {
    if (!codeVerified || !verifiedCode) {
        showMessage("Спочатку підтвердьте код доступу.");
        return;
    }

    if (!checkSessionAvailability()) {
        updateAvailabilityMessage();
        return;
    }

    if (
        !currentSession ||
        !["scheduled", "active"].includes(currentSession.status)
    ) {
        showMessage("Тестування більше недоступне.");
        return;
    }

    // Код зберігається лише для переходу між сторінками.
    // Firestore повторно перевірить його під час створення спроби.

    sessionStorage.setItem(
        `nmt_access_${currentSessionId}`,
        verifiedCode
    );

    window.location.href =
        `test-runner.html?sessionId=${encodeURIComponent(currentSessionId)}`;
});


// =====================================================
// АВТОРИЗАЦІЯ ТА ІНІЦІАЛІЗАЦІЯ
// =====================================================

onAuthStateChanged(auth, async user => {
    if (!user) {
        window.location.href = "../index.html";
        return;
    }

    try {
        await loadStudentProfile(user);
        await loadStudentSession();

        loadingElement.hidden = true;
        contentElement.hidden = false;

    } catch (error) {
        console.error("Помилка відкриття тестування:", error);

        showPageError(
            error.message || "Не вдалося завантажити тестування."
        );
    }
});
