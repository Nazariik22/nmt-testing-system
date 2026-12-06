
export const QUESTION_TYPES = {
    single: {
        id: "single",
        name: "Одна правильна відповідь",
        description: "Вибір одного правильного варіанта відповіді"
    },
    matching: {
        id: "matching",
        name: "Встановлення відповідності",
        description: "Установлення логічних пар"
    },
    sequence: {
        id: "sequence",
        name: "Встановлення послідовності",
        description: "Розташування елементів у правильному порядку"
    },
    multiple: {
        id: "multiple",
        name: "Вибір кількох відповідей",
        description: "Вибір кількох правильних варіантів"
    },
    select3: {
        id: "select3",
        name: "Вибір трьох відповідей",
        description: "Вибір трьох правильних варіантів"
    },
    biologyGroups: {
        id: "biologyGroups",
        name: "Завдання з біологічними групами",
        description: "Вибір правильних відповідей у групах"
    },
    short: {
        id: "short",
        name: "Коротка відповідь",
        description: "Введення числової відповіді"
    },
    cloze: {
        id: "cloze",
        name: "Заповнення пропусків",
        description: "Вибір правильних варіантів для пропусків у тексті"
    }
};

export const QUESTION_LABELS = {
    single: "Одна правильна відповідь",
    matching: "Встановлення відповідності",
    sequence: "Встановлення послідовності",
    multiple: "Вибір кількох відповідей",
    select3: "Вибір трьох відповідей",
    biologyGroups: "Завдання з біологічними групами",
    short: "Коротка відповідь",
    cloze: "Заповнення пропусків"
};

export const TEST_STRUCTURES = {
    "Українська мова": {
        totalQuestions: 30,
        questionDistribution: {
            single: 25,
            matching: 5
        },
        matchingPairs: 4,
        matchingOptions: 5,
        imagesAllowed: true,
        formulasAllowed: false
    },
    "Українська література": {
        totalQuestions: 30,
        questionDistribution: {
            single: 25,
            matching: 5
        },
        matchingPairs: 4,
        matchingOptions: 5,
        imagesAllowed: true,
        formulasAllowed: false
    },
    "Математика": {
        totalQuestions: 22,
        questionDistribution: {
            single: 15,
            matching: 3,
            short: 4
        },
        matchingPairs: 3,
        matchingOptions: 4,
        shortMaxScore: 2,
        imagesAllowed: true,
        formulasAllowed: true
    },
    "Історія України": {
        totalQuestions: 30,
        questionDistribution: {
            single: 20,
            matching: 4,
            sequence: 3,
            multiple: 3
        },
        matchingPairs: 4,
        matchingOptions: 5,
        sequenceItems: 3,
        multipleMaxScore: 3,
        imagesAllowed: true,
        formulasAllowed: false
    },
    "Англійська мова": {
        totalQuestions: 32,
        questionDistribution: {
            single: 5,
            matching: 11,
            cloze: 16
        },
        matchingPairs: 1,
        matchingOptions: 4,
        imagesAllowed: false,
        formulasAllowed: false
    },
    "Біологія": {
        totalQuestions: 30,
        questionDistribution: {
            single: 24,
            matching: 4,
            multiple: 2
        },
        matchingPairs: 4,
        matchingOptions: 5,
        biologyGroups: 3,
        imagesAllowed: true,
        formulasAllowed: false
    },
    "Географія": {
        totalQuestions: 30,
        questionDistribution: {
            single: 20,
            short: 4,
            multiple: 6
        },
        shortMaxScore: 2,
        multipleMaxScore: 3,
        imagesAllowed: true,
        formulasAllowed: false
    },
    "Фізика": {
        totalQuestions: 22,
        questionDistribution: {
            single: 14,
            matching: 2,
            short: 6
        },
        matchingPairs: 3,
        matchingOptions: 4,
        shortMaxScore: 2,
        imagesAllowed: true,
        formulasAllowed: true
    },
    "Хімія": {
        totalQuestions: 24,
        questionDistribution: {
            single: 18,
            matching: 2,
            short: 4
        },
        matchingPairs: 3,
        matchingOptions: 4,
        shortMaxScore: 2,
        imagesAllowed: true,
        formulasAllowed: true
    }
};

export function getSubjectStructure(subjectName) {
    const normalizedName = String(subjectName ?? "").trim();
    const structure = TEST_STRUCTURES[normalizedName];

    if (!structure) {
        return null;
    }

    return {
        ...structure,
        questionDistribution: {
            ...structure.questionDistribution
        }
    };
}

export function getAllowedQuestionTypes(subjectName) {
    const structure = getSubjectStructure(subjectName);

    return structure
        ? Object.keys(structure.questionDistribution)
        : [];
}

export function validateQuestionCount(subjectName) {
    const structure = getSubjectStructure(subjectName);

    if (!structure) {
        return false;
    }

    const actualCount = Object.values(
        structure.questionDistribution
    ).reduce((sum, count) => sum + count, 0);

    return actualCount === structure.totalQuestions;
}

export function createEmptyQuestions(subjectName) {
    const structure = getSubjectStructure(subjectName);

    if (!structure) {
        return [];
    }

    const questions = [];

    for (const [type, count] of Object.entries(structure.questionDistribution)) {
        for (let i = 0; i < count; i++) {
            let questionType = type;

            if (type === "multiple") {
                questionType = subjectName === "Біологія"
                    ? "biologyGroups"
                    : "select3";
            }

            const question = {
                number: questions.length + 1,
                type: questionType,
                prompt: "",
                images: []
            };

            switch (questionType) {
                case "single":
                    question.options = ["", "", "", "", ""];
                    question.correctIndex = null;
                    break;

                case "matching": {
                    const pairs = structure.matchingPairs || 4;
                    const options = structure.matchingOptions || pairs + 1;

                    question.leftItems = Array(pairs).fill("");
                    question.rightItems = Array(options).fill("");
                    question.correctMap = Array(pairs).fill(null);
                    break;
                }

                case "sequence": {
                    const itemsCount = structure.sequenceItems || 4;

                    question.items = Array(itemsCount).fill("");
                    break;
                }

                case "select3":
                    question.options = ["", "", "", "", "", "", ""];
                    question.correctIndices = [];
                    break;

                case "biologyGroups": {
                    const groupsCount = structure.biologyGroups || 3;

                    question.groups = Array.from(
                        { length: groupsCount },
                        () => ({
                            options: ["", "", "", ""],
                            correctIndex: null
                        })
                    );
                    break;
                }

                case "short":
                    question.correctAnswer = "";
                    break;

                case "cloze":
                    question.options = ["", "", "", ""];
                    question.correctIndex = null;
                    break;
            }

            questions.push(question);
        }
    }

    return questions;
}
