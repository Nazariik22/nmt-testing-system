
import { auth, db } from "../config/firebase.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
    doc,
    getDoc
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

import {
    loadAdminStatisticsData,
    getAvailableSubjects
} from "../statistics/statistics-data.js";

import {
    getNmtTable,
    getNmtCompatibility,
    convertToNmtScore
} from "../statistics/nmt-conversion-tables.js";

const $ = id => document.getElementById(id);

const activeStudentsCount = $("activeStudentsCount");
const classesCount = $("classesCount");
const resultsCount = $("resultsCount");
const subjectsCount = $("subjectsCount");

const classFilter = $("classFilter");
const subjectFilter = $("subjectFilter");
const studentSearch = $("studentSearch");
const resetFilters = $("resetFilters");

const statisticsTableBody = $("statisticsTableBody");
const statisticsContent = $("statisticsContent");
const emptyResults = $("emptyResults");
const visibleResultsCount = $("visibleResultsCount");

const studentHistoryPanel = $("studentHistoryPanel");
const historyStudentName = $("historyStudentName");
const historyStudentClass = $("historyStudentClass");
const studentHistoryBody = $("studentHistoryBody");
const emptyStudentHistory = $("emptyStudentHistory");
const closeStudentHistory = $("closeStudentHistory");

const nmtSubjectFilter = $("nmtSubjectFilter");
const levelSubjectFilter = $("levelSubjectFilter");
const trendStudentFilter = $("trendStudentFilter");
const trendSubjectFilter = $("trendSubjectFilter");
const testSessionFilter = $("testSessionFilter");

let statisticsData = null;
let chartInstances = {};

const COLORS = {
    blue: "#4778d0",
    green: "#35a477",
    orange: "#e6a23c",
    red: "#d9534f",
    purple: "#9274c7",
    grey: "#aab3c2",
    grid: "#e9edf3",
    text: "#68758a"
};

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[character]);
}

function formatDate(timestamp) {
    if (!timestamp) return "—";

    return new Date(timestamp).toLocaleDateString("uk-UA", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
    });
}

function formatScore(score) {
    return Number.isInteger(score)
        ? String(score)
        : Number(score).toFixed(2).replace(".", ",");
}

function getNmtInfo(result) {
    const score = Number(result.score);
    const maxScore = Number(result.maxScore);
    const table = getNmtTable(result.subject);

    if (score === 0) {
        return {
            status: "zero",
            score: null,
            table,
            reason: "Нульовий результат"
        };
    }

    if (!table) {
        return {
            status: "unsupported",
            score: null,
            table: null,
            reason: "Для предмета немає таблиці НМТ"
        };
    }

    const compatibility = getNmtCompatibility(result.subject, maxScore);

    if (!compatibility.compatible) {
        return {
            status: "incompatible",
            score: null,
            table,
            reason: compatibility.reason
        };
    }

    if (score < table.minScore) {
        return {
            status: "below-threshold",
            score: null,
            table,
            reason: `Не подолано поріг ${table.minScore} тестових балів`
        };
    }

    const nmtScore = convertToNmtScore(
        result.subject,
        score,
        maxScore
    );

    if (nmtScore === null) {
        return {
            status: "invalid",
            score: null,
            table,
            reason: "Не вдалося виконати конвертацію"
        };
    }

    return {
        status: "valid",
        score: nmtScore,
        table,
        reason: ""
    };
}

function getNmtDisplay(result) {
    const info = getNmtInfo(result);

    if (info.status === "valid") {
        return `<strong class="nmt-score">${info.score}</strong>`;
    }

    if (info.status === "zero") {
        return `<span class="nmt-status nmt-zero">0 балів</span>`;
    }

    if (info.status === "below-threshold") {
        return `<span class="nmt-status nmt-critical" title="${escapeHtml(info.reason)}">Нижче порога</span>`;
    }

    if (info.status === "incompatible") {
        return `<span class="nmt-status nmt-incompatible" title="${escapeHtml(info.reason)}">Несумісна шкала</span>`;
    }

    return `<span class="nmt-status">—</span>`;
}

