
import { auth, db } from "../config/firebase.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
    collection,
    getDocs,
    getDoc,
    doc,
    query,
    orderBy,
    limit,
    serverTimestamp,
    Timestamp,
    runTransaction
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

import {
    buildStudentTestCopy
} from "./session-test-copies.js";

// =====================================================
// ЕЛЕМЕНТИ СТОРІНКИ
// =====================================================

const headerUserName = document.getElementById("header-user-name");
const logoutButton = document.getElementById("logout-button");

const sessionForm = document.getElementById("session-form");
const sessionTitle = document.getElementById("session-title");
const sessionClass = document.getElementById("session-class");
const sessionDate = document.getElementById("session-date");
const sessionTime = document.getElementById("session-time");

const subjectSlots = document.getElementById("subject-slots");
const blocksSettings = document.getElementById("blocks-settings");

const accessCodeElement = document.getElementById("access-code");
const generateCodeButton = document.getElementById("generate-code-button");

const formMessage = document.getElementById("form-message");
const createSessionButton = document.getElementById("create-session-button");

const sessionsList = document.getElementById("sessions-list");
const refreshSessionsButton = document.getElementById("refresh-sessions-button");

// =====================================================
// ДАНІ
// =====================================================

let currentAdminId = null;
let availableClasses = [];
let availableTests = [];
let accessCode = "";

const MAX_SUBJECTS = 4;
const MAX_BLOCKS = 4;

const CODE_CHARACTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

// =====================================================
// ДОПОМІЖНІ ФУНКЦІЇ
// =====================================================

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => {
        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return entities[character];
    });
}

function showMessage(message, type = "error") {
    formMessage.textContent = message;
    formMessage.className = `form-message ${type}`;
    formMessage.hidden = false;
}

function hideMessage() {
    formMessage.hidden = true;
}

function getLocalDateString(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

// =====================================================
// ПЕРЕМІШУВАННЯ ЗАВДАНЬ НА ПОСЛІДОВНІСТЬ
// =====================================================

function shuffleArray(array) {
    const result = [...array];

    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));

        [result[i], result[j]] = [result[j], result[i]];
    }

    return result;
}

// =====================================================
// ГЕНЕРАЦІЯ КОДУ ДОСТУПУ
// =====================================================

function generateAccessCode() {
    const randomValues = new Uint32Array(8);

    crypto.getRandomValues(randomValues);

    return Array.from(randomValues, value =>
        CODE_CHARACTERS[value % CODE_CHARACTERS.length]
    ).join("");
}

function refreshAccessCode() {
    accessCode = generateAccessCode();
    accessCodeElement.textContent = accessCode;
}

generateCodeButton.addEventListener("click", refreshAccessCode);

// =====================================================
// ОТРИМАННЯ ВИБРАНИХ ТЕСТІВ
// =====================================================

function getSelectedSubjects() {
    const selected = [];

    for (let index = 1; index <= MAX_SUBJECTS; index++) {
        const select = document.getElementById(`test-select-${index}`);

        if (!select || !select.value) {
            continue;
        }

        const test = availableTests.find(item => item.id === select.value);

        if (!test) {
            continue;
        }

        const blockSelect = document.getElementById(`block-select-${index}`);

        selected.push({
            testId: test.id,
            title: test.title,
            subject: test.subject,
            slot: index,
            blockNumber: Number(blockSelect?.value || 1),

            questionCount: Array.isArray(test.questions)
                ? test.questions.length
                : Number(test.questionCount || 0),

            testData: test
        });
    }

    return selected;
}

// =====================================================
// ЗАВАНТАЖЕННЯ КЛАСІВ
// =====================================================

async function loadClasses() {
    const snapshot = await getDocs(collection(db, "classes"));

    availableClasses = snapshot.docs
        .map(document => ({
            id: document.id,
            ...document.data()
        }))
        .filter(item => item.isActive === true)
        .sort((a, b) =>
            (a.name || "").localeCompare(b.name || "", "uk")
        );

    sessionClass.innerHTML = '<option value="">Оберіть клас</option>';

    availableClasses.forEach(classItem => {
        const option = document.createElement("option");

        option.value = classItem.id;
        option.textContent =
            `${classItem.name} (${classItem.academicYear || "навчальний рік"})`;

        sessionClass.appendChild(option);
    });

    if (availableClasses.length === 0) {
        sessionClass.innerHTML =
            '<option value="">Немає активних класів</option>';
    }
}

