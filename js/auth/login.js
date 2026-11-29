const form = document.querySelector("#login-form");
const usernameInput = document.querySelector("#username");
const passwordInput = document.querySelector("#password");
const message = document.querySelector("#form-message");
const togglePassword = document.querySelector("#toggle-password");



togglePassword.addEventListener("click", () => {
  const showing = passwordInput.type === "text";
  passwordInput.type = showing ? "password" : "text";
  togglePassword.textContent = showing ? "Показати" : "Приховати";
  togglePassword.setAttribute("aria-pressed", String(!showing));
  togglePassword.setAttribute("aria-label", showing ? "Показати пароль" : "Приховати пароль");
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  message.textContent = "";

  const username = usernameInput.value.trim();
  const password = passwordInput.value;

  if (!username || !password) {
    message.textContent = "Заповніть логін і пароль.";
    return;
  }

  message.textContent = "Форму готово. Підключення справжньої авторизації Firebase — наступний етап.";
});