function getNmtRowClass(result) {
    const info = getNmtInfo(result);

    if (info.status === "below-threshold") return "result-critical";
    if (info.status === "zero") return "result-zero";

    return "";
}

function getPercent(result) {
    const score = Number(result.score);
    const maxScore = Number(result.maxScore);

    if (!Number.isFinite(score) || !Number.isFinite(maxScore) || maxScore <= 0) {
        return null;
    }

    return Math.max(0, Math.min(100, score / maxScore * 100));
}

function getFilteredResults() {
    if (!statisticsData) return [];

    let results = [...statisticsData.latestResults];

    const selectedClass = classFilter?.value || "";
    const selectedSubject = subjectFilter?.value || "";
    const search = studentSearch?.value.trim().toLowerCase() || "";

    if (selectedClass) {
        results = results.filter(item => item.classId === selectedClass);
    }

    if (selectedSubject) {
        results = results.filter(item => item.subjectKey === selectedSubject);
    }

    if (search) {
        results = results.filter(item =>
            item.studentName.toLowerCase().includes(search)
        );
    }

    return results;
}

function getFilteredAttempts() {
    if (!statisticsData) return [];

    let attempts = [...statisticsData.attempts];

    const selectedClass = classFilter?.value || "";
    const selectedSubject = subjectFilter?.value || "";
    const search = studentSearch?.value.trim().toLowerCase() || "";

    if (selectedClass) {
        attempts = attempts.filter(item => item.classId === selectedClass);
    }

    if (selectedSubject) {
        attempts = attempts.filter(item => item.subjectKey === selectedSubject);
    }

    if (search) {
        attempts = attempts.filter(item =>
            item.studentName.toLowerCase().includes(search)
        );
    }

    return attempts;
}

function chartBaseOptions() {
    return {
        responsive: true,
        maintainAspectRatio: false,
        animation: {
            duration: 400
        },
        plugins: {
            legend: {
                labels: {
                    color: COLORS.text,
                    usePointStyle: true,
                    boxWidth: 9,
                    padding: 16,
                    font: {
                        size: 11
                    }
                }
            },
            tooltip: {
                backgroundColor: "#202b3d",
                padding: 11
            }
        },
        scales: {
            x: {
                grid: {
                    display: false
                },
                ticks: {
                    color: COLORS.text
                }
            },
            y: {
                beginAtZero: true,
                grid: {
                    color: COLORS.grid
                },
                ticks: {
                    color: COLORS.text
                }
            }
        }
    };
}

function drawChart(id, config) {
    const canvas = $(id);

    if (!canvas || typeof Chart === "undefined") return;

    if (chartInstances[id]) {
        chartInstances[id].destroy();
    }

    chartInstances[id] = new Chart(canvas, config);
}

function showChartNote(id, message) {
    const element = $(id);

    if (element) {
        element.textContent = message || "";
        element.hidden = !message;
    }
}

function renderSubjectAverageChart(results) {
    const grouped = new Map();

    results.forEach(result => {
        const percent = getPercent(result);
        if (percent === null) return;

        if (!grouped.has(result.subjectKey)) {
            grouped.set(result.subjectKey, {
                name: result.subject,
                total: 0,
                count: 0
            });
        }

        const item = grouped.get(result.subjectKey);
        item.total += percent;
        item.count++;
    });

    const entries = Array.from(grouped.values())
        .map(item => ({
            name: item.name,
            average: item.total / item.count
        }))
        .sort((a, b) => b.average - a.average);

    drawChart("subjectAverageChart", {
        type: "bar",
        data: {
            labels: entries.map(item => item.name),
            datasets: [{
                label: "Середній результат",
                data: entries.map(item => Number(item.average.toFixed(1))),
                backgroundColor: COLORS.blue,
                borderRadius: 5,
                maxBarThickness: 55
            }]
        },
        options: {
            ...chartBaseOptions(),
            scales: {
                x: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        color: COLORS.text,
                        maxRotation: 35,
                        minRotation: 0
                    }
                },
                y: {
                    beginAtZero: true,
                    max: 100,
                    grid: {
                        color: COLORS.grid
                    },
                    ticks: {
                        color: COLORS.text,
                        callback: value => `${value}%`
                    }
                }
            },
            plugins: {
                ...chartBaseOptions().plugins,
                legend: {
                    display: false
                },
                tooltip: {
                    callbacks: {
                        label: context => `Середній результат: ${context.parsed.y.toFixed(1)}%`
                    }
                }
            }
        }
    });
}

