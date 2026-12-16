import { responseLines, visibleDraft } from "./citations.js?v=94f3bdac12db";
import { chatLimit, completeTurn, loadChats, requestHistory, saveChats, saveTurn } from "./chat-history.js?v=94f3bdac12db";
import { element, renderFinal, renderMarkdown } from "./render-answer.js?v=94f3bdac12db";

const byId = (id) => document.getElementById(id);
const form = byId("ask");
const input = byId("question");
const output = byId("output");
const viewport = byId("viewport");
const historyButton = byId("history-button");
const historyList = byId("history-list");
const submit = byId("submit");
const reset = byId("reset");
const dateFormat = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const questions = [
  "我们是做包装的中小企业，可持续转型从哪里开始？",
  "可持续商业和 ESG 有什么区别？",
  "六维宝石图谱怎么用？举个例子",
  "战略定了，怎么落到部门和指标上？"
];

let storage;
try { storage = window.localStorage; } catch { /* Browsers may block storage. */ }
let chats = loadChats(storage);
function newChatId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
let chatId = newChatId();
let draftTurns = [];
let quotaUsage;
let pending = false;
let controller,context;
const drafts=new Map();
function setContext(c){
  context=c;byId('context').hidden=!c;
  const link=byId('original');
  link.textContent=c?c.title+' · '+c.heading:'';
  if(c)link.href=c.path+'#'+c.anchor;
  input.placeholder=c?'针对本节提问':'向思想库提问';
}
byId('removeContext').onclick=()=>{setContext(null);input.focus()};
byId('cancel').onclick=()=>controller?.abort();
function stopVisible(on){byId('cancel').hidden=!on;submit.hidden=on}

let followScroll = true;

function withHistoryLock(callback) {
  return navigator.locks ? navigator.locks.request("lv-knowledge-chat-history", callback) : callback();
}

async function historyQuota(method = "GET", data) {
  const request = new AbortController();
  const timer = setTimeout(() => request.abort(), 6000);
  try {
    const response = await fetch("./api/assistant/history", {
      method, cache: "no-store", signal: request.signal,
      ...(data ? { headers: { "content-type": "application/json" }, body: JSON.stringify(data) } : {})
    });
    if (!response.ok) throw new Error("无法核对对话名额");
    const result = await response.json();
    quotaUsage = result.used;
    return result;
  } finally {
    clearTimeout(timer);
  }
}

function savingNotice(text) {
  const notice = byId("saving-notice");
  notice.textContent = text;
  notice.hidden = !text;
}

async function persistCurrent() {
  if (!draftTurns.length) return;
  try {
    await withHistoryLock(async () => {
      const current = loadChats(storage);
      if (!storage) {
        savingNotice("浏览器存储不可用。本次对话可继续，关闭页面后会清除。");
        return;
      }
      if (!current.some(({ id }) => id === chatId) && current.length >= chatLimit) {
        savingNotice("此浏览器已保存 20 个对话。删除一条后，可保存当前对话。");
        return;
      }
      const claimed = await historyQuota("POST", { ids: [chatId] });
      if (!claimed.accepted.includes(chatId)) {
        savingNotice("当前 IP 的 20 个名额已满。仍可继续问，删除已保存的对话后可腾出名额。");
        return;
      }
      const next = draftTurns.reduce((list, turn) => saveTurn(list, chatId, turn), current);
      if (!saveChats(storage, next)) {
        if (claimed.created.includes(chatId)) await historyQuota("DELETE", { id: chatId });
        savingNotice("浏览器未能保存对话，可以稍后重试。");
        return;
      }
      chats = next;
      draftTurns = [];
      savingNotice("");
    });
  } catch {
    savingNotice("暂时无法核对对话名额，可以继续提问或稍后保存。");
  }
}

async function reconcileHistory() {
  try {
    await withHistoryLock(async () => {
      const ids = loadChats(storage).map(({ id }) => id);
      await (ids.length ? historyQuota("POST", { ids }) : historyQuota());
    });
  } catch {
    // Keep existing browser records readable while quota service is unavailable.
  }
  showHistory();
}

function scrollIfFollowing() {
  if (followScroll) viewport.scrollTop = viewport.scrollHeight;
}

viewport.addEventListener("scroll", () => {
  followScroll = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 60;
}, { passive: true });

