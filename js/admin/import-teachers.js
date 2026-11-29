
import { auth, db, secondaryAuth } from "../config/firebase.js";

import {
    onAuthStateChanged,
    signOut,
    createUserWithEmailAndPassword,
    deleteUser,
    setPersistence,
    inMemoryPersistence
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
    collection,
    getDocs,
    doc,
    getDoc,
    setDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

const fileInput = document.getElementById("excel-file");
const previewButton = document.getElementById("preview-button");
const importButton = document.getElementById("import-button");
const previewSection = document.getElementById("preview-section");
const progressSection = document.getElementById("progress-section");
const previewBody = document.getElementById("preview-body");
const fileMessage = document.getElementById("file-message");

const totalCount = document.getElementById("total-count");
const validCount = document.getElementById("valid-count");
const errorCount = document.getElementById("error-count");

const progressBar = document.getElementById("progress-bar");
const progressText = document.getElementById("progress-text");
const importResults = document.getElementById("import-results");

const templateButton = document.getElementById("download-template");

const allowedSubjects = [
    "Українська мова",
    "Українська література",
    "Математика",
    "Історія України",
    "Англійська мова",
    "Біологія",
    "Географія",
    "Фізика",
    "Хімія"
];

let currentAdmin = null;
let adminReady = false;
let parsedTeachers = [];
let existingUsernames = new Set();
let isImporting = false;

function showFileMessage(message, type = "error") {
    fileMessage.textContent = message;
    fileMessage.className = `form-message ${type}`;
}

function hideFileMessage() {
    fileMessage.textContent = "";
    fileMessage.className = "form-message hidden";
}

function normalize(value) {
    return String(value ?? "").trim();
}

function normalizeHeader(value) {
    return normalize(value).toLocaleLowerCase("uk-UA")
        .replace(/\s+/g, " ");
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function getCell(row, ...names) {
    const keys = Object.keys(row);

    for (const name of names) {
        const foundKey = keys.find(
            key => normalizeHeader(key) === normalizeHeader(name)
        );

        if (foundKey !== undefined) {
            return normalize(row[foundKey]);
        }
    }

    return "";
}

function parseSubjects(value) {
    if (!value) return [];

    return [...new Set(
        value.split(";")
            .map(item => item.trim())
            .filter(Boolean)
    )];
}

function validateTeacher(row, excelRowNumber) {
    const username = getCell(row, "Логін", "Логин", "Username")
        .toLowerCase();

    const password = getCell(row, "Пароль", "Password");

    const surname = getCell(row, "Прізвище", "Фамілія", "Surname");
    const firstName = getCell(row, "Ім'я", "Імя", "Имя", "First name");
    const patronymic = getCell(row, "По батькові", "Отчество", "Patronymic");

    const subjectsText = getCell(row, "Предмети", "Предмет", "Subjects");
    const subjects = parseSubjects(subjectsText);

    const fullName = [surname, firstName, patronymic]
        .filter(Boolean)
        .join(" ");

    const errors = [];

    if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
        errors.push("Некоректний логін.");
    }

    if (password.length < 6) {
        errors.push("Пароль має містити щонайменше 6 символів.");
    }

    if (!surname || !firstName) {
        errors.push("Не вказано прізвище або ім'я.");
    }

    if (subjects.length === 0) {
        errors.push("Не вказано жодного предмета.");
    }

    const invalidSubjects = subjects.filter(
        subject => !allowedSubjects.includes(subject)
    );

    if (invalidSubjects.length > 0) {
        errors.push(
            `Невідомі предмети: ${invalidSubjects.join(", ")}.`
        );
    }

    return {
        excelRowNumber,
        username,
        password,
        fullName,
        subjects,
        errors,
        valid: errors.length === 0
    };
}

async function verifyAdmin(user) {
    if (!user) {
        window.location.replace("../index.html");
        return;
    }

    const profileSnapshot = await getDoc(doc(db, "users", user.uid));

    if (!profileSnapshot.exists()) {
        await signOut(auth);
        window.location.replace("../index.html");
        return;
    }

    const profile = profileSnapshot.data();

    if (profile.role !== "admin" || profile.isActive !== true) {
        alert("Доступ дозволено лише адміністратору.");
        window.location.replace("../index.html");
        return;
    }

    currentAdmin = user;
    adminReady = true;

    const usersSnapshot = await getDocs(collection(db, "users"));

    existingUsernames = new Set(
        usersSnapshot.docs
            .map(item => (item.data().username || "").toLowerCase())
            .filter(Boolean)
    );
}

onAuthStateChanged(auth, async user => {
    try {
        await verifyAdmin(user);
    } catch (error) {
        console.error("Помилка перевірки адміністратора:", error);
        alert("Не вдалося перевірити права доступу.");
        window.location.replace("../index.html");
    }
});

// Завантаження Excel-шаблону
templateButton.addEventListener("click", event => {
    event.preventDefault();

    const data = [
        ["Логін", "Пароль", "Прізвище", "Ім'я", "По батькові", "Предмети"],
        ["teacher01", "Pass123", "Петренко", "Олена", "Іванівна", "Математика"],
        ["teacher02", "Pass456", "Іваненко", "Андрій", "Петрович", "Українська мова; Історія України"]
    ];

    const worksheet = XLSX.utils.aoa_to_sheet(data);

    // Стовпець пароля зберігаємо як текст
    for (let row = 2; row <= data.length; row++) {
        const cell = worksheet[`B${row}`];
        if (cell) cell.t = "s";
    }

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Учителі");

    XLSX.writeFile(workbook, "Шаблон_імпорту_вчителів.xlsx");
});

// Перевірка Excel-файлу
previewButton.addEventListener("click", async () => {
    hideFileMessage();
    previewSection.classList.add("hidden");
    importButton.disabled = true;
    parsedTeachers = [];

    const file = fileInput.files[0];

    if (!file) {
        showFileMessage("Спочатку виберіть Excel-файл.");
        return;
    }

    if (!/\.(xlsx|xls)$/i.test(file.name)) {
        showFileMessage("Підтримуються лише файли .xlsx та .xls.");
        return;
    }

    if (typeof XLSX === "undefined") {
        showFileMessage("Не вдалося завантажити бібліотеку Excel. Оновіть сторінку.");
        return;
    }

    try {
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: "array" });

        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];

        const rows = XLSX.utils.sheet_to_json(firstSheet, {
            defval: "",
            raw: false
        });

        if (rows.length === 0) {
            showFileMessage("Файл не містить даних.");
            return;
        }

        parsedTeachers = rows.map((row, index) =>
            validateTeacher(row, index + 2)
        );

        // Перевірка повторення логінів у самому файлі
        const seen = new Set();

        parsedTeachers.forEach(teacher => {
            if (!teacher.username) return;

            if (seen.has(teacher.username)) {
                teacher.errors.push("Повторний логін у файлі.");
                teacher.valid = false;
            } else {
                seen.add(teacher.username);
            }
        });

        // Перевірка логінів, які вже є у Firestore
        parsedTeachers.forEach(teacher => {
            if (teacher.username && existingUsernames.has(teacher.username)) {
                teacher.errors.push("Такий логін уже існує в системі.");
                teacher.valid = false;
            }
        });

        renderPreview();
        previewSection.classList.remove("hidden");

    } catch (error) {
        console.error("Помилка читання Excel:", error);
        showFileMessage("Не вдалося прочитати файл. Перевірте його формат.");
    }
});

