
// =====================================================
// NMT SYSTEM — РЕДАКТОР ТЕСТІВ
// Створення та редагування тестів учителем / адміністратором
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
    addDoc,
    updateDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

import {
    TEST_STRUCTURES,
    QUESTION_LABELS,
    createEmptyQuestions,
    getSubjectStructure
} from "./test-structures.js";


// =====================================================
// ЕЛЕМЕНТИ HTML
// =====================================================

const titleInput = document.getElementById("testTitle");
const descriptionInput = document.getElementById("testDescription");
const subjectSelect = document.getElementById("testSubject");

const structureEmpty = document.getElementById("structureEmpty");
const structureContent = document.getElementById("structureContent");
const structureSummary = document.getElementById("structureSummary");
const structureTypes = document.getElementById("structureTypes");

const questionsEmpty = document.getElementById("questionsEmpty");
const questionsContainer = document.getElementById("questionsContainer");

const saveButton = document.getElementById("saveDraftBtn");
const previewButton = document.getElementById("previewTestBtn");
const sidebarName = document.getElementById("sidebar-name");
const sidebarAvatar = document.getElementById("sidebar-avatar");
const logoutButton = document.getElementById("logout-button");


// =====================================================
// СТАН РЕДАКТОРА
// =====================================================

let currentUser = null;
let currentProfile = null;

let currentRole = null;
let teacherSubjects = [];

let questions = [];
let selectedSubject = "";

let editingTestId = null;
let existingTestStatus = "draft";

let isSaving = false;
let isEditorReady = false;

let imageModalQuestionIndex = null;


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


function showMessage(message, type = "info") {

    let messageElement = document.getElementById("editorMessage");

    if (!messageElement) {

        messageElement = document.createElement("div");
        messageElement.id = "editorMessage";

        messageElement.style.marginTop = "15px";
        messageElement.style.marginBottom = "15px";
        messageElement.style.padding = "12px 16px";
        messageElement.style.borderRadius = "8px";
        messageElement.style.fontSize = "13px";
        messageElement.style.lineHeight = "1.5";

        saveButton.parentElement.insertAdjacentElement(
            "beforebegin",
            messageElement
        );
    }

    const colors = {
        info: {
            background: "#eff6ff",
            color: "#1d4ed8"
        },
        success: {
            background: "#ecfdf5",
            color: "#047857"
        },
        error: {
            background: "#fef2f2",
            color: "#b91c1c"
        },
        warning: {
            background: "#fff7e8",
            color: "#a16207"
        }
    };

    const selected = colors[type] || colors.info;

    messageElement.style.background = selected.background;
    messageElement.style.color = selected.color;

    messageElement.textContent = message;
}


function setSaveButtonState(disabled) {
    saveButton.disabled = disabled;
}


function updateSaveButton() {

    saveButton.disabled = (
        !isEditorReady ||
        !selectedSubject ||
        isSaving
    );
}


