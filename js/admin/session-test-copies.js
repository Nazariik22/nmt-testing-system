
const ANSWER_FIELDS = new Set([
    "correctIndex",
    "correctIndices",
    "correctMap",
    "correctAnswer",
    "correctAnswers",
    "correctOrder",
    "correctSequence",
    "rightAnswer",
    "rightAnswers",
    "answer",
    "answers",
    "solution",
    "explanation"
]);

export function sanitizeQuestion(question) {
    if (Array.isArray(question)) {
        return question.map(sanitizeQuestion);
    }

    if (!question || typeof question !== "object") {
        return question;
    }

    const sanitized = {};

    for (const [key, value] of Object.entries(question)) {
        const normalizedKey = key.toLowerCase();

        if (
            ANSWER_FIELDS.has(normalizedKey) ||
            normalizedKey.startsWith("correct") ||
            normalizedKey.startsWith("rightanswer")
        ) {
            continue;
        }

        sanitized[key] = sanitizeQuestion(value);
    }

    return sanitized;
}

export function sanitizeQuestions(questions) {
    if (!Array.isArray(questions)) {
        throw new Error("У тесті відсутній список завдань.");
    }

    return questions.map(sanitizeQuestion);
}

function createSequenceIds(question) {
    if (question.type !== "sequence" || !Array.isArray(question.items)) {
        return question;
    }

    return {
        ...question,
        sequenceItemIds: question.items.map(() => crypto.randomUUID())
    };
}


export function prepareAnswerKeyQuestions(questions) {
    if (!Array.isArray(questions)) {
        throw new Error("У тесті відсутній список завдань.");
    }

    return questions.map(question => {
        if (
            question.type !== "sequence" ||
            !Array.isArray(question.items)
        ) {
            return { ...question };
        }

        return {
            ...question,
            items: [...question.items],
            sequenceItemIds: question.items.map(() => crypto.randomUUID())
        };
    });
}

export function buildStudentTestCopy({
    sessionId,
    classId,
    testId,
    testData,
    preparedQuestions
}) {
    if (!sessionId || !classId || !testId || !testData) {
        throw new Error("Недостатньо даних для створення копії тесту.");
    }

    if (
        !Array.isArray(preparedQuestions) ||
        preparedQuestions.length === 0
    ) {
        throw new Error("Не підготовлено завдання для копії тесту.");
    }

    const questions = sanitizeQuestions(preparedQuestions);

    return {
        sessionId,
        classId,
        testId,
        title: testData.title || "Тестування",
        description: testData.description || "",
        subject: testData.subject || "",
        structureVersion: testData.structureVersion ?? 1,
        questionCount: questions.length,
        questions
    };
}
