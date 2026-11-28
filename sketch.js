"use strict";

const storageKey = "hibi-planner-v1";
const nameStorageKey = "hibi-planner-name";
const iconStorageKey = "hibi-planner-icon";
const colorStorageKey = "hibi-planner-colors";
const find = (selector) => document.querySelector(selector);
const calendar = find("#calendar");
const editor = find("#editor");
const form = find("#item-form");
const fields = form.elements;
const status = find("#status");
const sidebar = find("#sidebar");
const sidebarToggle = find("#sidebar-toggle");
const narrowLayout = window.matchMedia("(max-width: 720px)");
const sidebarClose = find("#close-sidebar");
const sidebarBackdrop = find("#sidebar-backdrop");
const views = { month: "カレンダー", all: "すべての項目", tasks: "未完了タスク", hidden: "非表示のタスク", goals: "目標" };
const itemTypes = { task: "タスク", event: "予定", goal: "目標" };
let selectedGoalId = null;
const dateFormat = new Intl.DateTimeFormat("ja-JP", { month: "long", day: "numeric", weekday: "short" });
const fullDateFormat = new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "long", day: "numeric", weekday: "short" });
const monthFormat = new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "long" });

function dateKey(date) {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return [year, month, day].join("-");
}

function fromKey(key) {
  return new Date(key + "T12:00:00");
}

function shiftDate(date, days) {
  const shifted = new Date(date);
  shifted.setDate(shifted.getDate() + days);
  return shifted;
}

function monthStart(date, offset = 0) {
  const start = new Date(date);
  start.setDate(1);
  start.setMonth(start.getMonth() + offset);
  return start;
}

function loadItems() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    if (!Array.isArray(saved)) throw new Error("Invalid data");
    return saved;
  } catch {
    status.textContent = "保存データを読み込めませんでした。";
    return [];
  }
}

let items = loadItems();
let selected = dateKey(new Date());
let month = monthStart(fromKey(selected));
let view = "month";
let editingId = null;
const undoButton = find("#undo");
const redoButton = find("#redo");
const undoHistory = [];
const redoHistory = [];
const historyLimit = 30;

function saveItems(nextItems) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(nextItems));
    items = nextItems;
    return true;
  } catch {
    return false;
  }
}

function saveItemChange(nextItems) {
  const previous = items;
  if (!saveItems(nextItems)) return false;
  undoHistory.push(previous);
  if (undoHistory.length > historyLimit) undoHistory.shift();
  redoHistory.length = 0;
  return true;
}

function restoreItemHistory(from, to, message, focusFallback) {
  if (!from.length) return;
  const previous = items;
  if (!saveItems(from.at(-1))) {
    status.textContent = "操作履歴を反映できませんでした。";
    return;
  }
  from.pop();
  to.push(previous);
  render();
  if (from.length === 0) focusFallback.focus();
  status.textContent = message;
}

undoButton.addEventListener("click", () => restoreItemHistory(undoHistory, redoHistory, "元に戻しました。", redoButton));
redoButton.addEventListener("click", () => restoreItemHistory(redoHistory, undoHistory, "やり直しました。", undoButton));

function rollOverTasks(now = new Date()) {
  const today = dateKey(now);
  const tomorrow = shiftDate(fromKey(today), 1);
  const currentTime = [now.getHours(), now.getMinutes()]
    .map((part) => String(part).padStart(2, "0")).join(":");
  let changed = false;
  const nextItems = items.map((item) => {
    if (item.type !== "task" || item.done || item.date > today) return item;

    const timePassed = item.time && item.time <= currentTime;
    if (item.date === today && !timePassed) return item;

    const date = timePassed && tomorrow.getFullYear() <= 9999 ? dateKey(tomorrow) : today;
    if (date === item.date) return item;

    changed = true;
    return { ...item, date };
  });
  if (!changed) return false;
  if (saveItems(nextItems)) return true;
  status.textContent = "タスクの繰り越しを保存できませんでした。";
  return false;
}

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function activeMenuButton() {
  return sidebar.hidden ? sidebarToggle : find('[aria-pressed="true"][data-view]');
}