function updateSidebar(profile) {

    if (!profile) return;

    const fullName = profile.fullName || profile.username || "Учитель";

    if (sidebarName) {
        sidebarName.textContent = fullName;
    }

    if (sidebarAvatar) {
        sidebarAvatar.textContent = fullName.charAt(0).toUpperCase();
    }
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


function getImageUrl(image) {

    if (typeof image === "string") {
        return image;
    }

    return image?.url || "";
}


// =====================================================
// ВИХІД ІЗ СИСТЕМИ
// =====================================================

if (logoutButton) {

    logoutButton.addEventListener("click", async () => {

        try {

            await signOut(auth);

            window.location.href = "../index.html";

        } catch (error) {

            console.error("Помилка виходу:", error);

            showMessage(
                "Не вдалося вийти із системи.",
                "error"
            );
        }
    });
}


// =====================================================
// ПЕРЕВІРКА АВТОРИЗАЦІЇ
// =====================================================

onAuthStateChanged(auth, async (user) => {

    if (!user) {

        window.location.href = "../index.html";
        return;
    }

    currentUser = user;

    try {

        await loadUserProfile();

        if (!currentProfile) return;

        if (!["admin", "teacher"].includes(currentRole)) {
            return;
        }

        await initializeSubjects();

        if (editingTestId) {
            await loadExistingTest();
        }

        isEditorReady = true;

        updateSaveButton();

    } catch (error) {

        console.error("Помилка ініціалізації редактора:", error);

        showMessage(
            "Не вдалося завантажити редактор. Перевірте з'єднання та спробуйте ще раз.",
            "error"
        );
    }
});


// =====================================================
// ЗАВАНТАЖЕННЯ ПРОФІЛЮ
// =====================================================

async function loadUserProfile() {

    const userRef = doc(db, "users", currentUser.uid);

    const userSnapshot = await getDoc(userRef);

    if (!userSnapshot.exists()) {

        showMessage(
            "Профіль користувача не знайдено.",
            "error"
        );

        return;
    }

    currentProfile = userSnapshot.data();

    if (currentProfile.isActive === false) {

        showMessage(
            "Ваш обліковий запис деактивовано.",
            "error"
        );

        return;
    }

    currentRole = currentProfile.role;

    if (!["admin", "teacher"].includes(currentRole)) {

        showMessage(
            "У вас немає доступу до конструктора тестів.",
            "error"
        );

        return;
    }

    teacherSubjects = Array.isArray(currentProfile.subjects)
        ? currentProfile.subjects
        : [];

    updateSidebar(currentProfile);
}


// =====================================================
// ІНІЦІАЛІЗАЦІЯ ПРЕДМЕТІВ
// =====================================================

async function initializeSubjects() {

    subjectSelect.innerHTML = `
        <option value="">Оберіть навчальний предмет</option>
    `;

    let availableSubjects = [];

    if (currentRole === "admin") {

        availableSubjects = Object.keys(TEST_STRUCTURES);

    } else {

        availableSubjects = teacherSubjects.filter(
            subject => Boolean(TEST_STRUCTURES[subject])
        );
    }

    availableSubjects.forEach(subject => {

        const option = document.createElement("option");

        option.value = subject;
        option.textContent = subject;

        subjectSelect.appendChild(option);
    });

    if (availableSubjects.length === 0) {

        subjectSelect.innerHTML = `
            <option value="">Немає доступних предметів</option>
        `;

        showMessage(
            "Вам ще не призначено жодного доступного предмета.",
            "error"
        );

        return;
    }

    const urlParams = new URLSearchParams(window.location.search);
    const requestedSubject = urlParams.get("subject");

    if (
        requestedSubject &&
        availableSubjects.includes(requestedSubject)
    ) {

        subjectSelect.value = requestedSubject;

        initializeTest(requestedSubject);
    }
}


// =====================================================
// ВИБІР ПРЕДМЕТА
// =====================================================

subjectSelect.addEventListener("change", () => {

    const subject = subjectSelect.value;

    if (!subject) {

        resetEditor();
        updateSaveButton();

        return;
    }

    if (
        currentRole === "teacher" &&
        !teacherSubjects.includes(subject)
    ) {

        showMessage(
            "Цей предмет вам не призначено.",
            "error"
        );

        resetEditor();

        return;
    }

    initializeTest(subject);

    updateSaveButton();
});


// =====================================================
// ІНІЦІАЛІЗАЦІЯ ТЕСТУ
// =====================================================

function initializeTest(subject) {

    const structure = getSubjectStructure(subject);

    if (!structure) {

        showMessage(
            "Структуру цього предмета не знайдено.",
            "error"
        );

        return;
    }

    selectedSubject = subject;

    questions = createEmptyQuestions(subject);

    renderStructure(structure);
    renderQuestions();

    updateSaveButton();

    showMessage(
        `Створено структуру тесту з предмета «${subject}». Заповніть завдання та збережіть чернетку.`,
        "success"
    );
}


// =====================================================
// ВІДОБРАЖЕННЯ СТРУКТУРИ
// =====================================================

function renderStructure(structure) {

    structureEmpty.hidden = true;
    structureContent.hidden = false;

    structureSummary.innerHTML = `
        <div class="structure-summary-card">
            <span>Усього завдань</span>
            <strong>${structure.totalQuestions}</strong>
        </div>

        <div class="structure-summary-card">
            <span>Предмет</span>
            <strong style="font-size:16px">
                ${escapeHTML(selectedSubject)}
            </strong>
        </div>

        <div class="structure-summary-card">
            <span>Типів завдань</span>
            <strong>
                ${Object.keys(structure.questionDistribution).length}
            </strong>
        </div>
    `;

    structureTypes.innerHTML = "";

    Object.entries(structure.questionDistribution).forEach(
        ([type, count]) => {

            const labelKey = type === "multiple"
                ? (
                    selectedSubject === "Біологія"
                        ? "biologyGroups"
                        : "select3"
                )
                : type;

            const label = QUESTION_LABELS[labelKey] || type;

            const item = document.createElement("div");

            item.className = "structure-type-card";

            item.innerHTML = `
                <div class="structure-type-info">
                    <strong>${escapeHTML(label)}</strong>
                    <span>Кількість завдань цього типу</span>
                </div>

                <div class="structure-type-count">
                    ${count}
                </div>
            `;

            structureTypes.appendChild(item);
        }
    );
}


// =====================================================
// ПРОГРЕС ЗАПОВНЕННЯ
// =====================================================

function createProgressBlock() {

    let progress = document.getElementById("questionsProgress");

    if (progress) return progress;

    progress = document.createElement("div");

    progress.id = "questionsProgress";
    progress.className = "questions-progress";

    questionsContainer.parentElement.insertBefore(
        progress,
        questionsContainer
    );

    return progress;
}


function updateQuestionProgress() {

    const total = questions.length;

    const completed = questions.filter(
        question => getQuestionIsFilled(question)
    ).length;

    const percentage = total
        ? Math.round((completed / total) * 100)
        : 0;

    const progress = createProgressBlock();

    progress.innerHTML = `
        <div class="questions-progress-info">
            <span>Заповнення тесту</span>

            <strong>
                ${completed} із ${total} завдань (${percentage}%)
            </strong>
        </div>

        <div class="questions-progress-track">
            <div
                class="questions-progress-fill"
                style="width:${percentage}%"
            ></div>
        </div>
    `;

    questions.forEach((question, index) => {

        const card = questionsContainer.querySelector(
            `[data-question="${index}"]`
        );

        if (!card) return;

        const status = card.querySelector(".question-status");

        const filled = getQuestionIsFilled(question);

        card.classList.toggle("is-complete", filled);
        card.classList.toggle("is-incomplete", !filled);

        if (status) {

            status.textContent = filled
                ? "Заповнено"
                : "Не заповнено";

            status.classList.toggle("is-complete", filled);
            status.classList.toggle("complete", filled);
        }
    });
}


// =====================================================
// ВІДОБРАЖЕННЯ ЗАВДАНЬ
// =====================================================

function renderQuestions() {

    if (!questions.length) {

        questionsEmpty.hidden = false;

        questionsContainer.innerHTML = "";

        const progress = document.getElementById("questionsProgress");

        if (progress) {
            progress.remove();
        }

        return;
    }

    questionsEmpty.hidden = true;

    questionsContainer.innerHTML = questions.map(
        (question, index) => renderQuestion(question, index)
    ).join("");

    updateQuestionProgress();
}


// =====================================================
// HTML ОДНОГО ЗАВДАННЯ
// =====================================================

function renderQuestion(question, index) {

    const label = QUESTION_LABELS[question.type] || "Завдання";

    return `
        <article
            class="question-editor-card"
            data-question="${index}"
        >

            <div class="question-header">

                <div class="question-header-info">

                    <div class="question-number">
                        ${question.number}
                    </div>

                    <div>
                        <h3 class="question-title">
                            Завдання ${question.number}
                        </h3>

                        <span class="question-type">
                            ${escapeHTML(label)}
                        </span>
                    </div>

                </div>

                <span class="question-status">
                    Не заповнено
                </span>

            </div>

            <div class="question-body">

                <div class="question-field">

                    <label for="prompt-${index}">
                        Умова завдання *
                    </label>

                    <textarea
                        id="prompt-${index}"
                        data-q="${index}"
                        data-field="prompt"
                        rows="3"
                        placeholder="Введіть умову завдання..."
                    >${escapeHTML(question.prompt)}</textarea>

                </div>

                ${renderQuestionType(question, index)}

                ${renderImages(question, index)}

            </div>

        </article>
    `;
}


// =====================================================
// ВІДОБРАЖЕННЯ ТИПІВ ЗАВДАНЬ
// =====================================================

function renderQuestionType(question, index) {

    switch (question.type) {

        case "single":
            return renderSingle(question, index);

        case "matching":
            return renderMatching(question, index);

        case "sequence":
            return renderSequence(question, index);

        case "select3":
            return renderSelect3(question, index);

        case "biologyGroups":
            return renderBiologyGroups(question, index);

        case "short":
            return renderShort(question, index);

        case "cloze":
            return renderCloze(question, index);

        default:
            return `
                <p>Невідомий тип завдання.</p>
            `;
    }
}


// =====================================================
// СПІЛЬНИЙ РЕНДЕР ВАРІАНТІВ ВІДПОВІДЕЙ
// =====================================================

function renderOptions(question, index, config = {}) {

    const {
        field = "options",
        correctField = "correctIndex",
        multiple = false,
        name = `correct-${index}`,
        description = "Позначте правильну відповідь."
    } = config;

    return `
        <div class="question-field">

            <div class="question-field-title">
                Варіанти відповідей
            </div>

            <small>${description}</small>

            <div class="question-options">

                ${question.options.map((option, optionIndex) => {

                    const checked = multiple
                        ? question[correctField].includes(optionIndex)
                        : question[correctField] === optionIndex;

                    return `
                        <div class="question-option">

                            <input
                                type="${multiple ? "checkbox" : "radio"}"
                                name="${name}"
                                data-q="${index}"
                                data-field="${correctField}"
                                value="${optionIndex}"
                                ${checked ? "checked" : ""}
                            >

                            <span class="option-letter">
                                ${String.fromCharCode(65 + optionIndex)}
                            </span>

                            <input
                                type="text"
                                data-q="${index}"
                                data-field="${field}"
                                data-index="${optionIndex}"
                                value="${escapeHTML(option)}"
                                placeholder="Варіант відповіді"
                            >

                        </div>
                    `;
                }).join("")}

            </div>

        </div>
    `;
}


// =====================================================
// ОДНА ПРАВИЛЬНА ВІДПОВІДЬ
// =====================================================

function renderSingle(question, index) {

    return renderOptions(question, index, {
        description: "Введіть варіанти та позначте один правильний."
    });
}


// =====================================================
// ВСТАНОВЛЕННЯ ВІДПОВІДНОСТІ
// =====================================================

function renderMatching(question, index) {

    return `
        <div class="question-field">

            <div class="question-field-title">
                Ліва частина
            </div>

            <div class="question-options">

                ${question.leftItems.map((item, i) => `
                    <div class="question-option">

                        <span class="option-letter">
                            ${i + 1}
                        </span>

                        <input
                            type="text"
                            data-q="${index}"
                            data-field="leftItems"
                            data-index="${i}"
                            value="${escapeHTML(item)}"
                            placeholder="Елемент ${i + 1}"
                        >

                    </div>
                `).join("")}

            </div>

        </div>

        <div class="question-field">

            <div class="question-field-title">
                Права частина
            </div>

            <div class="question-options">

                ${question.rightItems.map((item, i) => `
                    <div class="question-option">

                        <span class="option-letter">
                            ${String.fromCharCode(65 + i)}
                        </span>

                        <input
                            type="text"
                            data-q="${index}"
                            data-field="rightItems"
                            data-index="${i}"
                            value="${escapeHTML(item)}"
                            placeholder="Елемент ${String.fromCharCode(65 + i)}"
                        >

                    </div>
                `).join("")}

            </div>

        </div>

        <div class="question-field">

            <div class="question-field-title">
                Правильні відповідності
            </div>

            <small>
                Для кожного елемента лівої частини оберіть відповідний елемент правої частини.
            </small>

            <div class="question-options">

                ${question.correctMap.map((value, i) => `
                    <div class="question-option">

                        <span class="option-letter">
                            ${i + 1}
                        </span>

                        <span class="option-text">
                            Елемент ${i + 1}
                        </span>

                        <select
                            data-q="${index}"
                            data-field="correctMap"
                            data-index="${i}"
                        >

                            <option value="">
                                Оберіть відповідь
                            </option>

                            ${question.rightItems.map((item, rightIndex) => `
                                <option
                                    value="${rightIndex}"
                                    ${value === rightIndex ? "selected" : ""}
                                >
                                    ${String.fromCharCode(65 + rightIndex)}
                                </option>
                            `).join("")}

                        </select>

                    </div>
                `).join("")}

            </div>

        </div>
    `;
}


// =====================================================
// ВСТАНОВЛЕННЯ ПОСЛІДОВНОСТІ
// =====================================================

function renderSequence(question, index) {

    return `
        <div class="question-field">

            <div class="question-field-title">
                Правильна послідовність
            </div>

            <small>
                Введіть елементи одразу в правильному порядку.
            </small>

            <div class="question-options">

                ${question.items.map((item, i) => `
                    <div class="question-option">

                        <span class="option-letter">
                            ${i + 1}
                        </span>

                        <input
                            type="text"
                            data-q="${index}"
                            data-field="items"
                            data-index="${i}"
                            value="${escapeHTML(item)}"
                            placeholder="Елемент послідовності"
                        >

                    </div>
                `).join("")}

            </div>

        </div>
    `;
}


// =====================================================
// ВИБІР ТРЬОХ ВІДПОВІДЕЙ
// =====================================================

function renderSelect3(question, index) {

    return renderOptions(question, index, {
        correctField: "correctIndices",
        multiple: true,
        description: "Позначте рівно три правильні відповіді."
    });
}


// =====================================================
// БІОЛОГІЧНІ ГРУПИ
// =====================================================

function renderBiologyGroups(question, index) {

    return `
        <div class="question-field">

            <div class="question-field-title">
                Групи відповідей
            </div>

            <small>
                Заповніть кожну групу та позначте правильну відповідь у ній.
            </small>

            ${question.groups.map((group, groupIndex) => `
                <div class="question-field">

                    <div class="question-field-title">
                        Група ${groupIndex + 1}
                    </div>

                    <div class="question-options">

                        ${group.options.map((option, optionIndex) => `
                            <div class="question-option">

                                <input
                                    type="radio"
                                    name="biology-${index}-${groupIndex}"
                                    data-q="${index}"
                                    data-field="biologyCorrect"
                                    data-group="${groupIndex}"
                                    value="${optionIndex}"
                                    ${group.correctIndex === optionIndex ? "checked" : ""}
                                >

                                <span class="option-letter">
                                    ${String.fromCharCode(65 + optionIndex)}
                                </span>

                                <input
                                    type="text"
                                    data-q="${index}"
                                    data-field="biologyOptions"
                                    data-group="${groupIndex}"
                                    data-index="${optionIndex}"
                                    value="${escapeHTML(option)}"
                                    placeholder="Варіант відповіді"
                                >

                            </div>
                        `).join("")}

                    </div>

                </div>
            `).join("")}

        </div>
    `;
}


// =====================================================
// КОРОТКА ВІДПОВІДЬ
// =====================================================

function renderShort(question, index) {

    return `
        <div class="question-field">

            <div class="question-correct-answer">

                <label for="correct-answer-${index}">
                    Правильна відповідь *
                </label>

                <input
                    type="text"
                    id="correct-answer-${index}"
                    data-q="${index}"
                    data-field="correctAnswer"
                    value="${escapeHTML(question.correctAnswer)}"
                    placeholder="Введіть правильну відповідь"
                >

                <small>
                    Вкажіть значення, з яким система порівнюватиме відповідь учня.
                </small>

            </div>

        </div>
    `;
}


// =====================================================
// ЗАПОВНЕННЯ ПРОПУСКІВ
// =====================================================

function renderCloze(question, index) {

    return renderOptions(question, index, {
        description: "Введіть варіанти та позначте один правильний."
    });
}


// =====================================================
// ЗОБРАЖЕННЯ ДО ЗАВДАННЯ
// =====================================================

function renderImages(question, index) {

    const images = Array.isArray(question.images)
        ? question.images
        : [];

    return `
        <div class="question-field">

            <div class="question-field-title">
                Зображення до завдання
            </div>

            <small>
                За потреби додайте схему, графік, таблицю, малюнок або інше зображення.
            </small>

            <div class="question-image-actions">

                <button
                    type="button"
                    class="add-image-btn"
                    data-action="open-image-modal"
                    data-q="${index}"
                >
                    ＋ Додати зображення
                </button>

            </div>

            <div class="question-image-preview">

                ${images.map((image, imageIndex) => {

                    const url = getImageUrl(image);

                    return `
                        <div class="question-image-item">

                            <img
                                src="${escapeHTML(url)}"
                                alt="Зображення до завдання ${question.number}"
                                loading="lazy"
                            >

                            <a
                                href="${escapeHTML(url)}"
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                Відкрити оригінал
                            </a>

                            <button
                                type="button"
                                class="image-remove-btn"
                                data-action="remove-image"
                                data-q="${index}"
                                data-image="${imageIndex}"
                            >
                                Видалити
                            </button>

                        </div>
                    `;
                }).join("")}

            </div>

        </div>
    `;
}


// =====================================================
// МОДАЛЬНЕ ВІКНО ДОДАВАННЯ ЗОБРАЖЕННЯ
// =====================================================

function openImageModal(questionIndex) {

    closeImageModal();

    imageModalQuestionIndex = questionIndex;

    const overlay = document.createElement("div");

    overlay.id = "imageModalOverlay";
    overlay.className = "image-modal-overlay";

    overlay.innerHTML = `
        <div
            class="image-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="imageModalTitle"
        >

            <div class="image-modal-header">

                <div>
                    <h3 id="imageModalTitle">
                        Додавання зображення
                    </h3>

                    <p>
                        Вставте пряме посилання на зображення.
                    </p>
                </div>

                <button
                    type="button"
                    class="image-modal-close"
                    data-modal-close
                    aria-label="Закрити"
                >
                    ×
                </button>

            </div>

            <div class="editor-field">

                <label for="imageUrlInput">
                    Посилання на зображення
                </label>

                <input
                    type="url"
                    id="imageUrlInput"
                    placeholder="https://example.com/image.png"
                    autocomplete="off"
                >

                <small>
                    Підтримуються посилання HTTP та HTTPS.
                </small>

            </div>

            <div
                class="image-modal-preview"
                id="imageModalPreview"
            >
                <span style="color:#8997a9;font-size:12px">
                    Попередній перегляд з'явиться тут
                </span>
            </div>

            <div
                id="imageModalError"
                style="display:none;color:#b91c1c;font-size:11px;margin-bottom:12px"
            ></div>

            <div class="image-modal-actions">

                <button
                    type="button"
                    class="editor-modal-btn secondary"
                    data-modal-close
                >
                    Скасувати
                </button>

                <button
                    type="button"
                    class="editor-modal-btn primary"
                    id="confirmImageBtn"
                >
                    Додати зображення
                </button>

            </div>

        </div>
    `;

    document.body.appendChild(overlay);

    const input = overlay.querySelector("#imageUrlInput");

    const preview = overlay.querySelector("#imageModalPreview");

    const error = overlay.querySelector("#imageModalError");

    const confirmButton = overlay.querySelector("#confirmImageBtn");


    // Попередній перегляд під час введення посилання

    input.addEventListener("input", () => {

        const url = input.value.trim();

        error.style.display = "none";

        if (!url) {

            preview.innerHTML = `
                <span style="color:#8997a9;font-size:12px">
                    Попередній перегляд з'явиться тут
                </span>
            `;

            return;
        }

        if (!isValidImageUrl(url)) {

            preview.innerHTML = `
                <span style="color:#8997a9;font-size:12px">
                    Очікується коректне посилання
                </span>
            `;

            return;
        }

        preview.innerHTML = `
            <span style="color:#8997a9;font-size:12px">
                Завантаження зображення...
            </span>
        `;

        const image = new Image();

        image.onload = () => {

            preview.innerHTML = "";

            image.style.maxWidth = "100%";
            image.style.maxHeight = "180px";
            image.style.objectFit = "contain";

            preview.appendChild(image);
        };

        image.onerror = () => {

            preview.innerHTML = `
                <span style="color:#b91c1c;font-size:12px">
                    Не вдалося завантажити зображення за цим посиланням.
                </span>
            `;
        };

        image.src = url;
    });


    // Підтвердження додавання

    confirmButton.addEventListener("click", () => {

        const url = input.value.trim();

        if (!url) {

            error.textContent = "Вставте посилання на зображення.";
            error.style.display = "block";

            input.focus();

            return;
        }

        if (!isValidImageUrl(url)) {

            error.textContent = "Введіть коректне посилання HTTP або HTTPS.";
            error.style.display = "block";

            input.focus();

            return;
        }

        const question = questions[imageModalQuestionIndex];

        if (!question) {

            closeImageModal();

            return;
        }

        if (!Array.isArray(question.images)) {
            question.images = [];
        }

        question.images.push({
            url
        });

        closeImageModal();

        renderQuestions();

        showMessage(
            "Зображення додано до завдання.",
            "success"
        );
    });


    // Закриття модального вікна

    overlay.addEventListener("click", (event) => {

        if (
            event.target === overlay ||
            event.target.closest("[data-modal-close]")
        ) {
            closeImageModal();
        }
    });

    overlay._escapeHandler = (event) => {

        if (event.key === "Escape") {
            closeImageModal();
        }
    };

    document.addEventListener(
        "keydown",
        overlay._escapeHandler
    );

    input.focus();
}


function closeImageModal() {

    const overlay = document.getElementById("imageModalOverlay");

    if (overlay) {

        if (overlay._escapeHandler) {

            document.removeEventListener(
                "keydown",
                overlay._escapeHandler
            );
        }

        overlay.remove();
    }

    imageModalQuestionIndex = null;
}


// =====================================================
// ОБРОБКА ЗМІН У ПОЛЯХ
// =====================================================

questionsContainer.addEventListener("input", (event) => {

    const element = event.target;

    const qIndex = Number(element.dataset.q);
    const field = element.dataset.field;

    if (!Number.isInteger(qIndex) || !field) return;

    const question = questions[qIndex];

    if (!question) return;

    if (field === "prompt" || field === "correctAnswer") {

        question[field] = element.value;
    }

    if (
        field === "options" ||
        field === "leftItems" ||
        field === "rightItems" ||
        field === "items"
    ) {

        const index = Number(element.dataset.index);

        question[field][index] = element.value;
    }

    if (field === "biologyOptions") {

        const groupIndex = Number(element.dataset.group);
        const optionIndex = Number(element.dataset.index);

        question.groups[groupIndex].options[optionIndex] = element.value;
    }

    updateQuestionProgress();
});


// =====================================================
// ОБРОБКА ПРАВИЛЬНИХ ВІДПОВІДЕЙ
// =====================================================

questionsContainer.addEventListener("change", (event) => {

    const element = event.target;

    const qIndex = Number(element.dataset.q);
    const field = element.dataset.field;

    if (!Number.isInteger(qIndex) || !field) return;

    const question = questions[qIndex];

    if (!question) return;

    if (field === "correctIndex") {

        question.correctIndex = Number(element.value);
    }

    if (field === "correctMap") {

        const index = Number(element.dataset.index);

        question.correctMap[index] = element.value === ""
            ? null
            : Number(element.value);
    }

    if (field === "correctIndices") {

        const selected = Array.from(
            questionsContainer.querySelectorAll(
                `input[data-q="${qIndex}"][data-field="correctIndices"]:checked`
            )
        ).map(input => Number(input.value));

        question.correctIndices = selected;
    }

    if (field === "biologyCorrect") {

        const groupIndex = Number(element.dataset.group);

        question.groups[groupIndex].correctIndex = Number(element.value);
    }

    updateQuestionProgress();
});


// =====================================================
// ОБРОБКА КНОПОК ЗОБРАЖЕНЬ
// =====================================================

questionsContainer.addEventListener("click", (event) => {

    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const action = button.dataset.action;

    const qIndex = Number(button.dataset.q);

    const question = questions[qIndex];

    if (!question) return;

    if (action === "open-image-modal") {

        openImageModal(qIndex);
    }

    if (action === "remove-image") {

        const imageIndex = Number(button.dataset.image);

        question.images.splice(imageIndex, 1);

        renderQuestions();

        showMessage(
            "Зображення видалено.",
            "success"
        );
    }
});


// =====================================================
// ПЕРЕВІРКА ЗАПОВНЕННЯ ЗАВДАННЯ
// =====================================================

function getQuestionIsFilled(question) {

    if (!question.prompt?.trim()) {
        return false;
    }

    switch (question.type) {

        case "single":

            return (
                question.options.every(option => option.trim()) &&
                question.correctIndex !== null
            );

        case "matching":

            return (
                question.leftItems.every(item => item.trim()) &&
                question.rightItems.every(item => item.trim()) &&
                question.correctMap.every(value => value !== null)
            );

        case "sequence":

            return question.items.every(item => item.trim());

        case "select3":

            return (
                question.options.every(option => option.trim()) &&
                question.correctIndices.length === 3
            );

        case "biologyGroups":

            return question.groups.every(group =>
                group.options.every(option => option.trim()) &&
                group.correctIndex !== null
            );

        case "short":

            return question.correctAnswer.trim() !== "";

        case "cloze":

            return (
                question.options.every(option => option.trim()) &&
                question.correctIndex !== null
            );

        default:

            return false;
    }
}


// =====================================================
// ЗАВАНТАЖЕННЯ ІСНУЮЧОГО ТЕСТУ
// =====================================================

async function loadExistingTest() {

    const testRef = doc(db, "tests", editingTestId);

    const snapshot = await getDoc(testRef);

    if (!snapshot.exists()) {

        showMessage("Тест не знайдено.", "error");

        return;
    }

    const test = snapshot.data();

    if (
        currentRole === "teacher" &&
        test.teacherId !== currentUser.uid
    ) {

        showMessage(
            "Ви не маєте доступу до цього тесту.",
            "error"
        );

        setSaveButtonState(true);

        return;
    }

    if (
        currentRole === "teacher" &&
        !teacherSubjects.includes(test.subject)
    ) {

        showMessage(
            "Цей предмет вам не призначено.",
            "error"
        );

        setSaveButtonState(true);

        return;
    }

    if (
        currentRole === "teacher" &&
        test.status !== "draft"
    ) {

        showMessage(
            "Можна редагувати лише чернетки тестів.",
            "error"
        );

        setSaveButtonState(true);

        return;
    }

    if (!TEST_STRUCTURES[test.subject]) {

        showMessage(
            "Для цього тесту не знайдено структуру предмета.",
            "error"
        );

        return;
    }

    titleInput.value = test.title || "";

    descriptionInput.value = test.description || "";

    subjectSelect.value = test.subject || "";

    selectedSubject = test.subject || "";

    existingTestStatus = test.status || "draft";

    questions = Array.isArray(test.questions)
        ? test.questions
        : [];

    const structure = getSubjectStructure(selectedSubject);

    if (structure) {

        renderStructure(structure);

        renderQuestions();
    }

    showMessage(
        "Чернетку завантажено. Можна продовжити редагування.",
        "success"
    );
}


// =====================================================
// ЗБЕРЕЖЕННЯ ЧЕРНЕТКИ
// =====================================================
// =====================================================
// ПОПЕРЕДНІЙ ПЕРЕГЛЯД ТЕСТУ
// =====================================================

if (previewButton) {

    previewButton.addEventListener("click", () => {

        if (!isEditorReady) {
            showMessage(
                "Редактор ще завантажується. Спробуйте трохи пізніше.",
                "warning"
            );
            return;
        }

        if (!selectedSubject) {
            showMessage(
                "Спочатку оберіть навчальний предмет.",
                "warning"
            );
            subjectSelect.focus();
            return;
        }

        if (!questions.length) {
            showMessage(
                "Немає завдань для попереднього перегляду.",
                "warning"
            );
            return;
        }

        const previewData = {
            title: titleInput.value.trim(),
            description: descriptionInput.value.trim(),
            subject: selectedSubject,
            questions: JSON.parse(JSON.stringify(questions)),
            questionCount: questions.length
        };

        try {

            const previewKey = "nmt-preview-" + Date.now();

            sessionStorage.setItem(
                previewKey,
                JSON.stringify(previewData)
            );

            const previewUrl = new URL(
                "preview-test.html",
                window.location.href
            );

            previewUrl.searchParams.set("source", "local");
            previewUrl.searchParams.set("key", previewKey);

            const previewWindow = window.open(
                previewUrl.href,
                "_blank"
            );

            if (!previewWindow) {

                sessionStorage.removeItem(previewKey);

                showMessage(
                    "Браузер заблокував нову вкладку. Дозвольте спливаючі вікна для цього сайту.",
                    "warning"
                );
            }

        } catch (error) {

            console.error("Помилка відкриття попереднього перегляду:", error);

            showMessage(
                "Не вдалося підготувати тест до перегляду.",
                "error"
            );
        }
    });
}
saveButton.addEventListener("click", saveTest);


async function saveTest() {

    if (isSaving) return;

    const title = titleInput.value.trim();

    const description = descriptionInput.value.trim();

    const subject = subjectSelect.value;

    if (!title) {

        showMessage(
            "Введіть назву тесту.",
            "error"
        );

        titleInput.focus();

        return;
    }

    if (!subject) {

        showMessage(
            "Оберіть навчальний предмет.",
            "error"
        );

        subjectSelect.focus();

        return;
    }

    if (
        currentRole === "teacher" &&
        !teacherSubjects.includes(subject)
    ) {

        showMessage(
            "Вам не призначено цей предмет.",
            "error"
        );

        return;
    }

    if (!questions.length) {

        showMessage(
            "Немає завдань для збереження.",
            "error"
        );

        return;
    }

    const structure = getSubjectStructure(subject);

    if (
        !structure ||
        questions.length !== structure.totalQuestions
    ) {

        showMessage(
            "Кількість завдань не відповідає структурі предмета.",
            "error"
        );

        return;
    }

    // Чернетку можна зберігати навіть частково заповненою.

    const completedCount = questions.filter(
        question => getQuestionIsFilled(question)
    ).length;

    isSaving = true;

    saveButton.disabled = true;

    saveButton.textContent = "Збереження...";

    try {

        const savedQuestions = JSON.parse(
            JSON.stringify(questions)
        );

        const testData = {

            title,

            description,

            subject,

            teacherId: currentRole === "teacher"
                ? currentUser.uid
                : currentProfile?.uid || currentUser.uid,

            createdBy: currentRole === "teacher"
                ? currentUser.uid
                : currentUser.uid,

            ownerRole: currentRole,

            status: existingTestStatus,

            structureVersion: 1,

            questionCount: questions.length,

            completedQuestionCount: completedCount,

            questions: savedQuestions,

            updatedAt: serverTimestamp()
        };


        if (editingTestId) {

            const testRef = doc(
                db,
                "tests",
                editingTestId
            );

            await updateDoc(testRef, testData);

        } else {

            testData.createdAt = serverTimestamp();

            const newTest = await addDoc(
                collection(db, "tests"),
                testData
            );

            editingTestId = newTest.id;

            const newUrl = new URL(window.location.href);

            newUrl.searchParams.set("id", editingTestId);

            window.history.replaceState(
                {},
                "",
                newUrl
            );
        }

        showMessage(
            `Чернетку успішно збережено. Заповнено ${completedCount} із ${questions.length} завдань.`,
            "success"
        );

    } catch (error) {

        console.error(
            "Помилка збереження тесту:",
            error
        );

        showMessage(
            "Не вдалося зберегти тест. Перевірте підключення та права доступу.",
            "error"
        );

    } finally {

        isSaving = false;

        saveButton.textContent = "Зберегти чернетку";

        updateSaveButton();
    }
}


// =====================================================
// СКИДАННЯ РЕДАКТОРА
// =====================================================

function resetEditor() {

    selectedSubject = "";

    questions = [];

    structureEmpty.hidden = false;

    structureContent.hidden = true;

    questionsEmpty.hidden = false;

    questionsContainer.innerHTML = "";

    structureSummary.innerHTML = "";

    structureTypes.innerHTML = "";

    const progress = document.getElementById("questionsProgress");

    if (progress) {
        progress.remove();
    }

    closeImageModal();
}


// =====================================================
// ВИЗНАЧЕННЯ РЕЖИМУ РЕДАГУВАННЯ
// =====================================================

const urlParams = new URLSearchParams(window.location.search);

editingTestId = urlParams.get("id");


// =====================================================
// ПОЧАТКОВИЙ СТАН
// =====================================================

setSaveButtonState(true);
