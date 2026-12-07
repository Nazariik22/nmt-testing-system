
import { db } from "../config/firebase.js";
import {
    doc,
    getDoc,
    setDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";
import { calculateTestScore } from "../admin/scoring.js";
function cleanFirestoreData(value) {
    if (Array.isArray(value)) {
        return value.map(item =>
            item === undefined ? null : cleanFirestoreData(item)
        );
    }

    if (value && typeof value === "object" && !(value instanceof Date)) {
        const cleaned = {};

        for (const [key, item] of Object.entries(value)) {
            if (item !== undefined) {
                cleaned[key] = cleanFirestoreData(item);
            }
        }

        return cleaned;
    }

    return value;
}
export async function scoreStudentAttempt({
    sessionId,
    studentId,
    session,
    attempt
}) {
    console.log("========== ПОЧАТОК ОЦІНЮВАННЯ ==========");

    if (!sessionId || !studentId || !session || !attempt) {
        throw new Error("Недостатньо даних для оцінювання.");
    }

    const subjects = session.subjects;

    if (!Array.isArray(subjects) || subjects.length === 0) {
        throw new Error("У тестуванні не знайдено переліку предметів.");
    }

    const answers = attempt.answers || {};
    const results = [];

    console.log("Дані оцінювання:", {
        sessionId,
        studentId,
        subjectsCount: subjects.length,
        answersCount: Object.keys(answers).length
    });

    for (const item of subjects) {
        const testId = item.testId;

        if (!testId) {
            throw new Error(`Не визначено testId для предмета: ${item.subject || "невідомий"}`);
        }

        const documentId = `${sessionId}_${testId}`;

        console.log("Оцінювання предмета:", {
            subject: item.subject,
            testId,
            documentId
        });

        let keySnapshot;

        try {
            console.log("Читання sessionAnswerKeys:", documentId);
            keySnapshot = await getDoc(doc(db, "sessionAnswerKeys", documentId));
            console.log("sessionAnswerKeys:", {
                exists: keySnapshot.exists(),
                id: keySnapshot.id
            });
        } catch (error) {
            console.error("ПОМИЛКА ЧИТАННЯ sessionAnswerKeys:", {
                code: error.code,
                message: error.message,
                documentId
            });
            throw error;
        }

        if (!keySnapshot.exists()) {
            throw new Error(`Не знайдено ключ відповідей для предмета: ${item.subject}`);
        }

        let copySnapshot;

        try {
            console.log("Читання sessionTestCopies:", documentId);
            copySnapshot = await getDoc(doc(db, "sessionTestCopies", documentId));
            console.log("sessionTestCopies:", {
                exists: copySnapshot.exists(),
                id: copySnapshot.id
            });
        } catch (error) {
            console.error("ПОМИЛКА ЧИТАННЯ sessionTestCopies:", {
                code: error.code,
                message: error.message,
                documentId,
                sessionId,
                testId
            });
            throw error;
        }

        if (!copySnapshot.exists()) {
            throw new Error(`Не знайдено копію тесту для предмета: ${item.subject}`);
        }

        const answerKey = keySnapshot.data();
        const studentCopy = copySnapshot.data();

        if (!Array.isArray(answerKey.questions)) {
            console.error("Некоректна структура ключа відповідей:", answerKey);
            throw new Error(`У ключі відповідей немає масиву questions: ${item.subject}`);
        }

        if (!Array.isArray(studentCopy.questions)) {
            console.error("Некоректна структура копії тесту:", studentCopy);
            throw new Error(`У копії тесту немає масиву questions: ${item.subject}`);
        }

        console.log("Структура даних:", {
            subject: item.subject,
            answerKeyQuestions: answerKey.questions.length,
            studentQuestions: studentCopy.questions.length
        });

        let score;

        try {
            score = calculateTestScore({
                answerKeyQuestions: answerKey.questions,
                studentQuestions: studentCopy.questions,
                answers,
                testId,
                subject: item.subject,
                answerKeyTaskGroups: answerKey.taskGroups || [],
                studentTaskGroups: studentCopy.taskGroups || []
            });
        } catch (error) {
            console.error("ПОМИЛКА calculateTestScore:", {
                subject: item.subject,
                testId,
                message: error.message,
                error
            });
            throw error;
        }

        if (
            !score ||
            typeof score.correctPoints !== "number" ||
            typeof score.maxPoints !== "number"
        ) {
            console.error("Некоректний результат оцінювання:", score);
            throw new Error(`Не вдалося обчислити результат предмета: ${item.subject}`);
        }

        console.log("Предмет оцінено:", {
            subject: item.subject,
            correctPoints: score.correctPoints,
            maxPoints: score.maxPoints
        });

        results.push({
            testId,
            title: item.title || answerKey.title || item.subject,
            subject: item.subject,
            score: score.correctPoints,
            maxScore: score.maxPoints,
            questionResults: score.questionResults || []
        });
    }

    const totalScore = results.reduce((sum, item) => sum + item.score, 0);
    const totalMaxScore = results.reduce((sum, item) => sum + item.maxScore, 0);

    const averageScore = results.length
        ? Number((totalScore / results.length).toFixed(2))
        : 0;

    const averagePercent = totalMaxScore
        ? Number(((totalScore / totalMaxScore) * 100).toFixed(2))
        : 0;

    const resultId = `${sessionId}_${studentId}`;

    const resultData = {
        studentId,
        sessionId,
        sessionTitle: session.title || "Тестування",
        classId: session.classId || "",
        className: session.className || "",
        subjects: results,
        totalScore,
        totalMaxScore,
        averageScore,
        averagePercent,
        status: "published",
        completedAt: serverTimestamp(),
        scoredAt: serverTimestamp()
    };

    console.log("Підсумок оцінювання:", {
        resultId,
        totalScore,
        totalMaxScore,
        averageScore,
        averagePercent,
        subjects: results
    });

    try {
        console.log("Запис результату в testResults:", resultId);
        await setDoc(doc(db, "testResults", resultId), resultData);
        console.log("Результат успішно записано:", resultId);
    } catch (error) {
        console.error("ПОМИЛКА ЗАПИСУ testResults:", {
            code: error.code,
            message: error.message,
            resultId,
            studentId,
            sessionId,
            classId: session.classId
        });
        throw error;
    }

    console.log("========== ОЦІНЮВАННЯ ЗАВЕРШЕНО ==========");

    return resultData;
}