// =====================================================
// ЗАВАНТАЖЕННЯ ОПУБЛІКОВАНИХ ТЕСТІВ
// =====================================================

async function loadTests() {
    const testsSnapshot = await getDocs(
        query(
            collection(db, "tests"),
            orderBy("title")
        )
    );

    availableTests = testsSnapshot.docs
        .map(document => ({
            id: document.id,
            ...document.data()
        }))
        .filter(test =>
            test.status === "published" &&
            test.title &&
            test.subject &&
            Array.isArray(test.questions) &&
            test.questions.length > 0
        )
        .sort((a, b) => {
            const subjectCompare = a.subject.localeCompare(b.subject, "uk");

            if (subjectCompare !== 0) {
                return subjectCompare;
            }

            return a.title.localeCompare(b.title, "uk");
        });

    renderSubjectSlots();
}

// =====================================================
// ВІДОБРАЖЕННЯ ПОЛІВ ВИБОРУ ТЕСТІВ
// =====================================================

function renderSubjectSlots() {
    subjectSlots.innerHTML = "";

    for (let index = 1; index <= MAX_SUBJECTS; index++) {
        const slot = document.createElement("div");

        slot.className = "subject-slot";

        const options = availableTests.map(test => `
            <option value="${escapeHTML(test.id)}">
                ${escapeHTML(test.subject)} — ${escapeHTML(test.title)}
            </option>
        `).join("");

        slot.innerHTML = `
            <div class="subject-slot-header">
                <strong>Предмет ${index}</strong>

                <button
                    type="button"
                    class="remove-test"
                    data-clear-slot="${index}"
                >
                    Очистити
                </button>
            </div>

            <label for="test-select-${index}">
                Опублікований тест
            </label>

            <select id="test-select-${index}" class="test-select">
                <option value="">Не обрано</option>
                ${options}
            </select>

            <label for="block-select-${index}">
                Блок тестування
            </label>

            <select id="block-select-${index}" class="block-select">
                <option value="1">Блок 1</option>
                <option value="2">Блок 2</option>
                <option value="3">Блок 3</option>
                <option value="4">Блок 4</option>
            </select>
        `;

        subjectSlots.appendChild(slot);
    }

    if (!subjectSlots.dataset.listenersAttached) {
        subjectSlots.addEventListener("change", handleSubjectChange);
        subjectSlots.addEventListener("click", handleClearSlot);

        subjectSlots.dataset.listenersAttached = "true";
    }

    renderBlockSettings();
}

// =====================================================
// ЗМІНА ВИБОРУ ПРЕДМЕТІВ І БЛОКІВ
// =====================================================

function handleSubjectChange(event) {
    const target = event.target;

    if (
        !target.classList.contains("test-select") &&
        !target.classList.contains("block-select")
    ) {
        return;
    }

    if (target.classList.contains("test-select")) {
        const selected = getSelectedSubjects();
        const subjectNames = selected.map(item => item.subject);

        const duplicates = subjectNames.filter(
            (subject, index) => subjectNames.indexOf(subject) !== index
        );

        if (duplicates.length > 0) {
            showMessage(
                `Предмет «${duplicates[0]}» уже додано. Оберіть інший предмет або очистіть попередній вибір.`
            );

            target.value = "";
        } else {
            hideMessage();
        }
    }

    renderBlockSettings();
}

function handleClearSlot(event) {
    const button = event.target.closest("[data-clear-slot]");

    if (!button) {
        return;
    }

    const index = button.dataset.clearSlot;
    const select = document.getElementById(`test-select-${index}`);

    if (select) {
        select.value = "";
        renderBlockSettings();
        hideMessage();
    }
}

// =====================================================
// НАЛАШТУВАННЯ БЛОКІВ
// =====================================================

