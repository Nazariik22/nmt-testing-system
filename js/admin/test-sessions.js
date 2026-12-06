
import { auth, db } from "../config/firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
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
    runTransaction,
    where,
    writeBatch
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";
import {
    buildStudentTestCopy,
    prepareAnswerKeyQuestions
} from "./session-test-copies.js";

const headerUserName = document.getElementById("header-user-name");
const logoutButton = document.getElementById("logout-button");
const sessionForm = document.getElementById("session-form");
const sessionTitle = document.getElementById("session-title");
const sessionClass = document.getElementById("session-class");
const sessionDate = document.getElementById("session-date");
const sessionTime = document.getElementById("session-time");
const subjectSlots = document.getElementById("subject-slots");
const addSubjectButton = document.getElementById("add-subject-button");
const blocksSettings = document.getElementById("blocks-settings");
const accessCodeElement = document.getElementById("access-code");
const generateCodeButton = document.getElementById("generate-code-button");
const formMessage = document.getElementById("form-message");
const createSessionButton = document.getElementById("create-session-button");
const sessionsList = document.getElementById("sessions-list");
const refreshSessionsButton = document.getElementById("refresh-sessions-button");

let currentAdminId = null;
let availableClasses = [];
let availableTests = [];
let accessCode = "";

const MAX_BLOCKS = 4;
const CODE_CHARACTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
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

function shuffleArray(array) {
    const result = [...array];
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
}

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

function getSubjectSlotState() {
    return [...subjectSlots.querySelectorAll(".subject-slot")].map(slot => ({
        testId: slot.querySelector(".test-select")?.value || "",
        blockNumber: slot.querySelector(".block-select")?.value || "1",
        selectionType: slot.querySelector(".selection-type-select")?.value || "required"
    }));
}

function getSelectedSubjects() {
    const selected = [];

    subjectSlots.querySelectorAll(".subject-slot").forEach((slot, index) => {
        const select = slot.querySelector(".test-select");
        const blockSelect = slot.querySelector(".block-select");
        const selectionSelect = slot.querySelector(".selection-type-select");

        if (!select?.value) return;

        const test = availableTests.find(item => item.id === select.value);
        if (!test) return;

        const blockNumber = Number(blockSelect?.value || 1);

        selected.push({
            testId: test.id,
            title: test.title,
            subject: test.subject,
            slot: index + 1,
            blockNumber,
            selectionType: blockNumber === 2
                ? selectionSelect?.value || "required"
                : "required",
            questionCount: Array.isArray(test.questions)
                ? test.questions.length
                : Number(test.questionCount || 0),
            testData: test
        });
    });

    return selected;
}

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
        option.textContent = `${classItem.name} (${classItem.academicYear || "навчальний рік"})`;
        sessionClass.appendChild(option);
    });

    if (availableClasses.length === 0) {
        sessionClass.innerHTML = '<option value="">Немає активних класів</option>';
    }
}

async function loadTests() {
    const testsSnapshot = await getDocs(
        query(collection(db, "tests"), orderBy("title"))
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
            if (subjectCompare !== 0) return subjectCompare;
            return a.title.localeCompare(b.title, "uk");
        });

    renderSubjectSlots([{ testId: "", blockNumber: "1", selectionType: "required" }]);
}

