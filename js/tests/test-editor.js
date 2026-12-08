
import { auth, db } from "../config/firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import { doc, getDoc, collection, addDoc, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";
import { TEST_STRUCTURES, QUESTION_LABELS, createEmptyQuestions, getSubjectStructure } from "./test-structures.js";
import * as XLSX from "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/+esm";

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
const publishButton = document.getElementById("publishTestBtn");
const previewButton = document.getElementById("previewTestBtn");
const sidebarName = document.getElementById("sidebar-name");
const sidebarAvatar = document.getElementById("sidebar-avatar");
const logoutButton = document.getElementById("logout-button");
const excelImportButton = document.getElementById("excelImportBtn");
const excelFileInput = document.getElementById("excelFileInput");
const excelImportStatus = document.getElementById("excelImportStatus");

let currentUser = null;
let currentProfile = null;
let currentRole = null;
let teacherSubjects = [];
let questions = [];
let selectedSubject = "";
let taskGroups = [];
let editingTestId = null;
let existingTestStatus = "draft";
let originalTeacherId = null;
let originalCreatedBy = null;
let originalOwnerRole = null;
let isSaving = false;
let isEditorReady = false;
let imageModalQuestionIndex = null;
let isExcelImporting = false;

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

        Object.assign(messageElement.style, {
            marginTop: "15px",
            marginBottom: "15px",
            padding: "12px 16px",
            borderRadius: "8px",
            fontSize: "13px",
            lineHeight: "1.5"
        });

        const anchor = saveButton?.parentElement || questionsContainer?.parentElement;

        if (anchor) {
            anchor.insertAdjacentElement("beforebegin", messageElement);
        } else {
            document.body.prepend(messageElement);
        }
    }

    const colors = {
        info: { background: "#eff6ff", color: "#1d4ed8" },
        success: { background: "#ecfdf5", color: "#047857" },
        error: { background: "#fef2f2", color: "#b91c1c" },
        warning: { background: "#fff7e8", color: "#a16207" }
    };

    const selected = colors[type] || colors.info;
    messageElement.style.background = selected.background;
    messageElement.style.color = selected.color;
    messageElement.textContent = message;
}

function setSaveButtonState(disabled) {
    if (saveButton) saveButton.disabled = disabled;
}

function updateSaveButton() {
    const unavailable = !isEditorReady || !selectedSubject || isSaving;

    if (saveButton) {
        saveButton.disabled = unavailable;
    }

    if (publishButton) {
        publishButton.disabled = unavailable || validateTestForPublishing().length > 0;
    }
}

function updateSidebar(profile) {
    if (!profile) return;

    const fullName = profile.fullName ||
        profile.username ||
        (currentRole === "admin" ? "Адміністратор" : "Учитель");

    if (sidebarName) sidebarName.textContent = fullName;
    if (sidebarAvatar) sidebarAvatar.textContent = fullName.charAt(0).toUpperCase();
}

function isValidImageUrl(value) {
    try {
        const url = new URL(value);
        return url.protocol === "http:" || url.protocol === "https:";
    } catch {
        return false;
    }
}

function getImageUrl(image) {
    return typeof image === "string" ? image : image?.url || "";
}

function excelText(value) {
    return value === null || value === undefined ? "" : String(value).trim();
}

function getExcelSheet(workbook, sheetName) {
    const sheet = workbook.Sheets[sheetName];

    if (!sheet) {
        throw new Error(`У файлі не знайдено аркуш «${sheetName}».`);
    }

    return XLSX.utils.sheet_to_json(sheet, { defval: "", raw: true });
}

function excelAnswerIndex(value, maxOptions, context) {
    const letter = excelText(value).toUpperCase();
    const index = ["А", "Б", "В", "Г", "Д"].indexOf(letter);

    if (index === -1 || index >= maxOptions) {
        throw new Error(`${context}: неправильне позначення відповіді «${letter}».`);
    }

    return index;
}

function validateExcelText(value, context) {
    const text = excelText(value);

    if (!text) {
        throw new Error(`${context}: поле не може бути порожнім.`);
    }

    return text;
}

function validateExcelImageUrl(value, context) {
    const url = excelText(value);

    if (!url) return [];

    if (!isValidImageUrl(url)) {
        throw new Error(`${context}: некоректне посилання на зображення.`);
    }

    return [{ url }];
}

function validateExcelQuestionNumber(value, context) {
    const number = Number(value);

    if (!Number.isInteger(number) || number < 1 || number > 22) {
        throw new Error(`${context}: неправильний номер завдання.`);
    }

    return number;
}

