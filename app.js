(() => {
  const OP_SYMBOLS = {
    "+": "+",
    "-": "\u2212",
    "*": "\u00d7",
    "/": "\u00f7",
  };

  const MAX_DIGITS = 12;

  const state = {
    current: "0",
    previous: null,
    operator: null,
    lastOperand: null,
    lastOperator: null,
    waitingForNext: false,
    justEvaluated: false,
    error: false,
    history: [],
  };

  const displayEl = document.getElementById("display");
  const valueEl = document.getElementById("value");
  const expressionEl = document.getElementById("expression");
  const clearBtn = document.getElementById("clear-btn");
  const keypad = document.querySelector(".keypad");
  const keys = Array.from(document.querySelectorAll(".key"));
  const opKeys = keys.filter((k) => k.dataset.action === "operator");
  const themeToggle = document.getElementById("theme-toggle");
  const historyToggle = document.getElementById("history-toggle");
  const historyDrawer = document.getElementById("history-drawer");
  const historyList = document.getElementById("history-list");
  const historyClear = document.getElementById("history-clear");

  // Stagger button entrance timing cleanly
  keys.forEach((key, index) => {
    key.style.setProperty("--i", String(index));
  });

  // Restore saved theme
  const savedTheme = localStorage.getItem("calc-theme");
  if (savedTheme === "dark" || savedTheme === "light") {
    applyTheme(savedTheme);
  } else if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
    applyTheme("dark");
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    themeToggle.setAttribute(
      "aria-label",
      theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
    );
  }

  themeToggle.addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    applyTheme(next);
    localStorage.setItem("calc-theme", next);
  });

  historyToggle.addEventListener("click", () => {
    const open = historyDrawer.classList.toggle("is-open");
    historyToggle.setAttribute("aria-expanded", String(open));
    historyDrawer.setAttribute("aria-hidden", String(!open));
  });

  historyClear.addEventListener("click", () => {
    state.history = [];
    renderHistory();
  });

  function formatNumber(raw) {
    if (raw === "Error") return "Error";
    const str = String(raw);
    if (str.includes("e")) return str;

    const negative = str.startsWith("-");
    const unsigned = negative ? str.slice(1) : str;
    const [intPart, decPart] = unsigned.split(".");
    const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const prefix = negative ? "-" : "";

    return decPart !== undefined ? `${prefix}${formattedInt}.${decPart}` : `${prefix}${formattedInt}`;
  }

  function cleanFloat(num) {
    if (!Number.isFinite(num)) return "Error";
    if (Object.is(num, -0)) return "0";
    // Trim IEEE-754 noise (e.g. 0.1 + 0.2 -> 0.3)
    const rounded = Number.parseFloat(num.toPrecision(12));
    const str = String(rounded);
    if (str.replace(/[-.]/g, "").length > MAX_DIGITS && Math.abs(rounded) >= 1e12) {
      return rounded.toExponential(6).replace(/\+?(\d+)$/, "$1");
    }
    return str;
  }

  function compute(aStr, op, bStr) {
    const a = Number(aStr);
    const b = Number(bStr);
    switch (op) {
      case "+":
        return cleanFloat(a + b);
      case "-":
        return cleanFloat(a - b);
      case "*":
        return cleanFloat(a * b);
      case "/":
        if (b === 0) return "Error";
        return cleanFloat(a / b);
      default:
        return bStr;
    }
  }

  function triggerAnim(el, className) {
    el.classList.remove(className);
    void el.offsetWidth;
    el.classList.add(className);
  }

  function spawnRipple(btn, clientX, clientY) {
    const rect = btn.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    const x = clientX !== undefined ? clientX - rect.left - size / 2 : rect.width / 2 - size / 2;
    const y = clientY !== undefined ? clientY - rect.top - size / 2 : rect.height / 2 - size / 2;

    const ripple = document.createElement("span");
    ripple.className = "ripple";
    ripple.style.width = `${size}px`;
    ripple.style.height = `${size}px`;
    ripple.style.left = `${x}px`;
    ripple.style.top = `${y}px`;
    btn.appendChild(ripple);
    ripple.addEventListener("animationend", () => ripple.remove(), { once: true });
  }

  function updateClearLabel() {
    const isFresh =
      state.current === "0" &&
      state.previous === null &&
      state.operator === null &&
      !state.error;
    clearBtn.textContent = isFresh ? "AC" : "C";
  }

  function syncOperatorHighlight() {
    opKeys.forEach((btn) => {
      const active =
        state.operator === btn.dataset.value && state.waitingForNext && !state.error;
      btn.classList.toggle("is-active", active);
    });
  }

  function updateSizeClass(text) {
    valueEl.classList.remove("size-md", "size-sm", "size-xs");
    const len = text.length;
    if (len > 14) {
      valueEl.classList.add("size-xs");
    } else if (len > 10) {
      valueEl.classList.add("size-sm");
    } else if (len > 7) {
      valueEl.classList.add("size-md");
    }
  }

  function renderDisplay(animType, exprText = null) {
    const formatted = formatNumber(state.current);
    valueEl.textContent = formatted;
    updateSizeClass(formatted);

    if (exprText !== null) {
      expressionEl.textContent = exprText;
      if (exprText) triggerAnim(expressionEl, "pop-in");
    } else if (state.operator && state.previous !== null) {
      expressionEl.textContent = `${formatNumber(state.previous)} ${OP_SYMBOLS[state.operator]}`;
    } else if (!state.justEvaluated) {
      expressionEl.textContent = "";
    }

    if (animType === "digit") triggerAnim(valueEl, "pop-digit");
    if (animType === "result") triggerAnim(valueEl, "pop-result");
    if (animType === "clear") triggerAnim(valueEl, "pop-clear");
    if (animType === "error") triggerAnim(displayEl, "is-error");

    updateClearLabel();
    syncOperatorHighlight();
  }

  function renderHistory() {
    historyList.innerHTML = "";
    if (state.history.length === 0) {
      const empty = document.createElement("li");
      empty.className = "history-empty";
      empty.textContent = "No calculations yet";
      historyList.appendChild(empty);
      return;
    }

    state.history.forEach((entry) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "history-item";
      btn.innerHTML = `
        <span class="history-item-expr"></span>
        <span class="history-item-res"></span>
      `;
      btn.querySelector(".history-item-expr").textContent = entry.expr;
      btn.querySelector(".history-item-res").textContent = formatNumber(entry.result);
      btn.addEventListener("click", () => {
        state.current = entry.result;
        state.previous = null;
        state.operator = null;
        state.waitingForNext = false;
        state.justEvaluated = true;
        state.error = false;
        historyDrawer.classList.remove("is-open");
        historyToggle.setAttribute("aria-expanded", "false");
        historyDrawer.setAttribute("aria-hidden", "true");
        renderDisplay("result", entry.expr);
      });
      li.appendChild(btn);
      historyList.appendChild(li);
    });
  }

  function resetAll() {
    state.current = "0";
    state.previous = null;
    state.operator = null;
    state.lastOperand = null;
    state.lastOperator = null;
    state.waitingForNext = false;
    state.justEvaluated = false;
    state.error = false;
    renderDisplay("clear", "");
  }

  function inputDigit(digit) {
    if (state.error) resetAll();

    if (state.waitingForNext || state.justEvaluated) {
      state.current = digit;
      state.waitingForNext = false;
      state.justEvaluated = false;
      renderDisplay("digit");
      return;
    }

    const digitCount = state.current.replace(/[-.]/g, "").length;
    if (digitCount >= MAX_DIGITS) return;

    state.current = state.current === "0" ? digit : state.current + digit;
    renderDisplay("digit");
  }

  function inputDecimal() {
    if (state.error) resetAll();

    if (state.waitingForNext || state.justEvaluated) {
      state.current = "0.";
      state.waitingForNext = false;
      state.justEvaluated = false;
      renderDisplay("digit");
      return;
    }

    if (!state.current.includes(".")) {
      state.current += ".";
      renderDisplay("digit");
    }
  }

  function inputOperator(nextOp) {
    if (state.error) return;

    if (state.operator && !state.waitingForNext) {
      const result = compute(state.previous, state.operator, state.current);
      if (result === "Error") {
        handleError();
        return;
      }
      state.current = result;
      state.previous = result;
    } else {
      state.previous = state.current;
    }

    state.operator = nextOp;
    state.waitingForNext = true;
    state.justEvaluated = false;
    renderDisplay();
  }

  function evaluate() {
    if (state.error) {
      resetAll();
      return;
    }

    let left = state.previous;
    let op = state.operator;
    let right = state.current;

    if (op && left !== null) {
      if (state.waitingForNext) {
        right = left;
      }
      state.lastOperator = op;
      state.lastOperand = right;
    } else if (state.justEvaluated && state.lastOperator && state.lastOperand !== null) {
      left = state.current;
      op = state.lastOperator;
      right = state.lastOperand;
    } else {
      return;
    }

    const result = compute(left, op, right);
    const exprText = `${formatNumber(left)} ${OP_SYMBOLS[op]} ${formatNumber(right)} =`;

    if (result === "Error") {
      handleError(exprText);
      return;
    }

    state.history.unshift({ expr: exprText, result });
    if (state.history.length > 25) state.history.pop();
    renderHistory();

    state.current = result;
    state.previous = null;
    state.operator = null;
    state.waitingForNext = false;
    state.justEvaluated = true;
    renderDisplay("result", exprText);
  }

  function handleError(exprText = "") {
    state.current = "Error";
    state.previous = null;
    state.operator = null;
    state.waitingForNext = false;
    state.justEvaluated = false;
    state.error = true;
    renderDisplay("error", exprText);
  }

  function toggleSign() {
    if (state.error || state.current === "0") return;
    state.current = state.current.startsWith("-")
      ? state.current.slice(1)
      : `-${state.current}`;
    renderDisplay("digit");
  }

  function percent() {
    if (state.error) return;
    const num = Number(state.current);
    if (state.previous !== null && (state.operator === "+" || state.operator === "-")) {
      state.current = cleanFloat((Number(state.previous) * num) / 100);
    } else {
      state.current = cleanFloat(num / 100);
    }
    state.waitingForNext = false;
    renderDisplay("result");
  }

  function backspace() {
    if (state.error) {
      resetAll();
      return;
    }
    if (state.waitingForNext || state.justEvaluated) return;

    if (state.current.length <= 1 || (state.current.length === 2 && state.current.startsWith("-"))) {
      state.current = "0";
    } else {
      state.current = state.current.slice(0, -1);
    }
    renderDisplay("digit");
  }

  function handleAction(action, value) {
    switch (action) {
      case "digit":
        inputDigit(value);
        break;
      case "decimal":
        inputDecimal();
        break;
      case "operator":
        inputOperator(value);
        break;
      case "equals":
        evaluate();
        break;
      case "clear":
        resetAll();
        break;
      case "toggle-sign":
        toggleSign();
        break;
      case "percent":
        percent();
        break;
      case "backspace":
        backspace();
        break;
    }
  }

  keypad.addEventListener("click", (event) => {
    const btn = event.target.closest(".key");
    if (!btn) return;
    const isPointerClick = event.detail !== 0;
    spawnRipple(
      btn,
      isPointerClick ? event.clientX : undefined,
      isPointerClick ? event.clientY : undefined
    );
    handleAction(btn.dataset.action, btn.dataset.value);
  });

  // Keyboard support with matching tactile key animation
  const KEY_MAP = {
    "0": '[data-action="digit"][data-value="0"]',
    "1": '[data-action="digit"][data-value="1"]',
    "2": '[data-action="digit"][data-value="2"]',
    "3": '[data-action="digit"][data-value="3"]',
    "4": '[data-action="digit"][data-value="4"]',
    "5": '[data-action="digit"][data-value="5"]',
    "6": '[data-action="digit"][data-value="6"]',
    "7": '[data-action="digit"][data-value="7"]',
    "8": '[data-action="digit"][data-value="8"]',
    "9": '[data-action="digit"][data-value="9"]',
    ".": '[data-action="decimal"]',
    ",": '[data-action="decimal"]',
    "+": '[data-action="operator"][data-value="+"]',
    "-": '[data-action="operator"][data-value="-"]',
    "*": '[data-action="operator"][data-value="*"]',
    "/": '[data-action="operator"][data-value="/"]',
    "%": '[data-action="percent"]',
    "Enter": '[data-action="equals"]',
    "=": '[data-action="equals"]',
    "Backspace": '[data-action="backspace"]',
    "Escape": '[data-action="clear"]',
    "c": '[data-action="clear"]',
    "C": '[data-action="clear"]',
  };

  window.addEventListener("keydown", (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "Escape" && historyDrawer.classList.contains("is-open")) {
      event.preventDefault();
      historyDrawer.classList.remove("is-open");
      historyToggle.setAttribute("aria-expanded", "false");
      historyDrawer.setAttribute("aria-hidden", "true");
      return;
    }
    const selector = KEY_MAP[event.key];
    if (!selector) return;

    event.preventDefault();
    const btn = keypad.querySelector(selector);
    if (!btn) return;

    btn.classList.add("is-pressed");
    spawnRipple(btn);
    handleAction(btn.dataset.action, btn.dataset.value);

    window.setTimeout(() => {
      btn.classList.remove("is-pressed");
    }, 120);
  });

  renderDisplay();
})();
