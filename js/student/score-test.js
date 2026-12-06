
import { db } from "../config/firebase.js";

import {
    doc,
    getDoc,
    setDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

import {
    calculateTestScore
} from "../admin/scoring.js";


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


    // =====================================================
    // ОЦІНЮВАННЯ КОЖНОГО ПРЕДМЕТА
    // =====================================================

    for (const item of subjects) {
        const testId = item.testId;

        if (!testId) {
            throw new Error(
                `Не визначено testId для предмета: ${item.subject || "невідомий"}`
            );
        }

        const documentId = `${sessionId}_${testId}`;

        console.log("Оцінювання предмета:", {
            subject: item.subject,
            testId,
            documentId
        });


        // -------------------------------------------------
        // 1. ЧИТАННЯ КЛЮЧА ВІДПОВІДЕЙ
        // -------------------------------------------------

        let keySnapshot;

        try {
            console.log(
                "Читання sessionAnswerKeys:",
                documentId
            );

            keySnapshot = await getDoc(
                doc(db, "sessionAnswerKeys", documentId)
            );

            console.log("sessionAnswerKeys:", {
                exists: keySnapshot.exists(),
                id: keySnapshot.id
            });

        } catch (error) {

            console.error(
                "ПОМИЛКА ЧИТАННЯ sessionAnswerKeys:",
                error.code,
                error.message,
                "documentId:",
                documentId
            )

            throw error;
        }

        if (!keySnapshot.exists()) {
            throw new Error(
                `Не знайдено ключ відповідей для предмета: ${item.subject}`
            );
        }


        // -------------------------------------------------
        // 2. ЧИТАННЯ КОПІЇ ТЕСТУ
        // -------------------------------------------------

        let copySnapshot;

        try {
            console.log(
                "Читання sessionTestCopies:",
                documentId
            );

            copySnapshot = await getDoc(
                doc(db, "sessionTestCopies", documentId)
            );

            console.log("sessionTestCopies:", {
                exists: copySnapshot.exists(),
                id: copySnapshot.id
            });

        } catch (error) {
            console.error(
                "ПОМИЛКА ЧИТАННЯ sessionTestCopies:",
                {
                    code: error.code,
                    message: error.message,
                    documentId,
                    sessionId,
                    testId
                }
            );

            throw error;
        }

        if (!copySnapshot.exists()) {
            throw new Error(
                `Не знайдено копію тесту для предмета: ${item.subject}`
            );
        }


        // -------------------------------------------------
        // 3. ПІДГОТОВКА ДАНИХ
        // -------------------------------------------------

        const answerKey = keySnapshot.data();
        const studentCopy = copySnapshot.data();

        if (!Array.isArray(answerKey.questions)) {
            console.error(
                "Некоректна структура ключа відповідей:",
                answerKey
            );

            throw new Error(
                `У ключі відповідей немає масиву questions: ${item.subject}`
            );
        }

        if (!Array.isArray(studentCopy.questions)) {
            console.error(
                "Некоректна структура копії тесту:",
                studentCopy
            );

            throw new Error(
                `У копії тесту немає масиву questions: ${item.subject}`
            );
        }

        console.log("Структура даних:", {
            subject: item.subject,
            answerKeyQuestions: answerKey.questions.length,
            studentQuestions: studentCopy.questions.length
        });


        // -------------------------------------------------
        // 4. АВТОМАТИЧНЕ ОЦІНЮВАННЯ
        // -------------------------------------------------

        let score;

        try {

            score = calculateTestScore({
                answerKeyQuestions: answerKey.questions,
                studentQuestions: studentCopy.questions,
                answers,
                testId,
                subject: item.subject
            });

        } catch (error) {
            console.error(
                "ПОМИЛКА calculateTestScore:",
                {
                    subject: item.subject,
                    testId,
                    message: error.message,
                    error
                }
            );

            throw error;
        }

        if (
            !score
            || typeof score.correctPoints !== "number"
            || typeof score.maxPoints !== "number"
        ) {
            console.error("Некоректний результат оцінювання:", score);

            throw new Error(
                `Не вдалося обчислити результат предмета: ${item.subject}`
            );
        }

        console.log("Предмет оцінено:", {
            subject: item.subject,
            correctPoints: score.correctPoints,
            maxPoints: score.maxPoints
        });


        // -------------------------------------------------
        // 5. ЗБЕРЕЖЕННЯ РЕЗУЛЬТАТУ ПРЕДМЕТА
        // -------------------------------------------------

        results.push({
            testId,
            title: item.title || answerKey.title || item.subject,
            subject: item.subject,
            score: score.correctPoints,
            maxScore: score.maxPoints,
            questionResults: score.questionResults
        });
    }


    // =====================================================
    // ЗАГАЛЬНИЙ РЕЗУЛЬТАТ
    // =====================================================

    const totalScore = results.reduce(
        (sum, item) => sum + item.score,
        0
    );

    const totalMaxScore = results.reduce(
        (sum, item) => sum + item.maxScore,
        0
    );

    const averageScore = results.length
        ? Number((totalScore / results.length).toFixed(2))
        : 0;

    const averagePercent = totalMaxScore
        ? Number(
            ((totalScore / totalMaxScore) * 100).toFixed(2)
        )
        : 0;


    // =====================================================
    // ПІДГОТОВКА ДОКУМЕНТА РЕЗУЛЬТАТУ
    // =====================================================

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


    // =====================================================
    // ЗАПИС РЕЗУЛЬТАТУ У FIRESTORE
    // =====================================================

    try {
        console.log(
            "Запис результату в testResults:",
            resultId
        );

        await setDoc(
            doc(db, "testResults", resultId),
            resultData
        );

        console.log(
            "Результат успішно записано:",
            resultId
        );

    } catch (error) {
        console.error(
            "ПОМИЛКА ЗАПИСУ testResults:",
            {
                code: error.code,
                message: error.message,
                resultId,
                studentId,
                sessionId,
                classId: session.classId
            }
        );

        throw error;
    }


    console.log("========== ОЦІНЮВАННЯ ЗАВЕРШЕНО ==========");

    return resultData;
}