function parseExcelTest(workbook) {
    const subject = "Математика";
    const structure = getSubjectStructure(subject);

    if (!structure) {
        throw new Error("Не знайдено структуру предмета «Математика».");
    }

    const importedQuestions = createEmptyQuestions(subject);
    const questionsByNumber = new Map(
        importedQuestions.map(question => [question.number, question])
    );
    const importedNumbers = new Set();

    const singleRows = getExcelSheet(workbook, "Один вибір");
    let singleCount = 0;

    singleRows.forEach((row, rowIndex) => {
        const excelRow = rowIndex + 2;

        if (!excelText(row["№"])) return;

        const number = validateExcelQuestionNumber(
            row["№"],
            `Аркуш «Один вибір», рядок ${excelRow}`
        );

        const context = `Завдання №${number}`;

        if (importedNumbers.has(number)) {
            throw new Error(`${context}: номер завдання повторюється.`);
        }

        if (excelText(row["Тип"]) !== "single") {
            throw new Error(`${context}: очікується тип single.`);
        }

        if (number < 1 || number > 15) {
            throw new Error(`${context}: завдання з однією відповіддю мають номери 1–15.`);
        }

        const question = questionsByNumber.get(number);

        if (!question || question.type !== "single") {
            throw new Error(`${context}: тип завдання не відповідає структурі предмета.`);
        }

        question.prompt = validateExcelText(
            row["Текст завдання"],
            `${context}, умова`
        );

        question.options = [
            validateExcelText(row["Варіант А"], `${context}, варіант А`),
            validateExcelText(row["Варіант Б"], `${context}, варіант Б`),
            validateExcelText(row["Варіант В"], `${context}, варіант В`),
            validateExcelText(row["Варіант Г"], `${context}, варіант Г`),
            validateExcelText(row["Варіант Д"], `${context}, варіант Д`)
        ];

        question.correctIndex = excelAnswerIndex(
            row["Правильна відповідь"],
            5,
            `${context}, правильна відповідь`
        );

        question.images = validateExcelImageUrl(
            row["URL зображення"],
            `${context}, зображення`
        );

        importedNumbers.add(number);
        singleCount++;
    });

    const matchingRows = getExcelSheet(workbook, "Відповідність");
    let matchingCount = 0;

    matchingRows.forEach((row, rowIndex) => {
        const excelRow = rowIndex + 2;

        if (!excelText(row["№"])) return;

        const number = validateExcelQuestionNumber(
            row["№"],
            `Аркуш «Відповідність», рядок ${excelRow}`
        );

        const context = `Завдання №${number}`;

        if (importedNumbers.has(number)) {
            throw new Error(`${context}: номер завдання повторюється.`);
        }

        if (excelText(row["Тип"]) !== "matching") {
            throw new Error(`${context}: очікується тип matching.`);
        }

        if (number < 16 || number > 18) {
            throw new Error(`${context}: завдання на відповідність мають номери 16–18.`);
        }

        const question = questionsByNumber.get(number);

        if (!question || question.type !== "matching") {
            throw new Error(`${context}: тип завдання не відповідає структурі предмета.`);
        }

        question.prompt = validateExcelText(
            row["Текст завдання"],
            `${context}, умова`
        );

        question.leftItems = [
            validateExcelText(row["Елемент 1"], `${context}, елемент 1`),
            validateExcelText(row["Елемент 2"], `${context}, елемент 2`),
            validateExcelText(row["Елемент 3"], `${context}, елемент 3`)
        ];

        question.rightItems = [
            validateExcelText(row["Варіант А"], `${context}, варіант А`),
            validateExcelText(row["Варіант Б"], `${context}, варіант Б`),
            validateExcelText(row["Варіант В"], `${context}, варіант В`),
            validateExcelText(row["Варіант Г"], `${context}, варіант Г`)
        ];

        question.correctMap = [
            excelAnswerIndex(row["Відповідність 1"], 4, `${context}, відповідність 1`),
            excelAnswerIndex(row["Відповідність 2"], 4, `${context}, відповідність 2`),
            excelAnswerIndex(row["Відповідність 3"], 4, `${context}, відповідність 3`)
        ];

        question.images = validateExcelImageUrl(
            row["URL зображення"],
            `${context}, зображення`
        );

        importedNumbers.add(number);
        matchingCount++;
    });

    const shortRows = getExcelSheet(workbook, "Коротка відповідь");
    let shortCount = 0;

    shortRows.forEach((row, rowIndex) => {
        const excelRow = rowIndex + 2;

        if (!excelText(row["№"])) return;

        const number = validateExcelQuestionNumber(
            row["№"],
            `Аркуш «Коротка відповідь», рядок ${excelRow}`
        );

        const context = `Завдання №${number}`;

        if (importedNumbers.has(number)) {
            throw new Error(`${context}: номер завдання повторюється.`);
        }

        if (excelText(row["Тип"]) !== "short") {
            throw new Error(`${context}: очікується тип short.`);
        }

        if (number < 19 || number > 22) {
            throw new Error(`${context}: короткі відповіді мають номери 19–22.`);
        }

        const question = questionsByNumber.get(number);

        if (!question || question.type !== "short") {
            throw new Error(`${context}: тип завдання не відповідає структурі предмета.`);
        }

        question.prompt = validateExcelText(
            row["Текст завдання"],
            `${context}, умова`
        );

        question.correctAnswer = validateExcelText(
            row["Правильна відповідь"],
            `${context}, правильна відповідь`
        );

        question.images = validateExcelImageUrl(
            row["URL зображення"],
            `${context}, зображення`
        );

        importedNumbers.add(number);
        shortCount++;
    });

    if (singleCount !== 15) {
        throw new Error(`На аркуші «Один вибір» має бути 15 завдань. Знайдено: ${singleCount}.`);
    }

    if (matchingCount !== 3) {
        throw new Error(`На аркуші «Відповідність» має бути 3 завдання. Знайдено: ${matchingCount}.`);
    }

    if (shortCount !== 4) {
        throw new Error(`На аркуші «Коротка відповідь» має бути 4 завдання. Знайдено: ${shortCount}.`);
    }

    if (importedNumbers.size !== 22) {
        throw new Error(`Не вдалося імпортувати всі 22 завдання. Знайдено: ${importedNumbers.size}.`);
    }

    for (let number = 1; number <= 22; number++) {
        if (!importedNumbers.has(number)) {
            throw new Error(`У файлі відсутнє завдання №${number}.`);
        }
    }

    return {
        questions: importedQuestions,
        counts: {
            single: singleCount,
            matching: matchingCount,
            short: shortCount,
            total: importedQuestions.length
        }
    };
}

function setExcelImportStatus(message, type = "info") {
    if (!excelImportStatus) return;

    excelImportStatus.textContent = message;
    excelImportStatus.dataset.type = type;
}

if (excelImportButton && excelFileInput) {
    excelImportButton.addEventListener("click", () => {
        if (isExcelImporting) return;

        if (!isEditorReady) {
            showMessage("Редактор ще завантажується. Спробуйте трохи пізніше.", "warning");
            return;
        }

        if (selectedSubject !== "Математика") {
            showMessage(
                "Цей Excel-шаблон призначений для предмета «Математика». Спочатку оберіть цей предмет.",
                "warning"
            );
            subjectSelect.focus();
            return;
        }

        excelFileInput.click();
    });

    excelFileInput.addEventListener("change", async () => {
        const file = excelFileInput.files?.[0];

        if (!file || isExcelImporting) return;

        isExcelImporting = true;
        excelImportButton.disabled = true;
        excelImportButton.textContent = "Перевірка файлу...";
        setExcelImportStatus("Читаємо Excel-файл...", "info");

        try {
            const fileName = file.name.toLowerCase();

            if (!fileName.endsWith(".xlsx") && !fileName.endsWith(".xls")) {
                throw new Error("Підтримуються лише файли Excel формату .xlsx або .xls.");
            }

            const arrayBuffer = await file.arrayBuffer();
            const workbook = XLSX.read(arrayBuffer, {
                type: "array",
                cellDates: false
            });

            const result = parseExcelTest(workbook);

            const confirmationMessage = [
                "Excel-файл успішно перевірено.",
                "",
                `Предмет: ${selectedSubject}`,
                `Завдань з однією відповіддю: ${result.counts.single}`,
                `Завдань на відповідність: ${result.counts.matching}`,
                `Завдань з короткою відповіддю: ${result.counts.short}`,
                `Усього завдань: ${result.counts.total}`,
                "",
                "Поточний вміст редактора буде замінено імпортованими завданнями.",
                "",
                "Продовжити імпорт?"
            ].join("\n");

            if (!window.confirm(confirmationMessage)) {
                setExcelImportStatus(
                    "Імпорт скасовано. Поточні завдання не змінено.",
                    "warning"
                );
                return;
            }

            questions = result.questions;
            renderQuestions();
            updateSaveButton();

            setExcelImportStatus(
                `Успішно імпортовано ${result.counts.total} завдання.`,
                "success"
            );

            showMessage(
                "Завдання імпортовано. Перевірте їх у редакторі та збережіть чернетку.",
                "success"
            );
        } catch (error) {
            console.error("Помилка імпорту Excel:", error);

            setExcelImportStatus(
                error.message || "Не вдалося імпортувати Excel-файл.",
                "error"
            );

            showMessage(
                error.message || "Не вдалося імпортувати Excel-файл.",
                "error"
            );
        } finally {
            isExcelImporting = false;
            excelImportButton.disabled = false;
            excelImportButton.textContent = "Імпорт з Excel";
            excelFileInput.value = "";
        }
    });
}

