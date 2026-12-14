const chat = document.getElementById("chat");
const emptyState = document.getElementById("empty-state");
const input = document.getElementById("input");
const sendBtn = document.getElementById("send");
const newChatBtn = document.getElementById("new-chat");

let sessionId = createSessionId();
let isSending = false;

function createSessionId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return "session-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10);
}

function escapeHtml(str) {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatInline(text) {
  return text
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
}

// Safely convert plain text / lightweight Markdown into HTML
function formatMessageHtml(rawText) {
  const codeBlocks = [];
  const textWithPlaceholders = rawText.replace(/```(?:\w+)?\n?([\s\S]*?)```/g, (_, code) => {
    const index = codeBlocks.length;
    codeBlocks.push(`<pre><code>${escapeHtml(code.trim())}</code></pre>`);
    return `\u0000CODEBLOCK_${index}\u0000`;
  });

  const escaped = escapeHtml(textWithPlaceholders);
  const lines = escaped.split(/\r?\n/);
  const htmlParts = [];
  let listType = null;

  function closeList() {
    if (listType) {
      htmlParts.push(`</${listType}>`);
      listType = null;
    }
  }

  for (const line of lines) {
    const trimmed = line.trim();
    const codeMatch = trimmed.match(/^\u0000CODEBLOCK_(\d+)\u0000$/);
    if (codeMatch) {
      closeList();
      htmlParts.push(codeBlocks[Number(codeMatch[1])]);
      continue;
    }

    const ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);

    if (ulMatch) {
      if (listType !== "ul") {
        closeList();
        listType = "ul";
        htmlParts.push("<ul>");
      }
      htmlParts.push(`<li>${formatInline(ulMatch[1])}</li>`);
    } else if (olMatch) {
      if (listType !== "ol") {
        closeList();
        listType = "ol";
        htmlParts.push("<ol>");
      }
      htmlParts.push(`<li>${formatInline(olMatch[1])}</li>`);
    } else {
      closeList();
      if (trimmed) {
        htmlParts.push(`<p>${formatInline(line)}</p>`);
      }
    }
  }

  closeList();
  return htmlParts.join("") || `<p>${escapeHtml(rawText)}</p>`;
}

function updateSendState() {
  sendBtn.disabled = isSending || input.value.trim().length === 0;
}

function autoResizeInput() {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 140) + "px";
}

function scrollToBottom() {
  chat.scrollTop = chat.scrollHeight;
}

function appendUserMessage(text) {
  emptyState.hidden = true;
  const row = document.createElement("div");
  row.className = "message-row user";

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.textContent = text;

  row.appendChild(bubble);
  chat.appendChild(row);
  scrollToBottom();
}

function appendThinkingMessage() {
  emptyState.hidden = true;
  const row = document.createElement("div");
  row.className = "message-row bot";

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  bubble.innerHTML = '<div class="typing-dots" aria-label="Thinking"><span></span><span></span><span></span></div>';

  row.appendChild(bubble);
  chat.appendChild(row);
  scrollToBottom();
  return { row, bubble };
}

function attachCopyAction(row, rawText) {
  const actions = document.createElement("div");
  actions.className = "msg-actions";

  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "copy-btn";
  copyBtn.textContent = "Copy";
  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(rawText);
      copyBtn.textContent = "Copied";
      setTimeout(() => { copyBtn.textContent = "Copy"; }, 1500);
    } catch {
      copyBtn.textContent = "Failed";
      setTimeout(() => { copyBtn.textContent = "Copy"; }, 1500);
    }
  });

  actions.appendChild(copyBtn);
  row.appendChild(actions);
}

async function sendMessage() {
  const message = input.value.trim();
  if (!message || isSending) return;

  isSending = true;
  appendUserMessage(message);
  input.value = "";
  autoResizeInput();
  updateSendState();

  const pending = appendThinkingMessage();

  try {
    const response = await fetch("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, session_id: sessionId })
    });

    if (!response.ok) {
      let detail = "Server error " + response.status;
      try {
        const errData = await response.json();
        if (errData && errData.detail) {
          detail = typeof errData.detail === "string"
            ? errData.detail
            : JSON.stringify(errData.detail);
        }
      } catch {}
      throw new Error(detail);
    }

    const data = await response.json();
    const answer = typeof data.answer === "string" && data.answer.trim()
      ? data.answer
      : "No response received.";
    pending.bubble.innerHTML = formatMessageHtml(answer);
    attachCopyAction(pending.row, answer);
  } catch (error) {
    pending.row.classList.add("error");
    pending.bubble.textContent = "Error: " + error.message;
  } finally {
    isSending = false;
    updateSendState();
    scrollToBottom();
    input.focus();
  }
}

function resetChat() {
  if (isSending) return;
  sessionId = createSessionId();
  chat.innerHTML = "";
  emptyState.hidden = false;
  chat.appendChild(emptyState);
  input.value = "";
  autoResizeInput();
  updateSendState();
  input.focus();
}

input.addEventListener("input", () => {
  autoResizeInput();
  updateSendState();
});

input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

sendBtn.addEventListener("click", sendMessage);
newChatBtn.addEventListener("click", resetChat);

input.focus();