function setDrawer(open, focus = true) {
  document.body.classList.toggle("history-open", open);
  historyButton.setAttribute("aria-expanded", String(open));
  if (focus) (open ? reset : historyButton).focus();
}

historyButton.addEventListener("click", () => setDrawer(!document.body.classList.contains("history-open")));
byId("history-backdrop").addEventListener("click", () => setDrawer(false));
byId("history-close").addEventListener("click", () => setDrawer(false));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && document.body.classList.contains("history-open")) setDrawer(false);
});

function addTurn(question) {
  const article = element("article");
  article.className = "turn";
  const asked = element("p", question);
  asked.className = "question";
  const reply = element("div");
  reply.className = "reply";
  article.append(asked, reply);
  output.append(article);
  byId("empty").hidden = true;
  return reply;
}

function openChat(id) {
  if (pending) return;
  drafts.set(chatId,{text:input.value,context,top:viewport.scrollTop});
  chatId = id;
  draftTurns = [];
  savingNotice("");
  output.replaceChildren();
  const chat = chats.find((entry) => entry.id === id);
  for (const turn of chat?.turns || []) renderFinal(addTurn(turn.question), turn.result);
  byId("empty").hidden = Boolean(chat?.turns.length);
  setDrawer(false, false);
  input.value=drafts.get(id)?.text||'';
  setContext(drafts.get(id)?.context);
  input.focus();
  followScroll = true;
  if(drafts.has(id))viewport.scrollTop=drafts.get(id).top;else scrollIfFollowing();
  updateControls();
  showHistory();
}

async function forgetChat(id) {
  if (pending) return;
  pending = true;
  updateControls();
  showHistory();
  let removed = false;
  try {
    await withHistoryLock(async () => {
      const current = loadChats(storage);
      const next = current.filter((chat) => chat.id !== id);
      if (!saveChats(storage, next)) throw new Error("浏览器无法更新历史");
      try {
        await historyQuota("DELETE", { id });
      } catch (error) {
        saveChats(storage, current);
        throw error;
      }
      chats = next;
      removed = true;
    });
  } catch {
    savingNotice("暂时无法删除对话，请稍后重试。");
  } finally {
    pending = false;
  }
  if (removed && id === chatId) openChat(newChatId());
  if(removed)drafts.delete(id);
  updateControls();
  showHistory();
}

function showHistory() {
  historyList.replaceChildren();
  byId("history-usage").textContent = quotaUsage >= 17 ? "共享名额 " + quotaUsage + " / " + chatLimit : "";
  byId("no-history").hidden = chats.length > 0;
  for (const chat of chats) {
    const item = element("li");
    const open = element("button");
    const title = element("span", chat.title);
    const time = element("time", dateFormat.format(chat.updated));
    time.dateTime = new Date(chat.updated).toISOString();
    open.type = "button";
    open.className = "history-item";
    open.disabled = pending;
    if (chat.id === chatId) open.setAttribute("aria-current", "true");
    open.append(title, time);
    open.addEventListener("click", () => openChat(chat.id));
    const remove = element("button", "×");
    remove.type = "button";
    remove.className = "history-remove";
    remove.disabled = pending;
    remove.setAttribute("aria-label", "删除对话 " + chat.title);
    remove.addEventListener("click", () => forgetChat(chat.id));
    item.append(open, remove);
    historyList.append(item);
  }
}

function updateControls() {
  submit.disabled = pending || input.value.trim().length < 2;
  reset.disabled = pending;
  byId("save-current").hidden = !draftTurns.length;
  byId("save-current").disabled = pending;
}

function showStatus(container, text) {
  const status = element("p", text);
  status.className = "thinking";
  status.setAttribute("role", "status");
  const dot = element("span");
  dot.setAttribute("aria-hidden", "true");
  status.prepend(dot);
  container.replaceChildren(status);
}