if (logoutButton) {
    logoutButton.addEventListener("click", async () => {
        try {
            await signOut(auth);
            window.location.href = "../index.html";
        } catch (error) {
            console.error("Помилка виходу:", error);
            showMessage("Не вдалося вийти із системи.", "error");
        }
    });
}

onAuthStateChanged(auth, async user => {
    if (!user) {
        window.location.href = "../index.html";
        return;
    }

    currentUser = user;

    try {
        await loadUserProfile();

        if (!currentProfile || !["admin", "teacher"].includes(currentRole)) {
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

async function loadUserProfile() {
    const userRef = doc(db, "users", currentUser.uid);
    const userSnapshot = await getDoc(userRef);

    if (!userSnapshot.exists()) {
        showMessage("Профіль користувача не знайдено.", "error");
        return;
    }

    currentProfile = userSnapshot.data();

    if (currentProfile.isActive === false) {
        showMessage("Ваш обліковий запис деактивовано.", "error");
        currentProfile = null;
        return;
    }

    currentRole = currentProfile.role;

    if (!["admin", "teacher"].includes(currentRole)) {
        showMessage("У вас немає доступу до конструктора тестів.", "error");
        currentProfile = null;
        return;
    }

    teacherSubjects = Array.isArray(currentProfile.subjects)
        ? currentProfile.subjects
        : [];

    updateSidebar(currentProfile);
}

async function initializeSubjects() {
    subjectSelect.innerHTML = `<option value="">Оберіть навчальний предмет</option>`;

    const availableSubjects = currentRole === "admin"
        ? Object.keys(TEST_STRUCTURES)
        : teacherSubjects.filter(subject => Boolean(TEST_STRUCTURES[subject]));

    availableSubjects.forEach(subject => {
        const option = document.createElement("option");
        option.value = subject;
        option.textContent = subject;
        subjectSelect.appendChild(option);
    });

    if (availableSubjects.length === 0) {
        subjectSelect.innerHTML = `<option value="">Немає доступних предметів</option>`;
        showMessage("Вам ще не призначено жодного доступного предмета.", "error");
        return;
    }

    const urlParams = new URLSearchParams(window.location.search);
    const requestedSubject = urlParams.get("subject");

    if (requestedSubject && availableSubjects.includes(requestedSubject)) {
        subjectSelect.value = requestedSubject;
        initializeTest(requestedSubject);
    }
}

subjectSelect.addEventListener("change", () => {
    const subject = subjectSelect.value;

    if (!subject) {
        if (selectedSubject && questions.length) {
            const confirmed = window.confirm(
                "Ви справді хочете очистити редактор і скасувати поточні зміни?"
            );

            if (!confirmed) {
                subjectSelect.value = selectedSubject;
                return;
            }
        }

        resetEditor();
        updateSaveButton();
        return;
    }

    if (currentRole === "teacher" && !teacherSubjects.includes(subject)) {
        showMessage("Цей предмет вам не призначено.", "error");
        subjectSelect.value = selectedSubject;
        return;
    }

    if (selectedSubject && selectedSubject !== subject && questions.length) {
        const confirmed = window.confirm(
            "Зміна предмета призведе до заміни поточних завдань новою структурою. Продовжити?"
        );

        if (!confirmed) {
            subjectSelect.value = selectedSubject;
            return;
        }
    }

    initializeTest(subject);
    updateSaveButton();
});

function initializeTest(subject) {
    const structure = getSubjectStructure(subject);

    if (!structure) {
        showMessage("Структуру цього предмета не знайдено.", "error");
        return;
    }

    selectedSubject = subject;
    questions = createEmptyQuestions(subject);
    taskGroups = structure.taskGroups
        ? structure.taskGroups.map(group => ({
            ...group,
            sharedOptions: [...(group.sharedOptions || [])]
        }))
        : [];

    renderStructure(structure);
    renderQuestions();
    updateSaveButton();

    showMessage(
        `Створено структуру тесту з предмета «${subject}». Заповніть завдання та збережіть чернетку.`,
        "success"
    );
}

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
            <strong style="font-size:16px">${escapeHTML(selectedSubject)}</strong>
        </div>
        <div class="structure-summary-card">
            <span>Типів завдань</span>
            <strong>${Object.keys(structure.questionDistribution).length}</strong>
        </div>
    `;

    structureTypes.innerHTML = "";

    Object.entries(structure.questionDistribution).forEach(([type, count]) => {
        const labelKey = type === "multiple"
            ? selectedSubject === "Біологія" ? "biologyGroups" : "select3"
            : type;

        const label = QUESTION_LABELS[labelKey] || type;
        const item = document.createElement("div");

        item.className = "structure-type-card";
        item.innerHTML = `
            <div class="structure-type-info">
                <strong>${escapeHTML(label)}</strong>
                <span>Кількість завдань цього типу</span>
            </div>
            <div class="structure-type-count">${count}</div>
        `;

        structureTypes.appendChild(item);
    });
}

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
    const completed = questions.filter(question => getQuestionIsFilled(question)).length;
    const percentage = total ? Math.round((completed / total) * 100) : 0;
    const progress = createProgressBlock();

    progress.innerHTML = `
        <div class="questions-progress-info">
            <span>Заповнення тесту</span>
            <strong>${completed} із ${total} завдань (${percentage}%)</strong>
        </div>
        <div class="questions-progress-track">
            <div class="questions-progress-fill" style="width:${percentage}%"></div>
        </div>
    `;

    questions.forEach((question, index) => {
        const card = questionsContainer.querySelector(`[data-question="${index}"]`);

        if (!card) return;

        const status = card.querySelector(".question-status");
        const filled = getQuestionIsFilled(question);

        card.classList.toggle("is-complete", filled);
        card.classList.toggle("is-incomplete", !filled);

        if (status) {
            status.textContent = filled ? "Заповнено" : "Не заповнено";
            status.classList.toggle("is-complete", filled);
            status.classList.toggle("complete", filled);
        }
    });
}
function renderTaskGroups() {
    if (!taskGroups.length) return "";

    return taskGroups.map((group, groupIndex) => `
        <section class="task-group-editor" data-task-group="${groupIndex}">
            <div class="task-group-header">
                <div>
                    <h3>${escapeHTML(group.title)}</h3>
                    <span>Завдання ${group.startQuestion}–${group.endQuestion}</span>
                </div>
            </div>

            ${group.type === "readingComprehension" ||
            group.type === "phraseCloze" ||
            group.type === "multipleChoiceCloze"
            ? `
                    <div class="question-field">
                        <label>Спільний текст для завдань цієї групи *</label>
                        <textarea
                            rows="8"
                            data-group="${groupIndex}"
                            data-group-field="sharedText"
                            placeholder="Введіть текст..."
                        >${escapeHTML(group.sharedText || "")}</textarea>
                    </div>
                `
            : ""
        }

            ${group.sharedOptions?.length
            ? `
                    <div class="question-field">
                        <div class="question-field-title">
                            ${group.type === "phraseCloze"
                ? "Фрази для вставлення"
                : group.type === "textMatching"
                    ? "Варіанти відповідей"
                    : "Спільний набір варіантів"
            }
                        </div>

                        <div class="question-options">
                            ${group.sharedOptions.map((option, optionIndex) => `
                                <div class="question-option">
                                    <span class="option-letter">
                                        ${String.fromCharCode(65 + optionIndex)}
                                    </span>
                                    <input
                                        type="text"
                                        data-group="${groupIndex}"
                                        data-group-field="sharedOptions"
                                        data-index="${optionIndex}"
                                        value="${escapeHTML(option)}"
                                        placeholder="Варіант ${optionIndex + 1}"
                                    >
                                </div>
                            `).join("")}
                        </div>
                    </div>
                `
            : ""
        }
        </section>
    `).join("");
}
function renderQuestions() {
    if (!questions.length) {
        questionsEmpty.hidden = false;
        questionsContainer.innerHTML = "";
        document.getElementById("questionsProgress")?.remove();
        return;
    }

    questionsEmpty.hidden = true;

    questionsContainer.innerHTML = `
        ${renderTaskGroups()}
        <div class="individual-questions">
            ${questions.map((question, index) =>
        renderQuestion(question, index)
    ).join("")}
        </div>
    `;

    updateQuestionProgress();
}

function renderQuestion(question, index) {
    const label = QUESTION_LABELS[question.type] || "Завдання";

    return `
        <article class="question-editor-card" data-question="${index}">
            <div class="question-header">
                <div class="question-header-info">
                    <div class="question-number">${question.number}</div>
                    <div>
                        <h3 class="question-title">Завдання ${question.number}</h3>
                        <span class="question-type">${escapeHTML(label)}</span>
                    </div>
                </div>
                <span class="question-status">Не заповнено</span>
            </div>
            <div class="question-body">
                <div class="question-field">
                    <label for="prompt-${index}">Умова завдання *</label>
                    <textarea id="prompt-${index}" data-q="${index}" data-field="prompt" rows="3" placeholder="Введіть умову завдання...">${escapeHTML(question.prompt)}</textarea>
                </div>
                ${renderQuestionType(question, index)}
                ${renderImages(question, index)}
            </div>
        </article>
    `;
}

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
        case "imageMatching":
            return renderSharedOptionAnswer(question, index, "Виберіть відповідність до зображення.");
        case "textMatching":
            return renderSharedOptionAnswer(question, index, "Виберіть відповідний варіант до тексту.");
        case "phraseCloze":
            return renderSharedOptionAnswer(question, index, "Виберіть правильну фразу для пропуску.");
        case "readingComprehension":
        case "multipleChoiceCloze":
            return renderOptions(question, index, {
                description: question.type === "readingComprehension"
                    ? "Введіть чотири варіанти та позначте правильну відповідь."
                    : "Введіть чотири варіанти слова та позначте правильний."
            });
        default:
            return `<p>Невідомий тип завдання.</p>`;
    }
}
function renderSharedOptionAnswer(question, index, description) {
    const group = taskGroups.find(item => item.id === question.taskGroupId);
    const options = group?.sharedOptions || [];

    return `
        <div class="question-field">
            <div class="question-field-title">Правильна відповідь</div>
            <small>${description}</small>
            <select
                data-q="${index}"
                data-field="correctOptionIndex"
            >
                <option value="">Оберіть правильний варіант</option>
                ${options.map((option, optionIndex) => `
                    <option
                        value="${optionIndex}"
                        ${question.correctOptionIndex === optionIndex ? "selected" : ""}
                    >
                        ${String.fromCharCode(65 + optionIndex)}. ${escapeHTML(option || `Варіант ${optionIndex + 1}`)}
                    </option>
                `).join("")}
            </select>
        </div>
    `;
}
function renderOptions(question, index, config = {}) {
    const {
        field = "options",
        correctField = "correctIndex",
        multiple = false,
        name = `correct-${index}`,
        description = "Позначте правильну відповідь."
    } = config;

    const options = Array.isArray(question.options) ? question.options : [];

    return `
        <div class="question-field">
            <div class="question-field-title">Варіанти відповідей</div>
            <small>${description}</small>
            <div class="question-options">
                ${options.map((option, optionIndex) => {
        const checked = multiple
            ? (question[correctField] || []).includes(optionIndex)
            : question[correctField] === optionIndex;

        return `
                        <div class="question-option">
                            <input type="${multiple ? "checkbox" : "radio"}" name="${name}" data-q="${index}" data-field="${correctField}" value="${optionIndex}" ${checked ? "checked" : ""}>
                            <span class="option-letter">${String.fromCharCode(65 + optionIndex)}</span>
                            <input type="text" data-q="${index}" data-field="${field}" data-index="${optionIndex}" value="${escapeHTML(option)}" placeholder="Варіант відповіді">
                        </div>
                    `;
    }).join("")}
            </div>
        </div>
    `;
}

function renderSingle(question, index) {
    return renderOptions(question, index, {
        description: "Введіть варіанти та позначте один правильний."
    });
}

function renderMatching(question, index) {
    return `
        <div class="question-field">
            <div class="question-field-title">Ліва частина</div>
            <div class="question-options">
                ${question.leftItems.map((item, i) => `
                    <div class="question-option">
                        <span class="option-letter">${i + 1}</span>
                        <input type="text" data-q="${index}" data-field="leftItems" data-index="${i}" value="${escapeHTML(item)}" placeholder="Елемент ${i + 1}">
                    </div>
                `).join("")}
            </div>
        </div>
        <div class="question-field">
            <div class="question-field-title">Права частина</div>
            <div class="question-options">
                ${question.rightItems.map((item, i) => `
                    <div class="question-option">
                        <span class="option-letter">${String.fromCharCode(65 + i)}</span>
                        <input type="text" data-q="${index}" data-field="rightItems" data-index="${i}" value="${escapeHTML(item)}" placeholder="Елемент ${String.fromCharCode(65 + i)}">
                    </div>
                `).join("")}
            </div>
        </div>
        <div class="question-field">
            <div class="question-field-title">Правильні відповідності</div>
            <small>Для кожного елемента лівої частини оберіть відповідний елемент правої частини.</small>
            <div class="question-options">
                ${question.correctMap.map((value, i) => `
                    <div class="question-option">
                        <span class="option-letter">${i + 1}</span>
                        <span class="option-text">Елемент ${i + 1}</span>
                        <select data-q="${index}" data-field="correctMap" data-index="${i}">
                            <option value="">Оберіть відповідь</option>
                            ${question.rightItems.map((item, rightIndex) => `
                                <option value="${rightIndex}" ${value === rightIndex ? "selected" : ""}>${String.fromCharCode(65 + rightIndex)}</option>
                            `).join("")}
                        </select>
                    </div>
                `).join("")}
            </div>
        </div>
    `;
}

function renderSequence(question, index) {
    return `
        <div class="question-field">
            <div class="question-field-title">Правильна послідовність</div>
            <small>Введіть елементи одразу в правильному порядку.</small>
            <div class="question-options">
                ${question.items.map((item, i) => `
                    <div class="question-option">
                        <span class="option-letter">${i + 1}</span>
                        <input type="text" data-q="${index}" data-field="items" data-index="${i}" value="${escapeHTML(item)}" placeholder="Елемент послідовності">
                    </div>
                `).join("")}
            </div>
        </div>
    `;
}

function renderSelect3(question, index) {
    return renderOptions(question, index, {
        correctField: "correctIndices",
        multiple: true,
        description: "Позначте рівно три правильні відповіді."
    });
}

function renderBiologyGroups(question, index) {
    return `
        <div class="question-field">
            <div class="question-field-title">Групи відповідей</div>
            <small>Заповніть кожну групу та позначте правильну відповідь у ній.</small>
            ${question.groups.map((group, groupIndex) => `
                <div class="question-field">
                    <div class="question-field-title">Група ${groupIndex + 1}</div>
                    <div class="question-options">
                        ${group.options.map((option, optionIndex) => `
                            <div class="question-option">
                                <input type="radio" name="biology-${index}-${groupIndex}" data-q="${index}" data-field="biologyCorrect" data-group="${groupIndex}" value="${optionIndex}" ${group.correctIndex === optionIndex ? "checked" : ""}>
                                <span class="option-letter">${String.fromCharCode(65 + optionIndex)}</span>
                                <input type="text" data-q="${index}" data-field="biologyOptions" data-group="${groupIndex}" data-index="${optionIndex}" value="${escapeHTML(option)}" placeholder="Варіант відповіді">
                            </div>
                        `).join("")}
                    </div>
                </div>
            `).join("")}
        </div>
    `;
}

function renderShort(question, index) {
    return `
        <div class="question-field">
            <div class="question-correct-answer">
                <label for="correct-answer-${index}">Правильна відповідь *</label>
                <input type="text" id="correct-answer-${index}" data-q="${index}" data-field="correctAnswer" value="${escapeHTML(question.correctAnswer)}" placeholder="Введіть правильну відповідь">
                <small>Вкажіть значення, з яким система порівнюватиме відповідь учня.</small>
            </div>
        </div>
    `;
}

function renderCloze(question, index) {
    return renderOptions(question, index, {
        description: "Введіть варіанти та позначте один правильний."
    });
}

function renderImages(question, index) {
    const images = Array.isArray(question.images) ? question.images : [];

    return `
        <div class="question-field">
            <div class="question-field-title">Зображення до завдання</div>
            <small>За потреби додайте схему, графік, таблицю, малюнок або інше зображення.</small>
            <div class="question-image-actions">
                <button type="button" class="add-image-btn" data-action="open-image-modal" data-q="${index}">＋ Додати зображення</button>
            </div>
            <div class="question-image-preview">
                ${images.map((image, imageIndex) => {
        const url = getImageUrl(image);

        return `
                        <div class="question-image-item">
                            <img src="${escapeHTML(url)}" alt="Зображення до завдання ${question.number}" loading="lazy">
                            <a href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">Відкрити оригінал</a>
                            <button type="button" class="image-remove-btn" data-action="remove-image" data-q="${index}" data-image="${imageIndex}">Видалити</button>
                        </div>
                    `;
    }).join("")}
            </div>
        </div>
    `;
}

function openImageModal(questionIndex) {
    closeImageModal();
    imageModalQuestionIndex = questionIndex;

    const overlay = document.createElement("div");
    overlay.id = "imageModalOverlay";
    overlay.className = "image-modal-overlay";

    overlay.innerHTML = `
        <div class="image-modal" role="dialog" aria-modal="true" aria-labelledby="imageModalTitle">
            <div class="image-modal-header">
                <div>
                    <h3 id="imageModalTitle">Додавання зображення</h3>
                    <p>Вставте пряме посилання на зображення.</p>
                </div>
                <button type="button" class="image-modal-close" data-modal-close aria-label="Закрити">×</button>
            </div>
            <div class="editor-field">
                <label for="imageUrlInput">Посилання на зображення</label>
                <input type="url" id="imageUrlInput" placeholder="https://example.com/image.png" autocomplete="off">
                <small>Підтримуються посилання HTTP та HTTPS.</small>
            </div>
            <div class="image-modal-preview" id="imageModalPreview">
                <span style="color:#8997a9;font-size:12px">Попередній перегляд з'явиться тут</span>
            </div>
            <div id="imageModalError" style="display:none;color:#b91c1c;font-size:11px;margin-bottom:12px"></div>
            <div class="image-modal-actions">
                <button type="button" class="editor-modal-btn secondary" data-modal-close>Скасувати</button>
                <button type="button" class="editor-modal-btn primary" id="confirmImageBtn">Додати зображення</button>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);

    const input = overlay.querySelector("#imageUrlInput");
    const preview = overlay.querySelector("#imageModalPreview");
    const error = overlay.querySelector("#imageModalError");
    const confirmButton = overlay.querySelector("#confirmImageBtn");

    input.addEventListener("input", () => {
        const url = input.value.trim();
        error.style.display = "none";

        if (!url) {
            preview.innerHTML = `<span style="color:#8997a9;font-size:12px">Попередній перегляд з'явиться тут</span>`;
            return;
        }

        if (!isValidImageUrl(url)) {
            preview.innerHTML = `<span style="color:#8997a9;font-size:12px">Очікується коректне посилання</span>`;
            return;
        }

        preview.innerHTML = `<span style="color:#8997a9;font-size:12px">Завантаження зображення...</span>`;

        const image = new Image();

        image.onload = () => {
            preview.innerHTML = "";
            image.style.maxWidth = "100%";
            image.style.maxHeight = "180px";
            image.style.objectFit = "contain";
            preview.appendChild(image);
        };

        image.onerror = () => {
            preview.innerHTML = `<span style="color:#b91c1c;font-size:12px">Не вдалося завантажити зображення за цим посиланням.</span>`;
        };

        image.src = url;
    });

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

        question.images.push({ url });

        closeImageModal();
        renderQuestions();
        updateSaveButton();

        showMessage("Зображення додано до завдання.", "success");
    });

    overlay.addEventListener("click", event => {
        if (event.target === overlay || event.target.closest("[data-modal-close]")) {
            closeImageModal();
        }
    });

    overlay._escapeHandler = event => {
        if (event.key === "Escape") closeImageModal();
    };

    document.addEventListener("keydown", overlay._escapeHandler);
    input.focus();
}

