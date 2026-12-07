
import { getSubjectStructure } from "./../tests/test-structures.js";

// =====================================================
// ДОПОМІЖНІ ФУНКЦІЇ
// =====================================================

function normalizeAnswer(value) {
    return String(value ?? "")
        .trim()
        .replace(/\s+/g, " ")
        .replace(",", ".");
}

function clone(value) {
    return value === undefined
        ? null
        : JSON.parse(JSON.stringify(value));
}

function getOptionText(option) {
    if (option && typeof option === "object") {
        return option.text ?? option.label ?? "";
    }

    return option ?? "";
}

function isValidIndex(value, length) {
    if (
        value === undefined ||
        value === null ||
        value === ""
    ) {
        return false;
    }

    const index = Number(value);

    return Number.isInteger(index) &&
        index >= 0 &&
        index < length;
}

function compareIndex(answer, correctIndex) {
    return (
        answer !== undefined &&
        answer !== null &&
        answer !== "" &&
        Number.isInteger(Number(answer)) &&
        Number(answer) === Number(correctIndex)
    );
}


// =====================================================
// ОЦІНЮВАННЯ ОДНОГО ЗАВДАННЯ
// =====================================================

function getQuestionScore(
    question,
    answer,
    studentQuestion,
    subject
) {
    if (!question) {
        throw new Error(
            "Не знайдено завдання для оцінювання."
        );
    }

    const structure = getSubjectStructure(subject);

    switch (question.type) {

        // -------------------------------------------------
        // ОДНА ПРАВИЛЬНА ВІДПОВІДЬ
        // -------------------------------------------------

        case "single":
        case "cloze": {
            const maxScore = 1;

            const score = compareIndex(
                answer,
                question.correctIndex
            ) ? 1 : 0;

            return { score, maxScore };
        }


        // -------------------------------------------------
        // ВСТАНОВЛЕННЯ ВІДПОВІДНОСТІ
        // -------------------------------------------------

        case "matching": {
            const correctMap = question.correctMap || [];

            const maxScore = Math.min(
                correctMap.length,
                structure?.matchingPairs ?? correctMap.length
            );

            let score = 0;

            for (let i = 0; i < maxScore; i++) {
                if (
                    correctMap[i] !== null &&
                    correctMap[i] !== undefined &&
                    answer &&
                    answer[i] !== undefined &&
                    answer[i] !== null &&
                    answer[i] !== "" &&
                    Number(answer[i]) === Number(correctMap[i])
                ) {
                    score++;
                }
            }

            return { score, maxScore };
        }


        // -------------------------------------------------
        // ПОСЛІДОВНІСТЬ
        // -------------------------------------------------

        case "sequence": {
            const originalIds =
                question.sequenceItemIds || [];

            const displayedIds =
                studentQuestion?.sequenceItemIds || [];

            const maxScore =
                question.items?.length || 0;

            if (
                originalIds.length !== maxScore ||
                displayedIds.length !== maxScore
            ) {
                throw new Error(
                    "Не вдалося перевірити послідовність: відсутні ідентифікатори елементів."
                );
            }

            let score = 0;

            displayedIds.forEach((itemId, index) => {
                const correctPosition =
                    originalIds.indexOf(itemId) + 1;

                if (
                    correctPosition > 0 &&
                    answer?.[index] !== undefined &&
                    answer?.[index] !== null &&
                    answer?.[index] !== "" &&
                    Number(answer[index]) === correctPosition
                ) {
                    score++;
                }
            });

            return { score, maxScore };
        }


        // -------------------------------------------------
        // БІОЛОГІЧНІ ГРУПИ
        // -------------------------------------------------

        case "biologyGroups": {
            const groups = question.groups || [];

            const maxScore = groups.length;

            let score = 0;

            groups.forEach((group, index) => {
                if (
                    answer &&
                    answer[index] !== undefined &&
                    answer[index] !== null &&
                    answer[index] !== "" &&
                    Number(answer[index]) ===
                    Number(group.correctIndex)
                ) {
                    score++;
                }
            });

            return { score, maxScore };
        }


        // -------------------------------------------------
        // ВИБІР ТРЬОХ ВІДПОВІДЕЙ
        // -------------------------------------------------

        case "select3":
        case "multiple": {
            const correct = [
                ...new Set(
                    (question.correctIndices || []).map(Number)
                )
            ];

            const selected = Array.isArray(answer)
                ? [...new Set(
                    answer
                        .filter(value =>
                            value !== null &&
                            value !== undefined &&
                            value !== ""
                        )
                        .map(Number)
                )]
                : [];

            const score = selected.filter(
                value => correct.includes(value)
            ).length;

            return {
                score: Math.min(score, correct.length),
                maxScore: correct.length
            };
        }


        // -------------------------------------------------
        // КОРОТКА ВІДПОВІДЬ
        // -------------------------------------------------

        case "short": {
            const studentAnswer = normalizeAnswer(answer);
            const correctAnswer = normalizeAnswer(
                question.correctAnswer
            );

            const isCorrect =
                studentAnswer !== "" &&
                correctAnswer !== "" &&
                studentAnswer === correctAnswer;

            const maxScore =
                structure?.shortMaxScore || 1;

            return {
                score: isCorrect ? maxScore : 0,
                maxScore
            };
        }


        // =================================================
        // АНГЛІЙСЬКА МОВА
        // =================================================

        // -------------------------------------------------
        // ЗАВДАННЯ ЗІ ЗОБРАЖЕННЯМИ
        // -------------------------------------------------

        case "imageMatching": {
            const maxScore = 1;

            const score = compareIndex(
                answer,
                question.correctOptionIndex
            ) ? 1 : 0;

            return { score, maxScore };
        }


        // -------------------------------------------------
        // ВСТАНОВЛЕННЯ ВІДПОВІДНОСТІ З ТЕКСТОМ
        // -------------------------------------------------

        case "textMatching": {
            const maxScore = 1;

            const score = compareIndex(
                answer,
                question.correctOptionIndex
            ) ? 1 : 0;

            return { score, maxScore };
        }


        // -------------------------------------------------
        // ВСТАВЛЕННЯ ФРАЗ У ТЕКСТ
        // -------------------------------------------------

        case "phraseCloze": {
            const maxScore = 1;

            const score = compareIndex(
                answer,
                question.correctOptionIndex
            ) ? 1 : 0;

            return { score, maxScore };
        }


        // -------------------------------------------------
        // РОЗУМІННЯ ПРОЧИТАНОГО ТЕКСТУ
        // -------------------------------------------------

        case "readingComprehension": {
            const maxScore = 1;

            const score = compareIndex(
                answer,
                question.correctIndex
            ) ? 1 : 0;

            return { score, maxScore };
        }


        // -------------------------------------------------
        // ВИБІР СЛІВ У ТЕКСТІ
        // -------------------------------------------------

        case "multipleChoiceCloze": {
            const maxScore = 1;

            const score = compareIndex(
                answer,
                question.correctIndex
            ) ? 1 : 0;

            return { score, maxScore };
        }


        // -------------------------------------------------
        // НЕВІДОМИЙ ТИП
        // -------------------------------------------------

        default:
            throw new Error(
                `Невідомий тип завдання: ${question.type}`
            );
    }
}


