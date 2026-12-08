
let averageChart = null;
let distributionChart = null;
let dynamicsChart = null;

const COLORS = {
    blue: "#3974d5",
    green: "#2c9b70",
    orange: "#e49a35",
    red: "#d85b5b",
    purple: "#8664c5",
    grey: "#9aa4b2"
};

function getCanvasContext(id) {
    const canvas = document.getElementById(id);
    return canvas ? canvas.getContext("2d") : null;
}

function showEmptyMessage(id, hasData) {
    const element = document.getElementById(id);
    if (element) element.hidden = hasData;
}

function destroyChart(chart) {
    if (chart) chart.destroy();
}

function getAverageNmtData(results) {
    const subjects = new Map();

    results.forEach(result => {
        if (
            result.nmtStatus !== "valid" ||
            result.nmtScore === null ||
            result.nmtScore === undefined
        ) {
            return;
        }

        if (!subjects.has(result.subjectKey)) {
            subjects.set(result.subjectKey, {
                name: result.subject,
                total: 0,
                count: 0
            });
        }

        const item = subjects.get(result.subjectKey);
        item.total += result.nmtScore;
        item.count++;
    });

    return Array.from(subjects.values())
        .map(item => ({
            name: item.name,
            average: Math.round(item.total / item.count * 10) / 10,
            count: item.count
        }))
        .sort((a, b) => a.name.localeCompare(b.name, "uk"));
}

function getNmtDistribution(results) {
    const ranges = [
        { label: "100–120", min: 100, max: 120, count: 0 },
        { label: "121–140", min: 121, max: 140, count: 0 },
        { label: "141–160", min: 141, max: 160, count: 0 },
        { label: "161–180", min: 161, max: 180, count: 0 },
        { label: "181–200", min: 181, max: 200, count: 0 }
    ];

    results.forEach(result => {
        if (
            result.nmtStatus !== "valid" ||
            result.nmtScore === null ||
            result.nmtScore === undefined
        ) {
            return;
        }

        const range = ranges.find(item =>
            result.nmtScore >= item.min &&
            result.nmtScore <= item.max
        );

        if (range) range.count++;
    });

    return ranges;
}

function getDynamicsData(attempts) {
    const days = new Map();

    attempts.forEach(attempt => {
        if (!attempt.maxScore || attempt.maxScore <= 0) return;

        const date = new Date(attempt.completedAt);
        const key = [
            date.getFullYear(),
            String(date.getMonth() + 1).padStart(2, "0"),
            String(date.getDate()).padStart(2, "0")
        ].join("-");

        const percent = attempt.score / attempt.maxScore * 100;

        if (!days.has(key)) {
            days.set(key, {
                total: 0,
                count: 0
            });
        }

        const item = days.get(key);
        item.total += percent;
        item.count++;
    });

    return Array.from(days.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([date, item]) => ({
            date,
            label: new Date(`${date}T00:00:00`).toLocaleDateString("uk-UA", {
                day: "2-digit",
                month: "2-digit",
                year: "numeric"
            }),
            average: Math.round(item.total / item.count * 10) / 10
        }));
}

function renderAverageChart(results) {
    destroyChart(averageChart);

    const context = getCanvasContext("averageNmtChart");
    if (!context || typeof Chart === "undefined") return;

    const data = getAverageNmtData(results);
    showEmptyMessage("averageNmtEmpty", data.length > 0);

    averageChart = new Chart(context, {
        type: "bar",
        data: {
            labels: data.map(item => item.name),
            datasets: [{
                label: "Середній бал НМТ",
                data: data.map(item => item.average),
                backgroundColor: COLORS.blue,
                borderRadius: 6,
                maxBarThickness: 48
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            indexAxis: "y",
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    callbacks: {
                        afterLabel: context => {
                            const item = data[context.dataIndex];
                            return `Кількість результатів: ${item.count}`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    min: 100,
                    max: 200,
                    ticks: {
                        stepSize: 20
                    }
                }
            }
        }
    });
}

function renderDistributionChart(results) {
    destroyChart(distributionChart);

    const context = getCanvasContext("nmtDistributionChart");
    if (!context || typeof Chart === "undefined") return;

    const data = getNmtDistribution(results);
    const total = data.reduce((sum, item) => sum + item.count, 0);

    showEmptyMessage("nmtDistributionEmpty", total > 0);

    distributionChart = new Chart(context, {
        type: "doughnut",
        data: {
            labels: data.map(item => item.label),
            datasets: [{
                data: data.map(item => item.count),
                backgroundColor: [
                    COLORS.red,
                    COLORS.orange,
                    COLORS.blue,
                    COLORS.green,
                    COLORS.purple
                ],
                borderWidth: 2,
                borderColor: "#ffffff"
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: "58%",
            plugins: {
                legend: {
                    position: "bottom"
                },
                tooltip: {
                    callbacks: {
                        label: context => {
                            const value = context.raw;
                            const percent = total
                                ? Math.round(value / total * 100)
                                : 0;

                            return `${context.label}: ${value} (${percent}%)`;
                        }
                    }
                }
            }
        }
    });
}

function renderDynamicsChart(attempts) {
    destroyChart(dynamicsChart);

    const context = getCanvasContext("resultsDynamicsChart");
    if (!context || typeof Chart === "undefined") return;

    const data = getDynamicsData(attempts);
    showEmptyMessage("resultsDynamicsEmpty", data.length > 0);

    dynamicsChart = new Chart(context, {
        type: "line",
        data: {
            labels: data.map(item => item.label),
            datasets: [{
                label: "Середній відсоток виконання",
                data: data.map(item => item.average),
                borderColor: COLORS.green,
                backgroundColor: "rgba(44, 155, 112, 0.12)",
                fill: true,
                tension: 0.3,
                pointRadius: 4,
                pointHoverRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                intersect: false,
                mode: "index"
            },
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    callbacks: {
                        label: context => `${context.raw}%`
                    }
                }
            },
            scales: {
                y: {
                    min: 0,
                    max: 100,
                    ticks: {
                        callback: value => `${value}%`
                    }
                }
            }
        }
    });
}

export function renderStatisticsCharts({
    latestResults = [],
    attempts = []
} = {}) {
    if (typeof Chart === "undefined") {
        console.error("Chart.js не завантажено.");
        return;
    }

    renderAverageChart(latestResults);
    renderDistributionChart(latestResults);
    renderDynamicsChart(attempts);
}
