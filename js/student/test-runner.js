import { scoreStudentAttempt } from "./score-test.js";
import { auth, db } from "../config/firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

const loadingElement = document.getElementById("runner-loading");
const placeholderElement = document.getElementById("runner-placeholder");
const errorElement = document.getElementById("runner-error");
const titleElement = document.getElementById("runner-session-title");
const descriptionElement = document.getElementById("runner-session-description");

const params = new URLSearchParams(window.location.search);
const sessionId = params.get("sessionId");

const FORMULA_FILES = {
    "математика": "../formula/math_dovidkovy.pdf",
    "фізика": "../formula/fiz_dovidkovy.pdf",
    "хімія": "../formula/him_dovidkovy.pdf"
};

let currentUser = null;
let currentProfile = null;
let currentSession = null;
let currentAttempt = null;
let currentBlockNumber = 1;
let currentBlock = null;
let currentTests = [];
let currentTestIndex = 0;
let answers = {};
let savedAnswers = {};
let savedKeys = new Set();
let dirtyKeys = new Set();
let timerInterval = null;
let savingPromise = Promise.resolve();
let isFinishing = false;
let selectedMatchingLeft = {};
let breakInterval = null;

function showError(message) {
    if (timerInterval) clearInterval(timerInterval);
    if (breakInterval) clearInterval(breakInterval);

    timerInterval = null;
    breakInterval = null;

    loadingElement.hidden = true;
    placeholderElement.hidden = true;
    errorElement.textContent = message;
    errorElement.hidden = false;

    hideFormulaPanel();
}

function escapeHTML(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}
function formatText(value) {
    return escapeHTML(value ?? "").replace(
        /\*\*([\s\S]+?)\*\*/g,
        "<strong>$1</strong>"
    );
}
function moveRunnerTimerToNavigation() {
    const timer = document.querySelector(".runner-timer");
    const navigation = document.querySelector(".runner-question-navigation");

    if (!timer || !navigation || timer.parentElement === navigation) {
        return;
    }

    const navigationTitle = navigation.querySelector(".runner-navigation-title");

    if (navigationTitle) {
        navigation.insertBefore(timer, navigationTitle);
    } else {
        navigation.prepend(timer);
    }
}
async function typesetMath(container = document.getElementById("runner-subject-content")) {
    if (!container || !window.MathJax) return;

    try {
        await window.MathJax.startup.promise;
        window.MathJax.typesetClear([container]);
        await window.MathJax.typesetPromise([container]);
    } catch (error) {
        console.error("Помилка відображення математичних формул:", error);
    }
}