// =====================================================
// ДЕТАЛІ ВІДПОВІДІ ДЛЯ РЕЗУЛЬТАТІВ
// =====================================================

function createQuestionDetails(
    question,
    studentQuestion,
    answer
) {
    const type = question.type;

    const details = {
        prompt: question.prompt || "",
        images: clone(question.images || []),
        type,
        studentAnswer: clone(answer)
    };


    // -------------------------------------------------
    // SINGLE / CLOZE
    // -------------------------------------------------

    if (
        type === "single" ||
        type === "cloze"
    ) {
        details.options = (
            question.options || []
        ).map(getOptionText);

        details.correctIndex = question.correctIndex;

        details.selectedIndex =
            answer === undefined ||
            answer === null ||
            answer === ""
                ? null
                : Number(answer);
    }


    // -------------------------------------------------
    // MATCHING
    // -------------------------------------------------

    if (type === "matching") {
        const leftItems = question.leftItems || [];
        const rightItems = question.rightItems || [];
        const correctMap = question.correctMap || [];
        const studentMap = answer || {};

        details.leftItems =
            leftItems.map(getOptionText);

        details.rightItems =
            rightItems.map(getOptionText);

        details.pairs = leftItems.map((item, index) => ({
            leftIndex: index,
            leftText: getOptionText(item),

            correctIndex:
                correctMap[index] ?? null,

            correctText:
                correctMap[index] !== null &&
                correctMap[index] !== undefined
                    ? getOptionText(
                        rightItems[Number(correctMap[index])]
                    )
                    : "",

            studentIndex:
                studentMap[index] !== undefined &&
                studentMap[index] !== null
                    ? Number(studentMap[index])
                    : null,

            studentText:
                studentMap[index] !== undefined &&
                studentMap[index] !== null
                    ? getOptionText(
                        rightItems[Number(studentMap[index])]
                    )
                    : ""
        }));
    }


    // -------------------------------------------------
    // SEQUENCE
    // -------------------------------------------------

    if (type === "sequence") {
        const items =
            studentQuestion?.items ||
            question.items ||
            [];

        const displayedIds =
            studentQuestion?.sequenceItemIds || [];

        const originalIds =
            question.sequenceItemIds || [];

        details.items = items.map((item, index) => {
            const itemId = displayedIds[index];

            return {
                text: getOptionText(item),

                studentPosition:
                    answer?.[index] !== undefined &&
                    answer?.[index] !== null
                        ? Number(answer[index])
                        : null,

                correctPosition:
                    itemId !== undefined
                        ? originalIds.indexOf(itemId) + 1
                        : null
            };
        });
    }


    // -------------------------------------------------
    // BIOLOGY GROUPS
    // -------------------------------------------------

    if (type === "biologyGroups") {
        details.groups = (
            question.groups || []
        ).map((group, index) => ({
            options: (
                group.options || []
            ).map(getOptionText),

            correctIndex: group.correctIndex,

            studentIndex:
                answer?.[index] !== undefined &&
                answer?.[index] !== null
                    ? Number(answer[index])
                    : null
        }));
    }


    // -------------------------------------------------
    // SELECT3 / MULTIPLE
    // -------------------------------------------------

    if (
        type === "select3" ||
        type === "multiple"
    ) {
        details.options = (
            question.options || []
        ).map(getOptionText);

        details.correctIndices =
            clone(question.correctIndices || []);

        details.selectedIndices =
            Array.isArray(answer)
                ? clone(answer)
                : [];
    }


    // -------------------------------------------------
    // SHORT
    // -------------------------------------------------

    if (type === "short") {
        details.correctAnswer =
            question.correctAnswer ?? "";

        details.studentAnswer =
            answer ?? "";
    }


    // =================================================
    // АНГЛІЙСЬКА МОВА
    // =================================================

    if (
        type === "imageMatching" ||
        type === "textMatching" ||
        type === "phraseCloze"
    ) {
        details.options = (
            question.options ||
            studentQuestion?.options ||
            []
        ).map(getOptionText);

        details.correctOptionIndex =
            question.correctOptionIndex ?? null;

        details.selectedOptionIndex =
            answer === undefined ||
            answer === null ||
            answer === ""
                ? null
                : Number(answer);
    }


    if (
        type === "readingComprehension" ||
        type === "multipleChoiceCloze"
    ) {
        details.options = (
            question.options ||
            studentQuestion?.options ||
            []
        ).map(getOptionText);

        details.correctIndex =
            question.correctIndex ?? null;

        details.selectedIndex =
            answer === undefined ||
            answer === null ||
            answer === ""
                ? null
                : Number(answer);
    }

    return details;
}