function renderBlockSettings() {
    // Зберігаємо введені значення, щоб вони не скидалися
    // після зміни предмета або номера блоку.
    const previousValues = {};

    blocksSettings.querySelectorAll("input").forEach(input => {
        previousValues[input.id] = input.value;
    });

    const selected = getSelectedSubjects();

    if (selected.length === 0) {
        blocksSettings.innerHTML = `
            <p class="muted-text">
                Спочатку оберіть тести та призначте їм блоки.
            </p>
        `;

        return;
    }

    const usedBlocks = [...new Set(
        selected.map(item => item.blockNumber)
    )].sort((a, b) => a - b);

    blocksSettings.innerHTML = usedBlocks.map((blockNumber, index) => {
        const blockSubjects = selected
            .filter(item => item.blockNumber === blockNumber)
            .map(item => item.subject)
            .join(", ");

        const durationId = `duration-${blockNumber}`;
        const breakId = `break-${blockNumber}`;

        const durationValue = previousValues[durationId] ?? "60";
        const breakValue = previousValues[breakId] ?? "10";

        const breakField = index < usedBlocks.length - 1
            ? `
                <div class="form-group">
                    <label for="${breakId}">
                        Перерва після блоку (хвилин)
                    </label>

                    <input
                        type="number"
                        id="${breakId}"
                        min="0"
                        max="180"
                        value="${escapeHTML(breakValue)}"
                    >
                </div>
            `
            : "";

        return `
            <div class="block-settings">
                <h4>Блок ${blockNumber}</h4>

                <p class="muted-text">
                    ${escapeHTML(blockSubjects)}
                </p>

                <div class="form-group">
                    <label for="${durationId}">
                        Тривалість блоку (хвилин)
                    </label>

                    <input
                        type="number"
                        id="${durationId}"
                        min="1"
                        max="300"
                        value="${escapeHTML(durationValue)}"
                        required
                    >
                </div>

                ${breakField}
            </div>
        `;
    }).join("");
}

// =====================================================
// ФОРМУВАННЯ БЛОКІВ ДЛЯ FIRESTORE
// =====================================================

function buildBlocks(selectedSubjects) {
    const blockNumbers = [...new Set(
        selectedSubjects.map(item => item.blockNumber)
    )].sort((a, b) => a - b);

    const expectedNumbers = Array.from(
        { length: blockNumbers.length },
        (_, index) => index + 1
    );

    if (
        blockNumbers.length === 0 ||
        blockNumbers.length > MAX_BLOCKS ||
        blockNumbers.some((number, index) =>
            number !== expectedNumbers[index]
        )
    ) {
        throw new Error(
            "Нумерація блоків має бути послідовною: 1, 2, 3, 4."
        );
    }

    return blockNumbers.map((blockNumber, index) => {
        const durationInput = document.getElementById(
            `duration-${blockNumber}`
        );

        const durationMinutes = Number(durationInput?.value);

        if (
            !Number.isInteger(durationMinutes) ||
            durationMinutes < 1 ||
            durationMinutes > 300
        ) {
            throw new Error(
                `Укажіть коректну тривалість блоку ${blockNumber} (від 1 до 300 хвилин).`
            );
        }

        const breakInput = document.getElementById(
            `break-${blockNumber}`
        );

        const breakMinutes = index < blockNumbers.length - 1
            ? Number(breakInput?.value ?? 0)
            : 0;

        if (
            !Number.isInteger(breakMinutes) ||
            breakMinutes < 0 ||
            breakMinutes > 180
        ) {
            throw new Error(
                `Перерва після блоку ${blockNumber} має бути від 0 до 180 хвилин.`
            );
        }

        return {
            number: blockNumber,
            durationMinutes,
            breakAfterMinutes: breakMinutes,

            tests: selectedSubjects
                .filter(item => item.blockNumber === blockNumber)
                .map(item => ({
                    testId: item.testId,
                    title: item.title,
                    subject: item.subject,
                    questionCount: item.questionCount
                }))
        };
    });
}

// =====================================================
// ПІДГОТОВКА ДАНИХ ТЕСТУВАННЯ
// =====================================================