function fillNmtSubjectFilter() {
    if (!nmtSubjectFilter || !statisticsData) return;

    const current = nmtSubjectFilter.value;
    const subjects = getAvailableSubjects(statisticsData.latestResults);

    nmtSubjectFilter.innerHTML = `<option value="">Оберіть предмет</option>`;

    subjects.forEach(subject => {
        const compatible = statisticsData.latestResults.some(result =>
            result.subjectKey === subject.key &&
            getNmtInfo(result).status === "valid"
        );

        if (!compatible) return;

        const option = document.createElement("option");
        option.value = subject.key;
        option.textContent = subject.name;
        nmtSubjectFilter.appendChild(option);
    });

    if ([...nmtSubjectFilter.options].some(option => option.value === current)) {
        nmtSubjectFilter.value = current;
    } else if (nmtSubjectFilter.options.length > 1) {
        nmtSubjectFilter.selectedIndex = 1;
    }
}

function renderNmtDistributionChart(results) {
    const selectedSubject = nmtSubjectFilter?.value || "";

    if (!selectedSubject) {
        drawChart("nmtDistributionChart", {
            type: "bar",
            data: {
                labels: [],
                datasets: [{
                    label: "Кількість учнів",
                    data: []
                }]
            },
            options: chartBaseOptions()
        });

        showChartNote("nmtChartNote", "Оберіть предмет, щоб переглянути розподіл балів НМТ.");
        return;
    }

    const ranges = [
        { label: "100–119", min: 100, max: 119 },
        { label: "120–139", min: 120, max: 139 },
        { label: "140–159", min: 140, max: 159 },
        { label: "160–179", min: 160, max: 179 },
        { label: "180–200", min: 180, max: 200 }
    ];

    const validResults = results.filter(result =>
        result.subjectKey === selectedSubject &&
        getNmtInfo(result).status === "valid"
    );

    const values = ranges.map(range =>
        validResults.filter(result => {
            const score = getNmtInfo(result).score;
            return score >= range.min && score <= range.max;
        }).length
    );

    const subjectName = validResults[0]?.subject || "";

    drawChart("nmtDistributionChart", {
        type: "bar",
        data: {
            labels: ranges.map(range => range.label),
            datasets: [{
                label: "Кількість учнів",
                data: values,
                backgroundColor: [
                    "#d96b65",
                    "#e6a23c",
                    "#6f9bdc",
                    "#35a477",
                    "#9274c7"
                ],
                borderRadius: 5,
                maxBarThickness: 45
            }]
        },
        options: {
            ...chartBaseOptions(),
            plugins: {
                ...chartBaseOptions().plugins,
                legend: {
                    display: false
                }
            }
        }
    });

    showChartNote(
        "nmtChartNote",
        `${subjectName}: у діаграмі враховано ${validResults.length} учнів з конвертованим результатом НМТ.`
    );
}

function fillLevelSubjectFilter() {
    if (!levelSubjectFilter || !statisticsData) return;

    const current = levelSubjectFilter.value;
    const subjects = getAvailableSubjects(statisticsData.latestResults);

    levelSubjectFilter.innerHTML = `<option value="">Усі предмети</option>`;

    subjects.forEach(subject => {
        const option = document.createElement("option");
        option.value = subject.key;
        option.textContent = subject.name;
        levelSubjectFilter.appendChild(option);
    });

    levelSubjectFilter.value = current;
}

