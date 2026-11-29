
import { auth, db } from "../config/firebase.js";

import {
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
    doc,
    getDoc
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

const sidebarUserName = document.querySelector("#sidebar-user-name");
const headerUserName = document.querySelector("#header-user-name");
const welcomeName = document.querySelector("#welcome-name");
const logoutButton = document.querySelector("#logout-button");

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

onAuthStateChanged(auth, async (user) => {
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

        const fullName = userData.fullName || "Адміністратор";

        sidebarUserName.textContent = fullName;
        headerUserName.textContent = fullName;
        welcomeName.textContent = fullName;

    } catch (error) {
        console.error("Помилка завантаження профілю:", error);

        alert("Не вдалося завантажити профіль адміністратора.");

        await signOut(auth);
        window.location.href = "../index.html";
    }
});