function renderPreview() {
    previewBody.innerHTML = "";

    let valid = 0;
    let invalid = 0;

    parsedTeachers.forEach(teacher => {
        if (teacher.valid) valid++;
        else invalid++;

        const status = teacher.valid
            ? '<span class="row-valid">Готовий до імпорту</span>'
            : `<span class="row-error">${escapeHTML(teacher.errors.join(" "))}</span>`;

        const row = document.createElement("tr");

        row.innerHTML = `
            <td>${teacher.excelRowNumber}</td>
            <td>${escapeHTML(teacher.username)}</td>
            <td>${escapeHTML(teacher.fullName)}</td>
            <td>${escapeHTML(teacher.subjects.join(", "))}</td>
            <td>${status}</td>
        `;

        previewBody.appendChild(row);
    });

    totalCount.textContent = parsedTeachers.length;
    validCount.textContent = valid;
    errorCount.textContent = invalid;

    importButton.disabled = valid === 0 || !adminReady;
    importButton.textContent = `Імпортувати вчителів (${valid})`;
}

// Створення облікових записів
importButton.addEventListener("click", async () => {
    if (isImporting || !adminReady || !currentAdmin) return;

    const teachersToImport = parsedTeachers.filter(teacher => teacher.valid);

    if (teachersToImport.length === 0) {
        showFileMessage("Немає коректних записів для імпорту.");
        return;
    }

    const confirmed = confirm(
        `Буде створено ${teachersToImport.length} облікових записів учителів. Продовжити?`
    );

    if (!confirmed) return;

    isImporting = true;
    importButton.disabled = true;
    previewButton.disabled = true;
    fileInput.disabled = true;

    progressSection.classList.remove("hidden");

    let successCount = 0;
    let failedCount = 0;

    importResults.innerHTML = "";

    try {
        await setPersistence(secondaryAuth, inMemoryPersistence);

        for (let index = 0; index < teachersToImport.length; index++) {
            const teacher = teachersToImport[index];
            let createdUser = null;

            try {
                const email = `${teacher.username}@school.test`;

                const credential = await createUserWithEmailAndPassword(
                    secondaryAuth,
                    email,
                    teacher.password
                );

                createdUser = credential.user;

                await setDoc(doc(db, "users", createdUser.uid), {
                    username: teacher.username,
                    fullName: teacher.fullName,
                    role: "teacher",
                    subjects: teacher.subjects,
                    classId: null,
                    isActive: true,
                    createdAt: serverTimestamp(),
                    createdBy: currentAdmin.uid
                });

                await signOut(secondaryAuth);

                successCount++;
                existingUsernames.add(teacher.username);

                addImportResult(
                    `Рядок ${teacher.excelRowNumber}: ${teacher.fullName} — створено`,
                    "success"
                );

            } catch (error) {
                console.error(
                    `Помилка імпорту рядка ${teacher.excelRowNumber}:`,
                    error
                );

                if (createdUser) {
                    try {
                        await deleteUser(createdUser);
                    } catch (deleteError) {
                        console.error("Помилка видалення неповного акаунта:", deleteError);
                    }
                }

                if (secondaryAuth.currentUser) {
                    try {
                        await signOut(secondaryAuth);
                    } catch (signOutError) {
                        console.error("Помилка виходу з додаткового Auth:", signOutError);
                    }
                }

                failedCount++;

                let errorMessage = error.code || error.message || "Невідома помилка";

                if (error.code === "auth/email-already-in-use") {
                    errorMessage = "Логін уже зареєстрований у Firebase Authentication";
                } else if (error.code === "permission-denied") {
                    errorMessage = "Firestore заборонив запис профілю";
                }

                addImportResult(
                    `Рядок ${teacher.excelRowNumber}: ${teacher.fullName} — помилка: ${errorMessage}`,
                    "error"
                );
            }

            const progress = Math.round(
                ((index + 1) / teachersToImport.length) * 100
            );

            progressBar.style.width = `${progress}%`;
            progressText.textContent =
                `Оброблено ${index + 1} із ${teachersToImport.length}`;
        }

    } catch (error) {
        console.error("Помилка імпорту:", error);
        addImportResult("Загальна помилка імпорту: " + (error.code || error.message), "error");

    } finally {
        isImporting = false;

        progressText.textContent =
            `Завершено. Успішно: ${successCount}. Помилок: ${failedCount}.`;

        importButton.textContent = "Імпорт завершено";
    }
});

function addImportResult(message, type) {
    const element = document.createElement("div");
    element.className = type;
    element.textContent = message;
    importResults.appendChild(element);
}
