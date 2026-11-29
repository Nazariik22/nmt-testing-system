
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js";

// Конфігурація основного Firebase-проєкту
const firebaseConfig = {
    apiKey: "AIzaSyDKxfzUwEN5_h4QwLEYiZROk6niB6HfZoQ",
    authDomain: "nmt-testing-system.firebaseapp.com",
    projectId: "nmt-testing-system",
    storageBucket: "nmt-testing-system.firebasestorage.app",
    messagingSenderId: "629492866148",
    appId: "1:629492866148:web:51d8f66296c213deb5d371"
};

// Основний Firebase
// Використовується для авторизації адміністратора
const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);

// Додатковий Firebase App
// Використовується тільки для створення облікових записів учнів
const studentApp = initializeApp(firebaseConfig, "student-account-creator");

export const secondaryAuth = getAuth(studentApp);