function closeImageModal() {
    const overlay = document.getElementById("imageModalOverlay");

    if (overlay) {
        if (overlay._escapeHandler) {
            document.removeEventListener("keydown", overlay._escapeHandler);
        }

        overlay.remove();
    }

    imageModalQuestionIndex = null;
}

questionsContainer.addEventListener("input", event => {
    const element = event.target;

    const groupIndex = Number(element.dataset.group);
    const groupField = element.dataset.groupField;

    if (Number.isInteger(groupIndex) && groupField) {
        const group = taskGroups[groupIndex];

        if (!group) return;

        if (groupField === "sharedText") {
            group.sharedText = element.value;
        }

        if (groupField === "sharedOptions") {
            const optionIndex = Number(element.dataset.index);
            group.sharedOptions[optionIndex] = element.value;

            refreshGroupAnswerSelects(groupIndex);
        }

        updateQuestionProgress();
        updateSaveButton();
        return;
    }

    const qIndex = Number(element.dataset.q);
    const field = element.dataset.field;

    if (!Number.isInteger(qIndex) || !field) return;

    const question = questions[qIndex];

    if (!question) return;

    if (field === "prompt" || field === "correctAnswer") {
        question[field] = element.value;
    }

    if (["options", "leftItems", "rightItems", "items"].includes(field)) {
        const index = Number(element.dataset.index);
        question[field][index] = element.value;
    }

    if (field === "biologyOptions") {
        const groupIndex = Number(element.dataset.group);
        const optionIndex = Number(element.dataset.index);

        question.groups[groupIndex].options[optionIndex] = element.value;
    }

    updateQuestionProgress();
    updateSaveButton();
});
function refreshGroupAnswerSelects(groupIndex) {
    const group = taskGroups[groupIndex];

    if (!group) return;

    questions.forEach((question, questionIndex) => {
        if (question.taskGroupId !== group.id) return;

        if (!["imageMatching", "textMatching", "phraseCloze"].includes(question.type)) {
            return;
        }

        const card = questionsContainer.querySelector(
            `[data-question="${questionIndex}"]`
        );

        const select = card?.querySelector(
            'select[data-field="correctOptionIndex"]'
        );

        if (!select) return;

        const selectedValue = question.correctOptionIndex;

        select.innerHTML = `
            <option value="">Оберіть правильний варіант</option>
            ${group.sharedOptions.map((option, optionIndex) => `
                <option
                    value="${optionIndex}"
                    ${selectedValue === optionIndex ? "selected" : ""}
                >
                    ${String.fromCharCode(65 + optionIndex)}. ${escapeHTML(option || `Варіант ${optionIndex + 1}`)}
                </option>
            `).join("")}
        `;
    });
}
questionsContainer.addEventListener("change", event => {
    const element = event.target;
    const qIndex = Number(element.dataset.q);
    const field = element.dataset.field;

    if (!Number.isInteger(qIndex) || !field) return;

    const question = questions[qIndex];

    if (!question) return;
    if (field === "correctOptionIndex") {
        question.correctOptionIndex = element.value === ""
            ? null
            : Number(element.value);
    }
    if (field === "correctIndex") {
        question.correctIndex = Number(element.value);
    }

    if (field === "correctMap") {
        const index = Number(element.dataset.index);
        question.correctMap[index] = element.value === "" ? null : Number(element.value);
    }

    if (field === "correctIndices") {
        question.correctIndices = Array.from(
            questionsContainer.querySelectorAll(
                `input[data-q="${qIndex}"][data-field="correctIndices"]:checked`
            )
        ).map(input => Number(input.value));
    }

    if (field === "biologyCorrect") {
        const groupIndex = Number(element.dataset.group);
        question.groups[groupIndex].correctIndex = Number(element.value);
    }

    updateQuestionProgress();
    updateSaveButton();
});