// =====================================================
// ОСНОВНА ФУНКЦІЯ ОЦІНЮВАННЯ ТЕСТУ
// =====================================================

export function calculateTestScore({
    answerKeyQuestions,
    studentQuestions,
    answers,
    testId,
    subject
}) {
    if (
        !Array.isArray(answerKeyQuestions) ||
        !Array.isArray(studentQuestions)
    ) {
        throw new Error(
            "Не знайдено завдань для перевірки."
        );
    }

    let correctPoints = 0;
    let maxPoints = 0;

    const questionResults = [];

    for (const question of answerKeyQuestions) {
        const key = `${testId}_${question.number}`;

        const answer = answers?.[key];

        const studentQuestion = studentQuestions.find(
            item =>
                Number(item.number) ===
                Number(question.number)
        );

        if (!studentQuestion) {
            console.warn(
                "Не знайдено відповідне завдання у копії тесту:",
                {
                    testId,
                    questionNumber: question.number,
                    type: question.type
                }
            );
        }

        const result = getQuestionScore(
            question,
            answer,
            studentQuestion,
            subject
        );

        correctPoints += result.score;
        maxPoints += result.maxScore;

        questionResults.push({
            questionNumber: question.number,
            type: question.type,

            score: result.score,
            maxScore: result.maxScore,

            details: createQuestionDetails(
                question,
                studentQuestion,
                answer
            )
        });
    }

    return {
        correctPoints,
        maxPoints,
        questionResults
    };
}
