import { groupSources, sourceLink, tools } from "./citations.js?v=94f3bdac12db";

export function element(tag, text) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
}

function external(path, text) {
  const link = element("a", text);
  link.href = new URL(path, location.origin).href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function inline(parent, text, citations) {
  const tokens = /\[(\d+)\]\((\/[^\s)]*)\)|\*\*([^*\n]+)\*\*|__([^_\n]+)__/gu;
  let start = 0;
  for (const match of text.matchAll(tokens)) {
    parent.append(text.slice(start, match.index));
    start = match.index + match[0].length;
    if (match[1]) {
      const cite = citations.get(Number(match[1]));
      if (!cite || sourceLink(cite) !== match[2]) continue;
      const sup = element("sup");
      const link = external(match[2], match[1]);
      link.className = "cite";
      link.setAttribute("aria-label", "来源 " + match[1] + "，" + cite.title);
      sup.append(link);
      parent.append(sup);
    } else {
      const strong = element("strong");
      inline(strong, match[3] || match[4], citations);
      parent.append(strong);
    }
  }
  parent.append(text.slice(start));
}

const listItem = /^(?:([-*+])\s+|(\d+)[.)、]\s*)(.+)$/u;
const tableRow = (line) => line.includes("|");
const tableRule = (line) => /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/u;
const cells = (line) => line.trim().replace(/^\||\|$/gu, "").split("|").map((part) => part.trim());

export function renderMarkdown(container, text, sources = []) {
  const citationMap = new Map(sources.map((source) => [source.number, source]));
  const lines = text.replace(/\r/g, "").split("\n");
  const nodes = document.createDocumentFragment();
  const add = (parent, tag, value) => {
    const node = element(tag);
    inline(node, value, citationMap);
    parent.append(node);
    return node;
  };
  let index = 0;
  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) { index += 1; continue; }
    const heading = /^(#{1,6})\s+(.+)$/u.exec(line);
    if (heading) {
      add(nodes, heading[1].length <= 2 ? "h2" : "h3", heading[2]);
      index += 1;
      continue;
    }
    const item = listItem.exec(line);
    if (item) {
      const list = element(item[2] ? "ol" : "ul");
      if (item[2]) list.start = Number(item[2]);
      while (index < lines.length) {
        const entry = listItem.exec(lines[index].trim());
        if (!entry || Boolean(entry[2]) !== Boolean(item[2])) break;
        const li = add(list, "li", entry[3]);
        index += 1;
        while (index < lines.length && /^\s{2,}\S/u.test(lines[index]) && !listItem.test(lines[index].trim())) {
          li.append(" ");
          inline(li, lines[index].trim(), citationMap);
          index += 1;
        }
        if (!lines[index]?.trim() && listItem.test(lines[index + 1]?.trim() || "")) index += 1;
      }
      nodes.append(list);
      continue;
    }
    if (tableRow(line) && tableRule(lines[index + 1] || "")) {
      const scroller = element("div");
      scroller.className = "table-scroll";
      const table = element("table");
      const head = element("thead");
      const row = element("tr");
      const header = cells(line);
      for (const value of header) add(row, "th", value).scope = "col";
      head.append(row);
      table.append(head);
      const body = element("tbody");
      index += 2;
      while (lines[index]?.trim() && tableRow(lines[index])) {
        const row = element("tr");
        const values = cells(lines[index++]);
        for (const [column] of header.entries()) add(row, "td", values[column] || "");
        body.append(row);
      }
      table.append(body);
      scroller.append(table);
      nodes.append(scroller);
      continue;
    }
    add(nodes, "p", line);
    index += 1;
  }
  container.replaceChildren(nodes);
}

export function renderFinal(container, result) {
  const prose = element("div");
  prose.className = "markdown";
  const sources = Array.isArray(result.sources) ? result.sources : [];
  renderMarkdown(prose, result.answer, sources);
  container.replaceChildren(prose);
  if (Object.prototype.hasOwnProperty.call(tools, result.tool)) {
    const [name, description] = tools[result.tool];
    const card = element("aside");
    card.className = "tool-card";
    card.append(element("strong", name), element("p", description), external("/tools/" + result.tool + "/", "查看工具"));
    container.append(card);
  }
  const grouped = groupSources(sources);
  if (grouped.length) {
    const list = element("ul");
    list.className = "sources";
    for (const source of grouped) {
      const item = element("li");
      const number = source.numbers.join("、");
      item.append(external(sourceLink(source), (number ? number + "．" : "") + source.title));
      if (source.locators.size) item.append(element("small", [...source.locators].join(" · ")));
      list.append(item);
    }
    container.append(element("h3", "来源"), list);
  }
  if (sources.length) {
    const copy=element('button','复制回答及来源');
    copy.className='reset copy-reply';copy.type='button';
    copy.onclick=async()=>{
      const refs=sources.map(s=>'['+s.number+'] '+s.title+' '+(s.locator||'')+' '+new URL(sourceLink(s),location.origin).href);
      const text=[prose.innerText,'',...refs].join('\n');
      try{await navigator.clipboard.writeText(text);copy.textContent='已复制';setTimeout(()=>copy.textContent='复制回答及来源',1500)}
      catch{prompt('请复制回答与来源',text)}
    };
    container.append(copy);
  }
  if (result.generated) {
    const note = element("p", "内容由 AI 生成");
    note.className = "ai-note";
    container.append(note);
  }
}
