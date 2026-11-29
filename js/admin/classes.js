
import { auth, db } from "../config/firebase.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
    collection,
    getDocs,
    getDoc,
    addDoc,
    updateDoc,
    doc,
    serverTimestamp,
    query,
    where
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

// Елементи сторінки

const sidebarUserName = document.querySelector("#sidebar-user-name");
const headerUserName = document.querySelector("#header-user-name");
const logoutButton = document.querySelector("#logout-button");

const classForm = document.querySelector("#class-form");
const classNameInput = document.querySelector("#class-name");
const classGradeInput = document.querySelector("#class-grade");
const academicYearInput = document.querySelector("#academic-year");
const formMessage = document.querySelector("#form-message");
const createClassButton = document.querySelector("#create-class-button");

const classesTableBody = document.querySelector("#classes-table-body");
const classesMessage = document.querySelector("#classes-message");
const classesEmpty = document.querySelector("#classes-empty");

const classSearch = document.querySelector("#class-search");
const classStatusFilter = document.querySelector("#class-status-filter");
const refreshButton = document.querySelector("#refresh-button");

const totalClasses = document.querySelector("#total-classes");
const activeClasses = document.querySelector("#active-classes");
const inactiveClasses = document.querySelector("#inactive-classes");
const resultsCount = document.querySelector("#classes-results-count");

let classes = [];
let currentAdminId = null;

// Повідомлення

function showClassesMessage(message, type = "") {
    classesMessage.textContent = message;
    classesMessage.className = "classes-message";

    if (type) {
        classesMessage.classList.add(type);
    }

    classesMessage.hidden = false;
}

function hideClassesMessage() {
    classesMessage.hidden = true;
}

// Екранування даних

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => {
        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return entities[character];
    });
}

// Завантаження класів

async function loadClasses() {
    refreshButton.disabled = true;
    refreshButton.textContent = "Завантаження...";

    showClassesMessage("Завантаження списку класів...");

    try {
        const snapshot = await getDocs(collection(db, "classes"));

        classes = snapshot.docs.map(document => ({
            id: document.id,
            ...document.data()
        }));

        updateSummary();
        renderClasses();

        hideClassesMessage();

    } catch (error) {
        console.error("Помилка завантаження класів:", error);

        showClassesMessage(
            "Не вдалося завантажити класи. Перевірте правила Firestore.",
            "error"
        );

    } finally {
        refreshButton.disabled = false;
        refreshButton.textContent = "↻ Оновити";
    }
}

// Підрахунок учнів у класах

async function getStudentsCount(classId) {
    const studentsQuery = query(
        collection(db, "users"),
        where("classId", "==", classId),
        where("role", "==", "student")
    );

    const snapshot = await getDocs(studentsQuery);

    return snapshot.size;
}

// Показники

function updateSummary() {
    totalClasses.textContent = classes.length;

    activeClasses.textContent = classes.filter(
        item => item.isActive === true
    ).length;

    inactiveClasses.textContent = classes.filter(
        item => item.isActive !== true
    ).length;
}

// Відображення таблиці

async function renderClasses() {
    const searchValue = classSearch.value.trim().toLowerCase();
    const selectedStatus = classStatusFilter.value;

    let filteredClasses = classes.filter(item => {
        const name = (item.name || "").toLowerCase();

        const matchesSearch = name.includes(searchValue);

        const isActive = item.isActive === true;

        const matchesStatus =
            selectedStatus === "all" ||
            (selectedStatus === "active" && isActive) ||
            (selectedStatus === "inactive" && !isActive);

        return matchesSearch && matchesStatus;
    });

    filteredClasses.sort((a, b) =>
        (a.name || "").localeCompare(b.name || "", "uk")
    );

    classesTableBody.innerHTML = "";

    classesEmpty.hidden = filteredClasses.length > 0;

    resultsCount.textContent =
        `Показано: ${filteredClasses.length} із ${classes.length}`;

    for (const classItem of filteredClasses) {
        const row = document.createElement("tr");

        const isActive = classItem.isActive === true;

        row.innerHTML = `
            <td>
                <span class="class-name">
                    ${escapeHTML(classItem.name || "Без назви")}
                </span>
            </td>

            <td>
                <span class="class-grade">
                    ${escapeHTML(String(classItem.grade || "—"))} клас
                </span>
            </td>

            <td>${escapeHTML(classItem.academicYear || "—")}</td>

            <td class="student-count">Завантаження...</td>

            <td>
                <span class="class-status ${isActive ? "" : "inactive"}">
                    ${isActive ? "Активний" : "Неактивний"}
                </span>
            </td>

            <td>
                <button
                    class="class-action-button"
                    data-class-id="${classItem.id}"
                >
                    ${isActive ? "Деактивувати" : "Активувати"}
                </button>
            </td>
        `;

        classesTableBody.appendChild(row);

        const countCell = row.querySelector(".student-count");

        try {
            const count = await getStudentsCount(classItem.id);
            countCell.textContent = count;
        } catch (error) {
            console.error("Помилка підрахунку учнів:", error);
            countCell.textContent = "—";
        }

        const actionButton = row.querySelector("[data-class-id]");

        actionButton.addEventListener("click", () => {
            changeClassStatus(classItem.id);
        });
    }
}