function buildSessionData({
    title,
    classItem,
    plannedDate,
    blocks,
    selectedSubjects,
    uniqueCode
}) {
    return {
        title,

        classId: classItem.id,
        className: classItem.name,
        grade: classItem.grade || null,
        academicYear: classItem.academicYear || null,

        plannedAt: Timestamp.fromDate(plannedDate),

        blocks,

        subjects: selectedSubjects.map(item => ({
            testId: item.testId,
            title: item.title,
            subject: item.subject,
            blockNumber: item.blockNumber
        })),

        accessCode: uniqueCode,

        status: "scheduled",

        createdBy: currentAdminId,
        createdAt: serverTimestamp(),

        participantCount: 0
    };
}

// =====================================================
// ДАНІ ДЛЯ КАБІНЕТУ УЧНЯ
// =====================================================

function buildStudentSessionData(sessionData) {
    return {
        title: sessionData.title,

        classId: sessionData.classId,
        className: sessionData.className,
        grade: sessionData.grade,
        academicYear: sessionData.academicYear,

        plannedAt: sessionData.plannedAt,

        blocks: sessionData.blocks,
        subjects: sessionData.subjects,

        status: sessionData.status,

        createdBy: sessionData.createdBy,
        createdAt: serverTimestamp()

        // accessCode навмисно відсутній.
    };
}

// =====================================================
// ДАНІ ДЛЯ ПЕРЕВІРКИ КОДУ УЧНЕМ
// =====================================================

function buildSessionAccessData(sessionId, classId) {
    return {
        sessionId,
        classId,
        createdBy: currentAdminId,
        createdAt: serverTimestamp()
    };
}

// =====================================================
// ПІДГОТОВКА УЧНІВСЬКИХ КОПІЙ ТЕСТІВ
// =====================================================

function prepareStudentTestCopies({
    sessionId,
    classId,
    selectedSubjects
}) {
    return selectedSubjects.map(item => {
        if (!item.testData) {
            throw new Error(
                `Не вдалося отримати оригінал тесту «${item.title}».`
            );
        }

        // Ця функція з окремого модуля формує копію
        // без правильних відповідей.
        const studentCopy = buildStudentTestCopy({
            sessionId,
            classId,
            testId: item.testId,
            testData: item.testData
        });

        if (
            !studentCopy ||
            !Array.isArray(studentCopy.questions) ||
            studentCopy.questions.length === 0
        ) {
            throw new Error(
                `Не вдалося сформувати учнівську копію тесту «${item.title}».`
            );
        }

        // Перемішуємо елементи завдань на послідовність.
        // Правильний порядок не повинен потрапити до учнівської копії.
        const questions = studentCopy.questions.map(question => {
            if (
                question?.type === "sequence" &&
                Array.isArray(question.items)
            ) {
                return {
                    ...question,
                    items: shuffleArray(question.items)
                };
            }

            return question;
        });

        const copyId = `${sessionId}_${item.testId}`;

        const copyRef = doc(
            db,
            "sessionTestCopies",
            copyId
        );

        const copyData = {
            ...studentCopy,

            sessionId,
            classId,
            testId: item.testId,

            title: item.title,
            description: item.testData.description || "",
            subject: item.subject,

            structureVersion: item.testData.structureVersion ?? 1,

            questionCount: questions.length,
            questions,

            createdAt: serverTimestamp()
        };

        return {
            ref: copyRef,
            data: copyData
        };
    });
}

// =====================================================
// СТВОРЕННЯ ТЕСТУВАННЯ
// =====================================================

