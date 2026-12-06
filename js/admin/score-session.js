
import { auth, db } from "../config/firebase.js";

import {
    collection,
    doc,
    getDoc,
    getDocs,
    query,
    where,
    setDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

import {
    calculateTestScore
} from "../tests/scoring.js";

export async function scoreSession(sessionId) {
    if (!auth.currentUser) {
        throw new Error("Необхідно увійти в обліковий запис.");
    }

    if (!sessionId) {
        throw new Error("Не вказано ID тестування.");
    }

    const adminSnapshot = await getDoc(
        doc(db, "users", auth.currentUser.uid)
    );

    if (
        !adminSnapshot.exists() ||
        adminSnapshot.data().role !== "admin" ||
        adminSnapshot.data().isActive !== true
    ) {
        throw new Error("Оцінювання доступне лише адміністратору.");
    }

    const sessionRef = doc(db, "testSessions", sessionId);
    const sessionSnapshot = await getDoc(sessionRef);

    if (!sessionSnapshot.exists()) {
        throw new Error("Тестування не знайдено.");
    }

    const session = sessionSnapshot.data();

    const attemptsSnapshot = await getDocs(
        query(
            collection(db, "testAttempts"),
            where("sessionId", "==", sessionId),
            where("status", "==", "completed")
        )
    );

    if (attemptsSnapshot.empty) {
        throw new Error("Немає завершених спроб для оцінювання.");
    }

    const testData = [];

    for (const subjectItem of session.subjects || []) {
        const testId = subjectItem.testId;
        const keyId = `${sessionId}_${testId}`;

        const keySnapshot = await getDoc(
            doc(db, "sessionAnswerKeys", keyId)
        );

        const copySnapshot = await getDoc(
            doc(db, "sessionTestCopies", keyId)
        );

        if (!keySnapshot.exists()) {
            throw new Error(
                `Не знайдено ключ відповідей для предмета «${subjectItem.subject}».`
            );
        }

        if (!copySnapshot.exists()) {
            throw new Error(
                `Не знайдено копію тесту для предмета «${subjectItem.subject}».`
            );
        }

        const answerKey = keySnapshot.data();
        const studentCopy = copySnapshot.data();

        if (
            answerKey.sessionId !== sessionId ||
            answerKey.testId !== testId ||
            studentCopy.sessionId !== sessionId ||
            studentCopy.testId !== testId
        ) {
            throw new Error(
                `Помилка відповідності даних тесту «${subjectItem.title}».`
            );
        }

        testData.push({
            testId,
            subject: subjectItem.subject,
            title: subjectItem.title,
            answerKeyQuestions: answerKey.questions,
            studentQuestions: studentCopy.questions
        });
    }

    const processedResults = [];

    for (const attemptDocument of attemptsSnapshot.docs) {
        const attempt = attemptDocument.data();
        const studentId = attempt.studentId;

        if (!studentId) {
            console.warn(
                "Пропущено спробу без studentId:",
                attemptDocument.id
            );
            continue;
        }

        const studentSnapshot = await getDoc(
            doc(db, "users", studentId)
        );

        if (!studentSnapshot.exists()) {
            console.warn(
                "Не знайдено профіль учня:",
                studentId
            );
            continue;
        }

        const student = studentSnapshot.data();

        if (
            student.role !== "student" ||
            student.isActive !== true ||
            student.classId !== session.classId
        ) {
            console.warn(
                "Пропущено неактивного учня або учня іншого класу:",
                studentId
            );
            continue;
        }

        const answers = attempt.answers || {};
        const subjects = [];

        for (const test of testData) {
            const result = calculateTestScore({
                answerKeyQuestions: test.answerKeyQuestions,
                studentQuestions: test.studentQuestions,
                answers,
                testId: test.testId
            });

            subjects.push({
                testId: test.testId,
                subject: test.subject,
                title: test.title,
                score: result.correctPoints,
                maxScore: result.maxPoints,
                questionResults: result.questionResults
            });
        }

        const totalScore = subjects.reduce(
            (sum, item) => sum + item.score,
            0
        );

        const totalMaxScore = subjects.reduce(
            (sum, item) => sum + item.maxScore,
            0
        );

        const averageScore = subjects.length > 0
            ? Number(
                (
                    subjects.reduce(
                        (sum, item) => sum + item.score,
                        0
                    ) / subjects.length
                ).toFixed(2)
            )
            : 0;

        const averagePercent = totalMaxScore > 0
            ? Number(
                ((totalScore / totalMaxScore) * 100).toFixed(2)
            )
            : 0;

        const resultId = `${sessionId}_${studentId}`;

        const resultRef = doc(
            db,
            "testResults",
            resultId
        );

        const resultData = {
            studentId,
            studentName: student.fullName || "",
            classId: session.classId,
            className: session.className || "",
            sessionId,
            sessionTitle: session.title || "Тестування",
            completedAt: attempt.completedAt || serverTimestamp(),
            subjects,
            totalScore,
            totalMaxScore,
            averageScore,
            averagePercent,
            status: "published",
            scoredAt: serverTimestamp(),
            scoredBy: auth.currentUser.uid
        };

        await setDoc(resultRef, resultData, { merge: true });

        processedResults.push({
            studentId,
            studentName: student.fullName || "",
            subjectsCount: subjects.length,
            totalScore,
            totalMaxScore,
            averageScore
        });
    }

    if (processedResults.length === 0) {
        throw new Error(
            "Не вдалося сформувати результати. Перевірте дані завершених спроб."
        );
    }

    return {
        sessionId,
        sessionTitle: session.title,
        processedCount: processedResults.length,
        results: processedResults
    };
}
