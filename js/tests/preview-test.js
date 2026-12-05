
// =====================================================
// NMT SYSTEM — ПОПЕРЕДНІЙ ПЕРЕГЛЯД ТЕСТУ
// Перегляд у режимі учня та з правильними відповідями
// =====================================================

import { auth, db } from "../config/firebase.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
    doc,
    getDoc
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

import {
    QUESTION_LABELS,
    TEST_STRUCTURES
} from "./test-structures.js";


// =====================================================
// ЕЛЕМЕНТИ HTML
// =====================================================

const showAnswersToggle = document.getElementById("showAnswersToggle");

const previewModeTitle = document.getElementById("previewModeTitle");
const previewModeDescription = document.getElementById("previewModeDescription");
const previewModeLabel = document.getElementById("previewModeLabel");

const previewSubject = document.getElementById("previewSubject");
const previewTitle = document.getElementById("previewTitle");
const previewDescription = document.getElementById("previewDescription");
const previewQuestionCount = document.getElementById("previewQuestionCount");

const previewQuestions = document.getElementById("previewQuestions");
const previewEmpty = document.getElementById("previewEmpty");
const previewMessage = document.getElementById("previewMessage");

const backLinks = document.querySelectorAll(
    ".preview-back-btn, .preview-bottom-back"
);


// =====================================================
// СТАН
// =====================================================

let currentUser = null;
let currentProfile = null;
let currentRole = null;

let currentTest = null;

let showCorrectAnswers = false;


// =====================================================
// ДОПОМІЖНІ ФУНКЦІЇ
// =====================================================