function setSidebarOpen(open) {
  sidebar.hidden = !open;
  document.body.classList.toggle("sidebar-closed", !open);
  sidebarToggle.setAttribute("aria-expanded", String(open));
  const drawerOpen = open && narrowLayout.matches;
  sidebarClose.hidden = !drawerOpen;
  sidebarBackdrop.hidden = !drawerOpen;
  find("main").inert = drawerOpen;
  find("#sidebar-toggle-label").textContent = open ? "メニューを閉じる" : "メニューを開く";
}

function closeSidebar() {
  setSidebarOpen(false);
  sidebarToggle.focus();
}

function chooseDay(day) {
  selected = day;
  month = monthStart(fromKey(day));
  render();
  calendar.querySelector('[aria-pressed="true"]')?.focus();
}

function isHiddenTask(item) {
  return item.type === "task" && item.done && item.hidden === true;
}

function renderCalendar(today) {
  find("#month-title").textContent = monthFormat.format(month);
  find("#previous").disabled = month.getFullYear() === 1 && month.getMonth() === 0;
  find("#next").disabled = month.getFullYear() === 9999 && month.getMonth() === 11;
  const first = shiftDate(month, -((month.getDay() + 6) % 7));
  const last = shiftDate(monthStart(month, 1), -1);
  const cellCount = Math.ceil((last.getDate() + (month.getDay() + 6) % 7) / 7) * 7;
  const days = [];
  for (let index = 0; index < cellCount; index++) {
    const date = shiftDate(first, index);
    if (date.getFullYear() < 1 || date.getFullYear() > 9999) {
      days.push(element("span", "day outside"));
      continue;
    }
    const key = dateKey(date);
    const entries = items.filter((item) => item.date === key && !isHiddenTask(item));
    const remaining = entries.filter((item) => item.type === "task" && !item.done).length;
    const day = element("button", date.getMonth() === month.getMonth() ? "day" : "day outside");
    day.type = "button";
    day.setAttribute("aria-label", fullDateFormat.format(date) + "、全" + entries.length + "件、未完了タスク" + remaining + "件");
    day.setAttribute("aria-pressed", String(key === selected));
    if (key === today) day.setAttribute("aria-current", "date");
    day.append(element("span", "number", date.getDate()));
    const markers = element("span", "markers");
    markers.setAttribute("aria-hidden", "true");
    entries.slice(0, 3).forEach((item) => markers.append(element("span", "marker " + (item.done ? "done" : item.type))));
    if (entries.length > 3) markers.append(element("small", "", "+" + (entries.length - 3)));
    day.append(markers);
    if (remaining > 0) {
      const count = element("span", "remaining-count");
      count.append(element("span", "", "残り"), element("span", "", remaining + "件"));
      day.append(count);
    }
    day.addEventListener("click", () => chooseDay(key));
    days.push(day);
  }
  calendar.replaceChildren(...days);
}

function renderItem(item) {
  const row = element("li", item.done ? "item completed" : "item");
  if (item.type === "task") {
    const checkbox = element("input");
    checkbox.type = "checkbox";
    checkbox.checked = item.done;
    checkbox.setAttribute("aria-label", item.title + "の完了状態");
    checkbox.addEventListener("change", () => {
      if (!saveItemChange(items.map((entry) => entry.id === item.id ? { ...entry, done: checkbox.checked, hidden: false } : entry))) {
        checkbox.checked = item.done;
        status.textContent = "変更を保存できませんでした。";
        return;
      }
      render();
      const target = document.getElementById("toggle-" + item.id);
      (target ?? find("#items input") ?? activeMenuButton()).focus();
      status.textContent = checkbox.checked ? "タスクを完了しました。" : "タスクを未完了に戻しました。";
    });
    checkbox.id = "toggle-" + item.id;
    row.append(checkbox);
  }
  const edit = element("button");
  edit.type = "button";
  edit.setAttribute("aria-label", item.title + "を編集");
  const details = [itemTypes[item.type]];
  if (item.repeat) details.push("毎週");
  if (view !== "month") details.push(fullDateFormat.format(fromKey(item.date)));
  if (item.time) details.push(item.time);
  edit.append(element("strong", "", item.title), element("small", "", details.join(" · ")));
  if (item.notes) edit.append(element("span", "notes", item.notes));
  edit.addEventListener("click", () => openEditor(item));
  row.append(edit);
  if (item.type === "task" && item.done) {
    const hidden = isHiddenTask(item);
    const action = element("button", "visibility-action", hidden ? "再表示" : "非表示");
    action.type = "button";
    action.setAttribute("aria-label", item.title + (hidden ? "を再表示" : "を非表示"));
    action.addEventListener("click", () => {
      if (!saveItemChange(items.map((entry) => entry.id === item.id ? { ...entry, hidden: !hidden } : entry))) {
        status.textContent = "表示設定を保存できませんでした。";
        return;
      }
      render();
      (find("#items .visibility-action") ?? activeMenuButton()).focus();
      status.textContent = hidden ? "タスクを再表示しました。" : "タスクを非表示にしました。";
    });
    if (hidden) {
      const actions = element("div", "hidden-actions");
      const remove = element("button", "visibility-action danger", "完全に削除");
      remove.type = "button";
      remove.setAttribute("aria-label", item.title + "を完全に削除");
      remove.addEventListener("click", () => {
        if (!window.confirm("「" + item.title + "」を完全に削除しますか？")) return;
        if (!saveItemChange(items.filter((entry) => entry.id !== item.id))) {
          status.textContent = "削除を保存できませんでした。";
          return;
        }
        render();
        (find("#items .hidden-actions .danger") ?? activeMenuButton()).focus();
        status.textContent = "タスクを完全に削除しました。";
      });
      actions.append(action, remove);
      row.append(actions);
    } else {
      row.append(action);
    }
  }
  return row;
}

