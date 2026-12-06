
import { auth, db } from "../config/firebase.js";
import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import {
    doc,
    getDoc,
    collection,
    getDocs,
    query,
    where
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
const sessionsList = document.getElementById("sessions-list");
const sessionsEmpty = document.getElementById("sessions-empty");
const resultsList = document.getElementById("results-list");
const resultsEmpty = document.getElementById("results-empty");

const studentResults = new Map();

function goToLogin() {
    window.location.replace("../index.html");
}

function getInitial(name) {
    return name ? name.trim().charAt(0).toUpperCase() : "У";
}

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

async function getStudentClass(classId) {
    if (!classId) return "Клас не призначено";

    try {
        const classSnapshot = await getDoc(doc(db, "classes", classId));

        if (!classSnapshot.exists()) return "Клас не знайдено";

        const classData = classSnapshot.data();

        if (classData.isActive === false) return "Клас неактивний";

        return classData.name || "Клас не вказано";
    } catch (error) {
        console.error("Помилка завантаження класу:", error);
        return "Не вдалося завантажити клас";
    }
}

function formatDate(timestamp) {
    if (!timestamp) return "Дату не визначено";

    const date = timestamp.toDate
        ? timestamp.toDate()
        : new Date(timestamp);

    if (Number.isNaN(date.getTime())) return "Дату не визначено";

    return new Intl.DateTimeFormat("uk-UA", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    }).format(date);
}

