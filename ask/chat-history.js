const key = "lv-knowledge-chat-v2";
export const chatLimit = 20;
const maxTurns = 15;

export const completeTurn = (turn) => typeof turn?.question === "string" && typeof turn?.result?.answer === "string" &&
  turn.question.trim() && turn.result.answer.trim() && turn.result.persist !== false;

export function loadChats(storage) {
  try {
    const raw = JSON.parse(storage.getItem(key) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter((chat) => typeof chat?.id === "string" && Array.isArray(chat.turns) && Number.isFinite(chat.updated))
      .map((chat) => ({ ...chat, turns: chat.turns.filter(completeTurn).slice(-maxTurns) }))
      .filter((chat) => chat.turns.length).sort((a, b) => b.updated - a.updated).slice(0, chatLimit);
  } catch {
    return [];
  }
}

export function saveChats(storage, chats) {
  try {
    storage.setItem(key, JSON.stringify(chats.slice(0, chatLimit)));
    return true;
  } catch {
    return false;
  }
}

export function saveTurn(chats, id, turn, now = Date.now()) {
  if (!completeTurn(turn)) return chats;
  const current = chats.find((chat) => chat.id === id);
  const title = current?.title || [...turn.question.trim()].slice(0, 24).join("");
  const turns = [...(current?.turns || []), turn].slice(-maxTurns);
  return [{ id, title, updated: now, turns }, ...chats.filter((chat) => chat.id !== id)].slice(0, chatLimit);
}

export function requestHistory(turns) {
  return turns.slice(-6).flatMap(({ question, result }) => [
    { role: "user", content: question.slice(0, 1500) },
    { role: "assistant", content: result.answer.slice(0, 1500) }
  ]);
}