function renderPerformanceLevelsChart(results) {
    const selectedSubject = levelSubjectFilter?.value || "";

    const filtered = selectedSubject
        ? results.filter(result => result.subjectKey === selectedSubject)
        : results;

    const levels = [
        { label: "Менше 50%", min: 0, max: 50 },
        { label: "50–69%", min: 50, max: 70 },
        { label: "70–89%", min: 70, max: 90 },
        { label: "90–100%", min: 90, max: 101 }
    ];

    const values = levels.map(level =>
        filtered.filter(result => {
            const percent = getPercent(result);
            return percent !== null &&
                percent >= level.min &&
                percent < level.max;
        }).length
    );

    drawChart("performanceLevelsChart", {
        type: "bar",
        data: {
            labels: levels.map(level => level.label),
            datasets: [{
                label: "Кількість учнів",
                data: values,
                backgroundColor: [
                    COLORS.red,
                    COLORS.orange,
                    COLORS.blue,
                    COLORS.green
                ],
                borderRadius: 5,
                maxBarThickness: 48
            }]
        },
        options: {
            ...chartBaseOptions(),
            plugins: {
                ...chartBaseOptions().plugins,
                legend: {
                    display: false
                }
            }
        }
    });
}

function fillTrendFilters() {
    if (!statisticsData) return;

    if (trendStudentFilter) {
        const currentStudent = trendStudentFilter.value;

        trendStudentFilter.innerHTML = `<option value="">Оберіть учня / ученицю</option>`;

        statisticsData.students.forEach(student => {
            const option = document.createElement("option");
            option.value = student.id;
            option.textContent = student.fullName || "Ім’я не вказано";
            trendStudentFilter.appendChild(option);
        });

        trendStudentFilter.value = currentStudent;
    }

    if (trendSubjectFilter) {
        const currentSubject = trendSubjectFilter.value;

        trendSubjectFilter.innerHTML = `<option value="">Оберіть предмет</option>`;

        getAvailableSubjects(statisticsData.attempts).forEach(subject => {
            const option = document.createElement("option");
            option.value = subject.key;
            option.textContent = subject.name;
            trendSubjectFilter.appendChild(option);
        });

        trendSubjectFilter.value = currentSubject;
    }
}

function renderResultsTrendChart() {
    const studentId = trendStudentFilter?.value || "";
    const subjectKey = trendSubjectFilter?.value || "";

    if (!studentId || !subjectKey) {
        drawChart("resultsTrendChart", {
            type: "line",
            data: {
                labels: [],
                datasets: []
            },
            options: chartBaseOptions()
        });

        showChartNote(
            "trendChartNote",
            "Оберіть учня / ученицю та предмет, щоб переглянути динаміку тестових балів."
        );
        return;
    }

    const attempts = statisticsData.attempts
        .filter(result =>
            result.studentId === studentId &&
            result.subjectKey === subjectKey
        )
        .sort((a, b) => a.completedAt - b.completedAt);

    const labels = attempts.map(result =>
        `${result.sessionTitle} · ${formatDate(result.completedAt)}`
    );

    drawChart("resultsTrendChart", {
        type: "line",
        data: {
            labels,
            datasets: [{
                label: "Набрані тестові бали",
                data: attempts.map(result => result.score),
                borderColor: COLORS.blue,
                backgroundColor: "rgba(71, 120, 208, 0.12)",
                pointBackgroundColor: COLORS.blue,
                pointBorderColor: "#ffffff",
                pointBorderWidth: 2,
                pointRadius: 5,
                borderWidth: 2,
                tension: 0.2,
                fill: true
            }]
        },
        options: {
            ...chartBaseOptions(),
            scales: {
                x: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        color: COLORS.text,
                        maxRotation: 35,
                        autoSkip: true,
                        maxTicksLimit: 8
                    }
                },
                y: {
                    beginAtZero: true,
                    grid: {
                        color: COLORS.grid
                    },
                    ticks: {
                        color: COLORS.text,
                        precision: 0
                    },
                    title: {
                        display: true,
                        text: "Тестові бали",
                        color: COLORS.text
                    }
                }
            }
        }
    });

    const student = statisticsData.students.find(item => item.id === studentId);
    const subject = attempts[0]?.subject || "";

    showChartNote(
        "trendChartNote",
        attempts.length
            ? `${student?.fullName || "Учень"} · ${subject}: відображено ${attempts.length} результатів у хронологічному порядку.`
            : "Для вибраного учня та предмета ще немає результатів."
    );
}

