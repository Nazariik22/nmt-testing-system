// =====================================================
// NMT SYSTEM — БЕЗПЕЧНІ КОПІЇ ТЕСТІВ ДЛЯ УЧНІВ
// =====================================================

// Поля, які не повинні потрапляти до учнівських копій.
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

// =====================================================
// РЕКУРСИВНЕ КОПІЮВАННЯ ТА ОЧИЩЕННЯ ЗАВДАННЯ
// =====================================================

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

        // Видаляємо всі поля з правильними відповідями.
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

// =====================================================
// ОЧИЩЕННЯ МАСИВУ ЗАВДАНЬ
// =====================================================

export function sanitizeQuestions(questions) {
    if (!Array.isArray(questions)) {
        throw new Error("У тесті відсутній список завдань.");
    }

    return questions.map(sanitizeQuestion);
}

// =====================================================
// СТВОРЕННЯ КОПІЇ ТЕСТУ ДЛЯ УЧНЯ
// =====================================================

export function buildStudentTestCopy({
    sessionId,
    classId,
    testId,
    testData
}) {
    if (!sessionId || !classId || !testId || !testData) {
        throw new Error(
            "Недостатньо даних для створення копії тесту."
        );
    }

    if (
        !Array.isArray(testData.questions) ||
        testData.questions.length === 0
    ) {
        throw new Error(
            `Тест «${testData.title || testId}» не містить завдань.`
        );
    }

    const questions = sanitizeQuestions(testData.questions);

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