function formatTime(seconds) {
    const safe = Math.max(0, seconds);

    return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function getQuestionKey(testId, question) {
    return `${testId}_${question.number}`;
}

function getBlockTests(block) {
    if (Array.isArray(block.tests)) return block.tests;

    return (currentSession.subjects || []).filter(
        item => Number(item.blockNumber) === Number(block.number)
    );
}

function getBlockByNumber(number) {
    return (currentSession.blocks || []).find(
        block => Number(block.number) === Number(number)
    );
}

function normalizeSubject(subject) {
    return String(subject || "").trim().toLocaleLowerCase("uk-UA");
}

function getFormulaFile(test) {
    const subject = normalizeSubject(test?.subject || test?.title);

    for (const [name, file] of Object.entries(FORMULA_FILES)) {
        if (subject === name || subject.startsWith(name + " ") || subject.startsWith(name + "(")) {
            return file;
        }
    }

    return null;
}
function isEnglishTest(test) {
    const subject = normalizeSubject(test?.subject || test?.title);

    return subject.includes("англій") ||
        subject.includes("english");
}

function isGroupedEnglishTest(test) {
    return isEnglishTest(test) &&
        Array.isArray(test.taskGroups) &&
        test.taskGroups.length > 0;
}

function getTaskGroupQuestions(test, group) {
    return (test.questions || [])
        .filter(question => question.taskGroupId === group.id)
        .sort((a, b) => Number(a.number) - Number(b.number));
}

function getTaskGroupOptions(group) {
    return Array.isArray(group.sharedOptions) ? group.sharedOptions : [];
}

function getOptionText(option) {
    return typeof option === "object"
        ? option.text ?? option.label ?? ""
        : option;
}

function getQuestionOptionCount(question) {
    const test = currentTests.find(item =>
        (item.questions || []).some(questionItem =>
            getQuestionKey(item.id, questionItem) ===
            getQuestionKey(item.id, question)
        )
    );

    const group = test?.taskGroups?.find(item =>
        item.id === question.taskGroupId
    );

    if (
        question.type === "imageMatching" ||
        question.type === "textMatching" ||
        question.type === "phraseCloze"
    ) {
        return getTaskGroupOptions(group || {}).length;
    }

    return (question.options || []).length;
}

function renderEnglishOptions(question, key, options) {
    const selected = answers[key];

    return `
        <div class="runner-options">
            ${options.map((option, index) => {
        const checked = Number(selected) === index;

        return `
                    <label class="runner-option ${checked ? "selected" : ""}">
                        <input type="radio"
                            name="${formatText(key)}"
                            value="${index}"
                            data-answer-key="${formatText(key)}"
                            data-answer-mode="single"
                            ${checked ? "checked" : ""}>
                        <span class="runner-option-text">
                            ${formatText(getOptionText(option))}
                        </span>
                    </label>
                `;
    }).join("")}
        </div>
    `;
}

function renderEnglishSaveRow(question, test) {
    const key = getQuestionKey(test.id, question);
    const isSaved = savedKeys.has(key) && !dirtyKeys.has(key);
    return `
        <div class="runner-save-row">
            <button class="runner-save-button"
                type="button"
                data-save-key="${formatText(key)}">
                ${isSaved ? "Збережено" : "Зберегти відповідь"}
            </button>
            <span class="runner-save-status ${isSaved ? "saved" : ""}"
                data-save-status-key="${formatText(key)}">
                ${isSaved ? "Збережено" : "Ще не збережено"}
            </span>
        </div>
    `;
}
function isQuestionComplete(question, value) {
    if (!question || value === undefined || value === null) return false;

    if (
        question.type === "single" ||
        question.type === "cloze" ||
        question.type === "imageMatching" ||
        question.type === "textMatching" ||
        question.type === "phraseCloze" ||
        question.type === "readingComprehension" ||
        question.type === "multipleChoiceCloze"
    ) {
        const index = Number(value);
        const optionCount = getQuestionOptionCount(question);

        return Number.isInteger(index) &&
            index >= 0 &&
            index < optionCount;
    }

    if (question.type === "short") {
        return typeof value === "string" && value.trim().length > 0;
    }

    if (question.type === "matching") {
        const leftCount = (question.leftItems || []).length;
        const rightCount = (question.rightItems || []).length;

        if (!leftCount || !rightCount || typeof value !== "object" || Array.isArray(value)) {
            return false;
        }

        const assigned = [];

        for (let i = 0; i < leftCount; i++) {
            const rightIndex = Number(value[i]);

            if (
                value[i] === undefined ||
                value[i] === null ||
                value[i] === "" ||
                !Number.isInteger(rightIndex) ||
                rightIndex < 0 ||
                rightIndex >= rightCount
            ) {
                return false;
            }

            assigned.push(rightIndex);
        }

        return new Set(assigned).size === leftCount;
    }

    if (question.type === "sequence") {
        const count = (question.items || []).length;

        if (!count || typeof value !== "object" || Array.isArray(value)) {
            return false;
        }

        const orders = [];

        for (let i = 0; i < count; i++) {
            const order = Number(value[i]);

            if (
                value[i] === undefined ||
                value[i] === null ||
                value[i] === "" ||
                !Number.isInteger(order) ||
                order < 1 ||
                order > count
            ) {
                return false;
            }

            orders.push(order);
        }

        return new Set(orders).size === count;
    }

    if (question.type === "biologyGroups") {
        const groups = question.groups || [];

        if (!groups.length || typeof value !== "object" || Array.isArray(value)) {
            return false;
        }

        return groups.every((group, index) => {
            const selected = value[index];

            return selected !== undefined &&
                selected !== null &&
                selected !== "" &&
                Number.isInteger(Number(selected)) &&
                Number(selected) >= 0 &&
                Number(selected) < (group.options || []).length;
        });
    }

    if (question.type === "select3" || question.type === "multiple") {
        if (!Array.isArray(value) || value.length !== 3) return false;

        const selected = value.map(Number);
        const optionCount = (question.options || []).length;

        return new Set(selected).size === 3 &&
            selected.every(index =>
                Number.isInteger(index) && index >= 0 && index < optionCount
            );
    }

    return false;
}

function hasAnswer(question, value) {
    return isQuestionComplete(question, value);
}

function answersAreEqual(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
}

function initializeSavedAnswers() {
    answers = { ...(currentAttempt.answers || {}) };
    savedAnswers = { ...(currentAttempt.answers || {}) };

    savedKeys.clear();
    dirtyKeys.clear();

    currentTests.forEach(test => {
        (test.questions || []).forEach(question => {
            const key = getQuestionKey(test.id, question);

            if (hasAnswer(question, savedAnswers[key])) {
                savedKeys.add(key);
            }
        });
    });
}

function findQuestion(key) {
    for (const test of currentTests) {
        const question = (test.questions || []).find(
            item => getQuestionKey(test.id, item) === key
        );

        if (question) return question;
    }

    return null;
}

function markAnswerChanged(key) {
    if (answersAreEqual(answers[key], savedAnswers[key])) {
        dirtyKeys.delete(key);

        const question = findQuestion(key);

        if (question && hasAnswer(question, savedAnswers[key])) {
            savedKeys.add(key);
        } else {
            savedKeys.delete(key);
        }
    } else {
        dirtyKeys.add(key);
        savedKeys.delete(key);
    }

    updateQuestionNavigation();
    updateQuestionSaveStatuses();
    updateProgress();
}

async function loadStudentProfile(user) {
    const snapshot = await getDoc(doc(db, "users", user.uid));

    if (!snapshot.exists()) {
        throw new Error("Профіль учня не знайдено.");
    }

    const profile = snapshot.data();

    if (profile.role !== "student" || profile.isActive !== true) {
        throw new Error("Доступ дозволено лише активним учням.");
    }

    if (!profile.classId) {
        throw new Error("У профілі не вказано клас.");
    }

    currentProfile = profile;
}

async function loadSession() {
    if (!sessionId) {
        throw new Error("Не вказано ідентифікатор тестування.");
    }

    const snapshot = await getDoc(doc(db, "studentSessions", sessionId));

    if (!snapshot.exists()) {
        throw new Error("Тестування не знайдено.");
    }

    const session = snapshot.data();

    if (session.classId !== currentProfile.classId) {
        throw new Error("Це тестування не призначене вашому класу.");
    }

    if (!["scheduled", "active", "completed"].includes(session.status)) {
        throw new Error("Тестування скасовано або воно недоступне.");
    }

    if (!session.plannedAt?.toDate) {
        throw new Error("Не визначено дату початку тестування.");
    }

    if (Date.now() < session.plannedAt.toDate().getTime()) {
        throw new Error("Тестування ще не розпочалося.");
    }

    if (!Array.isArray(session.blocks) || !session.blocks.length) {
        throw new Error("У тестуванні не налаштовано блоки.");
    }

    currentSession = { id: snapshot.id, ...session };
}

async function createOrLoadAttempt() {
    const attemptId = `${sessionId}_${currentUser.uid}`;
    const attemptRef = doc(db, "testAttempts", attemptId);
    const snapshot = await getDoc(attemptRef);

    if (snapshot.exists()) {
        currentAttempt = { id: snapshot.id, ...snapshot.data() };

        if (
            currentAttempt.classId !== currentProfile.classId ||
            currentAttempt.studentId !== currentUser.uid
        ) {
            throw new Error("Немає доступу до цієї спроби.");
        }

        if (currentAttempt.status === "completed") return;

        if (currentAttempt.status === "blocked") {
            throw new Error("Вашу спробу заблоковано. Зверніться до адміністратора.");
        }

        currentBlockNumber = Number(currentAttempt.currentBlock || 1);
        return;
    }
    if (currentSession.status === "completed") {
        throw new Error("Тестування завершено. Нову спробу створити неможливо.");
    }
    const storedCode = sessionStorage.getItem(`nmt_access_${sessionId}`);

    if (!storedCode || !/^[A-HJ-NP-Z2-9]{8}$/.test(storedCode)) {
        throw new Error("Не знайдено підтверджений код доступу. Поверніться на сторінку введення коду.");
    }

    await setDoc(attemptRef, {
        sessionId,
        studentId: currentUser.uid,
        classId: currentProfile.classId,
        accessCode: storedCode,
        status: "in_progress",
        startAt: serverTimestamp(),
        currentBlock: 1,
        currentTestIndex: 0,
        answers: {},
        violationCount: 0,
        lastUpdatedAt: serverTimestamp()
    });

    const created = await getDoc(attemptRef);

    if (!created.exists()) {
        throw new Error("Не вдалося створити персональну спробу.");
    }

    currentAttempt = { id: created.id, ...created.data() };
    currentBlockNumber = 1;

    sessionStorage.removeItem(`nmt_access_${sessionId}`);
}

async function loadBlockTests(block) {
    const blockTests = getBlockTests(block);

    if (!blockTests.length) {
        throw new Error(`У блоці ${block.number} не знайдено призначених тестів.`);
    }

    const loadedTests = [];

    for (const item of blockTests) {
        if (!item.testId) {
            throw new Error("У налаштуваннях блоку відсутній ID тесту.");
        }

        const copyId = `${sessionId}_${item.testId}`;
        const snapshot = await getDoc(doc(db, "sessionTestCopies", copyId));

        if (!snapshot.exists()) {
            throw new Error(`Не знайдено копію тесту «${item.title || item.subject || item.testId}».`);
        }

        const test = snapshot.data();

        if (
            test.sessionId !== sessionId ||
            test.classId !== currentProfile.classId ||
            test.testId !== item.testId
        ) {
            throw new Error("Виявлено невідповідність копії тесту.");
        }

        if (!Array.isArray(test.questions)) {
            throw new Error(`У тесті «${test.title}» відсутній список завдань.`);
        }

        loadedTests.push({ id: item.testId, ...test });
    }

    currentTests = loadedTests;
    initializeSavedAnswers();
}

function saveQuestion(key) {
    if (!currentAttempt || currentAttempt.status !== "in_progress") {
        return Promise.reject(new Error("Спробу не можна змінювати."));
    }

    const question = findQuestion(key);

    if (!question || !hasAnswer(question, answers[key])) {
        return Promise.reject(new Error("Спочатку заповніть усі частини завдання."));
    }

    savingPromise = savingPromise.catch(() => { }).then(async () => {
        const valueToSave = JSON.parse(JSON.stringify(answers[key]));
        const nextSavedAnswers = { ...savedAnswers, [key]: valueToSave };

        await updateDoc(doc(db, "testAttempts", currentAttempt.id), {
            answers: nextSavedAnswers,
            lastUpdatedAt: serverTimestamp()
        });

        savedAnswers = nextSavedAnswers;

        if (answersAreEqual(answers[key], valueToSave)) {
            savedKeys.add(key);
            dirtyKeys.delete(key);
        }

        updateQuestionNavigation();
        updateQuestionSaveStatuses();
        updateProgress();
        updateSaveStatus("Відповідь збережено");

        return true;
    });

    return savingPromise;
}
async function saveQuestionGroup(keys) {
    if (!currentAttempt || currentAttempt.status !== "in_progress") {
        throw new Error("Спробу не можна змінювати.");
    }

    if (!Array.isArray(keys) || !keys.length) {
        throw new Error("Не знайдено завдань для збереження.");
    }

    const uniqueKeys = [...new Set(keys)];

    for (const key of uniqueKeys) {
        const question = findQuestion(key);

        if (!question || !hasAnswer(question, answers[key])) {
            throw new Error(
                "Спочатку заповніть усі пропуски в тексті."
            );
        }
    }

    savingPromise = savingPromise.catch(() => { }).then(async () => {
        const nextSavedAnswers = { ...savedAnswers };

        uniqueKeys.forEach(key => {
            nextSavedAnswers[key] = JSON.parse(
                JSON.stringify(answers[key])
            );
        });

        await updateDoc(doc(db, "testAttempts", currentAttempt.id), {
            answers: nextSavedAnswers,
            lastUpdatedAt: serverTimestamp()
        });

        savedAnswers = nextSavedAnswers;

        uniqueKeys.forEach(key => {
            if (answersAreEqual(answers[key], savedAnswers[key])) {
                savedKeys.add(key);
                dirtyKeys.delete(key);
            }
        });

        updateQuestionNavigation();
        updateQuestionSaveStatuses();
        updateProgress();
        updateSaveStatus("Відповіді збережено");

        return true;
    });

    return savingPromise;
}
function updateSaveStatus(message) {
    const element = document.getElementById("runner-save-status");

    if (element) element.textContent = message;
}

function showRunnerNotice(message) {
    const element = document.getElementById("runner-notice");

    if (element) {
        element.textContent = message;
        element.hidden = false;
    }
}

async function updateAttempt(fields) {
    await updateDoc(doc(db, "testAttempts", currentAttempt.id), {
        ...fields,
        lastUpdatedAt: serverTimestamp()
    });

    currentAttempt = { ...currentAttempt, ...fields };
}

function renderImages(images) {
    if (!Array.isArray(images)) return "";

    return images.map(image => {
        const url = typeof image === "string" ? image : image?.url;

        if (typeof url !== "string" || !/^https?:\/\//i.test(url)) {
            return "";
        }

        return `<img class="runner-image" src="${formatText(url)}" alt="Зображення до завдання" loading="lazy">`;
    }).join("");
}

function renderChoiceOptions(question, key, mode = "single") {
    const options = Array.isArray(question.options) ? question.options : [];
    const selected = answers[key];

    return `
        <div class="runner-options">
            ${options.map((option, index) => {
        const value = typeof option === "object"
            ? option.text ?? option.label ?? ""
            : option;

        const checked = mode === "multiple"
            ? Array.isArray(selected) && selected.includes(index)
            : Number(selected) === index;

        return `
                    <label class="runner-option ${checked ? "selected" : ""}">
                        <input type="${mode === "multiple" ? "checkbox" : "radio"}"
                            name="${formatText(key)}"
                            value="${index}"
                            data-answer-key="${formatText(key)}"
                            data-answer-mode="${mode}"
                            ${checked ? "checked" : ""}>
                        <span class="runner-option-text">${formatText(value)}</span>
                    </label>
                `;
    }).join("")}
        </div>
    `;
}

function renderMatching(question, key) {
    const leftItems = question.leftItems || [];
    const rightItems = question.rightItems || [];
    const selected = answers[key] || {};

    return `
        <div class="runner-matching-layout" data-matching-key="${formatText(key)}">
            <div class="runner-matching">
                <div class="runner-matching-column">
                    <h4>Поняття</h4>
                    ${leftItems.map((item, index) => {
        const label = typeof item === "object"
            ? item.text ?? item.label ?? ""
            : item;
        const connected = selected[index] !== undefined;

        return `
                            <button type="button"
                                class="runner-match-item ${connected ? "paired" : ""}"
                                data-match-left="${index}">
                                <span>${index + 1}.</span>
                                <span>${formatText(label)}</span>
                                ${connected ? `<span class="runner-match-pair-label">${String.fromCharCode(65 + Number(selected[index]))}</span>` : ""}
                            </button>
                        `;
    }).join("")}
                </div>
                <div class="runner-matching-column">
                    <h4>Варіанти відповідей</h4>
                    ${rightItems.map((item, index) => {
        const label = typeof item === "object"
            ? item.text ?? item.label ?? ""
            : item;
        const connected = Object.values(selected).some(
            value => Number(value) === index
        );

        return `
                            <button type="button"
                                class="runner-match-item ${connected ? "paired" : ""}"
                                data-match-right="${index}">
                                <span>${String.fromCharCode(65 + index)}.</span>
                                <span>${formatText(label)}</span>
                                ${connected ? `<span class="runner-match-pair-label">Обрано</span>` : ""}
                            </button>
                        `;
    }).join("")}
                </div>
                <svg class="runner-matching-lines" aria-hidden="true"></svg>
            </div>
            <p class="runner-match-instructions">
                Оберіть поняття зліва, а потім відповідний варіант справа.
            </p>
            <p class="runner-match-message" aria-live="polite"></p>
        </div>
    `;
}
function renderQuestion(question, test, index) {
    const key = getQuestionKey(test.id, question);
    const prompt = formatText(question.prompt || `Завдання ${question.number}`);
    const type = question.type;
    let content = "";

    if (type === "single" || type === "cloze") {
        content = renderChoiceOptions(question, key);
    } else if (type === "select3" || type === "multiple") {
        content = renderChoiceOptions(question, key, "multiple");
    } else if (type === "short") {
        content = `
            <input class="runner-answer-input"
                type="text"
                data-answer-key="${formatText(key)}"
                data-answer-mode="text"
                value="${formatText(answers[key] || "")}"
                placeholder="Введіть відповідь"
                autocomplete="off">
        `;
    } else if (type === "matching") {
        content = renderMatching(question, key);
    } else if (type === "sequence") {
        const items = question.items || [];
        const selected = answers[key] || {};

        content = `
            <div class="runner-sequence-list">
                ${items.map((item, itemIndex) => {
            const label = typeof item === "object"
                ? item.text ?? item.label ?? ""
                : item;

            return `
                        <div class="runner-sequence-item">
                            <span>${formatText(label)}</span>
                            <select class="runner-answer-input"
                                data-answer-key="${formatText(key)}"
                                data-answer-mode="sequence"
                                data-sequence-index="${itemIndex}">
                                <option value="">№</option>
                                ${items.map((_, orderIndex) => `
                                    <option value="${orderIndex + 1}"
                                        ${String(selected[itemIndex]) === String(orderIndex + 1) ? "selected" : ""}>
                                        ${orderIndex + 1}
                                    </option>
                                `).join("")}
                            </select>
                        </div>
                    `;
        }).join("")}
            </div>
        `;
    } else if (type === "biologyGroups") {
        const groups = question.groups || [];
        const selected = answers[key] || {};

        content = `
            <div class="runner-biology-groups">
                ${groups.map((group, groupIndex) => `
                    <div class="runner-biology-group">
                        <h4>Група ${groupIndex + 1}</h4>
                        <select class="runner-answer-input"
                            data-answer-key="${formatText(key)}"
                            data-answer-mode="biology"
                            data-group-index="${groupIndex}">
                            <option value="">Оберіть варіант</option>
                            ${(group.options || []).map((option, optionIndex) => `
                                <option value="${optionIndex}"
                                    ${String(selected[groupIndex]) === String(optionIndex) ? "selected" : ""}>
                                    ${formatText(option)}
                                </option>
                            `).join("")}
                        </select>
                    </div>
                `).join("")}
            </div>
        `;
    } else {
        content = `<p>Цей тип завдання поки не підтримується.</p>`;
    }

    const isSaved = savedKeys.has(key) && !dirtyKeys.has(key);

    return `
        <article class="runner-question-card"
            id="runner-question-${index}"
            data-question-key="${formatText(key)}">
            <div class="runner-question-header">
                <span class="runner-question-number">${formatText(question.number)}</span>
                <h3 class="runner-question-title">Завдання ${formatText(question.number)}</h3>
            </div>
            <p class="runner-question-prompt">${prompt}</p>
            <div class="runner-question-images">${renderImages(question.images)}</div>
            ${content}
            <div class="runner-save-row">
                <button class="runner-save-button"
                    type="button"
                    data-save-key="${formatText(key)}">
                    ${isSaved ? "Збережено" : "Зберегти відповідь"}
                </button>
                <span class="runner-save-status ${isSaved ? "saved" : ""}"
                    data-save-status-key="${formatText(key)}">
                    ${isSaved ? "Збережено" : "Ще не збережено"}
                </span>
            </div>
        </article>
    `;
}
function renderEnglishQuestion(question, test, group, index) {
    const key = getQuestionKey(test.id, question);
    const type = question.type;
    const isSaved = savedKeys.has(key) && !dirtyKeys.has(key);
    let content = "";

    if (type === "imageMatching") {
        content = `
            <div class="runner-question-images">
                ${renderImages(question.images)}
            </div>
            ${renderEnglishOptions(question, key, getTaskGroupOptions(group))}
        `;
    } else if (type === "textMatching") {
        content = `
            <p class="runner-question-prompt">
                ${formatText(question.prompt || "")}
            </p>
            ${renderEnglishOptions(question, key, getTaskGroupOptions(group))}
        `;
    } else if (
        type === "readingComprehension" ||
        type === "multipleChoiceCloze"
    ) {
        content = renderChoiceOptions(question, key);
    }

    return `
        <article class="runner-question-card"
            id="runner-question-${index}"
            data-question-key="${formatText(key)}">
            <div class="runner-question-header">
                <span class="runner-question-number">${formatText(question.number)}</span>
                <h3 class="runner-question-title">
                    Завдання ${formatText(question.number)}
                </h3>
            </div>
            ${type !== "textMatching" ? `
                <p class="runner-question-prompt">
                    ${formatText(question.prompt || "")}
                </p>
            ` : ""}
            ${content}
            <div class="runner-save-row">
                <button class="runner-save-button"
                    type="button"
                    data-save-key="${formatText(key)}">
                    ${isSaved ? "Збережено" : "Зберегти відповідь"}
                </button>
                <span class="runner-save-status ${isSaved ? "saved" : ""}"
                    data-save-status-key="${formatText(key)}">
                    ${isSaved ? "Збережено" : "Ще не збережено"}
                </span>
            </div>
        </article>
    `;
}

function renderEnglishClozeGroup(test, group, questions, groupIndex) {
    const questionsByNumber = new Map(
        questions.map(question => [String(question.number), question])
    );

    const sharedOptions = getTaskGroupOptions(group);
    const text = formatText(group.sharedText || "");

    const passage = text.replace(/\[(\d+)\](?:\s*_+)?/g, (match, number) => {
        const question = questionsByNumber.get(String(number));

        if (!question) return match;

        const key = getQuestionKey(test.id, question);

        const options = question.type === "phraseCloze"
            ? sharedOptions
            : question.options || [];

        const selected = answers[key];

        return `
            <select class="runner-answer-input runner-english-gap"
                aria-label="Відповідь на завдання ${number}"
                data-answer-key="${formatText(key)}"
                data-answer-mode="single">
                <option value="">${number}</option>
                ${options.map((option, index) => `
                    <option value="${index}"
                        ${String(selected) === String(index) ? "selected" : ""}>
                        ${formatText(getOptionText(option))}
                    </option>
                `).join("")}
            </select>
        `;
    });

    const keys = questions.map(question =>
        getQuestionKey(test.id, question)
    );

    const isSaved = keys.every(key =>
        savedKeys.has(key) && !dirtyKeys.has(key)
    );

    return `
        <section class="runner-task-group runner-english-cloze-group"
            id="runner-task-group-${groupIndex}">

            <div class="runner-task-group-header">
                <h3>
                    ${formatText(group.title || `Завдання ${questions[0]?.number || ""}–${questions[questions.length - 1]?.number || ""}`)}
                </h3>

                ${group.description ? `
                    <p>${formatText(group.description)}</p>
                ` : ""}
            </div>

            <div class="runner-english-passage">
                ${passage}
            </div>

            <div class="english-cloze-save-row">
                <button class="runner-save-button"
                    type="button"
                    data-save-group="${groupIndex}"
                    data-save-group-keys="${formatText(JSON.stringify(keys))}">
                    ${isSaved ? "Збережено" : "Зберегти відповіді"}
                </button>

                <span class="runner-save-status ${isSaved ? "saved" : ""}"
                    data-save-group-status="${groupIndex}">
                    ${isSaved ? "Збережено" : "Ще не збережено"}
                </span>
            </div>

        </section>
    `;
}

function renderEnglishTaskGroup(test, group, groupIndex) {
    const questions = getTaskGroupQuestions(test, group);

    if (!questions.length) return "";

    const firstType = questions[0].type;

    if (
        firstType === "phraseCloze" ||
        firstType === "multipleChoiceCloze"
    ) {
        return renderEnglishClozeGroup(test, group, questions, groupIndex);
    }

    const sharedText = firstType === "readingComprehension"
        ? `
            <div class="runner-english-passage">
                ${formatText(group.sharedText || "")}
            </div>
        `
        : "";

    return `
        <section class="runner-task-group" id="runner-task-group-${groupIndex}">
            <div class="runner-task-group-header">
                <h3>${formatText(group.title || `Блок ${groupIndex + 1}`)}</h3>
                ${group.description ? `<p>${formatText(group.description)}</p>` : ""}
            </div>
            ${sharedText}
            <div class="runner-questions">
                ${questions.map((question, index) =>
        renderEnglishQuestion(question, test, group, `${groupIndex}-${index}`)
    ).join("")}
            </div>
        </section>
    `;
}

function renderEnglishTest(test) {
    return `
        <h3 class="runner-test-heading">
            ${formatText(test.subject || test.title)}
        </h3>
        <div class="runner-english-test">
            ${test.taskGroups.map((group, index) =>
        renderEnglishTaskGroup(test, group, index)
    ).join("")}
        </div>
    `;
}
function renderSubjectTabs() {
    return currentTests.map((test, index) => {
        const count = (test.questions || []).filter(question => {
            const key = getQuestionKey(test.id, question);

            return savedKeys.has(key) && !dirtyKeys.has(key);
        }).length;

        return `
            <button type="button"
                class="runner-subject-tab ${index === currentTestIndex ? "active" : ""}"
                data-subject-index="${index}">
                ${formatText(test.subject || test.title)}
                <span class="runner-subject-tab-count">
                    ${count}/${test.questions?.length || 0}
                </span>
            </button>
        `;
    }).join("");
}

function renderQuestionNavigation(test) {
    if (isGroupedEnglishTest(test)) {
        return `
            <aside class="runner-question-navigation" id="runner-question-nav">
                <h3 class="runner-navigation-title">Блоки завдань</h3>
                <div class="runner-navigation-grid">
                    ${test.taskGroups.map((group, index) => {
            const questions = getTaskGroupQuestions(test, group);
            const savedCount = questions.filter(question => {
                const key = getQuestionKey(test.id, question);

                return savedKeys.has(key) && !dirtyKeys.has(key);
            }).length;

            const saved = questions.length > 0 &&
                savedCount === questions.length;

            return `
                            <button type="button"
                                class="runner-nav-number ${saved ? "saved" : ""}"
                                data-nav-group-index="${index}">
                                ${index + 1}
                            </button>
                        `;
        }).join("")}
                </div>
                <div class="runner-navigation-legend">
                    <span class="runner-legend-item">
                        <i class="runner-legend-color"></i>
                        Не збережено
                    </span>
                    <span class="runner-legend-item">
                        <i class="runner-legend-color saved"></i>
                        Збережено
                    </span>
                </div>
            </aside>
        `;
    }

    return `
        <aside class="runner-question-navigation" id="runner-question-nav">
            <h3 class="runner-navigation-title">Завдання</h3>
            <div class="runner-navigation-grid">
                ${(test.questions || []).map((question, index) => {
        const key = getQuestionKey(test.id, question);
        const saved = savedKeys.has(key) && !dirtyKeys.has(key);

        return `
                        <button type="button"
                            class="runner-nav-number ${saved ? "saved" : ""}"
                            data-nav-index="${index}">
                            ${formatText(question.number)}
                        </button>
                    `;
    }).join("")}
            </div>
            <div class="runner-navigation-legend">
                <span class="runner-legend-item">
                    <i class="runner-legend-color"></i>
                    Не збережено
                </span>
                <span class="runner-legend-item">
                    <i class="runner-legend-color saved"></i>
                    Збережено
                </span>
            </div>
        </aside>
    `;
}


function renderCurrentSubject() {
    const test = currentTests[currentTestIndex];

    if (!test) return;

    const container = document.getElementById("runner-subject-content");
    const navigation = document.getElementById("runner-question-nav");

    if (!container || !navigation) return;

    // Зберігаємо таймер перед заміною навігації
    const timer = document.querySelector(".runner-timer");

    if (isGroupedEnglishTest(test)) {
        container.innerHTML = renderEnglishTest(test);
    } else {
        container.innerHTML = `
            <h3 class="runner-test-heading">${formatText(test.subject || test.title)}</h3>
            <div class="runner-questions">
                ${(test.questions || []).map((question, index) =>
                    renderQuestion(question, test, index)
                ).join("")}
            </div>
        `;
    }

    // Перемальовуємо навігацію
    navigation.outerHTML = renderQuestionNavigation(test);

    // Повертаємо таймер у нову навігаційну панель
    const newNavigation = document.getElementById("runner-question-nav");

    if (timer && newNavigation) {
        const navigationTitle = newNavigation.querySelector(
            ".runner-navigation-title"
        );

        if (navigationTitle) {
            newNavigation.insertBefore(timer, navigationTitle);
        } else {
            newNavigation.prepend(timer);
        }
    }

    moveRunnerTimerToNavigation();

    attachAnswerListeners();
    attachQuestionSaveButtons();
    attachMatchingListeners();
    attachQuestionNavigation();
    updateQuestionSaveStatuses();
    updateProgress();
    updateFormulaAvailability();
    typesetMath(container);
}


function attachSubjectTabs() {
    const tabs = document.getElementById("runner-subject-tabs");
    if (!tabs) return;

    tabs.querySelectorAll("[data-subject-index]").forEach(button => {
        button.addEventListener("click", () => {
            const index = Number(button.dataset.subjectIndex);

            if (
                !Number.isInteger(index) ||
                index < 0 ||
                index >= currentTests.length
            ) {
                return;
            }

            currentTestIndex = index;
            tabs.innerHTML = renderSubjectTabs();

            attachSubjectTabs();
            renderCurrentSubject();

            window.scrollTo({ top: 0, behavior: "smooth" });
        });
    });
}
function attachQuestionNavigation() {
    const navigation = document.getElementById("runner-question-nav");

    if (!navigation) return;

    navigation.querySelectorAll("[data-nav-index]").forEach(button => {
        button.addEventListener("click", () => {
            const index = Number(button.dataset.navIndex);
            const question = document.getElementById(`runner-question-${index}`);

            if (!question) return;

            question.scrollIntoView({
                behavior: "smooth",
                block: "start"
            });

            navigation.querySelectorAll(".runner-nav-number").forEach(item => {
                item.classList.remove("current");
            });

            button.classList.add("current");
        });
    });

    navigation.querySelectorAll("[data-nav-group-index]").forEach(button => {
        button.addEventListener("click", () => {
            const index = Number(button.dataset.navGroupIndex);
            const group = document.getElementById(`runner-task-group-${index}`);

            if (!group) return;

            group.scrollIntoView({
                behavior: "smooth",
                block: "start"
            });

            navigation.querySelectorAll(".runner-nav-number").forEach(item => {
                item.classList.remove("current");
            });

            button.classList.add("current");
        });
    });
}

function updateQuestionNavigation() {
    const test = currentTests[currentTestIndex];
    const navigation = document.getElementById("runner-question-nav");

    if (!test || !navigation) return;

    if (isGroupedEnglishTest(test)) {
        navigation.querySelectorAll("[data-nav-group-index]").forEach(button => {
            const index = Number(button.dataset.navGroupIndex);
            const group = test.taskGroups[index];

            if (!group) return;

            const questions = getTaskGroupQuestions(test, group);
            const saved = questions.length > 0 && questions.every(question => {
                const key = getQuestionKey(test.id, question);

                return savedKeys.has(key) && !dirtyKeys.has(key);
            });

            button.classList.toggle("saved", saved);
        });

        return;
    }

    navigation.querySelectorAll("[data-nav-index]").forEach(button => {
        const question = test.questions[Number(button.dataset.navIndex)];

        if (!question) return;

        const key = getQuestionKey(test.id, question);

        button.classList.toggle(
            "saved",
            savedKeys.has(key) && !dirtyKeys.has(key)
        );
    });
}

function updateQuestionSaveStatuses() {
    document.querySelectorAll("[data-save-status-key]").forEach(element => {
        const key = element.dataset.saveStatusKey;
        const saved = savedKeys.has(key) && !dirtyKeys.has(key);

        element.textContent = saved ? "Збережено" : "Ще не збережено";
        element.classList.toggle("saved", saved);
    });

    document.querySelectorAll("[data-save-key]").forEach(button => {
        const key = button.dataset.saveKey;
        const saved = savedKeys.has(key) && !dirtyKeys.has(key);

        button.textContent = saved ? "Збережено" : "Зберегти відповідь";
    });

    document.querySelectorAll("[data-save-group]").forEach(button => {
        let keys = [];

        try {
            keys = JSON.parse(button.dataset.saveGroupKeys || "[]");
        } catch (error) {
            console.error("Помилка читання ключів групи:", error);
        }

        const saved = keys.length > 0 && keys.every(key =>
            savedKeys.has(key) && !dirtyKeys.has(key)
        );

        button.textContent = saved
            ? "Збережено"
            : "Зберегти відповіді";

        const status = button
            .closest(".runner-task-group")
            ?.querySelector("[data-save-group-status]");

        if (status) {
            status.textContent = saved
                ? "Збережено"
                : "Ще не збережено";

            status.classList.toggle("saved", saved);
        }
    });
}

function attachAnswerListeners() {
    const elements = placeholderElement.querySelectorAll("[data-answer-key]");

    elements.forEach(element => {
        const update = () => {
            const key = element.dataset.answerKey;
            const mode = element.dataset.answerMode;

            if (mode === "single") {
                answers[key] = Number(element.value);
            } else if (mode === "multiple") {
                answers[key] = [
                    ...placeholderElement.querySelectorAll(
                        `[data-answer-key="${CSS.escape(key)}"][data-answer-mode="multiple"]:checked`
                    )
                ].map(input => Number(input.value));
            } else if (mode === "text") {
                answers[key] = element.value;
            } else if (mode === "sequence" || mode === "biology") {
                const index = Number(
                    mode === "sequence"
                        ? element.dataset.sequenceIndex
                        : element.dataset.groupIndex
                );

                if (!answers[key]) answers[key] = {};

                if (element.value === "") {
                    delete answers[key][index];
                } else {
                    answers[key][index] = Number(element.value);
                }
            }

            if (mode === "multiple") {
                placeholderElement.querySelectorAll(
                    `[data-answer-key="${CSS.escape(key)}"][data-answer-mode="multiple"]`
                ).forEach(input => {
                    input.closest(".runner-option")?.classList.toggle("selected", input.checked);
                });
            } else if (mode === "single") {
                placeholderElement.querySelectorAll(
                    `[data-answer-key="${CSS.escape(key)}"][data-answer-mode="single"]`
                ).forEach(input => {
                    if (input.type === "radio") {
                        input.closest(".runner-option")?.classList.toggle("selected", input.checked);
                    }
                });
            }

            markAnswerChanged(key);
        };

        element.addEventListener("change", update);

        if (element.dataset.answerMode === "text") {
            element.addEventListener("input", update);
        }
    });
}

function attachMatchingListeners() {
    document.querySelectorAll("[data-matching-key]").forEach(container => {
        const key = container.dataset.matchingKey;

        container.querySelectorAll("[data-match-left]").forEach(button => {
            button.addEventListener("click", () => {
                selectedMatchingLeft[key] = Number(button.dataset.matchLeft);

                const message = container.querySelector(".runner-match-message");

                if (message) {
                    message.textContent = "Тепер оберіть відповідний варіант справа.";
                }

                renderMatchingState(container, key);
            });
        });

        container.querySelectorAll("[data-match-right]").forEach(button => {
            button.addEventListener("click", () => {
                const leftIndex = selectedMatchingLeft[key];

                if (leftIndex === undefined) {
                    const message = container.querySelector(".runner-match-message");

                    if (message) {
                        message.textContent = "Спочатку оберіть поняття зліва.";
                    }

                    return;
                }

                if (!answers[key]) answers[key] = {};

                const rightIndex = Number(button.dataset.matchRight);

                Object.keys(answers[key]).forEach(index => {
                    if (Number(answers[key][index]) === rightIndex) {
                        delete answers[key][index];
                    }
                });

                answers[key][leftIndex] = rightIndex;
                delete selectedMatchingLeft[key];

                markAnswerChanged(key);

                const message = container.querySelector(".runner-match-message");

                if (message) {
                    message.textContent = "Пару встановлено. Можете продовжувати.";
                }

                renderMatchingState(container, key);
            });
        });

        renderMatchingState(container, key);
    });

    if (!window.matchingResizeBound) {
        window.matchingResizeBound = true;

        window.addEventListener("resize", () => {
            document.querySelectorAll("[data-matching-key]").forEach(container => {
                drawMatchingLines(container);
            });
        });
    }

    requestAnimationFrame(() => {
        document.querySelectorAll("[data-matching-key]").forEach(container => {
            drawMatchingLines(container);
        });
    });
}

function renderMatchingState(container, key) {
    const selected = answers[key] || {};

    container.querySelectorAll("[data-match-left]").forEach(button => {
        const index = Number(button.dataset.matchLeft);

        button.classList.toggle(
            "active",
            selectedMatchingLeft[key] === index
        );

        button.classList.toggle(
            "paired",
            selected[index] !== undefined
        );

        const label = button.querySelector(".runner-match-pair-label");

        if (selected[index] !== undefined) {
            const value = String.fromCharCode(65 + Number(selected[index]));

            if (label) {
                label.textContent = value;
            } else {
                button.insertAdjacentHTML(
                    "beforeend",
                    `<span class="runner-match-pair-label">${value}</span>`
                );
            }
        } else {
            label?.remove();
        }
    });

    container.querySelectorAll("[data-match-right]").forEach(button => {
        const index = Number(button.dataset.matchRight);
        const connected = Object.values(selected).some(
            value => Number(value) === index
        );

        button.classList.toggle("paired", connected);

        const label = button.querySelector(".runner-match-pair-label");

        if (connected && !label) {
            button.insertAdjacentHTML(
                "beforeend",
                `<span class="runner-match-pair-label">Обрано</span>`
            );
        } else if (!connected) {
            label?.remove();
        }
    });

    requestAnimationFrame(() => drawMatchingLines(container));
}
function drawMatchingLines(container) {
    const matching = container.querySelector(".runner-matching");
    const svg = container.querySelector(".runner-matching-lines");

    if (!matching || !svg) return;

    const rect = matching.getBoundingClientRect();
    const width = matching.scrollWidth;
    const height = matching.scrollHeight;

    if (!width || !height) return;

    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("width", width);
    svg.setAttribute("height", height);
    svg.innerHTML = "";

    const key = container.dataset.matchingKey;
    const selected = answers[key] || {};

    Object.entries(selected).forEach(([leftIndex, rightIndex]) => {
        const left = matching.querySelector(
            `[data-match-left="${leftIndex}"]`
        );

        const right = matching.querySelector(
            `[data-match-right="${rightIndex}"]`
        );

        if (!left || !right) return;

        const leftRect = left.getBoundingClientRect();
        const rightRect = right.getBoundingClientRect();

        const x1 = leftRect.right - rect.left;
        const y1 = leftRect.top + leftRect.height / 2 - rect.top;
        const x2 = rightRect.left - rect.left;
        const y2 = rightRect.top + rightRect.height / 2 - rect.top;

        const line = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "line"
        );

        line.setAttribute("x1", x1);
        line.setAttribute("y1", y1);
        line.setAttribute("x2", x2);
        line.setAttribute("y2", y2);
        line.setAttribute("stroke", "#3974b8");
        line.setAttribute("stroke-width", "2.5");
        line.setAttribute("stroke-linecap", "round");

        svg.appendChild(line);
    });
}
function attachQuestionSaveButtons() {
    document.querySelectorAll("[data-save-key]").forEach(button => {
        button.addEventListener("click", async () => {
            const key = button.dataset.saveKey;
            const question = findQuestion(key);

            if (!question || !hasAnswer(question, answers[key])) {
                showRunnerNotice(
                    "Заповніть усі частини завдання перед збереженням."
                );
                return;
            }

            button.disabled = true;
            button.textContent = "Збереження...";

            try {
                await saveQuestion(key);
            } catch (error) {
                console.error(error);
                showRunnerNotice(
                    error.message || "Не вдалося зберегти відповідь."
                );
            } finally {
                button.disabled = false;
                updateQuestionSaveStatuses();
            }
        });
    });

    document.querySelectorAll("[data-save-group]").forEach(button => {
        button.addEventListener("click", async () => {
            let keys = [];

            try {
                keys = JSON.parse(
                    button.dataset.saveGroupKeys || "[]"
                );
            } catch (error) {
                console.error(error);
                showRunnerNotice("Не вдалося визначити завдання групи.");
                return;
            }

            const incomplete = keys.some(key => {
                const question = findQuestion(key);

                return !question || !hasAnswer(question, answers[key]);
            });

            if (incomplete) {
                showRunnerNotice(
                    "Заповніть усі пропуски в тексті перед збереженням."
                );
                return;
            }

            button.disabled = true;
            button.textContent = "Збереження...";

            try {
                await saveQuestionGroup(keys);
            } catch (error) {
                console.error(error);
                showRunnerNotice(
                    error.message || "Не вдалося зберегти відповіді."
                );
            } finally {
                button.disabled = false;
                updateQuestionSaveStatuses();
            }
        });
    });
}