function renderSubjectSlots(savedSlots = null) {
    const slots = savedSlots || getSubjectSlotState();

    if (slots.length === 0) {
        slots.push({ testId: "", blockNumber: "1", selectionType: "required" });
    }

    subjectSlots.innerHTML = "";

    const options = availableTests.map(test => `
        <option value="${escapeHTML(test.id)}">
            ${escapeHTML(test.subject)} — ${escapeHTML(test.title)}
        </option>
    `).join("");

    slots.forEach((saved, index) => {
        const blockNumber = Number(saved.blockNumber || 1);
        const showSelectionType = blockNumber === 2;

        const slot = document.createElement("div");
        slot.className = "subject-slot";
        slot.dataset.slot = String(index + 1);

        slot.innerHTML = `
            <div class="subject-slot-header">
                <strong>Предмет ${index + 1}</strong>
                <button
                    type="button"
                    class="remove-test"
                    data-remove-slot="${index}"
                    ${slots.length === 1 ? "disabled" : ""}
                >
                    Видалити
                </button>
            </div>
            <label for="test-select-${index + 1}">Опублікований тест</label>
            <select id="test-select-${index + 1}" class="test-select">
                <option value="">Оберіть тест</option>
                ${options}
            </select>
            <label for="block-select-${index + 1}">Блок тестування</label>
            <select id="block-select-${index + 1}" class="block-select">
                <option value="1">Блок 1</option>
                <option value="2">Блок 2</option>
                <option value="3">Блок 3</option>
                <option value="4">Блок 4</option>
            </select>
            ${showSelectionType ? `
                <label for="selection-type-${index + 1}">Тип предмета</label>
                <select id="selection-type-${index + 1}" class="selection-type-select">
                    <option value="required">Обов’язковий</option>
                    <option value="optional">На вибір учня</option>
                </select>
                <p class="muted-text">Учень зможе обрати один предмет серед усіх предметів другого блоку, позначених як «На вибір учня».</p>
            ` : ""}
        `;

        subjectSlots.appendChild(slot);
        slot.querySelector(".test-select").value = saved.testId || "";
        slot.querySelector(".block-select").value = String(blockNumber);

        const selectionSelect = slot.querySelector(".selection-type-select");
        if (selectionSelect) {
            selectionSelect.value = saved.selectionType === "optional"
                ? "optional"
                : "required";
        }
    });

    if (!subjectSlots.dataset.listenersAttached) {
        subjectSlots.addEventListener("change", handleSubjectChange);
        subjectSlots.addEventListener("click", handleSubjectSlotClick);
        subjectSlots.dataset.listenersAttached = "true";
    }

    renderBlockSettings();
}

function handleSubjectChange(event) {
    const target = event.target;

    if (
        !target.classList.contains("test-select") &&
        !target.classList.contains("block-select") &&
        !target.classList.contains("selection-type-select")
    ) return;

    if (target.classList.contains("test-select") && target.value) {
        const currentSlot = target.closest(".subject-slot");
        const otherSlots = [...subjectSlots.querySelectorAll(".subject-slot")]
            .filter(slot => slot !== currentSlot);

        const duplicateTest = otherSlots.some(slot =>
            slot.querySelector(".test-select")?.value === target.value
        );

        const selectedTest = availableTests.find(item => item.id === target.value);
        const duplicateSubject = selectedTest && otherSlots.some(slot => {
            const testId = slot.querySelector(".test-select")?.value;
            const test = availableTests.find(item => item.id === testId);
            return test?.subject === selectedTest.subject;
        });

        if (duplicateTest) {
            showMessage("Цей тест уже додано.");
            target.value = "";
        } else if (duplicateSubject) {
            showMessage(`Предмет «${selectedTest.subject}» уже додано. Один предмет можна призначити лише один раз.`);
            target.value = "";
        } else {
            hideMessage();
        }
    }

    if (target.classList.contains("block-select")) {
        const slots = getSubjectSlotState();
        renderSubjectSlots(slots);
        return;
    }

    renderBlockSettings();
}

function handleSubjectSlotClick(event) {
    const button = event.target.closest("[data-remove-slot]");
    if (!button) return;

    const slots = getSubjectSlotState();
    const index = Number(button.dataset.removeSlot);

    if (slots.length <= 1) return;

    slots.splice(index, 1);
    renderSubjectSlots(slots);
    hideMessage();
}

addSubjectButton.addEventListener("click", () => {
    const slots = getSubjectSlotState();
    slots.push({
        testId: "",
        blockNumber: "1",
        selectionType: "required"
    });
    renderSubjectSlots(slots);
});

function renderBlockSettings() {
    const previousValues = {};

    blocksSettings.querySelectorAll("input").forEach(input => {
        previousValues[input.id] = input.value;
    });

    const selected = getSelectedSubjects();

    if (selected.length === 0) {
        blocksSettings.innerHTML = `
            <p class="muted-text">Спочатку оберіть тести та призначте їм блоки.</p>
        `;
        return;
    }

    const usedBlocks = [...new Set(
        selected.map(item => item.blockNumber)
    )].sort((a, b) => a - b);

    blocksSettings.innerHTML = usedBlocks.map((blockNumber, index) => {
        const blockSubjects = selected
            .filter(item => item.blockNumber === blockNumber)
            .map(item => item.selectionType === "optional"
                ? `${item.subject} (на вибір)`
                : item.subject)
            .join(", ");

        const durationId = `duration-${blockNumber}`;
        const breakId = `break-${blockNumber}`;
        const durationValue = previousValues[durationId] ?? "60";
        const breakValue = previousValues[breakId] ?? "10";

        const breakField = index < usedBlocks.length - 1
            ? `
                <div class="form-group">
                    <label for="${breakId}">Перерва після блоку (хвилин)</label>
                    <input type="number" id="${breakId}" min="0" max="180" value="${escapeHTML(breakValue)}">
                </div>
            `
            : "";

        return `
            <div class="block-settings">
                <h4>Блок ${blockNumber}</h4>
                <p class="muted-text">${escapeHTML(blockSubjects)}</p>
                <div class="form-group">
                    <label for="${durationId}">Тривалість блоку (хвилин)</label>
                    <input type="number" id="${durationId}" min="1" max="300" value="${escapeHTML(durationValue)}" required>
                </div>
                ${breakField}
            </div>
        `;
    }).join("");
}

