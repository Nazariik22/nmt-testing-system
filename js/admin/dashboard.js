
import { auth, db } from "../config/firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import { doc, getDoc, collection, getDocs } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";
const sidebarUserName = document.querySelector("#sidebar-user-name");
const headerUserName = document.querySelector("#header-user-name");
const welcomeName = document.querySelector("#welcome-name");
const logoutButton = document.querySelector("#logout-button");
const statUsers = document.querySelector("#stat-users");
const statClasses = document.querySelector("#stat-classes");
const statTests = document.querySelector("#stat-tests");
const statTesting = document.querySelector("#stat-testing");
const systemStatusTitle = document.querySelector("#system-status-title");
const systemStatusDescription = document.querySelector("#system-status-description");
const systemStatusIndicator = document.querySelector("#system-status-indicator");
function setSystemStatus(title, description, isError = false) {
    systemStatusTitle.textContent = title;
    systemStatusDescription.textContent = description;
    systemStatusIndicator.style.backgroundColor = isError ? "#d17b55" : "#35a36c";
}
function setStatistic(element, value) {
    element.textContent = value;
}
async function loadDashboardStatistics() {
    const collections = [
        { name: "users", element: statUsers, label: "користувачів" },
        { name: "classes", element: statClasses, label: "класів" },
        { name: "tests", element: statTests, label: "тестів" },
        { name: "testSessions", element: statTesting, label: "сесій тестування" }
    ];
    const results = await Promise.allSettled(
        collections.map(item => getDocs(collection(db, item.name)))
    );
    let loadedCount = 0;
    const errors = [];
    results.forEach((result, index) => {
        const item = collections[index];
        if (result.status === "fulfilled") {
            setStatistic(item.element, result.value.size);
            loadedCount++;
        } else {
            setStatistic(item.element, "—");
            errors.push(item.label);
            console.error(`Помилка завантаження ${item.label}:`, result.reason);
        }
    });
    if (errors.length === 0) {
        setSystemStatus("Система працює", "Дані всіх розділів успішно завантажено");
    } else if (loadedCount > 0) {
        setSystemStatus("Часткове підключення", `Не вдалося завантажити: ${errors.join(", ")}`, true);
    } else {
        setSystemStatus("Помилка підключення", "Не вдалося завантажити статистику системи", true);
    }
}
logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;
    logoutButton.textContent = "Вихід...";
    try {
        await signOut(auth);
        window.location.href = "../index.html";
    } catch (error) {
        console.error("Помилка виходу:", error);
        alert("Не вдалося вийти із системи. Спробуйте ще раз.");
        logoutButton.disabled = false;
        logoutButton.innerHTML = "<span>↪</span> Вийти із системи";
    }
});
onAuthStateChanged(auth, async user => {
    if (!user) {
        window.location.href = "../index.html";
        return;
    }
    try {
        const userSnapshot = await getDoc(doc(db, "users", user.uid));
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
        const fullName = userData.fullName || "Адміністратор";
        sidebarUserName.textContent = fullName;
        headerUserName.textContent = fullName;
        welcomeName.textContent = fullName;
        await loadDashboardStatistics();
    } catch (error) {
        console.error("Помилка завантаження панелі адміністратора:", error);
        setSystemStatus("Помилка підключення", "Не вдалося завантажити дані адміністратора", true);
    }
});
