const password = document.getElementById("password");
const show = document.getElementById("show");
const login = document.getElementById("login");
const notice = document.getElementById("notice");
show.onclick = () => {
  const reveal = password.type === "password";
  password.type = reveal ? "text" : "password";
  show.title = reveal ? "Hide password" : "Show password";
  show.setAttribute("aria-label", show.title);
  show.firstChild.src = reveal ? "./icons/eye-off.svg" : "./icons/eye.svg";
};
login.disabled = false;
login.form.addEventListener("submit", async event => {
  event.preventDefault();
  if (login.disabled) return;
  login.disabled = true;
  notice.textContent = "";
  try {
    const response = await fetch("./login", {
      method: "POST", headers: { "Content-Type": "application/json" }, redirect: "error",
      body: JSON.stringify({password: password.value}),
    });
    if (response.status === 204) {
      password.value = "";
      location.replace("./");
      return;
    }
    if (response.status === 429) {
      notice.textContent = "Too many attempts. Try again in 15 minutes.";
    } else if (response.status === 401) {
      notice.textContent = "Incorrect administrator password. Your reading code is different.";
      password.select();
    } else {
      throw new Error("Login unavailable");
    }
  } catch {
    notice.textContent = "Sign in is unavailable. Check your connection and try again.";
  } finally {
    login.disabled = false;
  }
});
