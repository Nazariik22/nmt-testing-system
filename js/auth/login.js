
import { auth, db } from "../config/firebase.js";

import {
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

import {
  doc,
  getDoc
} from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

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

// Вхід у систему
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
    message.textContent = "Некоректний формат логіна.";
    return;
  }

  submitButton.disabled = true;
  submitButton.textContent = "Виконується вхід...";

  try {
    // 1. Перевіряємо логін і пароль
    const email = convertUsernameToEmail(username);

    const userCredential = await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

    const user = userCredential.user;

    // 2. Отримуємо профіль користувача з Firestore
    const userRef = doc(db, "users", user.uid);
    const userSnapshot = await getDoc(userRef);

    // Якщо профілю немає
    if (!userSnapshot.exists()) {
      await signOut(auth);
      message.textContent =
        "Профіль користувача не знайдено. Зверніться до адміністратора.";
      return;
    }

    const userData = userSnapshot.data();

    // 3. Перевіряємо активність облікового запису
    if (userData.isActive !== true) {
      await signOut(auth);
      message.textContent = "Ваш обліковий запис деактивовано.";
      return;
    }

    // 4. Перевіряємо роль і визначаємо сторінку
    const rolePages = {
      admin: "admin/dashboard.html",
      teacher: "teacher/dashboard.html",
      student: "student/dashboard.html"
    };

    const destination = rolePages[userData.role];

    if (!destination) {
      await signOut(auth);
      message.textContent = "Для вашого облікового запису не визначено роль.";
      return;
    }

    // 5. Перенаправляємо користувача
    message.textContent = "Вхід успішний. Перенаправлення...";

    window.location.href = destination;

  } catch (error) {
    console.error("Помилка авторизації:", error);

    switch (error.code) {
      case "auth/invalid-credential":
      case "auth/user-not-found":
      case "auth/wrong-password":
        message.textContent = "Неправильний логін або пароль.";
        break;

      case "auth/too-many-requests":
        message.textContent = "Забагато спроб входу. Спробуйте пізніше.";
        break;

      case "auth/network-request-failed":
        message.textContent = "Перевірте підключення до інтернету.";
        break;

      case "permission-denied":
      case "firestore/permission-denied":
        message.textContent =
          "Немає дозволу на читання профілю. Перевірте правила Firestore.";
        break;

      default:
        message.textContent =
          "Не вдалося виконати вхід. Спробуйте ще раз.";
    }
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML =
      'Увійти до системи <span aria-hidden="true">→</span>';
  }
});