function getTimestampValue(timestamp) {
    if (!timestamp) return 0;

    if (timestamp.toMillis) return timestamp.toMillis();

    const date = new Date(timestamp);

    return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

function getSubjectNames(session) {
    if (Array.isArray(session.subjects) && session.subjects.length > 0) {
        return session.subjects.map(item =>
            typeof item === "string"
                ? item
                : item.subject || item.title || "Предмет"
        );
    }

    if (Array.isArray(session.blocks)) {
        return session.blocks.flatMap(block =>
            (block.tests || []).map(test => test.subject || test.title)
        );
    }

    return [];
}

function createSessionCard(session, sessionId) {
    const card = document.createElement("article");
    card.className = "testing-card";

    const title = document.createElement("h3");
    title.textContent = session.title || "Тестування";

    const date = document.createElement("p");
    date.className = "testing-card-date";
    date.textContent = `Дата проведення: ${formatDate(session.plannedAt)}`;

    const subjects = document.createElement("p");
    subjects.className = "testing-card-subjects";

    const subjectNames = getSubjectNames(session);

    subjects.textContent = subjectNames.length
        ? `Предмети: ${subjectNames.join(", ")}`
        : "Предмети: інформація уточнюється";

    const status = document.createElement("span");
    status.className = "testing-card-status";

    const statusLabels = {
        scheduled: "Заплановано",
        active: "Доступне",
        completed: "Завершено",
        cancelled: "Скасовано"
    };

    status.textContent = statusLabels[session.status] || "Призначено";

    const button = document.createElement("a");
    button.className = "testing-card-button";
    button.href = `session-entry.html?sessionId=${encodeURIComponent(sessionId)}`;
    button.textContent = "Відкрити тестування";

    if (session.status === "completed" || session.status === "cancelled") {
        button.classList.add("disabled");
        button.setAttribute("aria-disabled", "true");
        button.removeAttribute("href");
    }

    card.append(title, date, subjects, status, button);

    return card;
}

async function loadStudentSessions(classId) {
    sessionsList.innerHTML = "";

    if (!classId) {
        sessionsEmpty.style.display = "block";
        return;
    }

    try {
        const sessionsQuery = query(
            collection(db, "studentSessions"),
            where("classId", "==", classId)
        );

        const snapshot = await getDocs(sessionsQuery);
        const sessions = [];

        snapshot.forEach(documentSnapshot => {
            sessions.push({
                id: documentSnapshot.id,
                ...documentSnapshot.data()
            });
        });

        sessions.sort((a, b) =>
            getTimestampValue(a.plannedAt) - getTimestampValue(b.plannedAt)
        );

        if (sessions.length === 0) {
            sessionsEmpty.style.display = "block";
            return;
        }

        sessionsEmpty.style.display = "none";

        sessions.forEach(session => {
            sessionsList.appendChild(
                createSessionCard(session, session.id)
            );
        });
    } catch (error) {
        console.error("Помилка завантаження тестувань:", error);

        sessionsEmpty.style.display = "block";
        sessionsEmpty.innerHTML = `
            <div class="empty-icon">!</div>
            <h3>Не вдалося завантажити тестування</h3>
            <p>Спробуйте оновити сторінку або зверніться до адміністратора.</p>
        `;
    }
}

function createResultCard(result) {
    const card = document.createElement("article");
    card.className = "result-card";

    const header = document.createElement("div");
    header.className = "result-card-header";

    const info = document.createElement("div");

    const title = document.createElement("h3");
    title.textContent = result.sessionTitle || "Тестування";

    const date = document.createElement("p");
    date.className = "result-date";
    date.textContent = `Завершено: ${formatDate(result.completedAt)}`;

    info.append(title, date);

    const status = document.createElement("span");
    status.className = "result-status";
    status.textContent = "Опубліковано";

    header.append(info, status);

    const subjectsList = document.createElement("div");
    subjectsList.className = "result-subjects";

    (Array.isArray(result.subjects) ? result.subjects : []).forEach(item => {
        const subjectRow = document.createElement("div");
        subjectRow.className = "result-subject";

        const subjectName = document.createElement("span");
        subjectName.textContent = item.subject || item.title || "Предмет";

        const subjectScore = document.createElement("strong");
        subjectScore.textContent =
            `${Number(item.score) || 0} / ${Number(item.maxScore) || 0} балів`;

        subjectRow.append(subjectName, subjectScore);
        subjectsList.appendChild(subjectRow);
    });

    const total = document.createElement("div");
    total.className = "result-total";

    const totalLabel = document.createElement("span");
    totalLabel.textContent = "Загальний результат";

    const totalScore = document.createElement("strong");
    totalScore.textContent =
        `${Number(result.totalScore) || 0} / ${Number(result.totalMaxScore) || 0} балів`;

    total.append(totalLabel, totalScore);

    card.append(header, subjectsList, total);

    if (typeof result.averagePercent === "number") {
        const percentage = document.createElement("p");
        percentage.className = "result-percentage";
        percentage.textContent = `Виконано: ${Math.round(result.averagePercent)}%`;

        card.appendChild(percentage);
    }

    return card;
}

function resultEscape(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function getQuestionTypeName(type) {
    const names = {
        single: "Одна правильна відповідь",
        cloze: "Заповнення пропусків",
        matching: "Встановлення відповідності",
        sequence: "Встановлення послідовності",
        select3: "Вибір трьох відповідей",
        multiple: "Вибір кількох відповідей",
        biologyGroups: "Завдання з біологічними групами",
        short: "Коротка відповідь"
    };

    return names[type] || "Завдання";
}

function renderResultImages(images) {
    if (!Array.isArray(images)) return "";

    return images.map(image => {
        const url = typeof image === "string" ? image : image?.url;

        if (typeof url !== "string" || !/^https?:\/\//i.test(url)) {
            return "";
        }

        return `
            <img
                class="result-question-image"
                src="${resultEscape(url)}"
                alt="Зображення до завдання"
                loading="lazy"
            >
        `;
    }).join("");
}

function renderQuestionDetails(item) {
    const details = item.details;

    if (!details) {
        return `
            <div class="result-detail-unavailable">
                Детальна інформація для цього завдання не зберігалася.
            </div>
        `;
    }

    const score = Number(item.score || 0);
    const maxScore = Number(item.maxScore || 0);
    const isFullyCorrect = maxScore > 0 && score === maxScore;

    let answerHTML = "";

    if (details.type === "single" || details.type === "cloze") {
        const options = details.options || [];

        answerHTML = `
            <div class="result-answer-list">
                ${options.map((option, index) => {
                    const isCorrect =
                        details.correctIndex !== null &&
                        details.correctIndex !== undefined &&
                        Number(details.correctIndex) === index;

                    const isSelected =
                        details.selectedIndex !== null &&
                        details.selectedIndex !== undefined &&
                        Number(details.selectedIndex) === index;

                    return `
                        <div class="result-answer-option
                            ${isCorrect ? "correct" : ""}
                            ${isSelected && !isCorrect ? "incorrect" : ""}">
                            <span>${String.fromCharCode(65 + index)}.</span>
                            <span>${resultEscape(option)}</span>
                            ${isCorrect ? "<strong>Правильна відповідь</strong>" : ""}
                            ${isSelected ? "<strong>Ваша відповідь</strong>" : ""}
                        </div>
                    `;
                }).join("")}
            </div>
        `;
    }

    if (details.type === "matching") {
        answerHTML = `
            <div class="result-matching-list">
                ${(details.pairs || []).map(pair => {
                    const hasStudentAnswer =
                        pair.studentIndex !== null &&
                        pair.studentIndex !== undefined;

                    const isCorrect =
                        hasStudentAnswer &&
                        Number(pair.studentIndex) === Number(pair.correctIndex);

                    return `
                        <div class="result-matching-row ${isCorrect ? "correct" : "incorrect"}">
                            <div>
                                <strong>${resultEscape(pair.leftText)}</strong>
                                <span>Ваша відповідь: ${
                                    pair.studentText
                                        ? resultEscape(pair.studentText)
                                        : "Не обрано"
                                }</span>
                            </div>
                            <div>
                                <span>Правильно: ${resultEscape(pair.correctText || "—")}</span>
                                <strong>${isCorrect ? "Зараховано" : "Не зараховано"}</strong>
                            </div>
                        </div>
                    `;
                }).join("")}
            </div>
        `;
    }

    if (details.type === "sequence") {
        answerHTML = `
            <div class="result-sequence-list">
                ${(details.items || []).map(sequenceItem => {
                    const hasStudentPosition =
                        sequenceItem.studentPosition !== null &&
                        sequenceItem.studentPosition !== undefined;

                    const isCorrect =
                        hasStudentPosition &&
                        Number(sequenceItem.studentPosition) ===
                        Number(sequenceItem.correctPosition);

                    return `
                        <div class="result-sequence-row ${isCorrect ? "correct" : "incorrect"}">
                            <span>${resultEscape(sequenceItem.text)}</span>
                            <span>Ваша позиція: ${sequenceItem.studentPosition ?? "—"}</span>
                            <span>Правильна: ${sequenceItem.correctPosition ?? "—"}</span>
                        </div>
                    `;
                }).join("")}
            </div>
        `;
    }

    if (details.type === "biologyGroups") {
        if (Array.isArray(details.groups)) {
            answerHTML = `
                <div class="result-biology-list">
                    ${details.groups.map((group, index) => {
                        const selected = group.studentIndex;
                        const correctIndex = group.correctIndex;

                        const isCorrect =
                            selected !== null &&
                            selected !== undefined &&
                            Number(selected) === Number(correctIndex);

                        return `
                            <div class="result-biology-group">
                                <strong>Група ${index + 1}</strong>
                                <p>Ваша відповідь: ${
                                    selected !== null &&
                                    selected !== undefined &&
                                    group.options?.[selected] !== undefined
                                        ? resultEscape(group.options[selected])
                                        : "Не обрано"
                                }</p>
                                <p>Правильна відповідь: ${
                                    group.options?.[correctIndex] !== undefined
                                        ? resultEscape(group.options[correctIndex])
                                        : "—"
                                }</p>
                                <span class="${isCorrect ? "correct-text" : "incorrect-text"}">
                                    ${isCorrect ? "Зараховано" : "Не зараховано"}
                                </span>
                            </div>
                        `;
                    }).join("")}
                </div>
            `;
        } else {
            const options = details.options || [];
            const selectedIndex = details.studentIndex;
            const correctIndex = details.correctIndex;

            answerHTML = `
                <div class="result-answer-list">
                    ${options.map((option, index) => {
                        const isCorrect =
                            correctIndex !== null &&
                            correctIndex !== undefined &&
                            Number(correctIndex) === index;

                        const isSelected =
                            selectedIndex !== null &&
                            selectedIndex !== undefined &&
                            Number(selectedIndex) === index;

                        return `
                            <div class="result-answer-option
                                ${isCorrect ? "correct" : ""}
                                ${isSelected && !isCorrect ? "incorrect" : ""}">
                                <span>${String.fromCharCode(65 + index)}.</span>
                                <span>${resultEscape(option)}</span>
                                ${isCorrect ? "<strong>Правильна відповідь</strong>" : ""}
                                ${isSelected ? "<strong>Ваша відповідь</strong>" : ""}
                            </div>
                        `;
                    }).join("")}
                </div>
            `;
        }
    }

    if (details.type === "select3" || details.type === "multiple") {
        const correctIndices = details.correctIndices || [];
        const selectedIndices = details.selectedIndices || [];

        answerHTML = `
            <div class="result-answer-list">
                ${(details.options || []).map((option, index) => {
                    const isCorrect = correctIndices.some(
                        value => Number(value) === index
                    );

                    const isSelected = selectedIndices.some(
                        value => Number(value) === index
                    );

                    return `
                        <div class="result-answer-option
                            ${isCorrect ? "correct" : ""}
                            ${isSelected && !isCorrect ? "incorrect" : ""}">
                            <span>${String.fromCharCode(65 + index)}.</span>
                            <span>${resultEscape(option)}</span>
                            ${isCorrect ? "<strong>Правильна відповідь</strong>" : ""}
                            ${isSelected ? "<strong>Ваша відповідь</strong>" : ""}
                        </div>
                    `;
                }).join("")}
            </div>
        `;
    }

    if (details.type === "short") {
        const studentAnswer = details.studentAnswer ?? "";
        const correctAnswer = details.correctAnswer ?? "";
        const isCorrect = score === maxScore;

        answerHTML = `
            <div class="result-short-answer">
                <p>
                    <span>Ваша відповідь</span>
                    <strong>${resultEscape(studentAnswer || "Не відповіли")}</strong>
                </p>
                <p>
                    <span>Правильна відповідь</span>
                    <strong>${resultEscape(correctAnswer)}</strong>
                </p>
                <span class="${isCorrect ? "correct-text" : "incorrect-text"}">
                    ${isCorrect ? "Правильно" : "Неправильно"}
                </span>
            </div>
        `;
    }

    return `
        <article class="result-question-detail">
            <div class="result-question-heading">
                <div>
                    <span>Завдання ${resultEscape(item.questionNumber)}</span>
                    <h4>${getQuestionTypeName(details.type)}</h4>
                </div>
                <strong class="${isFullyCorrect ? "correct-text" : "score-text"}">
                    ${score} / ${maxScore} балів
                </strong>
            </div>

            <p class="result-question-prompt">
                ${resultEscape(details.prompt || "Текст завдання відсутній")}
            </p>

            <div class="result-question-images">
                ${renderResultImages(details.images)}
            </div>

            ${answerHTML}
        </article>
    `;
}

function closeResultDetails() {
    const modal = document.getElementById("result-details-modal");

    if (modal) {
        modal.classList.remove("is-visible");
    }

    document.body.classList.remove("result-modal-open");
}

function openResultDetails(result) {
    let modal = document.getElementById("result-details-modal");

    if (!modal) {
        modal = document.createElement("div");
        modal.id = "result-details-modal";
        modal.className = "result-details-modal";

        modal.innerHTML = `
            <div class="result-details-window">
                <div class="result-details-header">
                    <div>
                        <h2 id="result-details-title">Детальні результати</h2>
                        <p id="result-details-subtitle"></p>
                    </div>
                    <button
                        type="button"
                        class="result-details-close"
                        aria-label="Закрити"
                    >×</button>
                </div>
                <div id="result-details-content"></div>
            </div>
        `;

        document.body.appendChild(modal);

        modal.querySelector(".result-details-close").addEventListener(
            "click",
            closeResultDetails
        );

        modal.addEventListener("click", event => {
            if (event.target === modal) {
                closeResultDetails();
            }
        });
    }

    const title = modal.querySelector("#result-details-title");
    const subtitle = modal.querySelector("#result-details-subtitle");
    const content = modal.querySelector("#result-details-content");

    title.textContent = result.sessionTitle || "Результати тестування";

    subtitle.textContent =
        `${result.totalScore ?? 0} із ${result.totalMaxScore ?? 0} балів`;

    content.innerHTML = (result.subjects || []).map(subject => `
        <section class="result-details-subject">
            <div class="result-details-subject-heading">
                <h3>${resultEscape(subject.subject || subject.title)}</h3>
                <strong>
                    ${Number(subject.score) || 0} /
                    ${Number(subject.maxScore) || 0} балів
                </strong>
            </div>

            ${(subject.questionResults || []).length
                ? subject.questionResults.map(renderQuestionDetails).join("")
                : `<p class="result-detail-unavailable">Деталізація завдань відсутня.</p>`
            }
        </section>
    `).join("");

    modal.classList.add("is-visible");
    document.body.classList.add("result-modal-open");
}

async function loadStudentResults(studentId) {
    resultsList.innerHTML = "";
    resultsEmpty.style.display = "none";
    studentResults.clear();

    try {
        const resultsQuery = query(
            collection(db, "testResults"),
            where("studentId", "==", studentId),
            where("status", "==", "published")
        );

        const snapshot = await getDocs(resultsQuery);
        const results = [];

        snapshot.forEach(documentSnapshot => {
            const result = documentSnapshot.data();

            results.push({
                ...result,
                id: documentSnapshot.id
            });
        });

        results.sort((a, b) =>
            getTimestampValue(b.completedAt) -
            getTimestampValue(a.completedAt)
        );

        if (results.length === 0) {
            resultsEmpty.style.display = "block";
            return;
        }

        resultsEmpty.style.display = "none";

        results.forEach(result => {
            const resultId = result.id ||
                `${result.sessionId}_${result.studentId}`;

            studentResults.set(resultId, result);

            const card = createResultCard(result);

            const button = document.createElement("button");
            button.type = "button";
            button.className = "result-details-button";
            button.textContent = "Переглянути відповіді";
            button.dataset.resultId = resultId;

            card.appendChild(button);
            resultsList.appendChild(card);
        });
    } catch (error) {
        console.error("Помилка завантаження результатів:", error);

        resultsEmpty.style.display = "block";
        resultsEmpty.innerHTML = `
            <div class="empty-icon">!</div>
            <h3>Не вдалося завантажити результати</h3>
            <p>Спробуйте оновити сторінку або зверніться до адміністратора.</p>
        `;
    }
}

resultsList.addEventListener("click", event => {
    const button = event.target.closest("[data-result-id]");

    if (!button) return;

    const result = studentResults.get(button.dataset.resultId);

    if (result) {
        openResultDetails(result);
    }
});

document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        closeResultDetails();
    }
});

onAuthStateChanged(auth, async user => {
    if (!user) {
        goToLogin();
        return;
    }

    try {
        const userSnapshot = await getDoc(doc(db, "users", user.uid));

        if (!userSnapshot.exists()) {
            alert("Профіль користувача не знайдено.");
            await signOut(auth);
            goToLogin();
            return;
        }

        const profile = userSnapshot.data();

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

        if (profile.isActive !== true) {
            alert("Ваш обліковий запис деактивовано. Зверніться до адміністратора.");
            await signOut(auth);
            goToLogin();
            return;
        }

        const className = await getStudentClass(profile.classId);

        displayStudentData(profile, className);

        await loadStudentSessions(profile.classId);
        await loadStudentResults(user.uid);

        loadingElement.style.display = "none";
    } catch (error) {
        console.error("Помилка завантаження кабінету:", error);

        alert("Не вдалося завантажити кабінет. Спробуйте увійти ще раз.");

        await signOut(auth);
        goToLogin();
    }
});

logoutButton.addEventListener("click", async () => {
    try {
        await signOut(auth);
        goToLogin();
    } catch (error) {
        console.error("Помилка виходу:", error);
        alert("Не вдалося вийти із системи.");
    }
});