function renderGoal(today) {
  const goals = items.filter((item) => item.type === "goal").sort((a, b) => a.date.localeCompare(b.date));
  const goal = goals.find((item) => item.id === selectedGoalId) ??
    goals.find((item) => item.date >= today) ?? goals.at(-1);
  find("#goal-panel").hidden = !goal;
  if (!goal) return null;

  selectedGoalId = goal.id;
  const select = find("#goal-select");
  if (select.options.length !== goals.length || goals.some((item, index) =>
    select.options[index].value !== item.id || select.options[index].text !== item.title)) {
    select.replaceChildren(...goals.map((item) => {
      const option = element("option", "", item.title);
      option.value = item.id;
      return option;
    }));
  }
  select.value = goal.id;
  // UTC midnight measures calendar days even across daylight-saving changes.
  const days = (Date.parse(goal.date + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / 86_400_000;
  find("#goal-date").textContent = fullDateFormat.format(fromKey(goal.date)) + (goal.time ? " " + goal.time : "");
  find("#goal-countdown").textContent = days > 0 ? "あと" + days + "日" : days === 0 ? "今日が目標日です" : "目標日は過ぎています";
  find("#goal-notes").textContent = goal.notes;
  return goal;
}

function render() {
  undoButton.disabled = undoHistory.length === 0;
  redoButton.disabled = redoHistory.length === 0;
  const now = new Date();
  rollOverTasks(now);
  const today = dateKey(now);
  find("#today-label").textContent = fullDateFormat.format(fromKey(today));
  find("#view-title").textContent = views[view];
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.view === view));
  });
  const monthView = view === "month";
  find("#calendar-panel").hidden = !monthView;
  find("#workspace").classList.toggle("list-view", !monthView);
  find("#add-day").hidden = !monthView;
  if (monthView) renderCalendar(today);
  const goalView = view === "goals";
  const goal = goalView ? renderGoal(today) : null;
  if (!goalView) find("#goal-panel").hidden = true;

  const visible = items.filter((item) => {
    if (view === "hidden") return isHiddenTask(item);
    if (isHiddenTask(item)) return false;
    if (goalView) return goal && item.type !== "goal" && item.date >= today && item.date <= goal.date;
    if (monthView) return item.date === selected;
    return view === "all" || (item.type === "task" && !item.done);
  });
  visible.sort((a, b) => a.date.localeCompare(b.date) || Number(a.done) - Number(b.done) || a.time.localeCompare(b.time));
  find("#agenda-title").textContent = monthView ? dateFormat.format(fromKey(selected)) + "の項目" : visible.length + "件";
  if (goalView) find("#agenda-title").textContent = goal ? "目標日までのタスク・予定（" + visible.length + "件）" : "目標を登録";
  find("#items").replaceChildren(...visible.map(renderItem));
  find("#empty").hidden = visible.length > 0;
  const emptyMessages = {
    tasks: "未完了のタスクはありません。",
    hidden: "非表示のタスクはありません。",
    goals: !goal ? "新規登録で種類を「目標」にして、目標日を選んでください。"
      : goal.date < today ? "この目標日は過ぎています。" : "目標日までに登録されたタスクや予定はありません。",
  };
  find("#empty").textContent = emptyMessages[view] ?? "表示するタスクや予定はありません。";
  checkReminder(now);
}

