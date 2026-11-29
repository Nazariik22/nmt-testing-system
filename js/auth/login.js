
import { auth } from "../config/firebase.js";
import {
    signInWithEmailAndPassword
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

const form = document.querySelector("#login-form");
const usernameInput = document.querySelector("#username");
const passwordInput = document.querySelector("#password");
const message = document.querySelector("#form-message");
const togglePassword = document.querySelector("#toggle-password");
const submitButton = form.querySelector('button[type="submit"]');

// Показати / приховати пароль
togglePassword.addEventListener("click", () => {
    const showing = passwordInput.type === "text";

    passwordInput.type = showing ? "password" : "text";
    togglePassword.textContent = showing ? "Показати" : "Приховати";
    togglePassword.setAttribute("aria-pressed", String(!showing));
    togglePassword.setAttribute(
        "aria-label",
        showing ? "Показати пароль" : "Приховати пароль"
    );
});

// Перетворення логіна на технічну email-адресу
function convertUsernameToEmail(username) {
    return `${username.trim().toLowerCase()}@school.test`;
}

// Авторизація
form.addEventListener("submit", async (event) => {
    event.preventDefault();

    message.textContent = "";

    const username = usernameInput.value.trim();
    const password = passwordInput.value;

    if (!username || !password) {
        message.textContent = "Заповніть логін і пароль.";
        return;
    }

    if (!/^[a-zA-Z0-9._-]+$/.test(username)) {
        message.textContent = "Логін може містити лише латинські літери, цифри, крапку, дефіс та нижнє підкреслення.";
        return;
    }

    const email = convertUsernameToEmail(username);

    submitButton.disabled = true;
    submitButton.textContent = "Виконується вхід...";

    try {
        const userCredential = await signInWithEmailAndPassword(
            auth,
            email,
            password
        );

        console.log("Успішна авторизація:", userCredential.user.uid);

        message.textContent = "Авторизація успішна! Firebase підключено.";

        // Перехід до особистого кабінету додамо після
        // налаштування профілів і ролей користувачів.

    } catch (error) {
        console.error("Помилка авторизації:", error);

        switch (error.code) {
            case "auth/invalid-credential":
            case "auth/user-not-found":
            case "auth/wrong-password":
                message.textContent = "Неправильний логін або пароль.";
                break;

            case "auth/invalid-email":
                message.textContent = "Некоректний формат логіна.";
                break;

            case "auth/too-many-requests":
                message.textContent = "Забагато спроб входу. Спробуйте пізніше.";
                break;

            case "auth/network-request-failed":
                message.textContent = "Помилка мережі. Перевірте підключення до інтернету.";
                break;

            default:
                message.textContent = "Не вдалося увійти. Спробуйте ще раз.";
        }
    } finally {
        submitButton.disabled = false;
        submitButton.innerHTML = 'Увійти до системи <span aria-hidden="true">→</span>';
    }
});