function getTestKey(result) {
    return `${result.sessionId || ""}__${result.testId || ""}__${result.subjectKey}`;
}

function fillTestSessionFilter() {
    if (!testSessionFilter || !statisticsData) return;

    const current = testSessionFilter.value;
    const groups = new Map();

    statisticsData.attempts.forEach(result => {
        const key = getTestKey(result);

        if (!groups.has(key)) {
            groups.set(key, {
                key,
                sessionTitle: result.sessionTitle || "Тестування",
                subject: result.subject,
                subjectKey: result.subjectKey,
                testId: result.testId,
                sessionId: result.sessionId,
                maxScore: result.maxScore,
                date: result.completedAt
            });
        }
    });

    testSessionFilter.innerHTML = `<option value="">Оберіть тестування</option>`;

    [...groups.values()]
        .sort((a, b) => b.date - a.date)
        .forEach(group => {
            const option = document.createElement("option");
            option.value = group.key;
            option.textContent = `${group.sessionTitle} — ${group.subject} (${formatDate(group.date)})`;
            testSessionFilter.appendChild(option);
        });

    if ([...testSessionFilter.options].some(option => option.value === current)) {
        testSessionFilter.value = current;
    }
}

function renderTestResultsChart() {
    const selectedKey = testSessionFilter?.value || "";

    if (!selectedKey) {
        drawChart("testResultsChart", {
            type: "bar",
            data: {
                labels: [],
                datasets: []
            },
            options: chartBaseOptions()
        });

        showChartNote(
            "testChartNote",
            "Оберіть тестування, щоб порівняти результати учнів."
        );
        return;
    }

    const results = statisticsData.attempts
        .filter(result => getTestKey(result) === selectedKey)
        .sort((a, b) => a.studentName.localeCompare(b.studentName, "uk"));

    if (!results.length) {
        showChartNote("testChartNote", "Для цього тестування немає результатів.");
        return;
    }

    const first = results[0];
    const table = getNmtTable(first.subject);
    const compatibility = getNmtCompatibility(first.subject, first.maxScore);
    const hasOfficialThreshold = Boolean(
        table &&
        compatibility.compatible &&
        Number.isInteger(table.minScore)
    );

    const threshold = hasOfficialThreshold ? table.minScore : null;

    const barColors = results.map(result => {
        if (threshold === null) return COLORS.blue;

        if (result.score < threshold) return COLORS.red;
        if (result.score <= threshold + 2) return COLORS.orange;

        return COLORS.green;
    });

    const datasets = [{
        type: "bar",
        label: "Тестовий бал",
        data: results.map(result => result.score),
        backgroundColor: barColors,
        borderRadius: 4,
        maxBarThickness: 38,
        order: 2
    }];

    if (threshold !== null) {
        datasets.push({
            type: "line",
            label: `Пороговий бал (${threshold})`,
            data: results.map(() => threshold),
            borderColor: COLORS.red,
            backgroundColor: COLORS.red,
            borderWidth: 2,
            borderDash: [7, 5],
            pointRadius: 0,
            pointHoverRadius: 0,
            fill: false,
            order: 1
        });
    }

    drawChart("testResultsChart", {
        type: "bar",
        data: {
            labels: results.map(result => result.studentName),
            datasets
        },
        options: {
            ...chartBaseOptions(),
            scales: {
                x: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        color: COLORS.text,
                        maxRotation: 65,
                        minRotation: 35,
                        autoSkip: false,
                        font: {
                            size: 10
                        }
                    }
                },
                y: {
                    beginAtZero: true,
                    suggestedMax: first.maxScore,
                    grid: {
                        color: COLORS.grid
                    },
                    ticks: {
                        color: COLORS.text,
                        precision: 0
                    },
                    title: {
                        display: true,
                        text: "Тестові бали",
                        color: COLORS.text
                    }
                }
            },
            plugins: {
                ...chartBaseOptions().plugins,
                tooltip: {
                    callbacks: {
                        label(context) {
                            if (context.dataset.type === "line") {
                                return `Пороговий бал: ${threshold}`;
                            }

                            const result = results[context.dataIndex];
                            let status = "";

                            if (threshold !== null) {
                                if (result.score < threshold) {
                                    status = " · поріг не подолано";
                                } else if (result.score <= threshold + 2) {
                                    status = " · близько до порога";
                                } else {
                                    status = " · поріг подолано";
                                }
                            }

                            return `Результат: ${result.score} / ${result.maxScore}${status}`;
                        }
                    }
                }
            }
        }
    });

    if (threshold !== null) {
        const passed = results.filter(result => result.score >= threshold).length;
        const near = results.filter(result =>
            result.score >= threshold && result.score <= threshold + 2
        ).length;
        const failed = results.filter(result => result.score < threshold).length;

        showChartNote(
            "testChartNote",
            `Пороговий бал: ${threshold}. Подолали поріг: ${passed} із ${results.length}. Із них близько до порога (до 2 балів вище): ${near}. Не подолали: ${failed}. Червоні стовпчики — нижче порога, помаранчеві — біля порога, зелені — вище нього.`
        );
    } else {
        showChartNote(
            "testChartNote",
            `Відображено ${results.length} результатів. Офіційний поріг не показано, оскільки максимальний бал цього тесту не відповідає офіційній шкалі НМТ для предмета «${first.subject}».`
        );
    }
}

