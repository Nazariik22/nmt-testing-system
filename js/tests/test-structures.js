// =====================================================
// NMT SYSTEM — СТРУКТУРИ ТЕСТІВ
// =====================================================

// Типи завдань, які підтримує конструктор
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
        name: "Вибір трьох відповідей",
        description: "Вибір трьох правильних варіантів"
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


// Назви типів завдань для відображення в конструкторі
export const QUESTION_LABELS = {
    single: "Одна правильна відповідь",
    matching: "Встановлення відповідності",
    sequence: "Встановлення послідовності",
    select3: "Вибір трьох відповідей",
    biologyGroups: "Завдання з біологічними групами",
    short: "Коротка відповідь",
    cloze: "Заповнення пропусків"
};


// =====================================================
// СТРУКТУРИ ПРЕДМЕТІВ
// =====================================================

export const TEST_STRUCTURES = {

    "Українська мова": {
        totalQuestions: 30,
        questionDistribution: {
            single: 25,
            matching: 5
        },
        imagesAllowed: true,
        formulasAllowed: false
    },

    "Українська література": {
        totalQuestions: 30,
        questionDistribution: {
            single: 25,
            matching: 5
        },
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
        imagesAllowed: true,
        formulasAllowed: true
    }
};


// =====================================================
// ОТРИМАННЯ СТРУКТУРИ ПРЕДМЕТА
// =====================================================

export function getSubjectStructure(subjectName) {
    const structure = TEST_STRUCTURES[subjectName];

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


// =====================================================
// ДОЗВОЛЕНІ ТИПИ ЗАВДАНЬ
// =====================================================

export function getAllowedQuestionTypes(subjectName) {
    const structure = getSubjectStructure(subjectName);

    if (!structure) {
        return [];
    }

    return Object.keys(structure.questionDistribution);
}


// =====================================================
// ПЕРЕВІРКА КІЛЬКОСТІ ЗАВДАНЬ
// =====================================================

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


// =====================================================
// СТВОРЕННЯ ПОРОЖНІХ ЗАВДАНЬ
// =====================================================

export function createEmptyQuestions(subjectName) {
    const structure = getSubjectStructure(subjectName);

    if (!structure) {
        return [];
    }

    const questions = [];

    for (const [type, count] of Object.entries(
        structure.questionDistribution
    )) {

        for (let i = 0; i < count; i++) {

            let questionType = type;

            // У конструкторі ці типи мають окремі компоненти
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

                case "matching":
                    question.leftItems = ["", "", "", ""];
                    question.rightItems = ["", "", "", "", ""];
                    question.correctMap = [null, null, null, null];
                    break;

                case "sequence":
                    question.items = ["", "", "", ""];
                    break;

                case "select3":
                    question.options = [
                        "", "", "", "", "", "", ""
                    ];
                    question.correctIndices = [];
                    break;

                case "biologyGroups":
                    question.groups = Array.from(
                        { length: 3 },
                        () => ({
                            options: ["", "", "", ""],
                            correctIndex: null
                        })
                    );
                    break;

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