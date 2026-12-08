
import { db } from "../config/firebase.js";
import {
    collection,
    getDocs
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";
import {
    convertToNmtScore,
    getNmtCompatibility,
    getNmtTable
} from "./nmt-conversion-tables.js";

function getTimestampValue(value) {
    if (!value) return 0;
    if (typeof value.toMillis === "function") return value.toMillis();
    if (typeof value.toDate === "function") return value.toDate().getTime();
    if (value instanceof Date) return value.getTime();
    const parsed = new Date(value).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
}

function getClassName(classData, fallback = "") {
    return classData?.displayName || classData?.name || classData?.className || classData?.title || fallback || "Клас не визначено";
}

export function normalizeSubjectKey(subject) {
    return String(subject || "").trim().toLowerCase().replaceAll("і", "i").replaceAll("ї", "i").replaceAll("є", "e").replaceAll("ґ", "g").replaceAll(" ", "_");
}

function hasStudentAnswer(value) {
    if (value === null || value === undefined) return false;
    if (typeof value === "string") return value.trim().length > 0;
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === "object") return Object.keys(value).length > 0;
    return true;
}

function isQuestionAnswered(questionResult) {
    if (!questionResult) return false;
    const details = questionResult.details;
    if (details && typeof details === "object") {
        const studentAnswerFields = ["selectedIndex", "selectedIndices", "selectedOption", "selectedOptions", "selectedAnswer", "studentAnswer", "pairs", "items", "groups"];
        for (const field of studentAnswerFields) {
            if (Object.prototype.hasOwnProperty.call(details, field) && hasStudentAnswer(details[field])) return true;
        }
    }
    return Number(questionResult.score) > 0;
}

function getQuestionStatistics(questionResults) {
    const questions = Array.isArray(questionResults) ? questionResults : [];
    let answeredCount = 0;
    let correctCount = 0;
    questions.forEach(question => {
        const score = Number(question.score) || 0;
        const maxScore = Number(question.maxScore) || 0;
        if (isQuestionAnswered(question)) answeredCount++;
        if (maxScore > 0 && Math.abs(score - maxScore) < 0.000001) correctCount++;
    });
    return { totalQuestions: questions.length, answeredCount, correctCount };
}

function getNmtResult(subject, score, maxScore) {
    const table = getNmtTable(subject);
    const compatibility = getNmtCompatibility(subject, maxScore);
    if (!table) return { nmtScore: null, nmtStatus: "unsupported", nmtStatusText: "Немає таблиці НМТ" };
    if (!compatibility.compatible) return { nmtScore: null, nmtStatus: "incompatible", nmtStatusText: "Несумісна шкала", nmtReason: compatibility.reason };
    if (!Number.isFinite(score) || score <= 0) return { nmtScore: null, nmtStatus: "invalid", nmtStatusText: "Некоректний результат" };
    if (score < table.minScore) return { nmtScore: null, nmtStatus: "below-threshold", nmtStatusText: "Нижче порога" };
    const nmtScore = convertToNmtScore(subject, score, maxScore);
    if (nmtScore === null) return { nmtScore: null, nmtStatus: "invalid", nmtStatusText: "Не конвертовано" };
    return { nmtScore, nmtStatus: "valid", nmtStatusText: "Зараховано" };
}

function buildSubjectRankings(latestResults) {
    const grouped = new Map();
    latestResults.forEach(result => {
        if (result.score <= 0 || result.nmtScore === null || result.nmtStatus !== "valid") return;
        if (!grouped.has(result.subjectKey)) grouped.set(result.subjectKey, []);
        grouped.get(result.subjectKey).push(result);
    });
    const rankings = [];
    grouped.forEach((results, subjectKey) => {
        results.sort((a, b) => b.nmtScore - a.nmtScore || b.score - a.score || a.studentName.localeCompare(b.studentName, "uk"));
        let previousScore = null;
        let currentRank = 0;
        results.forEach((result, index) => {
            if (result.nmtScore !== previousScore) {
                currentRank = index + 1;
                previousScore = result.nmtScore;
            }
            result.rank = currentRank;
            rankings.push({ ...result, rank: currentRank });
        });
    });
    return rankings.sort((a, b) => a.subject.localeCompare(b.subject, "uk") || a.rank - b.rank);
}

