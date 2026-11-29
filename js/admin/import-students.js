
import { auth, db, secondaryAuth } from "../config/firebase.js";

import {
    onAuthStateChanged,
    signOut,
    createUserWithEmailAndPassword,
    deleteUser
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
    collection,
    getDocs,
    doc,
    getDoc,
    setDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

// ==========================================
// ЕЛЕМЕНТИ СТОРІНКИ
// ==========================================

const classSelect = document.getElementById("class-select");
const excelFile = document.getElementById("excel-file");
const previewButton = document.getElementById("preview-button");

const previewSection = document.getElementById("preview-section");
const previewBody = document.getElementById("preview-body");

const totalCount = document.getElementById("total-count");
const validCount = document.getElementById("valid-count");
const errorCount = document.getElementById("error-count");

const importButton = document.getElementById("import-button");
const cancelButton = document.getElementById("cancel-button");

const fileInfo = document.getElementById("file-info");
const classMessage = document.getElementById("class-message");
const previewMessage = document.getElementById("preview-message");

const progressSection = document.getElementById("progress-section");
const progressBar = document.getElementById("progress-bar");
const progressText = document.getElementById("progress-text");
const importResults = document.getElementById("import-results");
const backToUsers = document.getElementById("back-to-users");

// ==========================================
// СТАН
// ==========================================

let currentAdmin = null;
let importedRows = [];
let selectedFile = null;
let isImporting = false;

// ==========================================
// АВТОРИЗАЦІЯ АДМІНІСТРАТОРА
// ==========================================

onAuthStateChanged(auth, async (user) => {
    if (!user) {
        window.location.href = "../index.html";
        return;
    }

    try {
        const profileRef = doc(db, "users", user.uid);
        const profileSnap = await getDoc(profileRef);

        if (!profileSnap.exists()) {
            await signOut(auth);
            window.location.href = "../index.html";
            return;
        }

        const profile = profileSnap.data();

        if (profile.role !== "admin" || profile.isActive !== true) {
            await signOut(auth);
            window.location.href = "../index.html";
            return;
        }

        currentAdmin = user;

        await loadClasses();

    } catch (error) {
        console.error("Помилка перевірки адміністратора:", error);
        classMessage.textContent = "Не вдалося перевірити права доступу.";
        classMessage.className = "message error";
    }
});

// ==========================================
// ЗАВАНТАЖЕННЯ АКТИВНИХ КЛАСІВ
// ==========================================

async function loadClasses() {
    classSelect.innerHTML = '<option value="">Оберіть клас</option>';

    try {
        const snapshot = await getDocs(collection(db, "classes"));

        const classes = [];

        snapshot.forEach((classDoc) => {
            const data = classDoc.data();

            if (data.isActive === true) {
                classes.push({
                    id: classDoc.id,
                    name: data.name || "Без назви"
                });
            }
        });

        classes.sort((a, b) =>
            a.name.localeCompare(b.name, "uk")
        );

        classes.forEach((item) => {
            const option = document.createElement("option");
            option.value = item.id;
            option.textContent = item.name;
            classSelect.appendChild(option);
        });

        if (classes.length === 0) {
            classMessage.textContent = "Немає активних класів.";
            classMessage.className = "message error";
        } else {
            classMessage.textContent = `Знайдено активних класів: ${classes.length}`;
            classMessage.className = "message success";
        }

    } catch (error) {
        console.error("Помилка завантаження класів:", error);
        classMessage.textContent = "Не вдалося завантажити класи.";
        classMessage.className = "message error";
    }
}

// ==========================================
// ВИБІР EXCEL-ФАЙЛУ
// ==========================================

excelFile.addEventListener("change", () => {
    selectedFile = excelFile.files[0] || null;

    importedRows = [];
    previewSection.classList.add("hidden");

    if (!selectedFile) {
        fileInfo.textContent = "";
        previewButton.disabled = true;
        return;
    }

    const extension = selectedFile.name.split(".").pop().toLowerCase();

    if (!["xlsx", "xls"].includes(extension)) {
        fileInfo.textContent = "Непідтримуваний формат файлу.";
        fileInfo.className = "file-info status-error";
        previewButton.disabled = true;
        selectedFile = null;
        return;
    }

    fileInfo.textContent =
        `Обрано файл: ${selectedFile.name} (${formatFileSize(selectedFile.size)})`;

    fileInfo.className = "file-info";
    previewButton.disabled = false;
});

function formatFileSize(bytes) {
    return `${(bytes / 1024).toFixed(1)} КБ`;
}

// ==========================================
// ДОПОМІЖНІ ФУНКЦІЇ ДЛЯ EXCEL
// ==========================================

function normalizeHeader(value) {
    return String(value || "")
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ")
        .replace(/[’‘`]/g, "'");
}

function getCell(row, names) {
    const normalizedRow = {};

    for (const [key, value] of Object.entries(row)) {
        normalizedRow[normalizeHeader(key)] = value;
    }

    for (const name of names) {
        const key = normalizeHeader(name);

        if (normalizedRow[key] !== undefined) {
            return String(normalizedRow[key]).trim();
        }
    }

    return "";
}

function getFullName(row) {
    const fullName = getCell(row, ["ПІБ", "Повне ім'я", "ПІП"]);

    if (fullName) {
        return fullName.replace(/\s+/g, " ").trim();
    }

    const surname = getCell(row, ["Прізвище"]);
    const firstName = getCell(row, ["Ім'я"]);
    const patronymic = getCell(row, ["По батькові", "По-батькові"]);

    return [surname, firstName, patronymic]
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
}

// ==========================================
// ЧИТАННЯ EXCEL
// ==========================================

previewButton.addEventListener("click", async () => {
    if (!selectedFile) {
        alert("Спочатку оберіть Excel-файл.");
        return;
    }

    if (!classSelect.value) {
        alert("Спочатку оберіть клас.");
        return;
    }

    if (!window.XLSX) {
        alert("Не вдалося завантажити бібліотеку Excel. Перезавантажте сторінку.");
        return;
    }

    previewButton.disabled = true;
    previewButton.textContent = "Перевірка...";

    try {
        const buffer = await selectedFile.arrayBuffer();

        const workbook = XLSX.read(buffer, {
            type: "array",
            cellText: true,
            cellDates: false
        });

        if (!workbook.SheetNames.length) {
            throw new Error("Excel-файл не містить аркушів.");
        }

        const worksheet = workbook.Sheets[workbook.SheetNames[0]];

        const rows = XLSX.utils.sheet_to_json(worksheet, {
            defval: "",
            raw: false
        });

        if (rows.length === 0) {
            throw new Error("У файлі немає даних.");
        }

        if (rows.length > 500) {
            throw new Error("За один імпорт дозволено не більше 500 рядків.");
        }

        const preparedRows = rows.map((row, index) => {
            const username = getCell(row, ["Логін", "Username", "Login"])
                .toLowerCase();

            const password = getCell(row, ["Пароль", "Password"]);
            const fullName = getFullName(row);

            const errors = [];

            if (!username) {
                errors.push("Не вказано логін");
            } else if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
                errors.push("Логін: 3–30 символів, лише латиниця, цифри, крапка, дефіс або підкреслення");
            }

            if (!password) {
                errors.push("Не вказано пароль");
            } else if (password.length < 6) {
                errors.push("Пароль має містити щонайменше 6 символів");
            }

            if (!fullName) {
                errors.push("Не вказано ПІБ");
            }

            return {
                rowNumber: index + 2,
                username,
                password,
                fullName,
                errors,
                valid: errors.length === 0
            };
        });

        // Перевірка повторів логінів усередині файлу
        const usernameCounts = {};

        preparedRows.forEach((row) => {
            if (row.username) {
                usernameCounts[row.username] =
                    (usernameCounts[row.username] || 0) + 1;
            }
        });

        preparedRows.forEach((row) => {
            if (row.username && usernameCounts[row.username] > 1) {
                row.errors.push("Повторний логін у файлі");
                row.valid = false;
            }
        });

        // Перевірка логінів, які вже є у Firestore
        const usersSnapshot = await getDocs(collection(db, "users"));

        const existingUsernames = new Set();

        usersSnapshot.forEach((userDoc) => {
            const data = userDoc.data();

            if (data.username) {
                existingUsernames.add(
                    String(data.username).trim().toLowerCase()
                );
            }
        });

        preparedRows.forEach((row) => {
            if (
                row.username &&
                existingUsernames.has(row.username)
            ) {
                row.errors.push("Такий логін уже існує в системі");
                row.valid = false;
            }
        });

        importedRows = preparedRows;

        renderPreview();

    } catch (error) {
        console.error("Помилка читання Excel:", error);

        previewMessage.textContent =
            error.message || "Не вдалося прочитати Excel-файл.";

        previewMessage.className = "message error";
        previewSection.classList.remove("hidden");

    } finally {
        previewButton.disabled = false;
        previewButton.textContent = "Перевірити файл";
    }
});

// ==========================================
// ВІДОБРАЖЕННЯ ПОПЕРЕДНЬОГО ПЕРЕГЛЯДУ
// ==========================================

function renderPreview() {
    previewBody.innerHTML = "";

    const validRows = importedRows.filter(row => row.valid);
    const invalidRows = importedRows.filter(row => !row.valid);

    totalCount.textContent = importedRows.length;
    validCount.textContent = validRows.length;
    errorCount.textContent = invalidRows.length;

    importedRows.forEach((row) => {
        const tr = document.createElement("tr");

        const status = row.valid
            ? '<span class="status-ok">Готовий</span>'
            : `<span class="status-error">${escapeHTML(row.errors.join("; "))}</span>`;

        tr.innerHTML = `
            <td>${row.rowNumber}</td>
            <td>${escapeHTML(row.username)}</td>
            <td>${escapeHTML(row.fullName)}</td>
            <td>••••••••</td>
            <td>${status}</td>
        `;

        previewBody.appendChild(tr);
    });

    previewSection.classList.remove("hidden");

    importButton.disabled = validRows.length === 0;
    importButton.textContent = `Імпортувати учнів (${validRows.length})`;

    previewMessage.textContent = invalidRows.length
        ? "Рядки з помилками не будуть імпортовані. Виправте Excel-файл і завантажте його повторно, якщо потрібно додати всі записи."
        : "Усі записи пройшли попередню перевірку.";

    previewMessage.className = invalidRows.length
        ? "message error"
        : "message success";
}

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => {
        const symbols = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return symbols[char];
    });
}

// ==========================================
// СКАСУВАННЯ ПОПЕРЕДНЬОГО ПЕРЕГЛЯДУ
// ==========================================

cancelButton.addEventListener("click", () => {
    if (isImporting) return;

    importedRows = [];
    selectedFile = null;

    excelFile.value = "";
    fileInfo.textContent = "";

    previewSection.classList.add("hidden");
    previewBody.innerHTML = "";

    previewButton.disabled = true;
});

// ==========================================
// ІМПОРТ У FIREBASE
// ==========================================

importButton.addEventListener("click", async () => {
    if (!currentAdmin || isImporting) return;

    const classId = classSelect.value;

    if (!classId) {
        alert("Оберіть клас.");
        return;
    }

    const validRows = importedRows.filter(row => row.valid);

    if (validRows.length === 0) {
        alert("Немає записів для імпорту.");
        return;
    }

    const classRef = doc(db, "classes", classId);
    const classSnapshot = await getDoc(classRef);

    if (!classSnapshot.exists() || classSnapshot.data().isActive !== true) {
        alert("Обраний клас не існує або неактивний.");
        await loadClasses();
        return;
    }

    const confirmed = confirm(
        `Буде створено ${validRows.length} облікових записів.\n\n` +
        `Клас: ${classSnapshot.data().name}\n\n` +
        "Продовжити імпорт?"
    );

    if (!confirmed) return;

    await startImport(validRows, classId);
});

// ==========================================
// ПОСЛІДОВНЕ СТВОРЕННЯ ОБЛІКОВИХ ЗАПИСІВ
// ==========================================

async function startImport(rows, classId) {
    isImporting = true;

    importButton.disabled = true;
    cancelButton.disabled = true;
    previewButton.disabled = true;
    classSelect.disabled = true;
    excelFile.disabled = true;

    progressSection.classList.remove("hidden");
    progressSection.scrollIntoView({ behavior: "smooth" });

    importResults.innerHTML = "";
    progressBar.style.width = "0%";

    let successCount = 0;
    let failedCount = 0;

    for (let index = 0; index < rows.length; index++) {
        const row = rows[index];

        progressText.textContent =
            `Обробка ${index + 1} із ${rows.length}: ${row.username}`;

        let createdUser = null;

        try {
            const email = `${row.username}@school.test`;

            // Створення користувача в окремому Auth
            const credential = await createUserWithEmailAndPassword(
                secondaryAuth,
                email,
                row.password
            );

            createdUser = credential.user;

            // Створення профілю у Firestore
            // Запит виконується через основний Firebase,
            // де залишається авторизованим адміністратор.
            await setDoc(doc(db, "users", createdUser.uid), {
                username: row.username,
                fullName: row.fullName,
                role: "student",
                classId: classId,
                isActive: true,
                createdAt: serverTimestamp(),
                createdBy: currentAdmin.uid
            });

            successCount++;

            addResult(
                row.username,
                "Обліковий запис створено",
                "status-ok"
            );

        } catch (error) {
            console.error(
                `Помилка імпорту рядка ${row.rowNumber}:`,
                error.code || error.message
            );

            let message = getFirebaseErrorMessage(error);

            // Якщо Auth-акаунт створено, але профіль не записався,
            // намагаємося видалити неповний обліковий запис.
            if (createdUser) {
                try {
                    await deleteUser(createdUser);
                    message += ". Неповний Auth-акаунт видалено.";
                } catch (deleteError) {
                    console.error(
                        "Не вдалося видалити неповний акаунт:",
                        deleteError.code || deleteError.message
                    );

                    message +=
                        ". УВАГА: Auth-акаунт створено, але профіль не записався. Потрібна ручна перевірка.";
                }
            }

            failedCount++;

            addResult(
                row.username,
                message,
                "status-error"
            );

        } finally {
            // Виходимо лише з додаткового Auth.
            // Адміністратор у головному Auth залишається авторизованим.
            if (secondaryAuth.currentUser) {
                try {
                    await signOut(secondaryAuth);
                } catch (signOutError) {
                    console.error("Помилка виходу secondary Auth:", signOutError);
                }
            }
        }

        const percent = Math.round(
            ((index + 1) / rows.length) * 100
        );

        progressBar.style.width = `${percent}%`;
    }

    progressText.textContent =
        `Імпорт завершено. Успішно: ${successCount}. Помилок: ${failedCount}.`;

    const summary = document.createElement("div");
    summary.className = "import-result-row";
    summary.innerHTML = `
        <strong>Підсумок імпорту</strong><br>
        Усього: ${rows.length}<br>
        Створено: <span class="status-ok">${successCount}</span><br>
        Помилок: <span class="status-error">${failedCount}</span>
    `;

    importResults.prepend(summary);

    backToUsers.classList.remove("hidden");

    isImporting = false;
}

// ==========================================
// ВІДОБРАЖЕННЯ РЕЗУЛЬТАТУ
// ==========================================

function addResult(username, message, className) {
    const element = document.createElement("div");

    element.className = "import-result-row";

    const name = document.createElement("strong");
    name.textContent = username;

    const status = document.createElement("span");
    status.className = className;
    status.textContent = ` — ${message}`;

    element.append(name, status);

    importResults.appendChild(element);
}

function getFirebaseErrorMessage(error) {
    const messages = {
        "auth/email-already-in-use": "Такий логін уже зареєстрований",
        "auth/weak-password": "Пароль не відповідає вимогам Firebase",
        "auth/invalid-email": "Некоректний формат логіна",
        "auth/operation-not-allowed": "Створення акаунтів Email/Password заборонене в налаштуваннях Firebase",
        "auth/too-many-requests": "Забагато запитів. Спробуйте пізніше",
        "permission-denied": "Firestore заборонив створення профілю",
        "auth/network-request-failed": "Помилка мережі",
        "auth/quota-exceeded": "Перевищено доступну квоту Firebase"
    };

    return messages[error.code] ||
        error.message ||
        "Невідома помилка";
}