async function showAnswer(raw) {
  const question=raw.trim();
  const cited=context;
  const topic=cited?'结合《'+cited.title+'》中“'+cited.heading+'”一节，':'';
  const requestQuestion=topic+question;
  if(requestQuestion.length>500){savingNotice('含引用标题在内请控制在 500 字以内。');return}
  if (pending || question.length < 2 || question.length > 500) return;
  const history = requestHistory([...(chats.find(({ id }) => id === chatId)?.turns || []), ...draftTurns]);
  pending = true;
  followScroll = true;
  input.value = "";
  updateControls();
  showHistory();
  const reply=addTurn(requestQuestion);
  const request = new AbortController();
  controller = request;
  let timedOut = false;
  const timer = setTimeout(() => {
    if (request.signal.aborted) return;
    timedOut = true;
    request.abort();
  }, 65000);
  let failure = "连接中断，请检查网络后重新发送。";
  stopVisible(true);
  showStatus(reply, "正在理解问题");
  scrollIfFollowing();

  const prose = element("div");
  prose.className = "markdown";
  let rawDraft = "";
  let frame;
  let final;
  try {
    const response = await fetch("./api/assistant/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({question:requestQuestion,history,section:cited}),
      cache: "no-store", signal: request.signal
    });
    if (!response.ok || !response.headers.get("content-type")?.includes("application/x-ndjson")) {
      failure = "问答服务暂时无法连接，请稍后再试。";
      throw new Error();
    }
    for await (const line of responseLines(response)) {
      if (request.signal.aborted) throw new Error();
      if (!line) continue;
      const event = JSON.parse(line);
      if (event.t === "status") {
        showStatus(reply, event.text);
        scrollIfFollowing();
      } else if (event.t === "delta") {
        rawDraft += event.text;
        if (!frame) frame = requestAnimationFrame(() => {
          frame = undefined;
          const draft = visibleDraft(rawDraft);
          if (!draft.trim()) return;
          if (prose.parentNode !== reply) reply.replaceChildren(prose);
          renderMarkdown(prose, draft);
          scrollIfFollowing();
        });
      } else if (event.t === "done") {
        final = event;
        break;
      } else if (event.t === "error") {
        failure = "暂时无法生成回答，请稍后再试。";
        throw new Error();
      }
    }
    if (!final || request.signal.aborted) throw new Error();
    clearTimeout(timer);
    if (frame) cancelAnimationFrame(frame);
    renderFinal(reply, final);
    stopVisible(false);
    const turn = {question:requestQuestion,result:final};
    if (completeTurn(turn)) {
      draftTurns = [...draftTurns, turn].slice(-15);
      await persistCurrent();
    }
  } catch {
    if (frame) cancelAnimationFrame(frame);
    if(!input.value)input.value=question;
    renderFinal(reply, { answer: timedOut ? "等待回答超时，请重新发送。" :
      request.signal.aborted ? "已停止生成。" : failure });
  } finally {
    clearTimeout(timer);
    stopVisible(false);controller=null;
    pending = false;
    updateControls();
    showHistory();
    scrollIfFollowing();
  }
}

reset.addEventListener("click", () => openChat(newChatId()));
byId("save-current").addEventListener("click", async () => {
  if (pending) return;
  pending = true;
  updateControls();
  showHistory();
  await persistCurrent();
  pending = false;
  updateControls();
  showHistory();
});
form.addEventListener("submit", (event) => {
  event.preventDefault();
  showAnswer(input.value);
});
input.addEventListener("input", updateControls);
input.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  showAnswer(input.value);
});

for (const question of questions) {
  const button = element("button", question);
  button.type = "button";
  const arrow = element("span", "↗");
  arrow.setAttribute("aria-hidden", "true");
  button.append(arrow);
  button.addEventListener("click", () => showAnswer(question));
  byId("examples").append(button);
}
showHistory();
updateControls();
reconcileHistory();
window.addEventListener("storage", (event) => {
  if (event.storageArea !== storage || pending) return;
  chats = loadChats(storage);
  showHistory();
});

const url = new URL(location.href);
if(url.hash==='#draft'){
  try{
    const draft=JSON.parse(sessionStorage.getItem('askDraft'));
    sessionStorage.removeItem('askDraft');
    const c=draft?.context;
    if(c&&/^\/[a-z-]+\/[a-z0-9-]+\/$/.test(c.path)&&/^[a-z0-9-]+$/.test(c.anchor))setContext(c);
    input.value=String(draft?.question||'').slice(0,500);updateControls();input.focus();
  }catch{}
  url.hash='';window.history.replaceState(null,'',url);
}
const initialQuestion = url.searchParams.get("q");
if (initialQuestion !== null) {
  url.searchParams.delete("q");
  window.history.replaceState(null, "", url);
  input.value=initialQuestion.slice(0,500);updateControls();input.focus();
}