questionsContainer.addEventListener("click", event => {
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
        updateSaveButton();

        showMessage("Зображення видалено.", "success");
    }
});

function getQuestionIsFilled(question) {
    if (!question) return false;

    const prompt = (question.prompt || "").trim();

    switch (question.type) {
        case "single":
            return prompt !== "" &&
                Array.isArray(question.options) &&
                question.options.filter(option => option.trim()).length >= 2 &&
                Number.isInteger(Number(question.correctIndex));


        case "matching":
            return prompt !== "" &&
                Array.isArray(question.leftItems) &&
                Array.isArray(question.rightItems) &&
                question.leftItems.length >= 2 &&
                question.rightItems.length >= 2 &&
                question.leftItems.every(item =>
                    typeof item === "string" && item.trim() !== ""
                ) &&
                question.rightItems.every(item =>
                    typeof item === "string" && item.trim() !== ""
                ) &&
                Array.isArray(question.correctMap) &&
                question.correctMap.length === question.leftItems.length &&
                question.correctMap.every(value =>
                    value !== null &&
                    value !== "" &&
                    Number.isInteger(Number(value)) &&
                    Number(value) >= 0 &&
                    Number(value) < question.rightItems.length
                );


        case "sequence":
            return prompt !== "" &&
                Array.isArray(question.items) &&
                question.items.length >= 2 &&
                question.items.every(item => item.trim());

        case "select3":
            return prompt !== "" &&
                Array.isArray(question.options) &&
                question.options.filter(option => option.trim()).length >= 3 &&
                Array.isArray(question.correctIndices) &&
                question.correctIndices.length === 3;

        case "biologyGroups":
            return prompt !== "" &&
                Array.isArray(question.items) &&
                question.items.length >= 2 &&
                question.items.every(item => item.text?.trim() && item.group);

        case "short":
            return prompt !== "" &&
                (question.correctAnswer || "").trim() !== "";

        case "cloze":
            return prompt !== "" &&
                Array.isArray(question.options) &&
                question.options.filter(option => option.trim()).length >= 2 &&
                Number.isInteger(Number(question.correctIndex));

        case "imageMatching":
            return Array.isArray(question.images) &&
                question.images.length > 0 &&
                Number.isInteger(Number(question.correctOptionIndex));

        case "textMatching":
            return prompt !== "" &&
                Number.isInteger(Number(question.correctOptionIndex));

        case "phraseCloze":
            return Number.isInteger(Number(question.correctOptionIndex));

        case "multipleChoiceCloze":
            return Array.isArray(question.options) &&
                question.options.filter(option => option.trim()).length >= 2 &&
                Number.isInteger(Number(question.correctIndex));

        case "readingComprehension":
            return prompt !== "" &&
                Array.isArray(question.options) &&
                question.options.filter(option => option.trim()).length >= 2 &&
                Number.isInteger(Number(question.correctIndex));

        default:
            return false;
    }
}