function updateProgress() {
    let total = 0;
    let completed = 0;

    currentTests.forEach(test => {
        (test.questions || []).forEach(question => {
            total++;

            const key = getQuestionKey(test.id, question);

            if (savedKeys.has(key) && !dirtyKeys.has(key)) {
                completed++;
            }
        });
    });

    const percent = total ? Math.round(completed / total * 100) : 0;
    const fill = document.getElementById("runner-progress-fill");
    const text = document.getElementById("runner-progress-text");

    if (fill) fill.style.width = `${percent}%`;

    if (text) {
        text.textContent = `Збережено ${completed} із ${total} завдань`;
    }

    const tabs = document.getElementById("runner-subject-tabs");

    if (tabs) {
        const activeIndex = currentTestIndex;
        tabs.innerHTML = renderSubjectTabs();
        currentTestIndex = activeIndex;
        attachSubjectTabs();
    }
}


function attachFullscreenButton() {
    if (document.documentElement.dataset.fullscreenBound === "true") return;
    document.documentElement.dataset.fullscreenBound = "true";

    const updateButton = () => {
        const button = document.getElementById("runner-fullscreen");
        if (!button) return;

        const isFullscreen = Boolean(document.fullscreenElement);
        button.textContent = isFullscreen
            ? "Вийти з повноекранного режиму"
            : "Повноекранний режим";
        button.setAttribute("aria-pressed", String(isFullscreen));
    };

    document.addEventListener("click", async (event) => {
        const button = event.target.closest("#runner-fullscreen");
        if (!button) return;

        try {
            if (document.fullscreenElement) {
                await document.exitFullscreen();
            } else {
                await document.documentElement.requestFullscreen();
            }
        } catch (error) {
            console.error("Fullscreen error:", error);
            showRunnerNotice("Не вдалося увімкнути повноекранний режим. Перевірте дозволи браузера.");
        }
    });

    document.addEventListener("fullscreenchange", updateButton);
    updateButton();
}


