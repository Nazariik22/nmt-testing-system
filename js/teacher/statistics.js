
import { auth, db } from "../config/firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import { collection, doc, getDoc, getDocs } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";
import { convertToNmtScore } from "../statistics/nmt-conversion-tables.js";

let currentUser = null;
let teacherProfile = null;
let teacherSubjects = [];
let allResults = [];
let filteredResults = [];
let subjectAverageChart = null;
let performanceLevelsChart = null;
let resultsTrendChart = null;

const elements = {
    activeStudentsCount: document.getElementById("activeStudentsCount"),
    resultsCount: document.getElementById("resultsCount"),
    averagePercent: document.getElementById("averagePercent"),
    subjectsCount: document.getElementById("subjectsCount"),
    subjectFilter: document.getElementById("subjectFilter"),
    studentSearch: document.getElementById("studentSearch"),
    statisticsTableBody: document.getElementById("statisticsTableBody"),
    emptyResults: document.getElementById("emptyResults"),
    visibleResultsCount: document.getElementById("visibleResultsCount"),
    trendStudentFilter: document.getElementById("trendStudentFilter"),
    trendSubjectFilter: document.getElementById("trendSubjectFilter"),
    studentHistoryPanel: document.getElementById("studentHistoryPanel"),
    historyStudentName: document.getElementById("historyStudentName"),
    historyStudentClass: document.getElementById("historyStudentClass"),
    studentHistoryBody: document.getElementById("studentHistoryBody"),
    emptyStudentHistory: document.getElementById("emptyStudentHistory"),
    closeStudentHistory: document.getElementById("closeStudentHistory")
};

function normalizeSubject(value) {
    return String(value || "").trim().toLocaleLowerCase("uk");
}

function getTimestampValue(value) {
    if (!value) return 0;
    if (typeof value.toMillis === "function") return value.toMillis();
    if (value instanceof Date) return value.getTime();
    if (typeof value.seconds === "number") return value.seconds * 1000;
    const parsed = new Date(value).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
}

function formatDate(value) {
    const timestamp = getTimestampValue(value);
    if (!timestamp) return "—";
    return new Date(timestamp).toLocaleDateString("uk-UA");
}

function getStudentName(result) {
    return result.studentName || result.fullName || result.studentFullName || result.studentId || "Невідомий учень";
}

function getNmtScore(subject, score, maxScore) {
    try {
        const result = convertToNmtScore(subject, score, maxScore);
        return typeof result === "number" && Number.isFinite(result) ? result : null;
    } catch (error) {
        console.warn("Не вдалося перевести результат у шкалу НМТ:", error);
        return null;
    }
}

function getPercent(score, maxScore) {
    if (!Number.isFinite(score) || !Number.isFinite(maxScore) || maxScore <= 0) return 0;
    return Math.round((score / maxScore) * 100);
}

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function showError(message) {
    console.error(message);
    if (elements.statisticsTableBody) {
        elements.statisticsTableBody.innerHTML = `<tr><td colspan="7">${escapeHtml(message)}</td></tr>`;
    }
}

async function loadTeacherProfile() {
    const profileRef = doc(db, "users", currentUser.uid);
    const profileSnapshot = await getDoc(profileRef);

    if (!profileSnapshot.exists()) {
        throw new Error("Профіль учителя не знайдено.");
    }

    teacherProfile = profileSnapshot.data();

    if (teacherProfile.role !== "teacher" || teacherProfile.isActive !== true) {
        throw new Error("Доступ до статистики дозволений лише активним учителям.");
    }

    teacherSubjects = Array.isArray(teacherProfile.subjects)
        ? teacherProfile.subjects.filter(subject => typeof subject === "string" && subject.trim())
        : [];

    if (!teacherSubjects.length) {
        throw new Error("У вашому профілі не призначено жодного предмета.");
    }
}