// Створення класу

classForm.addEventListener("submit", async event => {
    event.preventDefault();

    formMessage.textContent = "";
    formMessage.className = "";

    const name = classNameInput.value.trim().toUpperCase();
    const grade = Number(classGradeInput.value);
    const academicYear = academicYearInput.value;

    if (!name || !grade || !academicYear) {
        formMessage.textContent = "Заповніть усі поля.";
        return;
    }

    if (!new RegExp(`^${grade}[-\\s]?[А-ЯІЇЄҐA-Z]$`, "i").test(name)) {
        formMessage.textContent =
            `Назва має відповідати паралелі ${grade} класу, наприклад ${grade}-А.`;
        return;
    }

    const duplicate = classes.some(item =>
        (item.name || "").toUpperCase() === name &&
        item.academicYear === academicYear
    );

    if (duplicate) {
        formMessage.textContent =
            "Такий клас уже існує в обраному навчальному році.";
        return;
    }

    createClassButton.disabled = true;
    createClassButton.textContent = "Створення...";

    try {
        await addDoc(collection(db, "classes"), {
            name,
            grade,
            academicYear,
            isActive: true,
            createdAt: serverTimestamp(),
            createdBy: currentAdminId
        });

        classForm.reset();

        formMessage.textContent = "Клас успішно створено.";
        formMessage.className = "success";

        await loadClasses();

    } catch (error) {
        console.error("Помилка створення класу:", error);

        formMessage.textContent =
            "Не вдалося створити клас. Перевірте правила Firestore.";
    } finally {
        createClassButton.disabled = false;
        createClassButton.textContent = "+ Створити клас";
    }
});

// Зміна статусу

async function changeClassStatus(classId) {
    const classItem = classes.find(item => item.id === classId);

    if (!classItem) return;

    const newStatus = classItem.isActive !== true;

    const action = newStatus ? "активувати" : "деактивувати";

    const confirmed = confirm(
        `Ви впевнені, що хочете ${action} клас ${classItem.name}?`
    );

    if (!confirmed) return;

    try {
        await updateDoc(doc(db, "classes", classId), {
            isActive: newStatus
        });

        classItem.isActive = newStatus;

        updateSummary();
        renderClasses();

        showClassesMessage(
            `Статус класу ${classItem.name} змінено.`,
            "success"
        );

    } catch (error) {
        console.error("Помилка зміни статусу класу:", error);

        showClassesMessage(
            "Не вдалося змінити статус класу.",
            "error"
        );
    }
}

// Пошук та фільтрація

classSearch.addEventListener("input", renderClasses);
classStatusFilter.addEventListener("change", renderClasses);

refreshButton.addEventListener("click", loadClasses);

// Вихід

logoutButton.addEventListener("click", async () => {
    try {
        await signOut(auth);
        window.location.href = "../index.html";
    } catch (error) {
        console.error("Помилка виходу:", error);
        alert("Не вдалося вийти із системи.");
    }
});

// Перевірка адміністратора

onAuthStateChanged(auth, async user => {
    if (!user) {
        window.location.href = "../index.html";
        return;
    }

    try {
        const userRef = doc(db, "users", user.uid);
        const userSnapshot = await getDoc(userRef);

        if (!userSnapshot.exists()) {
            await signOut(auth);
            window.location.href = "../index.html";
            return;
        }

        const userData = userSnapshot.data();

        if (userData.role !== "admin" || userData.isActive !== true) {
            await signOut(auth);
            window.location.href = "../index.html";
            return;
        }

        currentAdminId = user.uid;

        const fullName = userData.fullName || "Адміністратор";

        sidebarUserName.textContent = fullName;
        headerUserName.textContent = fullName;

        await loadClasses();

    } catch (error) {
        console.error("Помилка перевірки адміністратора:", error);

        alert("Не вдалося перевірити права адміністратора.");

        await signOut(auth);
        window.location.href = "../index.html";
    }
});