function updateFormulaAvailability() {
    const button = document.getElementById("runner-formulas-toggle");
    const panel = document.getElementById("runner-formulas-panel");
    const content = document.getElementById("runner-formulas-content");

    if (!button || !panel || !content) return;

    const test = currentTests[currentTestIndex];
    const file = getFormulaFile(test);

    if (!file) {
        button.hidden = true;
        panel.hidden = true;
        panel.classList.remove("is-open");
        content.innerHTML = "";
        return;
    }

    button.hidden = false;

    let frame = content.querySelector("iframe");

    if (!frame || frame.dataset.file !== file) {
        content.innerHTML = `
            <iframe
                src="${file}#toolbar=1&navpanes=0"
                title="Довідник формул"
                data-file="${file}">
            </iframe>
        `;
    }

    button.textContent = `Формули: ${test.subject || test.title}`;
}

function attachFormulaPanel() {
    const button = document.getElementById("runner-formulas-toggle");
    const panel = document.getElementById("runner-formulas-panel");
    const close = document.getElementById("runner-formulas-close");

    if (!button || !panel || !close) return;

    if (button.dataset.bound === "true") return;

    button.dataset.bound = "true";

    button.addEventListener("click", () => {
        if (button.hidden) return;

        panel.hidden = false;
        panel.classList.add("is-open");
    });

    close.addEventListener("click", () => {
        panel.classList.remove("is-open");
        panel.hidden = true;
    });
}
function hideFormulaPanel() {
    const button = document.getElementById("runner-formulas-toggle");
    const panel = document.getElementById("runner-formulas-panel");

    if (button) button.hidden = true;

    if (panel) {
        panel.hidden = true;
        panel.classList.remove("is-open");
    }
}