function updateRepeatFields() {
  const canRepeat = !editingId && fields.type.value === "task";
  const enabled = canRepeat && fields.weekly.checked;
  find("#repeat-settings").hidden = !canRepeat;
  find("#repeat-end").hidden = !enabled;
  fields.endMonth.disabled = !enabled;
  fields.endMonth.required = enabled;
}

function openEditor(item) {
  form.reset();
  editingId = item?.id ?? null;
  fields.title.value = item?.title ?? "";
  fields.type.value = item?.type ?? (view === "goals" ? "goal" : "task");
  fields.date.value = item?.date ?? (view === "month" ? selected : dateKey(new Date()));
  fields.time.value = item?.time ?? "";
  fields.notes.value = item?.notes ?? "";
  find("#editor-title").textContent = item ? "項目を編集" : "新規登録";
  const repeat = item?.repeat;
  const deleteButton = find("#delete");
  deleteButton.hidden = !item;
  deleteButton.textContent = repeat ? "この週をスキップ" : "削除";
  find("#stop-repeat").hidden = !repeat;
  const repeatInfo = find("#repeat-info");
  repeatInfo.hidden = !repeat;
  repeatInfo.textContent = repeat
    ? fullDateFormat.format(fromKey(repeat.originalDate)) + "の回です。編集はこの回だけに反映されます。"
    : "";
  updateRepeatFields();
  find("#form-error").textContent = "";
  editor.showModal();
}

fields.type.addEventListener("change", updateRepeatFields);
fields.weekly.addEventListener("change", updateRepeatFields);

function weeklyTasks(item, endMonth) {
  const tasks = [];
  for (let day = fromKey(item.date); day.getFullYear() <= 9999; day = shiftDate(day, 7)) {
    const date = dateKey(day);
    if (date.slice(0, 7) > endMonth) break;
    tasks.push({
      ...item,
      id: date === item.date ? item.id : item.id + "-" + date,
      date,
      repeat: { seriesId: item.id, originalDate: date },
    });
  }
  return tasks;
}

function finishEditing(message) {
  editor.close();
  render();
  find("#add").focus();
  status.textContent = message;
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const title = fields.title.value.trim();
  if (!title) {
    find("#form-error").textContent = "タイトルを入力してください。";
    fields.title.focus();
    return;
  }
  const previous = items.find((item) => item.id === editingId);
  const item = {
    id: previous?.id ?? (Date.now().toString(36) + "-" + Math.random().toString(36).slice(2)),
    title,
    type: fields.type.value,
    date: fields.date.value,
    time: fields.time.value,
    notes: fields.notes.value.trim(),
    done: fields.type.value === "task" && Boolean(previous?.done),
    hidden: fields.type.value === "task" && Boolean(previous && isHiddenTask(previous)),
  };
  if (previous?.repeat && item.type === "task") item.repeat = previous.repeat;
  let additions = [item];
  if (!previous && item.type === "task" && fields.weekly.checked) {
    const endMonth = fields.endMonth.value.trim();
    if (!/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(endMonth) || endMonth < item.date.slice(0, 7)) {
      find("#form-error").textContent = "開始日と同じ月か、それより後の終了月を指定してください（例 2027-03）。";
      fields.endMonth.focus();
      return;
    }
    additions = weeklyTasks(item, endMonth);
  }
  const nextItems = previous ? items.map((entry) => entry.id === item.id ? item : entry) : items.concat(additions);
  if (!saveItemChange(nextItems)) {
    find("#form-error").textContent = "保存できませんでした。ブラウザのストレージ設定や空き容量を確認してください。";
    return;
  }
  rollOverTasks();
  selected = items.find((entry) => entry.id === item.id).date;
  month = monthStart(fromKey(selected));
  if (item.type === "goal") {
    selectedGoalId = item.id;
    view = "goals";
  }
  finishEditing("保存しました。");
});

