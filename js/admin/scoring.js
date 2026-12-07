
import { getSubjectStructure } from "../tests/test-structures.js";

function cleanValue(value) {
    if (value === undefined) return null;
    if (value === null || typeof value !== "object") return value;
    if (Array.isArray(value)) return value.map(item => cleanValue(item));
    if (value instanceof Date) return value;
    const result = {};
    for (const [key, item] of Object.entries(value)) {
        if (item !== undefined) result[key] = cleanValue(item);
    }
    return result;
}

function clone(value) {
    return cleanValue(value);
}

function normalizeAnswer(value) {
    return String(value ?? "")
        .trim()
        .replace(/\s+/g, " ")
        .replace(/,/g, ".");
}

function compareIndex(studentAnswer, correctAnswer) {
    if (studentAnswer === null || studentAnswer === undefined || correctAnswer === null || correctAnswer === undefined) {
        return false;
    }
    return Number(studentAnswer) === Number(correctAnswer);
}

function getTaskGroup(question, answerKeyTaskGroups, studentTaskGroups) {
    const groupId = question?.taskGroupId;
    if (!groupId) return null;

    const answerKeyGroup = (answerKeyTaskGroups || []).find(group => group.id === groupId);
    const studentGroup = (studentTaskGroups || []).find(group => group.id === groupId);
    const sourceGroup = studentGroup || answerKeyGroup;

    if (!sourceGroup) return null;

    return cleanValue({
        id: groupId,
        title: sourceGroup.title ?? answerKeyGroup?.title ?? "",
        type: sourceGroup.type ?? question.type,
        sharedText: sourceGroup.sharedText ?? answerKeyGroup?.sharedText ?? "",
        sharedOptions: clone(sourceGroup.sharedOptions ?? answerKeyGroup?.sharedOptions ?? []),
        interaction: sourceGroup.interaction ?? answerKeyGroup?.interaction ?? null
    });
}

function getQuestionScore(question, answer, studentQuestion, subject) {
    const structure = getSubjectStructure(subject);

    switch (question.type) {
        case "single":
        case "cloze": {
            return {
                score: compareIndex(answer, question.correctIndex) ? 1 : 0,
                maxScore: 1
            };
        }

        case "matching": {
            const correctMap = question.correctMap || [];
            const maxPairs = Math.min(
                correctMap.length,
                structure?.matchingPairs ?? correctMap.length
            );

            let score = 0;

            for (let i = 0; i < maxPairs; i++) {
                if (compareIndex(answer?.[i], correctMap[i])) {
                    score++;
                }
            }

            return {
                score,
                maxScore: maxPairs
            };
        }

        case "sequence": {
            const originalIds = question.sequenceItemIds || [];
            const displayedIds = studentQuestion?.sequenceItemIds || [];

            if (
                originalIds.length === 0 ||
                displayedIds.length === 0 ||
                originalIds.length !== displayedIds.length
            ) {
                return {
                    score: 0,
                    maxScore: originalIds.length
                };
            }

            let score = 0;

            for (let i = 0; i < displayedIds.length; i++) {
                const correctPosition = originalIds.indexOf(displayedIds[i]);

                if (
                    correctPosition !== -1 &&
                    compareIndex(answer?.[i], correctPosition)
                ) {
                    score++;
                }
            }

            return {
                score,
                maxScore: originalIds.length
            };
        }

        case "biologyGroups": {
            const groups = question.groups || [];
            let score = 0;

            for (let i = 0; i < groups.length; i++) {
                if (compareIndex(answer?.[i], groups[i].correctIndex)) {
                    score++;
                }
            }

            return {
                score,
                maxScore: groups.length
            };
        }

        case "select3":
        case "multiple": {
            const correctIndices = question.correctIndices || [];
            const selectedIndices = Array.isArray(answer) ? answer : [];
            const correctSet = new Set(correctIndices.map(Number));
            const selectedSet = new Set(selectedIndices.map(Number));

            let score = 0;

            for (const selected of selectedSet) {
                if (correctSet.has(selected)) {
                    score++;
                }
            }

            return {
                score,
                maxScore: correctSet.size
            };
        }

        case "short": {
            const correctAnswer = normalizeAnswer(question.correctAnswer);
            const studentAnswer = normalizeAnswer(answer);
            const maxScore = structure?.shortMaxScore ?? 1;

            return {
                score: studentAnswer !== "" && studentAnswer === correctAnswer ? maxScore : 0,
                maxScore
            };
        }

        case "imageMatching":
        case "textMatching":
        case "phraseCloze": {
            return {
                score: compareIndex(answer, question.correctOptionIndex) ? 1 : 0,
                maxScore: 1
            };
        }

        case "readingComprehension":
        case "multipleChoiceCloze": {
            return {
                score: compareIndex(answer, question.correctIndex) ? 1 : 0,
                maxScore: 1
            };
        }

        default:
            throw new Error(`Невідомий тип завдання: ${question.type}`);
    }
}