function renderBlockInterface() {
    currentTestIndex = 0;

    const total = currentTests.reduce(
        (sum, test) => sum + (test.questions?.length || 0),
        0
    );

    placeholderElement.innerHTML = `
        <div class="runner-workspace">
            <div class="runner-topbar">
                <div>
                    <h2>${formatText(currentSession.title)}</h2>
                    <p class="runner-muted">Блок ${currentBlockNumber} із ${currentSession.blocks.length}</p>
                </div>
                <div class="runner-timer">
                    <span>Залишилося часу</span>
                    <strong class="runner-timer-value" id="runner-timer">
                        ${formatTime(Number(currentBlock.durationMinutes || 0) * 60)}
                    </strong>
                </div>
            </div>

            <div class="runner-progress">
                <div class="runner-progress-track">
                    <div class="runner-progress-fill" id="runner-progress-fill"></div>
                </div>
                <div class="runner-progress-label">
                    <span id="runner-progress-text">Збережено 0 із ${total} завдань</span>
                    <span>Усього завдань: ${total}</span>
                </div>
            </div>

            <div class="runner-subject-tabs" id="runner-subject-tabs">
                ${renderSubjectTabs()}
            </div>

            <div class="runner-content-layout">
                <main class="runner-subject-content" id="runner-subject-content"></main>
                ${renderQuestionNavigation(currentTests[0])}
            </div>

            <div class="runner-notice" id="runner-notice" hidden></div>

            <div class="runner-block-actions">
                <span class="runner-save-status" id="runner-save-status">
                    Відповіді зберігаються після натискання кнопки
                </span>
                <button class="runner-primary-button" id="runner-finish-block" type="button">
                    Завершити блок
                </button>
            </div>
        </div>
    `;

    placeholderElement.hidden = false;

    attachSubjectTabs();
    attachFinishBlockButton();
    attachFormulaPanel();
    attachFullscreenButton();
    renderCurrentSubject();
}

