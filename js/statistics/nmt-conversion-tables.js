
const NMT_TABLES_2026 = {
    ukrainian: {
        name: "Українська мова",
        maxScore: 45,
        minScore: 8,
        scores: [
            100, 105, 110, 120, 125, 130, 134, 136, 138, 140,
            142, 143, 144, 145, 146, 148, 149, 150, 152, 154,
            156, 157, 159, 160, 162, 163, 165, 167, 170, 172,
            175, 177, 180, 183, 186, 191, 195, 200
        ]
    },

    mathematics: {
        name: "Математика",
        maxScore: 32,
        minScore: 5,
        scores: [
            100, 108, 115, 123, 131, 134, 137, 140, 143, 145,
            147, 148, 149, 150, 151, 152, 155, 159, 163, 167,
            170, 173, 176, 180, 184, 189, 194, 200
        ]
    },

    history: {
        name: "Історія України",
        maxScore: 54,
        minScore: 9,
        scores: [
            100, 105, 110, 115, 120, 125, 130, 132, 134, 136,
            138, 140, 141, 142, 143, 144, 145, 146, 147, 148,
            149, 150, 151, 152, 154, 156, 158, 160, 163, 166,
            168, 169, 170, 172, 173, 175, 177, 179, 181, 183,
            185, 188, 191, 194, 197, 200
        ]
    },

    english: {
        name: "Англійська мова",
        maxScore: 32,
        minScore: 5,
        scores: [
            100, 109, 118, 125, 131, 134, 137, 140, 143, 145,
            147, 148, 149, 150, 151, 152, 153, 155, 157, 159,
            162, 166, 169, 173, 179, 185, 191, 200
        ]
    },

    biology: {
        name: "Біологія",
        maxScore: 46,
        minScore: 7,
        scores: [
            100, 107, 114, 119, 124, 128, 131, 134, 136, 138,
            140, 142, 144, 145, 146, 147, 148, 149, 150, 151,
            152, 154, 156, 158, 160, 162, 164, 166, 168, 170,
            172, 175, 177, 179, 182, 185, 188, 192, 196, 200
        ]
    },

    physics: {
        name: "Фізика",
        maxScore: 32,
        minScore: 5,
        scores: [
            100, 109, 118, 125, 131, 134, 137, 140, 143, 145,
            147, 148, 149, 150, 151, 152, 156, 160, 164, 166,
            169, 173, 176, 179, 184, 189, 194, 200
        ]
    },

    chemistry: {
        name: "Хімія",
        maxScore: 32,
        minScore: 5,
        scores: [
            100, 109, 118, 125, 131, 134, 137, 140, 143, 145,
            147, 148, 149, 150, 151, 152, 156, 160, 164, 166,
            169, 173, 176, 179, 184, 189, 194, 200
        ]
    },

    geography: {
        name: "Географія",
        maxScore: 46,
        minScore: 7,
        scores: [
            100, 107, 114, 119, 124, 128, 131, 134, 136, 138,
            140, 142, 144, 145, 146, 147, 148, 149, 150, 151,
            152, 154, 156, 158, 160, 162, 164, 166, 168, 170,
            172, 175, 177, 179, 182, 185, 188, 192, 196, 200
        ]
    },

    literature: {
        name: "Українська література",
        maxScore: 45,
        minScore: 7,
        scores: [
            100, 105, 110, 115, 120, 125, 131, 134, 136, 138,
            140, 142, 143, 144, 145, 146, 148, 149, 150, 152,
            154, 156, 157, 159, 160, 162, 163, 165, 167, 170,
            172, 175, 177, 180, 183, 186, 191, 195, 200
        ]
    }
};

function normalizeSubject(subject) {
    return String(subject || "")
        .trim()
        .toLowerCase()
        .replaceAll("і", "i")
        .replaceAll("ї", "i")
        .replaceAll("є", "e")
        .replaceAll("ґ", "g")
        .replace(/[\s_-]+/g, "");
}

const SUBJECT_ALIASES = {
    ukrainian: [
        "українська мова",
        "українська"
    ],
    mathematics: [
        "математика",
        "math"
    ],
    history: [
        "історія україни",
        "історія",
        "history"
    ],
    english: [
        "англійська мова",
        "англійська",
        "english",
        "іноземна мова"
    ],
    biology: [
        "біологія",
        "biology"
    ],
    physics: [
        "фізика",
        "physics"
    ],
    chemistry: [
        "хімія",
        "chemistry"
    ],
    geography: [
        "географія",
        "geography"
    ],
    literature: [
        "українська література",
        "література"
    ]
};

function getTableKey(subject) {
    const normalized = normalizeSubject(subject);

    for (const [key, aliases] of Object.entries(SUBJECT_ALIASES)) {
        if (
            aliases.some(alias =>
                normalizeSubject(alias) === normalized
            )
        ) {
            return key;
        }
    }

    return null;
}

export function getNmtTable(subject) {
    const key = getTableKey(subject);

    return key ? NMT_TABLES_2026[key] : null;
}

export function getNmtCompatibility(subject, maxScore) {
    const table = getNmtTable(subject);

    if (!table) {
        return {
            compatible: false,
            reason: "Предмет відсутній у таблицях НМТ-2026."
        };
    }

    if (Number(maxScore) !== table.maxScore) {
        return {
            compatible: false,
            reason: `Для офіційної шкали потрібен максимум ${table.maxScore} тестових балів.`,
            officialMaxScore: table.maxScore,
            currentMaxScore: Number(maxScore)
        };
    }

    return {
        compatible: true,
        reason: "",
        officialMaxScore: table.maxScore
    };
}

export function convertToNmtScore(subject, rawScore, maxScore) {
    const table = getNmtTable(subject);

    if (!table) {
        return null;
    }

    if (Number(maxScore) !== table.maxScore) {
        return null;
    }

    const score = Number(rawScore);

    if (
        !Number.isInteger(score) ||
        score < table.minScore ||
        score > table.maxScore
    ) {
        return null;
    }

    return table.scores[score - table.minScore] ?? null;
}

export function getNmtTables() {
    return NMT_TABLES_2026;
}
