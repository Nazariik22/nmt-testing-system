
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
        description: "Вибір правильної відповіді для пропуску"
    },
    imageMatching: {
        id: "imageMatching",
        name: "Відповідність зображень",
        description: "Вибір відповідей зі спільного набору до зображень"
    },
    readingComprehension: {
        id: "readingComprehension",
        name: "Читання та розуміння тексту",
        description: "Вибір відповіді на запитання до спільного тексту"
    },
    textMatching: {
        id: "textMatching",
        name: "Відповідність текстів",
        description: "Добір тверджень до коротких текстів"
    },
    phraseCloze: {
        id: "phraseCloze",
        name: "Вставлення фраз у текст",
        description: "Заповнення пропусків фразами зі спільного набору"
    },
    multipleChoiceCloze: {
        id: "multipleChoiceCloze",
        name: "Вставлення слів у текст",
        description: "Вибір одного з чотирьох варіантів для кожного пропуску"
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
    cloze: "Заповнення пропусків",
    imageMatching: "Відповідність зображень",
    readingComprehension: "Читання та розуміння тексту",
    textMatching: "Відповідність текстів",
    phraseCloze: "Вставлення фраз у текст",
    multipleChoiceCloze: "Вставлення слів у текст"
};

const createOptions = (count) => Array.from({ length: count }, () => "");

const createEnglishTaskGroups = () => [
    {
        id: "english_task_1",
        title: "Завдання 1. Відповідність зображень",
        type: "imageMatching",
        startQuestion: 1,
        endQuestion: 5,
        sharedText: "",
        sharedOptions: createOptions(8)
    },
    {
        id: "english_task_2",
        title: "Завдання 2. Читання та розуміння тексту",
        type: "readingComprehension",
        startQuestion: 6,
        endQuestion: 10,
        sharedText: "",
        sharedOptions: []
    },
    {
        id: "english_task_3",
        title: "Завдання 3. Відповідність текстів",
        type: "textMatching",
        startQuestion: 11,
        endQuestion: 16,
        sharedText: "",
        sharedOptions: createOptions(8)
    },
    {
        id: "english_task_4",
        title: "Завдання 4. Вставлення фраз у текст",
        type: "phraseCloze",
        startQuestion: 17,
        endQuestion: 22,
        sharedText: "",
        sharedOptions: createOptions(8),
        interaction: "selectThenPlace"
    },
    {
        id: "english_task_5",
        title: "Завдання 5. Вставлення слів у текст",
        type: "multipleChoiceCloze",
        startQuestion: 23,
        endQuestion: 27,
        sharedText: "",
        sharedOptions: []
    },
    {
        id: "english_task_6",
        title: "Завдання 6. Вставлення слів у текст",
        type: "multipleChoiceCloze",
        startQuestion: 28,
        endQuestion: 32,
        sharedText: "",
        sharedOptions: []
    }
];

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
            imageMatching: 5,
            readingComprehension: 5,
            textMatching: 6,
            phraseCloze: 6,
            multipleChoiceCloze: 10
        },
        taskGroups: createEnglishTaskGroups(),
        imagesAllowed: true,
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

    const result = {
        ...structure,
        questionDistribution: {
            ...structure.questionDistribution
        }
    };

    if (structure.taskGroups) {
        result.taskGroups = structure.taskGroups.map(group => ({
            ...group,
            sharedOptions: [...group.sharedOptions]
        }));
    }

    return result;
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

function createEnglishQuestion(type, number, taskGroupId) {
    const question = {
        number,
        type,
        taskGroupId,
        prompt: "",
        images: []
    };

    switch (type) {
        case "imageMatching":
            question.correctOptionIndex = null;
            break;

        case "readingComprehension":
            question.options = createOptions(4);
            question.correctIndex = null;
            break;

        case "textMatching":
            question.prompt = "";
            question.correctOptionIndex = null;
            break;

        case "phraseCloze":
            question.correctOptionIndex = null;
            break;

        case "multipleChoiceCloze":
            question.options = createOptions(4);
            question.correctIndex = null;
            break;
    }

    return question;
}

export function createEmptyQuestions(subjectName) {
    const structure = getSubjectStructure(subjectName);

    if (!structure) {
        return [];
    }

    if (subjectName === "Англійська мова") {
        const questions = [];

        for (const group of structure.taskGroups) {
            for (
                let number = group.startQuestion;
                number <= group.endQuestion;
                number++
            ) {
                questions.push(
                    createEnglishQuestion(
                        group.type,
                        number,
                        group.id
                    )
                );
            }
        }

        return questions;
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