function startBlockTimer() {
    if (timerInterval) clearInterval(timerInterval);

    const duration = Math.max(1, Number(currentBlock.durationMinutes || 1)) * 60;
    const key = `nmt_timer_${currentAttempt.id}_${currentBlockNumber}`;
    let startedAt = Number(sessionStorage.getItem(key));

    if (!startedAt) {
        startedAt = Date.now();
        sessionStorage.setItem(key, String(startedAt));
    }

    function tick() {
        const remaining = duration - Math.floor((Date.now() - startedAt) / 1000);
        const element = document.getElementById("runner-timer");

        if (element) {
            element.textContent = formatTime(remaining);

            const timer = element.closest(".runner-timer");

            if (timer) {
                timer.classList.toggle("warning", remaining <= 60);
            }
        }

        if (remaining <= 0) {
            clearInterval(timerInterval);
            timerInterval = null;
            void finishTestingByTime();
        }
    }

    timerInterval = setInterval(tick, 1000);
    tick();
}

function attachFinishBlockButton() {
    const button = document.getElementById("runner-finish-block");

    if (!button) return;

    button.addEventListener("click", async () => {
        const unsaved = [...dirtyKeys].filter(key => {
            const question = findQuestion(key);
            return question && hasAnswer(question, answers[key]);
        }).length;

        const incomplete = [...dirtyKeys].length - unsaved;

        let message = "Завершити цей блок? Повернутися до нього буде неможливо.";

        if (unsaved || incomplete) {
            message =
                `Буде автоматично збережено незбережених відповідей: ${unsaved}.` +
                (incomplete
                    ? `\nНезаповнених або неповних відповідей, які не будуть збережені: ${incomplete}.`
                    : "") +
                "\n\nЗавершити блок?";
        }

        if (!confirm(message)) return;

        await finishCurrentBlock();
    });
}