function validateSelectionTypes(selectedSubjects) {
    const optionalSubjects = selectedSubjects.filter(item =>
        item.blockNumber === 2 && item.selectionType === "optional"
    );

    const incorrectlyAssigned = selectedSubjects.some(item =>
        item.blockNumber !== 2 && item.selectionType === "optional"
    );

    if (incorrectlyAssigned) {
        throw new Error("Предмети на вибір учня можна призначати лише до другого блоку.");
    }

    if (optionalSubjects.length === 1) {
        throw new Error("Для вибору учня додайте щонайменше два альтернативні предмети другого блоку.");
    }
}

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
        blockNumbers.some((number, index) => number !== expectedNumbers[index])
    ) {
        throw new Error("Нумерація блоків має бути послідовною: 1, 2, 3, 4.");
    }

    return blockNumbers.map((blockNumber, index) => {
        const durationInput = document.getElementById(`duration-${blockNumber}`);
        const durationMinutes = Number(durationInput?.value);

        if (
            !Number.isInteger(durationMinutes) ||
            durationMinutes < 1 ||
            durationMinutes > 300
        ) {
            throw new Error(`Укажіть коректну тривалість блоку ${blockNumber} (від 1 до 300 хвилин).`);
        }

        const breakInput = document.getElementById(`break-${blockNumber}`);
        const breakMinutes = index < blockNumbers.length - 1
            ? Number(breakInput?.value ?? 0)
            : 0;

        if (
            !Number.isInteger(breakMinutes) ||
            breakMinutes < 0 ||
            breakMinutes > 180
        ) {
            throw new Error(`Перерва після блоку ${blockNumber} має бути від 0 до 180 хвилин.`);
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
                    selectionType: item.selectionType,
                    questionCount: item.questionCount
                }))
        };
    });
}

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
            blockNumber: item.blockNumber,
            selectionType: item.selectionType
        })),
        accessCode: uniqueCode,
        status: "scheduled",
        createdBy: currentAdminId,
        createdAt: serverTimestamp(),
        participantCount: 0
    };
}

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
    };
}

function buildSessionAccessData(sessionId, classId) {
    return {
        sessionId,
        classId,
        createdBy: currentAdminId,
        createdAt: serverTimestamp()
    };
}