function renderClassComparisonChart(results) {
    const grouped = new Map();

    results.forEach(result => {
        const percent = getPercent(result);
        if (percent === null) return;

        const name = result.className || "Клас не визначено";

        if (!grouped.has(name)) {
            grouped.set(name, {
                total: 0,
                count: 0
            });
        }

        const item = grouped.get(name);
        item.total += percent;
        item.count++;
    });

    const entries = Array.from(grouped.entries())
        .map(([name, item]) => ({
            name,
            average: item.total / item.count
        }))
        .sort((a, b) => b.average - a.average);

    drawChart("classComparisonChart", {
        type: "bar",
        data: {
            labels: entries.map(item => item.name),
            datasets: [{
                label: "Середній результат",
                data: entries.map(item => Number(item.average.toFixed(1))),
                backgroundColor: COLORS.purple,
                borderRadius: 5,
                maxBarThickness: 55
            }]
        },
        options: {
            ...chartBaseOptions(),
            scales: {
                x: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        color: COLORS.text
                    }
                },
                y: {
                    beginAtZero: true,
                    max: 100,
                    grid: {
                        color: COLORS.grid
                    },
                    ticks: {
                        color: COLORS.text,
                        callback: value => `${value}%`
                    }
                }
            },
            plugins: {
                ...chartBaseOptions().plugins,
                legend: {
                    display: false
                },
                tooltip: {
                    callbacks: {
                        label: context => `Середній результат: ${context.parsed.y.toFixed(1)}%`
                    }
                }
            }
        }
    });
}

function renderCharts() {
    if (!statisticsData || typeof Chart === "undefined") return;

    const results = getFilteredResults();

    renderSubjectAverageChart(results);
    renderNmtDistributionChart(results);
    renderPerformanceLevelsChart(results);
    renderResultsTrendChart();
    renderTestResultsChart();
    renderClassComparisonChart(results);
}