async function finishTestingByTime() {
    if (isFinishing) return;

    isFinishing = true;

    const button = document.getElementById("runner-finish-block");
    let stage = "Автоматичне завершення за часом";

    if (button) {
        button.disabled = true;
        button.textContent = "Завершення тестування...";
    }

    try {
        if (timerInterval) clearInterval(timerInterval);
        timerInterval = null;
        hideFormulaPanel();

        stage = "Очікування поточного збереження";
        await savingPromise;

        stage = "Підготовка всіх відповідей до збереження";
        const nextSavedAnswers = { ...savedAnswers };

        for (const key of [...dirtyKeys]) {
            if (Object.prototype.hasOwnProperty.call(answers, key)) {
                nextSavedAnswers[key] = JSON.parse(
                    JSON.stringify(answers[key])
                );
            } else {
                delete nextSavedAnswers[key];
            }
        }

        stage = "Збереження відповідей у базі даних";
        await updateDoc(doc(db, "testAttempts", currentAttempt.id), {
            answers: nextSavedAnswers,
            lastUpdatedAt: serverTimestamp()
        });

        savedAnswers = nextSavedAnswers;
        dirtyKeys.clear();
        currentAttempt = {
            ...currentAttempt,
            answers: nextSavedAnswers
        };

        stage = "Автоматичне оцінювання всіх предметів";
        const result = await scoreStudentAttempt({
            sessionId,
            studentId: currentUser.uid,
            session: currentSession,
            attempt: {
                ...currentAttempt,
                answers: { ...nextSavedAnswers }
            }
        });

        stage = "Оновлення статусу спроби";
        await updateAttempt({
            status: "completed",
            currentBlock: currentBlockNumber
        });

        sessionStorage.removeItem(
            `nmt_timer_${currentAttempt.id}_${currentBlockNumber}`
        );

        stage = "Відображення результатів";
        showCompletedScreen(result);
    } catch (error) {
        console.error("Помилка автоматичного завершення тестування:", {
            stage,
            code: error.code,
            message: error.message,
            error
        });

        showRunnerNotice(
            error.message ||
            "Час завершився, але не вдалося зберегти відповіді або обчислити результат. Перевірте з'єднання."
        );

        isFinishing = false;

        if (button) {
            button.disabled = false;
            button.textContent = "Завершити блок";
        }
    }
}

