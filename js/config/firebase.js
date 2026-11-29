
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyDKxfzUwEN5_h4QwLEYiZROk6niB6HfZoQ",
  authDomain: "nmt-testing-system.firebaseapp.com",
  projectId: "nmt-testing-system",
  storageBucket: "nmt-testing-system.firebasestorage.app",
  messagingSenderId: "629492866148",
  appId: "1:629492866148:web:51d8f66296c213deb5d371"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);