function createQuestionDetails(
    question,
    studentQuestion,
    answer,
    answerKeyTaskGroups = [],
    studentTaskGroups = []
) {
    const details = {
        prompt: question.prompt ?? "",
        images: clone(studentQuestion?.images ?? question.images ?? []),
        type: question.type,
        studentAnswer: clone(answer)
    };

    const taskGroup = getTaskGroup(
        question,
        answerKeyTaskGroups,
        studentTaskGroups
    );

    if (taskGroup) {
        details.taskGroup = taskGroup;
    }

    switch (question.type) {
        case "single":
        case "cloze": {
            details.options = clone(
                question.options ?? studentQuestion?.options ?? []
            );
            details.correctIndex = question.correctIndex ?? null;
            details.selectedIndex = answer ?? null;
            break;
        }

        case "matching": {
            const leftItems = question.leftItems || [];
            const rightItems = question.rightItems || [];
            const correctMap = question.correctMap || [];
            const studentMap = answer || {};

            details.leftItems = clone(leftItems);
            details.rightItems = clone(rightItems);

            details.pairs = leftItems.map((leftText, index) => {
                const correctIndex = correctMap[index];
                const studentIndex = studentMap[index];

                return {
                    leftIndex: index,
                    leftText: leftText ?? "",
                    correctIndex: correctIndex ?? null,
                    correctText: rightItems[correctIndex] ?? "",
                    studentIndex: studentIndex ?? null,
                    studentText: rightItems[studentIndex] ?? ""
                };
            });

            break;
        }

        case "sequence": {
            const items = studentQuestion?.items ?? question.items ?? [];
            const displayedIds = studentQuestion?.sequenceItemIds || [];
            const originalIds = question.sequenceItemIds || [];

            details.items = items.map((item, index) => {
                const itemId = displayedIds[index];
                const originalPosition = originalIds.indexOf(itemId);

                return {
                    text: item ?? "",
                    studentPosition: answer?.[index] === undefined
                        ? null
                        : Number(answer[index]) + 1,
                    correctPosition: originalPosition === -1
                        ? null
                        : originalPosition + 1
                };
            });

            break;
        }

        case "biologyGroups": {
            const groups = question.groups || [];

            details.groups = groups.map((group, index) => ({
                options: clone(group.options || []),
                correctIndex: group.correctIndex ?? null,
                studentIndex: answer?.[index] ?? null
            }));

            break;
        }

        case "select3":
        case "multiple": {
            details.options = clone(
                question.options ?? studentQuestion?.options ?? []
            );
            details.correctIndices = clone(question.correctIndices || []);
            details.selectedIndices = clone(Array.isArray(answer) ? answer : []);
            break;
        }

        case "short": {
            details.correctAnswer = question.correctAnswer ?? "";
            details.studentAnswer = answer ?? "";
            break;
        }

        case "imageMatching":
        case "textMatching":
        case "phraseCloze": {
            details.options = clone(
                question.options ?? studentQuestion?.options ?? []
            );
            details.correctOptionIndex = question.correctOptionIndex ?? null;
            details.selectedOptionIndex = answer ?? null;
            break;
        }

        case "readingComprehension":
        case "multipleChoiceCloze": {
            details.options = clone(
                question.options ?? studentQuestion?.options ?? []
            );
            details.correctIndex = question.correctIndex ?? null;
            details.selectedIndex = answer ?? null;
            break;
        }
    }

    return cleanValue(details);
}

export function calculateTestScore({
    answerKeyQuestions,
    studentQuestions,
    answers,
    testId,
    subject,
    answerKeyTaskGroups = [],
    studentTaskGroups = []
}) {
    if (!Array.isArray(answerKeyQuestions)) {
        throw new Error("Некоректний ключ відповідей: відсутній масив питань.");
    }

    if (!Array.isArray(studentQuestions)) {
        throw new Error("Некоректна копія тесту учня: відсутній масив питань.");
    }

    let correctPoints = 0;
    let maxPoints = 0;
    const questionResults = [];

    for (const question of answerKeyQuestions) {
        const answerKey = `${testId}_${question.number}`;
        const answer = answers?.[answerKey];

        const studentQuestion = studentQuestions.find(
            item => Number(item.number) === Number(question.number)
        );

        if (!studentQuestion) {
            console.warn(`Не знайдено копію питання №${question.number}`);
        }

        const result = getQuestionScore(
            question,
            answer,
            studentQuestion,
            subject
        );

        correctPoints += result.score;
        maxPoints += result.maxScore;

        const details = createQuestionDetails(
            question,
            studentQuestion,
            answer,
            answerKeyTaskGroups,
            studentTaskGroups
        );

        questionResults.push({
            questionNumber: question.number ?? null,
            type: question.type ?? "",
            score: result.score,
            maxScore: result.maxScore,
            details
        });
    }

    return cleanValue({
        correctPoints,
        maxPoints,
        questionResults
    });
}