function removeItems(keep, message) {
  if (!saveItemChange(items.filter(keep))) {
    find("#form-error").textContent = "削除を保存できませんでした。";
    return;
  }
  finishEditing(message);
}

find("#delete").addEventListener("click", () => {
  const current = items.find((item) => item.id === editingId);
  if (!current) return;
  const skip = Boolean(current.repeat);
  if (!window.confirm(skip ? "この週のタスクをスキップしますか？" : "この項目を削除しますか？")) return;
  removeItems((item) => item.id !== current.id, skip ? "この週をスキップしました。" : "削除しました。");
});

find("#stop-repeat").addEventListener("click", () => {
  const repeat = items.find((item) => item.id === editingId)?.repeat;
  if (!repeat || !window.confirm("この週と、それ以降の繰り返しタスクを削除しますか？")) return;
  removeItems(
    (item) => item.repeat?.seriesId !== repeat.seriesId || item.repeat.originalDate < repeat.originalDate,
    "この週以降の繰り返しタスクを削除しました。",
  );
});

function moveMonth(offset) {
  month = monthStart(month, offset);
  selected = dateKey(month);
  render();
}

document.querySelectorAll("[data-view]").forEach((button) => {
  button.addEventListener("click", () => {
    view = button.dataset.view;
    render();
    if (narrowLayout.matches) {
      closeSidebar();
    }
  });
});
sidebarToggle.addEventListener("click", () => {
  const open = sidebar.hidden;
  setSidebarOpen(open);
  if (open) activeMenuButton().focus();
});
sidebar.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  closeSidebar();
});
sidebarClose.addEventListener("click", closeSidebar);
sidebarBackdrop.addEventListener("click", closeSidebar);
narrowLayout.addEventListener("change", () => setSidebarOpen(!sidebar.hidden));
find("#add").addEventListener("click", () => openEditor());
find("#goal-select").addEventListener("change", (event) => {
  selectedGoalId = event.target.value;
  render();
});
find("#edit-goal").addEventListener("click", () => {
  const goal = items.find((item) => item.id === selectedGoalId);
  if (goal) openEditor(goal);
});
find("#add-day").addEventListener("click", () => openEditor());
find("#close").addEventListener("click", () => editor.close());
find("#today").addEventListener("click", () => chooseDay(dateKey(new Date())));
find("#previous").addEventListener("click", () => moveMonth(-1));
find("#next").addEventListener("click", () => moveMonth(1));

const plannerName = find("#planner-name");
const defaultName = plannerName.textContent;
const nameEditor = find("#name-editor");
const nameInput = find("#name-input");
const nameError = find("#name-error");
const brandIcon = find(".brand-icon");
const iconFile = find("#icon-file");
const resetIcon = find("#reset-icon");
const iconError = find("#icon-error");
const iconAdjustment = find("#icon-adjustment");
const iconPreview = find("#icon-preview");
const iconScale = find("#icon-scale");
let plannerIcon = null;
let iconDraft = null;
let iconLoad = 0;

function showPlannerIcon() {
  resetIcon.hidden = !plannerIcon;
  if (!plannerIcon) {
    brandIcon.textContent = Array.from(plannerName.textContent)[0];
    return;
  }
  const photo = element("img");
  photo.alt = "";
  photo.src = plannerIcon.image;
  brandIcon.replaceChildren(photo);
}

function loadPlannerIcon() {
  try {
    const saved = localStorage.getItem(iconStorageKey);
    plannerIcon = saved?.startsWith("data:image/png;base64,")
      ? { image: saved, source: saved, scale: 100 }
      : JSON.parse(saved);
    if (!plannerIcon?.image?.startsWith("data:image/png;base64,") ||
        !plannerIcon.source?.startsWith("data:image/png;base64,")) plannerIcon = null;
  } catch {
    plannerIcon = null;
  }
  showPlannerIcon();
}