function validateTestForPublishing() {
    const errors = [];

    if (!titleInput.value.trim()) {
        errors.push("Не вказано назву тесту.");
    }

    if (!subjectSelect.value) {
        errors.push("Не вибрано предмет.");
    }

    if (!questions || questions.length === 0) {
        errors.push("У тесті немає завдань.");
        return errors;
    }

    const structure = getSubjectStructure(subjectSelect.value);

    if (structure && questions.length !== structure.totalQuestions) {
        errors.push(
            `Кількість завдань не відповідає структурі тесту. Очікується ${structure.totalQuestions}, наявно ${questions.length}.`
        );
    }

    questions.forEach((question, index) => {
        const number = question.number || index + 1;

        if (!getQuestionIsFilled(question)) {
            errors.push(`Завдання №${number}: не всі поля заповнені.`);
            return;
        }

        switch (question.type) {
            case "single":
            case "cloze":
            case "readingComprehension":
            case "multipleChoiceCloze": {
                if (
                    !Number.isInteger(question.correctIndex) ||
                    question.correctIndex < 0 ||
                    question.correctIndex >= (question.options || []).length
                ) {
                    errors.push(`Завдання №${number}: не вибрано коректну правильну відповідь.`);
                }

                break;
            }

            case "matching": {
                if (
                    !Array.isArray(question.correctMap) ||
                    question.correctMap.length !== question.leftItems.length ||
                    question.correctMap.some(value =>
                        !Number.isInteger(value) ||
                        value < 0 ||
                        value >= question.rightItems.length
                    )
                ) {
                    errors.push(`Завдання №${number}: перевірте встановлені відповідності.`);
                }

                break;
            }

            case "select3": {
                const answers = question.correctIndices;

                if (
                    !Array.isArray(answers) ||
                    answers.length !== 3 ||
                    new Set(answers).size !== 3 ||
                    answers.some(value =>
                        !Number.isInteger(value) ||
                        value < 0 ||
                        value >= question.options.length
                    )
                ) {
                    errors.push(`Завдання №${number}: потрібно вибрати рівно 3 правильні відповіді.`);
                }

                break;
            }

            case "biologyGroups": {
                const invalidGroup = question.groups.some(group =>
                    !Number.isInteger(group.correctIndex) ||
                    group.correctIndex < 0 ||
                    group.correctIndex >= group.options.length
                );

                if (invalidGroup) {
                    errors.push(`Завдання №${number}: перевірте правильні відповіді в усіх групах.`);
                }

                break;
            }

            case "imageMatching":
            case "textMatching":
            case "phraseCloze": {
                const group = taskGroups.find(item => item.id === question.taskGroupId);

                if (
                    !group ||
                    !Array.isArray(group.sharedOptions) ||
                    !Number.isInteger(question.correctOptionIndex) ||
                    question.correctOptionIndex < 0 ||
                    question.correctOptionIndex >= group.sharedOptions.length
                ) {
                    errors.push(`Завдання №${number}: перевірте правильну відповідь серед спільних варіантів.`);
                }

                break;
            }
        }
    });

    // Перевірка спільних матеріалів англомовних завдань
    if (subjectSelect.value === "Англійська мова") {
        taskGroups.forEach(group => {
            const groupQuestions = questions.filter(
                question => question.taskGroupId === group.id
            );

            if (group.type === "readingComprehension") {
                if (!group.sharedText?.trim()) {
                    errors.push("Завдання на читання: не додано текст для опрацювання.");
                }
            }

            if (
                group.type === "phraseCloze" ||
                group.type === "multipleChoiceCloze"
            ) {
                if (!group.sharedText?.trim()) {
                    errors.push("Завдання з пропусками: не додано спільний текст.");
                    return;
                }

                const textNumbers = [...group.sharedText.matchAll(/\[(\d+)\]/g)]
                    .map(match => Number(match[1]));

                const questionNumbers = groupQuestions.map(
                    question => Number(question.number)
                );

                questionNumbers.forEach(number => {
                    if (!textNumbers.includes(number)) {
                        errors.push(
                            `Завдання №${number}: у спільному тексті немає пропуску [${number}].`
                        );
                    }
                });

                textNumbers.forEach(number => {
                    if (!questionNumbers.includes(number)) {
                        errors.push(
                            `У спільному тексті є пропуск [${number}], але відповідного завдання немає.`
                        );
                    }
                });

                if (new Set(textNumbers).size !== textNumbers.length) {
                    errors.push("У спільному тексті є повторення номерів пропусків.");
                }
            }

            if (
                ["imageMatching", "textMatching", "phraseCloze"].includes(group.type)
            ) {
                if (
                    !Array.isArray(group.sharedOptions) ||
                    group.sharedOptions.filter(option => String(option).trim()).length < 2
                ) {
                    errors.push("Завдання зі спільними варіантами: потрібно додати щонайменше два варіанти відповіді.");
                }
            }
        });
    }

    return errors;
}