function renderRanking() {
    const content = $("subjectRankingsContent");
    if (!content || !statisticsData) return;

    const selectedClass = classFilter?.value || "";
    const selectedSubject = subjectFilter?.value || "";
    const search = studentSearch?.value.trim().toLowerCase() || "";

    const latest = statisticsData.latestResults.filter(result => {
        if (selectedClass && result.classId !== selectedClass) return false;
        if (selectedSubject && result.subjectKey !== selectedSubject) return false;
        if (search && !result.studentName.toLowerCase().includes(search)) return false;

        const info = getNmtInfo(result);

        return info.status === "valid" && Number(result.score) > 0;
    });

    const grouped = new Map();

    latest.forEach(result => {
        if (!grouped.has(result.subjectKey)) {
            grouped.set(result.subjectKey, {
                subject: result.subject,
                results: []
            });
        }

        grouped.get(result.subjectKey).results.push({
            ...result,
            nmtScore: getNmtInfo(result).score
        });
    });

    if (!grouped.size) {
        content.innerHTML = `
            <div class="ranking-empty">
                Немає результатів, які відповідають умовам рейтингу.
                До рейтингу включаються лише додатні результати, що конвертуються за офіційною шкалою НМТ.
            </div>
        `;
        return;
    }

    content.innerHTML = Array.from(grouped.values()).map(group => {
        group.results.sort((a, b) =>
            b.nmtScore - a.nmtScore ||
            a.studentName.localeCompare(b.studentName, "uk")
        );

        let previousScore = null;
        let currentRank = 0;

        const rows = group.results.map((result, index) => {
            if (result.nmtScore !== previousScore) {
                currentRank = index + 1;
                previousScore = result.nmtScore;
            }

            return `
                <tr>
                    <td>${currentRank}</td>
                    <td>
                        <button class="student-name-button" data-student-id="${escapeHtml(result.studentId)}">
                            ${escapeHtml(result.studentName)}
                        </button>
                    </td>
                    <td>${escapeHtml(result.className)}</td>
                    <td><strong class="nmt-score">${result.nmtScore}</strong></td>
                    <td>${formatScore(result.score)} / ${formatScore(result.maxScore)}</td>
                </tr>
            `;
        }).join("");

        return `
            <div class="ranking-subject">
                <h3>${escapeHtml(group.subject)}</h3>
                <div class="table-scroll">
                    <table class="statistics-table ranking-table">
                        <thead>
                            <tr>
                                <th>Місце</th>
                                <th>Учень / учениця</th>
                                <th>Клас</th>
                                <th>НМТ 100–200</th>
                                <th>Тестовий бал</th>
                            </tr>
                        </thead>
                        <tbody>${rows}</tbody>
                    </table>
                </div>
            </div>
        `;
    }).join("");

    content.querySelectorAll(".student-name-button").forEach(button => {
        button.addEventListener("click", () => {
            openStudentHistory(button.dataset.studentId);
        });
    });
}

function fillMainFilters() {
    if (!statisticsData) return;

    if (classFilter) {
        classFilter.innerHTML = `<option value="">Усі класи</option>`;

        [...statisticsData.classes]
            .sort((a, b) => a.displayName.localeCompare(b.displayName, "uk"))
            .forEach(classData => {
                const option = document.createElement("option");
                option.value = classData.id;
                option.textContent = classData.displayName;
                classFilter.appendChild(option);
            });
    }

    if (subjectFilter) {
        subjectFilter.innerHTML = `<option value="">Усі предмети</option>`;

        getAvailableSubjects(statisticsData.attempts).forEach(subject => {
            const option = document.createElement("option");
            option.value = subject.key;
            option.textContent = subject.name;
            subjectFilter.appendChild(option);
        });
    }
}

function renderSummary() {
    activeStudentsCount.textContent = statisticsData.students
        .filter(student => student.isActive).length;

    classesCount.textContent = statisticsData.classes.length;
    resultsCount.textContent = statisticsData.attempts.length;
    subjectsCount.textContent = getAvailableSubjects(statisticsData.attempts).length;
}