export async function loadAdminStatisticsData() {
    const [usersSnapshot, classesSnapshot, resultsSnapshot] = await Promise.all([
        getDocs(collection(db, "users")),
        getDocs(collection(db, "classes")),
        getDocs(collection(db, "testResults"))
    ]);
    const students = [];
    const studentMap = new Map();
    const classMap = new Map();
    classesSnapshot.forEach(document => {
        const data = document.data();
        classMap.set(document.id, { id: document.id, ...data, displayName: getClassName(data) });
    });
    usersSnapshot.forEach(document => {
        const data = document.data();
        if (data.role !== "student") return;
        const student = {
            id: document.id,
            fullName: String(data.fullName || "").trim(),
            classId: data.classId || "",
            className: "",
            isActive: data.isActive === true || data.active === true
        };
        student.className = getClassName(classMap.get(student.classId), data.className);
        students.push(student);
        studentMap.set(document.id, student);
    });
    const attempts = [];
    resultsSnapshot.forEach(document => {
        const data = document.data();
        if (data.status !== "published" || !data.studentId || !Array.isArray(data.subjects)) return;
        const student = studentMap.get(data.studentId);
        if (!student) return;
        const completedAt = getTimestampValue(data.completedAt);
        if (!completedAt) return;
        data.subjects.forEach(subjectResult => {
            const score = Number(subjectResult.score);
            const maxScore = Number(subjectResult.maxScore);
            if (!subjectResult.subject || !Number.isFinite(score) || !Number.isFinite(maxScore) || score <= 0 || maxScore <= 0) return;
            const questionResults = Array.isArray(subjectResult.questionResults) ? subjectResult.questionResults : [];
            const questionStatistics = getQuestionStatistics(questionResults);
            const nmtResult = getNmtResult(subjectResult.subject, score, maxScore);
            attempts.push({
                id: `${document.id}_${normalizeSubjectKey(subjectResult.subject)}`,
                resultId: document.id,
                studentId: data.studentId,
                studentName: student.fullName || "Ім’я не вказано",
                classId: student.classId || data.classId || "",
                className: student.className || data.className || "Клас не визначено",
                sessionId: data.sessionId,
                sessionTitle: data.sessionTitle || "Тестування",
                testId: subjectResult.testId || "",
                subject: subjectResult.subject,
                subjectKey: normalizeSubjectKey(subjectResult.subject),
                score,
                maxScore,
                nmtScore: nmtResult.nmtScore,
                nmtStatus: nmtResult.nmtStatus,
                nmtStatusText: nmtResult.nmtStatusText,
                nmtReason: nmtResult.nmtReason || "",
                questionResults,
                totalQuestions: questionStatistics.totalQuestions,
                answeredCount: questionStatistics.answeredCount,
                correctCount: questionStatistics.correctCount,
                completedAt,
                completedAtDate: new Date(completedAt)
            });
        });
    });
    attempts.sort((a, b) => a.completedAt - b.completedAt);
    const latestMap = new Map();
    attempts.forEach(attempt => {
        const key = `${attempt.studentId}_${attempt.subjectKey}`;
        const previous = latestMap.get(key);
        if (!previous || attempt.completedAt >= previous.completedAt) latestMap.set(key, attempt);
    });
    const latestResults = Array.from(latestMap.values());
    latestResults.forEach(result => { result.rank = null; });
    const rankings = buildSubjectRankings(latestResults);
    students.sort((a, b) => a.className.localeCompare(b.className, "uk") || a.fullName.localeCompare(b.fullName, "uk"));
    latestResults.sort((a, b) => a.className.localeCompare(b.className, "uk") || a.studentName.localeCompare(b.studentName, "uk"));
    return {
        students,
        classes: Array.from(classMap.values()),
        attempts,
        latestResults,
        rankings
    };
}

export function getStudentSubjectHistory(attempts, studentId, subjectKey) {
    return attempts.filter(attempt => attempt.studentId === studentId && attempt.subjectKey === subjectKey).sort((a, b) => a.completedAt - b.completedAt);
}

export function getAvailableSubjects(attempts) {
    const subjects = new Map();
    attempts.forEach(attempt => {
        if (!subjects.has(attempt.subjectKey)) subjects.set(attempt.subjectKey, { key: attempt.subjectKey, name: attempt.subject });
    });
    return Array.from(subjects.values()).sort((a, b) => a.name.localeCompare(b.name, "uk"));
}