sessionForm.addEventListener("submit", async event => {
    event.preventDefault();

    hideMessage();

    const title = sessionTitle.value.trim();
    const classId = sessionClass.value;
    const dateValue = sessionDate.value;
    const timeValue = sessionTime.value;

    if (!title || !classId || !dateValue || !timeValue) {
        showMessage("Заповніть усі обов'язкові поля.");
        return;
    }

    const classItem = availableClasses.find(
        item => item.id === classId
    );

    if (!classItem) {
        showMessage("Оберіть коректний активний клас.");
        return;
    }

    const selectedSubjects = getSelectedSubjects();

    if (selectedSubjects.length < 1 || selectedSubjects.length > 4) {
        showMessage("Оберіть від одного до чотирьох тестів.");
        return;
    }

    const uniqueSubjects = new Set(
        selectedSubjects.map(item => item.subject)
    );

    if (uniqueSubjects.size !== selectedSubjects.length) {
        showMessage("Один предмет не можна призначати двічі.");
        return;
    }

    let blocks;

    try {
        blocks = buildBlocks(selectedSubjects);
    } catch (error) {
        showMessage(error.message);
        return;
    }

    const plannedDate = new Date(`${dateValue}T${timeValue}:00`);

    if (Number.isNaN(plannedDate.getTime())) {
        showMessage("Перевірте дату та час проведення.");
        return;
    }

    if (plannedDate.getTime() < Date.now() - 60000) {
        showMessage("Дата й час проведення не можуть бути в минулому.");
        return;
    }

    createSessionButton.disabled = true;
    createSessionButton.textContent = "Створення...";

    try {
        // Основний документ тестування.
        const sessionRef = doc(collection(db, "testSessions"));

        // Безпечна інформація для кабінету учня.
        const studentSessionRef = doc(
            db,
            "studentSessions",
            sessionRef.id
        );

        // Формуємо учнівські копії один раз.
        // Саме ці документи будуть записані в Firestore.
        const studentTestCopies = prepareStudentTestCopies({
            sessionId: sessionRef.id,
            classId: classItem.id,
            selectedSubjects
        });

        let createdCode = null;

        // Генеруємо код і перевіряємо його у транзакції.
        for (let attempt = 0; attempt < 10; attempt++) {
            const candidate = generateAccessCode();

            const accessRef = doc(
                db,
                "sessionAccess",
                candidate
            );

            const sessionData = buildSessionData({
                title,
                classItem,
                plannedDate,
                blocks,
                selectedSubjects,
                uniqueCode: candidate
            });

            const studentSessionData =
                buildStudentSessionData(sessionData);

            const accessData = buildSessionAccessData(
                sessionRef.id,
                classItem.id
            );

            try {
                await runTransaction(db, async transaction => {
                    // Спочатку всі читання, потім записи.
                    const existingAccess =
                        await transaction.get(accessRef);

                    if (existingAccess.exists()) {
                        throw new Error("ACCESS_CODE_ALREADY_EXISTS");
                    }

                    // 1. Основне тестування з кодом доступу.
                    transaction.set(sessionRef, sessionData);

                    // 2. Безпечний документ для учнів.
                    transaction.set(
                        studentSessionRef,
                        studentSessionData
                    );

                    // 3. Окремий документ для перевірки коду.
                    transaction.set(accessRef, accessData);

                    // 4. Учнівські копії тестів без правильних відповідей.
                    studentTestCopies.forEach(copy => {
                        transaction.set(copy.ref, copy.data);
                    });
                });

                createdCode = candidate;
                break;

            } catch (error) {
                if (error.message === "ACCESS_CODE_ALREADY_EXISTS") {
                    continue;
                }

                throw error;
            }
        }

        if (!createdCode) {
            throw new Error(
                "Не вдалося створити унікальний код. Спробуйте ще раз."
            );
        }

        accessCode = createdCode;
        accessCodeElement.textContent = createdCode;

        showMessage(
            `Тестування успішно створено. Код доступу: ${createdCode}. Тестування призначено класу ${classItem.name}. Створено копій тестів: ${studentTestCopies.length}.`,
            "success"
        );

        sessionForm.reset();

        sessionTime.value = "09:00";
        sessionDate.value = getLocalDateString();

        accessCodeElement.textContent =
            "Буде згенеровано під час створення";

        // Очищаємо вибрані тести та повертаємо початкові налаштування.
        renderSubjectSlots();

        await loadSessions();

        console.log("Створено тестування:", sessionRef.id);
        console.log("Створено запис для учнів:", studentSessionRef.id);
        console.log("Створено код доступу:", createdCode);
        console.log("Створено учнівських копій:", studentTestCopies.length);

    } catch (error) {
        console.error("Помилка створення тестування:", error);

        showMessage(
            error.message ||
            "Не вдалося створити тестування. Перевірте правила Firestore."
        );

    } finally {
        createSessionButton.disabled = false;
        createSessionButton.textContent = "Створити тестування";
    }
});