async function loadExistingTest() {
    const testRef = doc(db, "tests", editingTestId);
    const snapshot = await getDoc(testRef);

    if (!snapshot.exists()) {
        showMessage("Тест не знайдено.", "error");
        return;
    }

    const test = snapshot.data();

    originalTeacherId = test.teacherId || test.createdBy || null;
    originalCreatedBy = test.createdBy || test.teacherId || null;
    originalOwnerRole = test.ownerRole || null;

    if (currentRole === "teacher" && test.teacherId !== currentUser.uid) {
        showMessage("Ви не маєте доступу до цього тесту.", "error");
        setSaveButtonState(true);
        return;
    }

    if (
        currentRole === "teacher" &&
        (!test.subject || !teacherSubjects.includes(test.subject))
    ) {
        showMessage(
            "Цей предмет вам не призначено або він не вказаний у тесті.",
            "error"
        );
        setSaveButtonState(true);
        return;
    }

    if (currentRole === "teacher" && test.status !== "draft") {
        showMessage("Можна редагувати лише чернетки тестів.", "error");
        setSaveButtonState(true);
        return;
    }

    if (!test.subject || !TEST_STRUCTURES[test.subject]) {
        showMessage(
            "Для цього тесту не знайдено структуру предмета. Перевірте поле subject у документі Firestore.",
            "error"
        );
        setSaveButtonState(true);
        return;
    }

    titleInput.value = test.title || "";
    descriptionInput.value = test.description || "";
    subjectSelect.value = test.subject;
    selectedSubject = test.subject;
    existingTestStatus = test.status || "draft";

    questions = Array.isArray(test.questions)
        ? test.questions
        : createEmptyQuestions(test.subject);

    const structure = getSubjectStructure(selectedSubject);

    taskGroups = Array.isArray(test.taskGroups)
        ? JSON.parse(JSON.stringify(test.taskGroups))
        : structure?.taskGroups
            ? JSON.parse(JSON.stringify(structure.taskGroups))
            : [];

    if (structure) {
        renderStructure(structure);
        renderQuestions();
    }

    showMessage(
        "Чернетку завантажено. Можна продовжити редагування.",
        "success"
    );
}