function renderResults() {
    if (!statisticsData) return;

    const results = getFilteredResults();

    statisticsTableBody.innerHTML = results.map((result, index) => `
        <tr class="${getNmtRowClass(result)}">
            <td>${index + 1}</td>
            <td>
                <button class="student-name-button" data-student-id="${escapeHtml(result.studentId)}">
                    ${escapeHtml(result.studentName)}
                </button>
            </td>
            <td>${escapeHtml(result.className)}</td>
            <td>${escapeHtml(result.subject)}</td>
            <td>${result.answeredCount} / ${result.totalQuestions}</td>
            <td>${result.correctCount} / ${result.totalQuestions}</td>
            <td>${formatScore(result.score)}</td>
            <td>${formatScore(result.maxScore)}</td>
            <td>${getNmtDisplay(result)}</td>
            <td>${formatDate(result.completedAt)}</td>
        </tr>
    `).join("");

    visibleResultsCount.textContent = results.length;
    emptyResults.hidden = results.length > 0;

    statisticsTableBody.querySelectorAll(".student-name-button").forEach(button => {
        button.addEventListener("click", () => {
            openStudentHistory(button.dataset.studentId);
        });
    });

    renderRanking();
    renderCharts();
}

function openStudentHistory(studentId) {
    const student = statisticsData.students.find(item => item.id === studentId);
    if (!student) return;

    historyStudentName.textContent = student.fullName || "Ім’я не вказано";
    historyStudentClass.textContent = student.className;

    const history = statisticsData.attempts
        .filter(attempt => attempt.studentId === studentId)
        .sort((a, b) => b.completedAt - a.completedAt);

    studentHistoryBody.innerHTML = history.map((result, index) => `
        <tr class="${getNmtRowClass(result)}">
            <td>${index + 1}</td>
            <td>${escapeHtml(result.subject)}</td>
            <td>${escapeHtml(result.sessionTitle)}</td>
            <td>${formatDate(result.completedAt)}</td>
            <td>${result.answeredCount} / ${result.totalQuestions}</td>
            <td>${result.correctCount} / ${result.totalQuestions}</td>
            <td>${formatScore(result.score)}</td>
            <td>${formatScore(result.maxScore)}</td>
            <td>${getNmtDisplay(result)}</td>
        </tr>
    `).join("");

    emptyStudentHistory.hidden = history.length > 0;
    studentHistoryPanel.hidden = false;

    studentHistoryPanel.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}

function attachEvents() {
    classFilter?.addEventListener("change", renderResults);
    subjectFilter?.addEventListener("change", renderResults);
    studentSearch?.addEventListener("input", renderResults);

    resetFilters?.addEventListener("click", () => {
        classFilter.value = "";
        subjectFilter.value = "";
        studentSearch.value = "";
        renderResults();
    });

    closeStudentHistory?.addEventListener("click", () => {
        studentHistoryPanel.hidden = true;
    });

    nmtSubjectFilter?.addEventListener("change", renderCharts);
    levelSubjectFilter?.addEventListener("change", renderCharts);
    trendStudentFilter?.addEventListener("change", renderResultsTrendChart);
    trendSubjectFilter?.addEventListener("change", renderResultsTrendChart);
    testSessionFilter?.addEventListener("change", renderTestResultsChart);
}

function showError(message) {
    const errorElement = $("statisticsError");

    if (errorElement) {
        errorElement.textContent = message;
        errorElement.hidden = false;
    }
}

async function initializeStatistics(user) {
    try {
        const profileSnapshot = await getDoc(doc(db, "users", user.uid));

        if (!profileSnapshot.exists()) {
            throw new Error("Профіль користувача не знайдено.");
        }

        const profile = profileSnapshot.data();

        if (profile.role !== "admin") {
            window.location.href = "../index.html";
            return;
        }

        statisticsData = await loadAdminStatisticsData();

        fillMainFilters();
        fillNmtSubjectFilter();
        fillLevelSubjectFilter();
        fillTrendFilters();
        fillTestSessionFilter();

        renderSummary();
        attachEvents();

        statisticsContent.hidden = false;
        $("statisticsLoading").hidden = true;

        renderResults();

    } catch (error) {
        console.error("Помилка завантаження статистики:", error);

        $("statisticsLoading").hidden = true;
        showError(
            "Не вдалося завантажити статистику. Перевірте підключення та права доступу."
        );
    }
}

onAuthStateChanged(auth, user => {
    if (!user) {
        window.location.href = "../index.html";
        return;
    }

    initializeStatistics(user);
});