async function finishCurrentBlock() {
    if (isFinishing) return;

    isFinishing = true;

    const button = document.getElementById("runner-finish-block");
    let stage = "Початок завершення блоку";

    if (button) {
        button.disabled = true;
        button.textContent = "Завершення...";
    }

    try {
        stage = "Зупинка таймера";

        if (timerInterval) clearInterval(timerInterval);
        timerInterval = null;

        hideFormulaPanel();

        stage = "Збереження відповідей";

        const unsavedKeys = [...dirtyKeys];

        for (const key of unsavedKeys) {
            const question = findQuestion(key);

            if (question && hasAnswer(question, answers[key])) {
                await saveQuestion(key);
            }
        }

        await savingPromise;

        const breakMinutes = Number(currentBlock.breakAfterMinutes || 0);
        const nextNumber = currentBlockNumber + 1;

        sessionStorage.removeItem(
            `nmt_timer_${currentAttempt.id}_${currentBlockNumber}`
        );

        if (nextNumber > currentSession.blocks.length) {
            stage = "Автоматичне оцінювання";

            const result = await scoreStudentAttempt({
                sessionId,
                studentId: currentUser.uid,
                session: currentSession,
                attempt: {
                    ...currentAttempt,
                    answers: { ...savedAnswers }
                }
            });

            stage = "Оновлення статусу спроби";

            await updateAttempt({
                status: "completed",
                currentBlock: currentBlockNumber
            });

            stage = "Відображення результатів";

            showCompletedScreen(result);
            return;
        }

        if (breakMinutes > 0) {
            stage = "Збереження статусу перерви";

            await updateAttempt({
                status: "break",
                currentBlock: nextNumber
            });

            showBreakScreen(nextNumber, breakMinutes);
            return;
        }

        stage = "Запуск наступного блоку";

        await startNextBlock(nextNumber);

    } catch (error) {
        console.error("Помилка завершення тестування:", {
            stage,
            code: error.code,
            message: error.message,
            error
        });

        showRunnerNotice(
            error.message || "Не вдалося завершити блок. Перевірте з'єднання."
        );

        isFinishing = false;

        if (button) {
            button.disabled = false;
            button.textContent = "Завершити блок";
        }
    }
}

function showBreakScreen(nextNumber, minutes) {
    hideFormulaPanel();
    const key = `nmt_break_${currentAttempt.id}_${nextNumber}`;
    let end = Number(sessionStorage.getItem(key));
    if (!end) {
        end = Date.now() + minutes * 60 * 1000;
        sessionStorage.setItem(key, String(end));
    }
    placeholderElement.innerHTML = `
        <div class="runner-workspace">
            <div class="runner-break-screen">
                <h2>Перерва між блоками</h2>
                <p>Наступний блок: ${nextNumber}</p>
                <div class="runner-break-timer" id="runner-break-timer">
                    ${formatTime(Math.ceil((end - Date.now()) / 1000))}
                </div>
                <p>Після завершення перерви наступний блок розпочнеться автоматично.</p>
            </div>
        </div>
    `;

    function tick() {
        const remaining = Math.ceil((end - Date.now()) / 1000);
        const element = document.getElementById("runner-break-timer");

        if (element) {
            element.textContent = formatTime(remaining);
        }

        if (remaining <= 0) {
            clearInterval(breakInterval);
            breakInterval = null;
            sessionStorage.removeItem(key);

            startNextBlock(nextNumber).catch(error => showError(error.message));
        }
    }
    tick();
    breakInterval = setInterval(tick, 1000);
}

async function startNextBlock(number) {
    currentBlockNumber = number;
    currentBlock = getBlockByNumber(number);
    if (!currentBlock) {
        throw new Error(`Не знайдено блок ${number}.`);
    }
    await loadBlockTests(currentBlock);
    await updateAttempt({
        status: "in_progress",
        currentBlock: number,
        currentTestIndex: 0
    });
    isFinishing = false;
    renderBlockInterface();
    startBlockTimer();
}

function showCompletedScreen(result = null) {
    if (timerInterval) clearInterval(timerInterval);
    if (breakInterval) clearInterval(breakInterval);
    timerInterval = null;
    breakInterval = null;
    hideFormulaPanel();
    let resultsHTML = "";
    if (result && Array.isArray(result.subjects)) {
        resultsHTML = `
            <div class="runner-results">
                <h3>Ваші результати</h3>

                <div class="runner-result-total">
                    <span>Загальний результат</span>
                    <strong>
                        ${result.totalScore} із ${result.totalMaxScore}
                    </strong>
                    <span>
                        ${Number(result.averagePercent || 0).toFixed(2)}%
                    </span>
                </div>

                <div class="runner-result-subjects">
                    ${result.subjects.map(item => `
                        <div class="runner-result-subject">
                            <span>${formatText(item.subject || item.title)}</span>
                            <strong>
                                ${item.score} із ${item.maxScore} балів
                            </strong>
                        </div>
                    `).join("")}
                </div>
            </div>
        `;
    } else {
        resultsHTML = `
            <p class="runner-muted">
                Не вдалося отримати результати тестування.
                Зверніться до адміністратора.
            </p>
        `;
    }
    placeholderElement.innerHTML = `
        <div class="runner-workspace">
            <div class="runner-completed-screen">
                <h2>Тестування завершено</h2>
                <p>Ваші відповіді збережено та перевірено.</p>

                ${resultsHTML}

                <a href="dashboard.html" class="runner-primary-button">
                    Повернутися до кабінету
                </a>
            </div>
        </div>
    `;
    placeholderElement.hidden = false;
}

async function startRunner() {
    await loadStudentProfile(currentUser);
    await loadSession();
    titleElement.textContent = currentSession.title || "Проходження тестування";
    descriptionElement.textContent =
        `${currentSession.className || "Ваш клас"} · ` +
        (currentSession.subjects || [])
            .map(item => item.subject || item.title)
            .join(", ");

    attachFormulaPanel();
    attachFullscreenButton();
    await createOrLoadAttempt();
    loadingElement.hidden = true;
    errorElement.hidden = true;
    if (currentAttempt.status === "completed") {
        const resultSnapshot = await getDoc(
            doc(db, "testResults", `${sessionId}_${currentUser.uid}`)
        );

        if (resultSnapshot.exists()) {
            showCompletedScreen(resultSnapshot.data());
        } else {
            showCompletedScreen();
        }

        return;
    }
    if (currentAttempt.status === "blocked") {
        throw new Error("Вашу спробу заблоковано. Зверніться до адміністратора.");
    }
    if (currentAttempt.status === "break") {
        const nextNumber = currentBlockNumber;
        const previous = getBlockByNumber(nextNumber - 1);

        if (!previous) {
            throw new Error("Не вдалося відновити перерву.");
        }
        showBreakScreen(
            nextNumber,
            Number(previous.breakAfterMinutes || 0)
        );
        return;
    }
    currentBlock = getBlockByNumber(currentBlockNumber);
    if (!currentBlock) {
        throw new Error("Не вдалося визначити поточний блок тестування.");
    }
    await loadBlockTests(currentBlock);
    renderBlockInterface();
    startBlockTimer();
}

onAuthStateChanged(auth, async user => {
    if (!user) {
        window.location.href = "../index.html";
        return;
    }
    currentUser = user;
    try {
        await startRunner();
    } catch (error) {
        console.error("Помилка відкриття тестування:", error);
        showError(error.message || "Не вдалося відкрити тестування.");
    }
});