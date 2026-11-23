// Código de acesso do operador (definido no servidor). Fica só na sessão da aba (sessionStorage), nunca em arquivo.
// A tela do visitante não usa este módulo para o chat: só o painel do operador, o diagnóstico e as ações do operador passam por aqui.

const KEY = "senac_operator_token";
const CHECK_URL = "/api/auth/check";

let pending = null; // uma única verificação/pergunta por vez, mesmo com várias requisições simultâneas

function stored() {
  try {
    return window.sessionStorage.getItem(KEY) || "";
  } catch {
    return "";
  }
}

function store(value) {
  try {
    if (value) window.sessionStorage.setItem(KEY, value);
    else window.sessionStorage.removeItem(KEY);
  } catch {
    // sem armazenamento: o código será pedido de novo quando necessário
  }
}

function withToken(options, token) {
  const headers = { ...(options.headers || {}) };
  if (token) headers["X-Operator-Token"] = token;
  return { ...options, headers };
}

async function checkToken(token) {
  try {
    const response = await fetch(CHECK_URL, withToken({}, token));
    if (response.ok) return "ok";
    return response.status === 401 ? "denied" : "unavailable";
  } catch {
    return "unavailable";
  }
}

// Janela com campo de senha (mascarado). Resolve com o texto digitado ou null se o usuário cancelar.
function askPassword(message) {
  return new Promise((resolve) => {
    const gate = document.getElementById("auth-gate");
    const form = document.getElementById("auth-form");
    const input = document.getElementById("auth-password");
    const error = document.getElementById("auth-error");
    const cancel = document.getElementById("auth-cancel");
    if (!gate || !form || !input || !error || !cancel) {
      resolve(null);
      return;
    }
    error.textContent = message || "";
    error.hidden = !message;
    input.value = "";
    gate.hidden = false;
    input.focus();
    const finish = (value) => {
      gate.hidden = true;
      input.value = "";
      form.removeEventListener("submit", onSubmit);
      cancel.removeEventListener("click", onCancel);
      gate.removeEventListener("keydown", onKey);
      resolve(value);
    };
    const onSubmit = (event) => {
      event.preventDefault();
      finish(input.value.trim() || null);
    };
    const onCancel = () => finish(null);
    const onKey = (event) => {
      if (event.key === "Escape") finish(null);
    };
    form.addEventListener("submit", onSubmit);
    cancel.addEventListener("click", onCancel);
    gate.addEventListener("keydown", onKey);
  });
}

async function unlock() {
  const first = await checkToken(stored());
  if (first === "ok") return true;
  if (first === "unavailable") return false;
  let message = stored() ? "Senha incorreta. Tente novamente." : "";
  for (;;) {
    const typed = await askPassword(message);
    if (!typed) return false;
    const result = await checkToken(typed);
    if (result === "ok") {
      store(typed);
      return true;
    }
    if (result === "unavailable") {
      message = "Não foi possível verificar a senha agora (servidor indisponível ou acesso desativado).";
    } else {
      message = "Senha incorreta. Tente novamente.";
    }
  }
}

// Garante acesso do operador: true se a senha já vale ou foi digitada corretamente; false se cancelou.
// Sem código configurado no servidor (desenvolvimento) o acesso é aberto e nada é pedido.
export function requireOperator() {
  if (!pending) {
    pending = unlock().finally(() => {
      pending = null;
    });
  }
  return pending;
}

// fetch para rotas do operador: envia o código guardado e, se o servidor responder 401, pede a senha (uma só vez para todas
// as requisições simultâneas) e repete.
export async function authFetch(url, options = {}) {
  let response = await fetch(url, withToken(options, stored()));
  if (response.status === 401 && (await requireOperator())) {
    response = await fetch(url, withToken(options, stored()));
  }
  return response;
}