function prepareStudentTestCopies({
    sessionId,
    classId,
    selectedSubjects
}) {
    return selectedSubjects.map(item => {
        if (!item.testData) {
            throw new Error(`Не вдалося отримати оригінал тесту «${item.title}».`);
        }

        if (
            !Array.isArray(item.testData.questions) ||
            item.testData.questions.length === 0
        ) {
            throw new Error(`Тест «${item.title}» не містить завдань.`);
        }

        const answerKeyQuestions = prepareAnswerKeyQuestions(
            item.testData.questions
        );

        const studentCopy = buildStudentTestCopy({
            sessionId,
            classId,
            testId: item.testId,
            testData: item.testData,
            preparedQuestions: answerKeyQuestions
        });

        if (
            !studentCopy ||
            !Array.isArray(studentCopy.questions) ||
            studentCopy.questions.length === 0
        ) {
            throw new Error(`Не вдалося сформувати учнівську копію тесту «${item.title}».`);
        }

        const questions = studentCopy.questions.map(question => {
            if (
                question?.type !== "sequence" ||
                !Array.isArray(question.items) ||
                !Array.isArray(question.sequenceItemIds) ||
                question.items.length !== question.sequenceItemIds.length
            ) {
                return question;
            }

            const pairedItems = question.items.map((itemText, index) => ({
                item: itemText,
                id: question.sequenceItemIds[index]
            }));

            const shuffledItems = shuffleArray(pairedItems);

            return {
                ...question,
                items: shuffledItems.map(item => item.item),
                sequenceItemIds: shuffledItems.map(item => item.id)
            };
        });

        const copyId = `${sessionId}_${item.testId}`;
        const copyRef = doc(db, "sessionTestCopies", copyId);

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

        const keyId = `${sessionId}_${item.testId}`;
        const keyRef = doc(db, "sessionAnswerKeys", keyId);

        const keyData = {
            sessionId,
            classId,
            testId: item.testId,
            title: item.title,
            subject: item.subject,
            questionCount: answerKeyQuestions.length,
            questions: answerKeyQuestions,
            createdAt: serverTimestamp()
        };

        return {
            copyRef,
            copyData,
            keyRef,
            keyData
        };
    });
}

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

    const classItem = availableClasses.find(item => item.id === classId);

    if (!classItem) {
        showMessage("Оберіть коректний активний клас.");
        return;
    }

    const selectedSubjects = getSelectedSubjects();

    if (selectedSubjects.length < 1) {
        showMessage("Додайте та оберіть хоча б один тест.");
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
        validateSelectionTypes(selectedSubjects);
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
        const sessionRef = doc(collection(db, "testSessions"));
        const studentSessionRef = doc(db, "studentSessions", sessionRef.id);

        const preparedTests = prepareStudentTestCopies({
            sessionId: sessionRef.id,
            classId: classItem.id,
            selectedSubjects
        });

        let createdCode = null;

        for (let attempt = 0; attempt < 10; attempt++) {
            const candidate = generateAccessCode();
            const accessRef = doc(db, "sessionAccess", candidate);

            const sessionData = buildSessionData({
                title,
                classItem,
                plannedDate,
                blocks,
                selectedSubjects,
                uniqueCode: candidate
            });

            const studentSessionData = buildStudentSessionData(sessionData);
            const accessData = buildSessionAccessData(sessionRef.id, classItem.id);

            try {
                await runTransaction(db, async transaction => {
                    const existingAccess = await transaction.get(accessRef);

                    if (existingAccess.exists()) {
                        throw new Error("ACCESS_CODE_ALREADY_EXISTS");
                    }

                    transaction.set(sessionRef, sessionData);
                    transaction.set(studentSessionRef, studentSessionData);
                    transaction.set(accessRef, accessData);

                    preparedTests.forEach(item => {
                        transaction.set(item.copyRef, item.copyData);
                        transaction.set(item.keyRef, item.keyData);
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
            throw new Error("Не вдалося створити унікальний код. Спробуйте ще раз.");
        }

        accessCode = createdCode;
        accessCodeElement.textContent = createdCode;

        showMessage(
            `Тестування успішно створено. Код доступу: ${createdCode}. Тестування призначено класу ${classItem.name}. Створено учнівських копій: ${preparedTests.length}. Ключі відповідей збережено.`,
            "success"
        );

        sessionForm.reset();
        sessionTime.value = "09:00";
        sessionDate.value = getLocalDateString();
        renderSubjectSlots([{ testId: "", blockNumber: "1", selectionType: "required" }]);
        accessCodeElement.textContent = "Буде згенеровано під час створення";

        await loadSessions();
    } catch (error) {
        console.error("Помилка створення тестування:", error);
        showMessage(error.message || "Не вдалося створити тестування. Перевірте правила Firestore.");
    } finally {
        createSessionButton.disabled = false;
        createSessionButton.textContent = "Створити тестування";
    }
});

function formatTimestamp(timestamp) {
    if (!timestamp?.toDate) return "Дата не вказана";

    return timestamp.toDate().toLocaleString("uk-UA", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
}

async function getSessionRelatedDocuments(collectionName, sessionId) {
    const snapshot = await getDocs(
        query(
            collection(db, collectionName),
            where("sessionId", "==", sessionId)
        )
    );

    return snapshot.docs.map(item => item.ref);
}

async function deleteDocumentsInBatches(references) {
    const uniqueReferences = [
        ...new Map(
            references.map(reference => [reference.path, reference])
        ).values()
    ];

    for (let index = 0; index < uniqueReferences.length; index += 450) {
        const batch = writeBatch(db);

        uniqueReferences
            .slice(index, index + 450)
            .forEach(reference => batch.delete(reference));

        await batch.commit();
    }
}

async function deleteSession(sessionId) {
    const sessionRef = doc(db, "testSessions", sessionId);
    const sessionSnapshot = await getDoc(sessionRef);

    if (!sessionSnapshot.exists()) {
        throw new Error("Тестування вже видалене або не знайдене.");
    }

    const session = sessionSnapshot.data();

    const [resultRefs, attemptRefs] = await Promise.all([
        getSessionRelatedDocuments("testResults", sessionId),
        getSessionRelatedDocuments("testAttempts", sessionId)
    ]);

    const relatedReferences = [
        ...resultRefs,
        ...attemptRefs,
        doc(db, "studentSessions", sessionId)
    ];

    if (session.accessCode) {
        relatedReferences.push(doc(db, "sessionAccess", session.accessCode));
    }

    const testIds = [
        ...new Set(
            (session.subjects || [])
                .map(item => item.testId)
                .filter(Boolean)
        )
    ];

    testIds.forEach(testId => {
        const documentId = `${sessionId}_${testId}`;

        relatedReferences.push(
            doc(db, "sessionTestCopies", documentId),
            doc(db, "sessionAnswerKeys", documentId)
        );
    });

    await deleteDocumentsInBatches(relatedReferences);

    const batch = writeBatch(db);
    batch.delete(sessionRef);
    await batch.commit();

    return {
        results: resultRefs.length,
        attempts: attemptRefs.length
    };
}

async function loadSessions() {
    sessionsList.innerHTML = '<p class="muted-text">Завантаження...</p>';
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
            sessionsList.innerHTML = '<p class="muted-text">Поки що тестування не створювалися.</p>';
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
                .map(item => item.selectionType === "optional"
                    ? `${item.subject} (на вибір)`
                    : item.subject)
                .join(", ");

            const plannedDate = formatTimestamp(session.plannedAt);

            return `
                <article class="session-card">
                    <div>
                        <h3>${escapeHTML(session.title || "Тестування")}</h3>
                        <p>Клас: ${escapeHTML(session.className || "—")}</p>
                        <p>Дата: ${escapeHTML(plannedDate)}</p>
                        <p>Предмети: ${escapeHTML(subjectNames || "—")}</p>
                        <p class="session-card-code">Код: ${escapeHTML(session.accessCode || "—")}</p>
                        <span class="session-card-status">
                            ${escapeHTML(statusLabels[session.status] || session.status || "Статус не вказано")}
                        </span>
                    </div>
                    <div class="session-card-actions">
                        <button type="button" class="delete-session-button" data-delete-session="${escapeHTML(session.id)}">
                            Видалити тестування
                        </button>
                    </div>
                </article>
            `;
        }).join("");
    } catch (error) {
        console.error("Помилка завантаження тестувань:", error);
        sessionsList.innerHTML = '<p class="muted-text">Не вдалося завантажити список тестувань. Перевірте правила Firestore.</p>';
    } finally {
        refreshSessionsButton.disabled = false;
    }
}

sessionsList.addEventListener("click", async event => {
    const button = event.target.closest("[data-delete-session]");
    if (!button) return;

    const sessionId = button.dataset.deleteSession;

    const confirmed = confirm(
        "УВАГА! Ви збираєтеся видалити тестування.\n\n" +
        "Разом із ним будуть видалені:\n" +
        "• результати учнів;\n" +
        "• спроби проходження;\n" +
        "• учнівські копії тестів;\n" +
        "• ключі правильних відповідей;\n" +
        "• запис призначення та код доступу.\n\n" +
        "Шаблони тестів, облікові записи учнів і класи залишаться.\n\n" +
        "Цю дію неможливо скасувати. Продовжити?"
    );

    if (!confirmed) return;

    button.disabled = true;
    button.textContent = "Видалення...";

    try {
        const deleted = await deleteSession(sessionId);

        alert(
            "Тестування успішно видалено.\n\n" +
            `Видалено результатів учнів: ${deleted.results}\n` +
            `Видалено спроб проходження: ${deleted.attempts}`
        );

        await loadSessions();
    } catch (error) {
        console.error("Помилка видалення тестування:", error);
        alert(
            "Не вдалося повністю видалити тестування.\n\n" +
            (error.message || "Перевірте правила Firestore.")
        );
        await loadSessions();
    }
});

refreshSessionsButton.addEventListener("click", loadSessions);

logoutButton.addEventListener("click", async () => {
    try {
        await signOut(auth);
        window.location.href = "../index.html";
    } catch (error) {
        console.error("Помилка виходу:", error);
        alert("Не вдалося вийти із системи.");
    }
});

onAuthStateChanged(auth, async user => {
    if (!user) {
        window.location.href = "../index.html";
        return;
    }

    try {
        const userSnapshot = await getDoc(doc(db, "users", user.uid));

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
        headerUserName.textContent = userData.fullName || "Адміністратор";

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
        showMessage("Не вдалося завантажити дані. Перевірте підключення до Firebase.");
    }
});