async function loadTeacherResults() {
    const snapshot = await getDocs(collection(db, "testResults"));
    const studentIds = [...new Set(
    snapshot.docs
        .map(item => item.data().studentId)
        .filter(Boolean)
)];

const studentNames = {};

await Promise.all(studentIds.map(async studentId => {
    const studentSnapshot = await getDoc(doc(db, "users", studentId));

    if (studentSnapshot.exists()) {
        const student = studentSnapshot.data();

        studentNames[studentId] =
            student.fullName ||
            [student.lastName, student.firstName].filter(Boolean).join(" ") ||
            student.username ||
            studentId;
    }
}));
    const allowedSubjects = new Set(teacherSubjects.map(normalizeSubject));
    const results = [];
    const diagnostics = {
        documents: snapshot.size,
        published: 0,
        withSubjects: 0,
        matchingSubject: 0,
        positiveResults: 0,
        rejectedStatus: 0,
        rejectedSubjects: 0,
        rejectedSubjectName: 0,
        rejectedScore: 0
    };

    console.log("Предмети в профілі вчителя:", teacherSubjects);
    console.log("Дозволені предмети після нормалізації:", [...allowedSubjects]);

    snapshot.forEach(documentSnapshot => {
        const data = documentSnapshot.data();

        if (data.status !== "published") {
            diagnostics.rejectedStatus++;
            console.log("Відкинуто через статус:", documentSnapshot.id, data.status);
            return;
        }

        diagnostics.published++;

        if (!Array.isArray(data.subjects)) {
            diagnostics.rejectedSubjects++;
            console.log("Немає масиву subjects:", documentSnapshot.id, data);
            return;
        }

        diagnostics.withSubjects++;

        data.subjects.forEach(subjectResult => {
            const subject = subjectResult.subject;
            const normalized = normalizeSubject(subject);

            if (!subject || !allowedSubjects.has(normalized)) {
                diagnostics.rejectedSubjectName++;
                console.log("Предмет не збігається:", {
                    documentId: documentSnapshot.id,
                    subjectFromResult: subject,
                    normalized,
                    allowed: [...allowedSubjects]
                });
                return;
            }

            diagnostics.matchingSubject++;

            const score = Number(subjectResult.score);
            const maxScore = Number(subjectResult.maxScore);

            if (!Number.isFinite(score) || !Number.isFinite(maxScore) || maxScore <= 0) {
                diagnostics.rejectedScore++;
                console.log("Некоректні бали:", subjectResult);
                return;
            }

            if (score <= 0) return;

            diagnostics.positiveResults++;

            const percent = getPercent(score, maxScore);

            results.push({
                id: documentSnapshot.id,
                studentId: data.studentId || "",
               studentName: data.studentName || studentNames[data.studentId] || data.studentId || "Невідомий учень",
                classId: data.classId || "",
                className: data.className || "—",
                sessionId: data.sessionId || "",
                sessionTitle: data.sessionTitle || "Тестування",
                subject,
                score,
                maxScore,
                percent,
                nmtScore: getNmtScore(subject, score, maxScore),
                completedAt: data.completedAt || data.scoredAt || null,
                timestamp: getTimestampValue(data.completedAt || data.scoredAt)
            });
        });
    });

    results.sort((a, b) => b.timestamp - a.timestamp);
    allResults = results;

    console.table(diagnostics);
    console.log("Завантажені результати:", results);
}

function fillSubjectFilters() {
    const subjects = [...new Set(teacherSubjects)].sort((a, b) => a.localeCompare(b, "uk"));

    const options = subjects.map(subject =>
        `<option value="${escapeHtml(subject)}">${escapeHtml(subject)}</option>`
    ).join("");

    elements.subjectFilter.innerHTML = `<option value="">Усі мої предмети</option>${options}`;
    elements.trendSubjectFilter.innerHTML = `<option value="">Усі мої предмети</option>${options}`;
}

function fillStudentFilter() {
    const studentsMap = new Map();

    allResults.forEach(result => {
        if (!result.studentId) return;
        if (!studentsMap.has(result.studentId)) {
            studentsMap.set(result.studentId, result.studentName);
        }
    });

    const students = [...studentsMap.entries()].sort((a, b) =>
        a[1].localeCompare(b[1], "uk")
    );

    elements.trendStudentFilter.innerHTML =
        `<option value="">Оберіть учня</option>` +
        students.map(([id, name]) =>
            `<option value="${escapeHtml(id)}">${escapeHtml(name)}</option>`
        ).join("");
}

function renderSummary(results) {
    const students = new Set(results.map(result => result.studentId).filter(Boolean));
    const average = results.length
        ? results.reduce((sum, result) => sum + result.percent, 0) / results.length
        : 0;

    elements.activeStudentsCount.textContent = students.size;
    elements.resultsCount.textContent = results.length;
    elements.averagePercent.textContent = `${Math.round(average)}%`;
    elements.subjectsCount.textContent = teacherSubjects.length;
}

function getFilteredResults() {
    const selectedSubject = normalizeSubject(elements.subjectFilter.value);
    const search = normalizeSubject(elements.studentSearch.value);

    return allResults.filter(result => {
        const subjectMatches = !selectedSubject || normalizeSubject(result.subject) === selectedSubject;
        const studentMatches = !search ||
            normalizeSubject(result.studentName).includes(search) ||
            normalizeSubject(result.studentId).includes(search);

        return subjectMatches && studentMatches;
    });
}

function renderTable(results) {
    filteredResults = results;

    elements.statisticsTableBody.innerHTML = "";
    elements.emptyResults.hidden = results.length > 0;
    elements.visibleResultsCount.textContent = `Показано результатів: ${results.length}`;

    results.forEach(result => {
        const row = document.createElement("tr");
        const nmtText = result.nmtScore === null ? "—" : result.nmtScore;

        row.innerHTML = `
            <td>
                <button type="button" class="student-name-button" data-student-id="${escapeHtml(result.studentId)}">
                    ${escapeHtml(result.studentName)}
                </button>
            </td>
            <td>${escapeHtml(result.className)}</td>
            <td>${escapeHtml(result.subject)}</td>
            <td>${result.score} / ${result.maxScore}</td>
            <td>${result.percent}%</td>
            <td>${nmtText}</td>
            <td>${formatDate(result.completedAt)}</td>
        `;

        elements.statisticsTableBody.appendChild(row);
    });
}