async function loadIconDraft(file) {
  const request = ++iconLoad;
  const saved = plannerIcon;
  iconDraft = null;
  iconAdjustment.hidden = true;
  if (!file && !saved) return;
  const url = file ? URL.createObjectURL(file) : saved.source;
  try {
    const photo = new Image();
    photo.src = url;
    await photo.decode();
    if (request !== iconLoad || !nameEditor.open) return;
    const source = element("canvas");
    const ratio = Math.min(1, 384 / Math.max(photo.naturalWidth, photo.naturalHeight));
    source.width = Math.max(1, Math.round(photo.naturalWidth * ratio));
    source.height = Math.max(1, Math.round(photo.naturalHeight * ratio));
    source.getContext("2d").drawImage(photo, 0, 0, source.width, source.height);
    iconDraft = source;
    iconScale.value = file ? 100 : saved.scale ?? 100;
    drawIconPreview();
    iconAdjustment.hidden = false;
  } catch {
    if (request === iconLoad) iconError.textContent = "画像を読み込めませんでした。別の画像を選んでください。";
  } finally {
    if (file) URL.revokeObjectURL(url);
  }
}

function drawIconPreview() {
  if (!iconDraft) return;
  const size = iconPreview.width;
  // At 100%, the shorter side fills the square.
  const ratio = size / Math.min(iconDraft.width, iconDraft.height) * Number(iconScale.value) / 100;
  const width = iconDraft.width * ratio;
  const height = iconDraft.height * ratio;
  const context = iconPreview.getContext("2d");
  context.clearRect(0, 0, size, size);
  context.drawImage(iconDraft, (size - width) / 2, (size - height) / 2, width, height);
  find("#icon-scale-value").value = iconScale.value + "%";
}

iconFile.addEventListener("change", () => {
  const file = iconFile.files[0];
  if (!file) return;
  iconError.textContent = "";
  iconFile.value = "";
  loadIconDraft(file);
});
iconScale.addEventListener("input", drawIconPreview);
find("#save-icon").addEventListener("click", () => {
  if (!iconDraft) return;
  const icon = {
    image: iconPreview.toDataURL("image/png"),
    source: iconDraft.toDataURL("image/png"),
    scale: Number(iconScale.value),
  };
  try {
    localStorage.setItem(iconStorageKey, JSON.stringify(icon));
  } catch {
    iconError.textContent = "画像を保存できませんでした。";
    return;
  }
  plannerIcon = icon;
  iconError.textContent = "";
  showPlannerIcon();
  status.textContent = "アイコンを保存しました。";
});

resetIcon.addEventListener("click", () => {
  iconFile.value = "";
  iconError.textContent = "";
  try {
    localStorage.removeItem(iconStorageKey);
  } catch {
    iconError.textContent = "アイコンを元に戻せませんでした。";
    return;
  }
  plannerIcon = null;
  loadIconDraft();
  showPlannerIcon();
  iconFile.focus();
  status.textContent = "文字アイコンに戻しました。";
});

function showPlannerName(name) {
  plannerName.textContent = name;
  document.title = name;
  showPlannerIcon();
}

function loadPlannerName() {
  try {
    showPlannerName(localStorage.getItem(nameStorageKey)?.trim() || defaultName);
  } catch {
    showPlannerName(defaultName);
  }
}

find("#rename").addEventListener("click", () => {
  nameInput.value = plannerName.textContent;
  nameError.textContent = "";
  iconError.textContent = "";
  nameEditor.showModal();
  loadIconDraft();
  nameInput.select();
});
find("#cancel-name").addEventListener("click", () => nameEditor.close());
find("#name-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = nameInput.value.trim();
  if (!name) {
    nameError.textContent = "名前を入力してください。";
    nameInput.focus();
    return;
  }
  try {
    localStorage.setItem(nameStorageKey, name);
  } catch {
    nameError.textContent = "名前を保存できませんでした。";
    return;
  }
  showPlannerName(name);
  nameEditor.close();
  status.textContent = "名前を保存しました。";
});

const colorEditor = find("#color-editor");
const sidebarColor = find("#sidebar-color");
const backgroundColor = find("#background-color");
const colorError = find("#color-error");

function loadColors() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(colorStorageKey));
  } catch {
    saved = null;
  }
  sidebarColor.value = saved?.sidebar ?? "";
  backgroundColor.value = saved?.background ?? "";
  if (sidebarColor.selectedIndex < 0) sidebarColor.selectedIndex = 0;
  if (backgroundColor.selectedIndex < 0) backgroundColor.selectedIndex = 0;
  applyColors();
}

function applyColors() {
  document.documentElement.style.setProperty("--sidebar-background", sidebarColor.value);
  document.documentElement.style.setProperty("--page-background", backgroundColor.value);
}