// =====================================================
// ФОРМАТУВАННЯ ДАТИ
// =====================================================

function formatTimestamp(timestamp) {
    if (!timestamp?.toDate) {
        return "Дата не вказана";
    }

    return timestamp.toDate().toLocaleString("uk-UA", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

// =====================================================
// СПИСОК СТВОРЕНИХ ТЕСТУВАНЬ
// =====================================================

async function loadSessions() {
    sessionsList.innerHTML =
        '<p class="muted-text">Завантаження...</p>';

    refreshSessionsButton.disabled = true;

    try {
        const snapshot = await getDocs(
            query(
                collection(db, "testSessions"),
                orderBy("createdAt", "desc"),
                limit(30)
            )
        );

        const sessions = snapshot.docs.map(document => ({
            id: document.id,
            ...document.data()
        }));

        if (sessions.length === 0) {
            sessionsList.innerHTML = `
                <p class="muted-text">
                    Поки що тестування не створювалися.
                </p>
            `;

            return;
        }

        const statusLabels = {
            scheduled: "Заплановано",
            active: "Триває",
            completed: "Завершено",
            cancelled: "Скасовано"
        };

        sessionsList.innerHTML = sessions.map(session => {
            const subjectNames = (session.subjects || [])
                .map(item => item.subject)
                .join(", ");

            const plannedDate = formatTimestamp(session.plannedAt);

            return `
                <article class="session-card">
                    <div>
                        <h3>
                            ${escapeHTML(session.title || "Тестування")}
                        </h3>

                        <p>
                            Клас:
                            ${escapeHTML(session.className || "—")}
                        </p>

                        <p>
                            Дата:
                            ${escapeHTML(plannedDate)}
                        </p>

                        <p>
                            Предмети:
                            ${escapeHTML(subjectNames || "—")}
                        </p>

                        <p class="session-card-code">
                            Код: ${escapeHTML(session.accessCode || "—")}
                        </p>

                        <span class="session-card-status">
                            ${escapeHTML(
                                statusLabels[session.status] ||
                                session.status ||
                                "Статус не вказано"
                            )}
                        </span>
                    </div>
                </article>
            `;
        }).join("");

    } catch (error) {
        console.error("Помилка завантаження тестувань:", error);

        sessionsList.innerHTML = `
            <p class="muted-text">
                Не вдалося завантажити список тестувань.
                Перевірте правила Firestore.
            </p>
        `;

    } finally {
        refreshSessionsButton.disabled = false;
    }
}

refreshSessionsButton.addEventListener("click", loadSessions);

// =====================================================
// ВИХІД
// =====================================================

logoutButton.addEventListener("click", async () => {
    try {
        await signOut(auth);
        window.location.href = "../index.html";
    } catch (error) {
        console.error("Помилка виходу:", error);
        alert("Не вдалося вийти із системи.");
    }
});

// =====================================================
// ПЕРЕВІРКА АДМІНІСТРАТОРА
// =====================================================

onAuthStateChanged(auth, async user => {
    if (!user) {
        window.location.href = "../index.html";
        return;
    }

    try {
        const userSnapshot = await getDoc(
            doc(db, "users", user.uid)
        );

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

        currentAdminId = user.uid;

        headerUserName.textContent =
            userData.fullName || "Адміністратор";

        sessionDate.min = getLocalDateString();
        sessionDate.value = getLocalDateString();

        sessionTime.value = "09:00";

        refreshAccessCode();

        await Promise.all([
            loadClasses(),
            loadTests(),
            loadSessions()
        ]);

    } catch (error) {
        console.error("Помилка ініціалізації сторінки:", error);

        showMessage(
            "Не вдалося завантажити дані. Перевірте підключення до Firebase."
        );
    }
});