function escapeHTML(value) {

    return String(value ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}


function getImageUrl(image) {

    if (typeof image === "string") {
        return image;
    }

    return image?.url || "";
}


function isValidImageUrl(value) {

    try {

        const url = new URL(value);

        return (
            url.protocol === "http:" ||
            url.protocol === "https:"
        );

    } catch {

        return false;
    }
}


function getLetter(index) {

    return String.fromCharCode(65 + index);
}


function showError(message) {

    previewMessage.hidden = false;
    previewMessage.textContent = message;

    previewQuestions.innerHTML = "";
    previewEmpty.hidden = true;
}


function getQuestionLabel(question) {

    return QUESTION_LABELS[question.type] || "Завдання";
}


// =====================================================
// ВІДОБРАЖЕННЯ МАТЕМАТИЧНИХ ФОРМУЛ
// =====================================================

async function typesetMath() {

    if (!window.MathJax) return;

    try {

        await window.MathJax.startup.promise;

        // Очищаємо попередньо оброблені формули
        window.MathJax.typesetClear([previewQuestions]);

        // Обробляємо формули в усіх завданнях
        await window.MathJax.typesetPromise([previewQuestions]);

    } catch (error) {

        console.error("Помилка відображення математичних формул:", error);
    }
}


// =====================================================
// АВТОРИЗАЦІЯ ТА ЗАВАНТАЖЕННЯ
// =====================================================

onAuthStateChanged(auth, async (user) => {

    if (!user) {

        window.location.href = "../index.html";
        return;
    }

    currentUser = user;

    try {

        await loadProfile();

        if (!currentProfile) return;

        await loadTest();

    } catch (error) {

        console.error(
            "Помилка завантаження попереднього перегляду:",
            error
        );

        showError(
            "Не вдалося завантажити тест. Перевірте з'єднання та спробуйте ще раз."
        );
    }
});


// =====================================================
// ЗАВАНТАЖЕННЯ ПРОФІЛЮ
// =====================================================

async function loadProfile() {

    const userRef = doc(db, "users", currentUser.uid);

    const snapshot = await getDoc(userRef);

    if (!snapshot.exists()) {

        showError("Профіль користувача не знайдено.");
        return;
    }

    currentProfile = snapshot.data();

    if (currentProfile.isActive === false) {

        showError("Ваш обліковий запис деактивовано.");
        return;
    }

    currentRole = currentProfile.role;

    if (!["admin", "teacher"].includes(currentRole)) {

        showError(
            "Попередній перегляд доступний лише вчителям та адміністраторам."
        );

        return;
    }
}


// =====================================================
// ЗАВАНТАЖЕННЯ ТЕСТУ
// =====================================================

async function loadTest() {

    const params = new URLSearchParams(window.location.search);

    const source = params.get("source");
    const key = params.get("key");
    const testId = params.get("id");

    // -------------------------------------------------
    // Налаштування адреси повернення
    // -------------------------------------------------

    const returnTo = params.get("returnTo");
    let returnUrl = null;

    if (returnTo) {

        try {

            const candidateUrl = new URL(
                returnTo,
                window.location.origin
            );

            // Дозволяємо повертатися лише на сторінки цього сайту.
            if (
                candidateUrl.origin === window.location.origin &&
                /\/(admin|teacher)\/(create-test|tests)\.html$/.test(
                    candidateUrl.pathname
                )
            ) {

                returnUrl = candidateUrl;
            }

        } catch (error) {

            console.warn("Некоректна адреса повернення:", error);
        }
    }

    // Якщо returnTo не передано або адреса некоректна,
    // формуємо безпечний маршрут за роллю користувача.

    if (!returnUrl) {

        const fallbackPage = currentRole === "admin"
            ? "../admin/tests.html"
            : "tests.html";

        returnUrl = new URL(
            fallbackPage,
            window.location.href
        );

        // Для збереженого тесту повертаємося безпосередньо до редактора.

        if (testId) {

            const editPage = currentRole === "admin"
                ? "../admin/create-test.html"
                : "create-test.html";

            returnUrl = new URL(
                editPage,
                window.location.href
            );

            returnUrl.searchParams.set("id", testId);
        }
    }

    backLinks.forEach(link => {
        link.href = returnUrl.href;
    });


    // -------------------------------------------------
    // 1. Незбережений тест із редактора
    // -------------------------------------------------

    if (source === "local") {

        if (!key) {

            showError(
                "Не вдалося отримати дані незбереженого тесту."
            );

            return;
        }

        const savedData = sessionStorage.getItem(key);

        if (!savedData) {

            showError(
                "Дані попереднього перегляду не знайдено. Поверніться до редактора та відкрийте перегляд повторно."
            );

            return;
        }

        try {

            currentTest = JSON.parse(savedData);

        } catch (error) {

            console.error("Помилка читання тесту:", error);

            showError(
                "Не вдалося прочитати дані тесту."
            );

            return;
        }
    }


    // -------------------------------------------------
    // 2. Збережений тест за ID
    // -------------------------------------------------

    else if (testId) {

        const testRef = doc(db, "tests", testId);
        const snapshot = await getDoc(testRef);

        if (!snapshot.exists()) {

            showError("Тест не знайдено.");
            return;
        }

        const test = snapshot.data();

        // Учитель може переглядати лише власні тести.

        if (
            currentRole === "teacher" &&
            test.teacherId !== currentUser.uid
        ) {

            showError(
                "Ви не маєте доступу до перегляду цього тесту."
            );

            return;
        }

        // Учитель може переглядати тести лише зі своїх предметів.

        if (
            currentRole === "teacher" &&
            !(
                Array.isArray(currentProfile.subjects) &&
                currentProfile.subjects.includes(test.subject)
            )
        ) {

            showError(
                "Цей предмет вам не призначено."
            );

            return;
        }

        currentTest = {

            title: test.title || "",
            description: test.description || "",
            subject: test.subject || "",

            questions: Array.isArray(test.questions)
                ? test.questions
                : [],

            questionCount: test.questionCount || test.questions?.length || 0
        };
    }

    else {

        showError(
            "Не вказано джерело тесту. Поверніться до редактора."
        );

        return;
    }


    // -------------------------------------------------
    // Перевірка структури тесту
    // -------------------------------------------------

    if (!currentTest || !currentTest.subject) {

        showError(
            "У тесті відсутня інформація про навчальний предмет."
        );

        return;
    }

    if (!TEST_STRUCTURES[currentTest.subject]) {

        showError(
            "Для цього предмета не знайдено структуру тесту."
        );

        return;
    }

    if (!Array.isArray(currentTest.questions)) {

        showError(
            "Не вдалося отримати список завдань."
        );

        return;
    }

    renderTestInfo();
    renderQuestions();
}


// =====================================================
// ІНФОРМАЦІЯ ПРО ТЕСТ
// =====================================================

function renderTestInfo() {

    previewTitle.textContent =
        currentTest.title || "Без назви";

    previewDescription.textContent =
        currentTest.description || "Опис тесту не додано.";

    previewSubject.textContent =
        currentTest.subject;

    previewQuestionCount.textContent =
        currentTest.questions.length;
}


// =====================================================
// ПЕРЕМИКАННЯ РЕЖИМІВ
// =====================================================

showAnswersToggle.addEventListener("change", () => {

    showCorrectAnswers = showAnswersToggle.checked;

    updateModeInfo();

    renderQuestions();
});


function updateModeInfo() {

    if (showCorrectAnswers) {

        previewModeTitle.textContent =
            "Перегляд із правильними відповідями";

        previewModeDescription.textContent =
            "Правильні відповіді позначено. Цей режим призначений для перевірки тесту вчителем.";

        previewModeLabel.textContent =
            "Учитель";

    } else {

        previewModeTitle.textContent =
            "Перегляд учнем";

        previewModeDescription.textContent =
            "Правильні відповіді приховано. Вигляд тесту для учнів та учениць.";

        previewModeLabel.textContent =
            "Учень";
    }
}


// =====================================================
// ВІДОБРАЖЕННЯ ВСІХ ЗАВДАНЬ
// =====================================================

function renderQuestions() {

    if (!currentTest || !currentTest.questions.length) {

        previewQuestions.innerHTML = "";
        previewEmpty.hidden = false;

        return;
    }

    previewEmpty.hidden = true;

    previewQuestions.innerHTML = currentTest.questions
        .map((question, index) => renderQuestion(question, index))
        .join("");

    // Після формування HTML відображаємо математичні формули
    typesetMath();
}


// =====================================================
// ОДНЕ ЗАВДАННЯ
// =====================================================

function renderQuestion(question, index) {

    return `
        <article class="preview-question-card">

            <div class="preview-question-header">

                <div class="preview-question-number">

                    <div class="preview-number-badge">
                        ${escapeHTML(question.number ?? index + 1)}
                    </div>

                    <h3>
                        Завдання ${escapeHTML(question.number ?? index + 1)}
                    </h3>

                </div>

                <span class="preview-question-type">
                    ${escapeHTML(getQuestionLabel(question))}
                </span>

            </div>

            <div class="preview-question-prompt">
                ${escapeHTML(question.prompt || "Умову завдання не заповнено.")}
            </div>

            ${renderImages(question)}

            ${renderQuestionType(question)}

        </article>
    `;
}


// =====================================================
// ЗОБРАЖЕННЯ
// =====================================================

function renderImages(question) {

    if (!Array.isArray(question.images) || !question.images.length) {
        return "";
    }

    return `
        <div class="preview-question-images">

            ${question.images.map(image => {

        const url = getImageUrl(image);

        if (!isValidImageUrl(url)) {
            return "";
        }

        return `
                    <img
                        src="${escapeHTML(url)}"
                        alt="Зображення до завдання"
                        loading="lazy"
                    >
                `;

    }).join("")}

        </div>
    `;
}


// =====================================================
// ВИЗНАЧЕННЯ ТИПУ ЗАВДАННЯ
// =====================================================

function renderQuestionType(question) {

    switch (question.type) {

        case "single":
            return renderSingle(question);

        case "matching":
            return renderMatching(question);

        case "sequence":
            return renderSequence(question);

        case "select3":
            return renderSelect3(question);

        case "biologyGroups":
            return renderBiologyGroups(question);

        case "short":
            return renderShort(question);

        case "cloze":
            return renderCloze(question);

        default:
            return `
                <div class="preview-message">
                    Цей тип завдання поки не підтримується в попередньому перегляді.
                </div>
            `;
    }
}


// =====================================================
// СПІЛЬНИЙ СПИСОК ВАРІАНТІВ
// =====================================================

function renderOptions(options, correctIndexes = []) {

    if (!Array.isArray(options)) return "";

    return `
        <div class="preview-answer-list">

            ${options.map((option, index) => {

        const isCorrect = showCorrectAnswers &&
            correctIndexes.includes(index);

        return `
                    <div class="preview-answer-item ${isCorrect ? "is-correct" : ""}">

                        <span class="preview-answer-letter">
                            ${getLetter(index)}
                        </span>

                        <span>
                            ${escapeHTML(option || "Варіант не заповнено")}
                        </span>

                    </div>
                `;

    }).join("")}

        </div>
    `;
}


// =====================================================
// ОДНА ПРАВИЛЬНА ВІДПОВІДЬ
// =====================================================

function renderSingle(question) {

    const correctIndexes = Number.isInteger(question.correctIndex)
        ? [question.correctIndex]
        : [];

    return renderOptions(
        question.options,
        correctIndexes
    );
}


// =====================================================
// ВСТАНОВЛЕННЯ ВІДПОВІДНОСТЕЙ
// =====================================================

function renderMatching(question) {

    const leftItems = Array.isArray(question.leftItems)
        ? question.leftItems
        : [];

    const rightItems = Array.isArray(question.rightItems)
        ? question.rightItems
        : [];

    const correctMap = Array.isArray(question.correctMap)
        ? question.correctMap
        : [];

    const leftHTML = leftItems.map((item, index) => {

        let rightIndex = correctMap[index];

        const rightItem = showCorrectAnswers &&
            rightIndex !== null &&
            rightIndex !== undefined
            ? rightItems[rightIndex]
            : null;

        return `
            <div class="preview-matching-row">

                <div class="preview-matching-item">
                    ${index + 1}. ${escapeHTML(item || "Елемент не заповнено")}
                </div>

                <div class="preview-matching-arrow">
                    ${showCorrectAnswers ? "→" : "↔"}
                </div>

                <div class="preview-matching-item ${showCorrectAnswers && rightItem ? "is-correct" : ""}">
                    ${showCorrectAnswers
                ? (
                    rightItem
                        ? `${getLetter(rightIndex)}. ${escapeHTML(rightItem)}`
                        : "Відповідність не задано"
                )
                : "Оберіть відповідний елемент"
            }
                </div>

            </div>
        `;
    }).join("");

    const rightHTML = !showCorrectAnswers
        ? `
            <div class="preview-answer-list">

                ${rightItems.map((item, index) => `
                    <div class="preview-answer-item">

                        <span class="preview-answer-letter">
                            ${getLetter(index)}
                        </span>

                        <span>
                            ${escapeHTML(item || "Елемент не заповнено")}
                        </span>

                    </div>
                `).join("")}

            </div>
        `
        : "";

    return `
        <div class="preview-matching-list">
            ${leftHTML}
        </div>

        ${rightHTML}
    `;
}


// =====================================================
// ПОСЛІДОВНІСТЬ
// =====================================================

function renderSequence(question) {

    const items = Array.isArray(question.items)
        ? question.items
        : [];

    return `
        <div class="preview-answer-list">

            ${items.map((item, index) => `
                <div class="preview-answer-item ${showCorrectAnswers ? "is-correct" : ""}">

                    <span class="preview-answer-letter">
                        ${index + 1}
                    </span>

                    <span>
                        ${escapeHTML(item || "Елемент не заповнено")}
                    </span>

                </div>
            `).join("")}

        </div>

        ${showCorrectAnswers
            ? `
                    <div class="preview-correct-answer">
                        <strong>Правильна послідовність</strong>
                        Елементи наведено в заданому правильному порядку.
                    </div>
                `
            : ""
        }
    `;
}


// =====================================================
// ВИБІР ТРЬОХ ВІДПОВІДЕЙ
// =====================================================

function renderSelect3(question) {

    const correctIndexes = Array.isArray(question.correctIndices)
        ? question.correctIndices
        : [];

    return renderOptions(
        question.options,
        correctIndexes
    );
}


// =====================================================
// БІОЛОГІЧНІ ГРУПИ
// =====================================================

function renderBiologyGroups(question) {

    if (!Array.isArray(question.groups)) return "";

    return question.groups.map((group, groupIndex) => {

        const correctIndexes = Number.isInteger(group.correctIndex)
            ? [group.correctIndex]
            : [];

        return `
            <div class="preview-group-block">

                <h4>Група ${groupIndex + 1}</h4>

                ${renderOptions(
            group.options,
            correctIndexes
        )}

            </div>
        `;

    }).join("");
}


// =====================================================
// КОРОТКА ВІДПОВІДЬ
// =====================================================

function renderShort(question) {

    if (showCorrectAnswers) {

        return `
            <div class="preview-correct-answer">

                <strong>Правильна відповідь</strong>

                ${escapeHTML(question.correctAnswer || "Відповідь не задано")}

            </div>
        `;
    }

    return `
        <div class="preview-answer-list">

            <div class="preview-answer-item">

                <span>
                    Ваша відповідь:
                </span>

                <span style="flex:1;border-bottom:1px solid #cbd5e1">
                    &nbsp;
                </span>

            </div>

        </div>
    `;
}


// =====================================================
// ЗАПОВНЕННЯ ПРОПУСКІВ
// =====================================================

function renderCloze(question) {

    const correctIndexes = Number.isInteger(question.correctIndex)
        ? [question.correctIndex]
        : [];

    return renderOptions(
        question.options,
        correctIndexes
    );
}


// =====================================================
// ПОЧАТКОВИЙ СТАН
// =====================================================

showAnswersToggle.checked = false;

showCorrectAnswers = false;

updateModeInfo();