if (previewButton) {
    previewButton.addEventListener("click", () => {
        if (!isEditorReady) {
            showMessage("Редактор ще завантажується. Спробуйте трохи пізніше.", "warning");
            return;
        }

        if (!selectedSubject) {
            showMessage("Спочатку оберіть навчальний предмет.", "warning");
            subjectSelect.focus();
            return;
        }

        if (!questions.length) {
            showMessage("Немає завдань для попереднього перегляду.", "warning");
            return;
        }

        const previewData = {
            title: titleInput.value.trim(),
            description: descriptionInput.value.trim(),
            subject: selectedSubject,
            questions: JSON.parse(JSON.stringify(questions)),
            taskGroups: JSON.parse(JSON.stringify(taskGroups || [])),
            questionCount: questions.length
        };

        try {
            const previewKey = "nmt-preview-" + Date.now();

            sessionStorage.setItem(
                previewKey,
                JSON.stringify(previewData)
            );

            const previewPage = currentRole === "admin"
                ? "../teacher/preview-test.html"
                : "preview-test.html";

            const previewUrl = new URL(previewPage, window.location.href);

            previewUrl.searchParams.set("source", "local");
            previewUrl.searchParams.set("key", previewKey);
            previewUrl.searchParams.set(
                "returnTo",
                window.location.pathname + window.location.search
            );

            const previewWindow = window.open(previewUrl.href, "_blank");

            if (!previewWindow) {
                sessionStorage.removeItem(previewKey);

                showMessage(
                    "Браузер заблокував нову вкладку. Дозвольте спливаючі вікна для цього сайту.",
                    "warning"
                );
            }
        } catch (error) {
            console.error("Помилка відкриття попереднього перегляду:", error);
            showMessage("Не вдалося підготувати тест до перегляду.", "error");
        }
    });
}

if (saveButton) {
    saveButton.addEventListener("click", () => saveTest("draft"));
}

if (publishButton) {
    publishButton.addEventListener("click", publishTest);
}


async function saveTest(targetStatus = "draft") {
    if (isSaving) return false;

    if (!isEditorReady || !currentUser || !currentRole) {
        showMessage("Редактор ще не готовий до збереження.", "warning");
        return false;
    }

    if (targetStatus === "published") {
        const errors = validateTestForPublishing();

        if (errors.length > 0) {
            showMessage("Тест не пройшов перевірку перед публікацією.", "error");
            alert("Не вдалося опублікувати тест:\n\n" + errors.join("\n"));
            return false;
        }
    }

    const title = titleInput.value.trim();
    const description = descriptionInput.value.trim();
    const subject = subjectSelect.value;

    if (!title) {
        showMessage("Введіть назву тесту.", "error");
        titleInput.focus();
        return false;
    }

    if (!subject) {
        showMessage("Оберіть навчальний предмет.", "error");
        subjectSelect.focus();
        return false;
    }

    if (currentRole === "teacher" && !teacherSubjects.includes(subject)) {
        showMessage("Вам не призначено цей предмет.", "error");
        return false;
    }

    if (!questions.length) {
        showMessage("Немає завдань для збереження.", "error");
        return false;
    }

    const structure = getSubjectStructure(subject);

    if (!structure || questions.length !== structure.totalQuestions) {
        showMessage("Кількість завдань не відповідає структурі предмета.", "error");
        return false;
    }

    const completedCount = questions.filter(
        question => getQuestionIsFilled(question)
    ).length;

    isSaving = true;

    if (saveButton) {
        saveButton.disabled = true;
        saveButton.textContent = "Збереження...";
    }

    if (publishButton) {
        publishButton.disabled = true;

        if (targetStatus === "published") {
            publishButton.textContent = "Публікація...";
        }
    }

    try {
        const savedQuestions = JSON.parse(JSON.stringify(questions));
        const savedTaskGroups = JSON.parse(JSON.stringify(taskGroups || []));

        const testData = {
            title,
            description,
            subject,
            teacherId: currentRole === "teacher"
                ? currentUser.uid
                : editingTestId
                    ? originalTeacherId || currentUser.uid
                    : currentUser.uid,
            createdBy: currentRole === "teacher"
                ? currentUser.uid
                : editingTestId
                    ? originalCreatedBy || originalTeacherId || currentUser.uid
                    : currentUser.uid,
            ownerRole: currentRole === "teacher"
                ? "teacher"
                : editingTestId
                    ? originalOwnerRole ||
                    (originalTeacherId && originalTeacherId !== currentUser.uid
                        ? "teacher"
                        : "admin")
                    : "admin",
            updatedBy: currentUser.uid,
            updatedByRole: currentRole,
            status: targetStatus,
            structureVersion: 1,
            questionCount: questions.length,
            completedQuestionCount: completedCount,
            questions: savedQuestions,
            taskGroups: savedTaskGroups,
            updatedAt: serverTimestamp()
        };

        if (editingTestId) {
            await updateDoc(
                doc(db, "tests", editingTestId),
                testData
            );
        } else {
            testData.createdAt = serverTimestamp();

            const newTest = await addDoc(
                collection(db, "tests"),
                testData
            );

            editingTestId = newTest.id;

            const newUrl = new URL(window.location.href);
            newUrl.searchParams.set("id", editingTestId);

            window.history.replaceState({}, "", newUrl);
        }

        existingTestStatus = targetStatus;

        if (targetStatus === "published") {
            showMessage("Тест успішно опубліковано!", "success");
        } else {
            showMessage(
                `Чернетку успішно збережено. Заповнено ${completedCount} із ${questions.length} завдань.`,
                "success"
            );
        }

        return true;
    } catch (error) {
        console.error("ПОМИЛКА ЗБЕРЕЖЕННЯ ТЕСТУ:", error);
        console.error("Код помилки:", error.code);
        console.error("Повідомлення:", error.message);

        showMessage(
            `Помилка: ${error.code || "невідома"} — ${error.message || "деталі відсутні"}`,
            "error"
        );

        return false;
    } finally {
        isSaving = false;

        if (saveButton) {
            saveButton.textContent = "Зберегти чернетку";
        }

        if (publishButton) {
            publishButton.textContent = "Опублікувати тест";
        }

        updateSaveButton();
    }
}


async function publishTest() {
    if (isSaving || !isEditorReady) return;

    const errors = validateTestForPublishing();

    if (errors.length > 0) {
        showMessage(
            "Тест ще не готовий до публікації. Перевірте заповнення завдань.",
            "error"
        );

        console.warn("Помилки перед публікацією:", errors);

        alert("Не вдалося опублікувати тест.\n\n" + errors.join("\n"));
        return;
    }

    const confirmationText = currentRole === "admin"
        ? "Ви впевнені, що хочете опублікувати цей тест?"
        : "Ви впевнені, що хочете опублікувати цей тест?\n\nПісля публікації вчитель не зможе редагувати його у поточній версії редактора.";

    if (!window.confirm(confirmationText)) return;

    const success = await saveTest("published");

    if (success) {
        window.location.href = "tests.html";
    }
}

function resetEditor() {
    selectedSubject = "";
    questions = [];
    taskGroups = [];

    structureEmpty.hidden = false;
    structureContent.hidden = true;
    questionsEmpty.hidden = false;

    questionsContainer.innerHTML = "";
    structureSummary.innerHTML = "";
    structureTypes.innerHTML = "";

    document.getElementById("questionsProgress")?.remove();

    closeImageModal();
}

const urlParams = new URLSearchParams(window.location.search);
editingTestId = urlParams.get("id");

setSaveButtonState(true);