find("#edit-colors").addEventListener("click", () => {
  loadColors();
  colorError.textContent = "";
  colorEditor.showModal();
});
find("#cancel-colors").addEventListener("click", () => colorEditor.close());
find("#color-form").addEventListener("submit", (event) => {
  event.preventDefault();
  try {
    localStorage.setItem(colorStorageKey, JSON.stringify({
      sidebar: sidebarColor.value,
      background: backgroundColor.value,
    }));
  } catch {
    colorError.textContent = "配色を保存できませんでした。";
    return;
  }
  applyColors();
  colorEditor.close();
  status.textContent = "配色を保存しました。";
});

window.addEventListener("storage", (event) => {
  if (event.key === iconStorageKey || event.key === null) loadPlannerIcon();
  if (event.key === colorStorageKey || event.key === null) loadColors();
  if (event.key === nameStorageKey || event.key === null) loadPlannerName();
  if (event.key !== storageKey && event.key !== null) return;
  undoHistory.length = 0;
  redoHistory.length = 0;
  items = loadItems();
  if (editor.open && editingId && !items.some((item) => item.id === editingId)) editor.close();
  render();
});

function refreshOverdueTasks() {
  if (rollOverTasks() || find("#today-label").textContent !== fullDateFormat.format(new Date())) {
    render();
  } else {
    checkReminder();
  }
}

const reminderHour = 18;
const reminderStorageKey = "hibi-planner-last-reminder";
const enableReminder = find("#enable-reminder");
const viewTomorrow = find("#view-tomorrow");
const supportsDeviceNotifications = window.isSecureContext &&
  location.protocol !== "file:" && "serviceWorker" in navigator && "Notification" in window;
let reminderPending = false;

function tomorrowReminder(now) {
  if (now.getHours() < reminderHour) return null;
  const date = dateKey(shiftDate(fromKey(dateKey(now)), 1));
  const count = items.filter((item) => item.type === "task" && !item.done && item.date === date).length;
  return count ? { date, message: "明日の未完了タスクが" + count + "件あります。" } : null;
}

async function checkReminder(now = new Date()) {
  const reminder = tomorrowReminder(now);
  const message = reminder?.message ?? "毎日18時以降に翌日のタスクをお知らせします。";
  const banner = find("#reminder-message");
  if (banner.textContent !== message) banner.textContent = message;
  viewTomorrow.hidden = !reminder;
  if (!supportsDeviceNotifications) return;
  enableReminder.hidden = Notification.permission !== "default";
  if (!reminder || Notification.permission !== "granted" || reminderPending) return;

  reminderPending = true;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration?.active || localStorage.getItem(reminderStorageKey) === reminder.date) return;
    await registration.showNotification(plannerName.textContent, {
      body: reminder.message,
      icon: "./icons/planner-192.png",
      tag: "tomorrow-" + reminder.date,
    });
    localStorage.setItem(reminderStorageKey, reminder.date);
  } catch {
    find("#reminder-permission").textContent = "端末に通知できなかったため、画面内でお知らせします。";
  } finally {
    reminderPending = false;
  }
}

enableReminder.addEventListener("click", async () => {
  const feedback = find("#reminder-permission");
  try {
    await Notification.requestPermission();
    feedback.textContent = Notification.permission === "granted"
      ? "端末通知を有効にしました。"
      : "画面内でお知らせします。";
    checkReminder();
  } catch {
    feedback.textContent = "画面内でお知らせします。";
  }
});

viewTomorrow.addEventListener("click", () => {
  view = "month";
  chooseDay(dateKey(shiftDate(fromKey(dateKey(new Date())), 1)));
});

window.addEventListener("focus", refreshOverdueTasks);
window.setInterval(refreshOverdueTasks, 15_000);

setSidebarOpen(!narrowLayout.matches);
sidebarToggle.hidden = false;
loadPlannerName();
loadPlannerIcon();
loadColors();
render();

if (window.isSecureContext && location.protocol !== "file:" && "serviceWorker" in navigator) {
  find("#app-manifest").href = "./manifest.webmanifest";
  navigator.serviceWorker.register("./sw.js").catch(() => {
    status.textContent = "オフラインで使うための準備ができませんでした。";
  });
}