function renderSubjectAverageChart(results) {
    const canvas = document.getElementById("subjectAverageChart");
    if (!canvas) return;

    const grouped = new Map();

    results.forEach(result => {
        if (!grouped.has(result.subject)) grouped.set(result.subject, []);
        grouped.get(result.subject).push(result.percent);
    });

    const labels = [...grouped.keys()];
    const values = labels.map(subject => {
        const scores = grouped.get(subject);
        return Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length);
    });

    if (subjectAverageChart) subjectAverageChart.destroy();

    subjectAverageChart = new Chart(canvas, {
        type: "bar",
        data: {
            labels,
            datasets: [{
                label: "Середній результат, %",
                data: values,
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    beginAtZero: true,
                    max: 100,
                    ticks: { callback: value => `${value}%` }
                }
            },
            plugins: {
                legend: { display: false }
            }
        }
    });
}

function renderPerformanceLevelsChart(results) {
    const canvas = document.getElementById("performanceLevelsChart");
    if (!canvas) return;

    const levels = [0, 0, 0, 0];

    results.forEach(result => {
        if (result.percent < 50) levels[0]++;
        else if (result.percent < 70) levels[1]++;
        else if (result.percent < 90) levels[2]++;
        else levels[3]++;
    });

    if (performanceLevelsChart) performanceLevelsChart.destroy();

    performanceLevelsChart = new Chart(canvas, {
        type: "doughnut",
        data: {
            labels: ["Менше 50%", "50–69%", "70–89%", "90–100%"],
            datasets: [{
                data: levels,
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false
        }
    });
}

function renderTrendChart() {
    const canvas = document.getElementById("resultsTrendChart");
    if (!canvas) return;

    const studentId = elements.trendStudentFilter.value;
    const subject = normalizeSubject(elements.trendSubjectFilter.value);

    let results = allResults.filter(result => result.studentId === studentId);

    if (subject) {
        results = results.filter(result => normalizeSubject(result.subject) === subject);
    }

    results.sort((a, b) => a.timestamp - b.timestamp);

    if (resultsTrendChart) resultsTrendChart.destroy();

    resultsTrendChart = new Chart(canvas, {
        type: "line",
        data: {
            labels: results.map(result =>
                `${formatDate(result.completedAt)} — ${result.subject}`
            ),
            datasets: [{
                label: "Результат, %",
                data: results.map(result => result.percent),
                tension: 0.25,
                fill: false
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    beginAtZero: true,
                    max: 100,
                    ticks: { callback: value => `${value}%` }
                }
            }
        }
    });
}

function renderAll() {
    const results = getFilteredResults();
    renderSummary(allResults);
    renderTable(results);
    renderSubjectAverageChart(allResults);
    renderPerformanceLevelsChart(allResults);
    renderTrendChart();
}

function openStudentHistory(studentId) {
    const studentResults = allResults
        .filter(result => result.studentId === studentId)
        .sort((a, b) => b.timestamp - a.timestamp);

    if (!studentResults.length) return;

    const student = studentResults[0];

    elements.historyStudentName.textContent = student.studentName;
    elements.historyStudentClass.textContent = student.className;
    elements.studentHistoryBody.innerHTML = "";
    elements.emptyStudentHistory.hidden = studentResults.length > 0;

    studentResults.forEach(result => {
        const row = document.createElement("tr");

        row.innerHTML = `
            <td>${formatDate(result.completedAt)}</td>
            <td>${escapeHtml(result.sessionTitle)}</td>
            <td>${escapeHtml(result.subject)}</td>
            <td>${result.score} / ${result.maxScore}</td>
            <td>${result.percent}%</td>
            <td>${result.nmtScore === null ? "—" : result.nmtScore}</td>
        `;

        elements.studentHistoryBody.appendChild(row);
    });

    elements.studentHistoryPanel.hidden = false;
    elements.studentHistoryPanel.scrollIntoView({ behavior: "smooth", block: "start" });
}

function setupEvents() {
    elements.subjectFilter.addEventListener("change", renderAll);
    elements.studentSearch.addEventListener("input", renderAll);
    elements.trendStudentFilter.addEventListener("change", renderTrendChart);
    elements.trendSubjectFilter.addEventListener("change", renderTrendChart);

    elements.statisticsTableBody.addEventListener("click", event => {
        const button = event.target.closest("[data-student-id]");
        if (!button) return;
        openStudentHistory(button.dataset.studentId);
    });

    elements.closeStudentHistory.addEventListener("click", () => {
        elements.studentHistoryPanel.hidden = true;
    });
}

async function initializeStatistics() {
    try {
        await loadTeacherProfile();
        await loadTeacherResults();
        fillSubjectFilters();
        fillStudentFilter();
        setupEvents();
        renderAll();
    } catch (error) {
        showError(error.message || "Не вдалося завантажити статистику.");
    }
}

onAuthStateChanged(auth, async user => {
    if (!user) {
        window.location.href = "../login.html";
        return;
    }

    currentUser = user;
    await initializeStatistics();
});
