const DEFAULT_CATEGORIES = [
  { id: 'personal-particulars', name: 'Personal Particulars' },
  { id: 'education', name: 'Education' },
  { id: 'work-experience', name: 'Work Experience' },
  { id: 'others', name: 'Others' },
];

const container = document.getElementById('categories-container');
const addCategoryBtn = document.getElementById('add-category');
const saveBtn = document.getElementById('save');
const statusEl = document.getElementById('status');

let categories = [];
let mappings = [];

function makeId() {
  return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function load() {
  const stored = await chrome.storage.sync.get(['categories', 'labelValueMap']);

  categories = stored.categories && stored.categories.length ? stored.categories : DEFAULT_CATEGORIES.slice();

  const fallbackCategoryId = categories.some((c) => c.id === 'others') ? 'others' : categories[0].id;
  mappings = (stored.labelValueMap || []).map((entry) => ({
    id: entry.id || makeId(),
    label: entry.label || '',
    value: entry.value || '',
    categoryId: entry.categoryId && categories.some((c) => c.id === entry.categoryId)
      ? entry.categoryId
      : fallbackCategoryId,
  }));

  render();
}

function normalizeLabel(text) {
  if (!text) return '';
  return text.toLowerCase().trim().replace(/[:*]+$/g, '').replace(/\s+/g, ' ').trim();
}

function mappingsForCategory(categoryId) {
  return mappings.filter((m) => m.categoryId === categoryId);
}

function buildRow(mapping) {
  const tr = document.createElement('tr');
  tr.className = 'mapping-row';
  tr.draggable = true;
  tr.dataset.id = mapping.id;

  tr.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('text/plain', mapping.id);
    tr.classList.add('dragging');
  });
  tr.addEventListener('dragend', () => tr.classList.remove('dragging'));

  const labelTd = document.createElement('td');
  const labelInput = document.createElement('input');
  labelInput.type = 'text';
  labelInput.placeholder = 'e.g. First Name';
  labelInput.value = mapping.label;
  labelInput.addEventListener('input', () => { mapping.label = labelInput.value; });
  labelTd.appendChild(labelInput);

  const valueTd = document.createElement('td');
  const valueInput = document.createElement('input');
  valueInput.type = 'text';
  valueInput.placeholder = 'e.g. Jane';
  valueInput.value = mapping.value;
  valueInput.addEventListener('input', () => { mapping.value = valueInput.value; });
  valueTd.appendChild(valueInput);

  const categoryTd = document.createElement('td');
  const categorySelect = document.createElement('select');
  categorySelect.className = 'category-select';
  categories.forEach((cat) => {
    const opt = document.createElement('option');
    opt.value = cat.id;
    opt.textContent = cat.name;
    if (cat.id === mapping.categoryId) opt.selected = true;
    categorySelect.appendChild(opt);
  });
  categorySelect.addEventListener('change', () => {
    mapping.categoryId = categorySelect.value;
    render();
  });
  categoryTd.appendChild(categorySelect);

  const deleteTd = document.createElement('td');
  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'danger';
  deleteBtn.textContent = '×';
  deleteBtn.title = 'Remove row';
  deleteBtn.addEventListener('click', () => {
    mappings = mappings.filter((m) => m.id !== mapping.id);
    render();
  });
  deleteTd.appendChild(deleteBtn);

  tr.append(labelTd, valueTd, categoryTd, deleteTd);
  return tr;
}

function buildCategorySection(category) {
  const section = document.createElement('div');
  section.className = 'category-section';
  section.dataset.categoryId = category.id;

  const header = document.createElement('div');
  header.className = 'category-header';

  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.className = 'category-name-input';
  nameInput.value = category.name;
  nameInput.addEventListener('input', () => { category.name = nameInput.value; });

  const count = document.createElement('span');
  count.className = 'category-count';
  const rowCount = mappingsForCategory(category.id).length;
  count.textContent = `${rowCount} field${rowCount === 1 ? '' : 's'}`;

  const deleteCategoryBtn = document.createElement('button');
  deleteCategoryBtn.type = 'button';
  deleteCategoryBtn.className = 'danger';
  deleteCategoryBtn.textContent = '×';
  deleteCategoryBtn.title = 'Delete category';
  deleteCategoryBtn.addEventListener('click', () => {
    if (categories.length <= 1) {
      alert('You need at least one category.');
      return;
    }
    const rows = mappingsForCategory(category.id);
    if (rows.length > 0) {
      const target = categories.find((c) => c.id !== category.id);
      const confirmed = confirm(`Move ${rows.length} field(s) from "${category.name}" to "${target.name}" and delete this category?`);
      if (!confirmed) return;
      rows.forEach((m) => { m.categoryId = target.id; });
    }
    categories = categories.filter((c) => c.id !== category.id);
    render();
  });

  header.append(nameInput, count, deleteCategoryBtn);
  section.appendChild(header);

  const table = document.createElement('table');
  const thead = document.createElement('thead');
  thead.innerHTML = `
    <tr>
      <th style="width: 35%">Label text</th>
      <th style="width: 35%">Value to fill</th>
      <th style="width: 20%">Category</th>
      <th></th>
    </tr>`;
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  const rows = mappingsForCategory(category.id);
  if (rows.length === 0) {
    const emptyRow = document.createElement('tr');
    const emptyCell = document.createElement('td');
    emptyCell.colSpan = 4;
    emptyCell.className = 'empty-hint';
    emptyCell.textContent = 'No fields yet. Drag a row here, or add one below.';
    emptyRow.appendChild(emptyCell);
    tbody.appendChild(emptyRow);
  } else {
    rows.forEach((mapping) => tbody.appendChild(buildRow(mapping)));
  }
  table.appendChild(tbody);
  section.appendChild(table);

  const addRowBtn = document.createElement('button');
  addRowBtn.type = 'button';
  addRowBtn.textContent = '+ Add row';
  addRowBtn.addEventListener('click', () => {
    mappings.push({ id: makeId(), label: '', value: '', categoryId: category.id });
    render();
  });
  section.appendChild(addRowBtn);

  section.addEventListener('dragover', (e) => {
    e.preventDefault();
    section.classList.add('drag-over');
  });
  section.addEventListener('dragleave', () => section.classList.remove('drag-over'));
  section.addEventListener('drop', (e) => {
    e.preventDefault();
    section.classList.remove('drag-over');
    const draggedId = e.dataTransfer.getData('text/plain');
    const mapping = mappings.find((m) => m.id === draggedId);
    if (mapping && mapping.categoryId !== category.id) {
      mapping.categoryId = category.id;
      render();
    }
  });

  return section;
}

function render() {
  container.innerHTML = '';
  categories.forEach((category) => {
    container.appendChild(buildCategorySection(category));
  });
}

addCategoryBtn.addEventListener('click', () => {
  categories.push({ id: makeId(), name: 'New Category' });
  render();
});

const importDefaultsBtn = document.getElementById('import-defaults');
const importFileInput = document.getElementById('import-file-input');

importDefaultsBtn.addEventListener('click', () => importFileInput.click());

importFileInput.addEventListener('change', async () => {
  const file = importFileInput.files[0];
  importFileInput.value = '';
  if (!file) return;

  let data;
  try {
    data = JSON.parse(await file.text());
  } catch (err) {
    statusEl.textContent = 'Could not parse that file as JSON.';
    return;
  }

  const importedCategories = Array.isArray(data.categories) ? data.categories : [];
  const importedMappings = Array.isArray(data.labelValueMap) ? data.labelValueMap : [];

  importedCategories.forEach((cat) => {
    if (cat && cat.id && cat.name && !categories.some((c) => c.id === cat.id)) {
      categories.push({ id: cat.id, name: cat.name });
    }
  });

  const fallbackCategoryId = categories.some((c) => c.id === 'others') ? 'others' : categories[0].id;
  let added = 0;
  let updated = 0;

  // Pairs the Nth imported row for a label with the Nth existing row for that
  // label (matching review.js's "updates existing" pairing), instead of every
  // occurrence matching the same one - which would silently collapse repeated
  // Education/Work Experience rows (e.g. 3 "Company" rows) down to just one.
  const importOccurrenceCounts = new Map();

  importedMappings.forEach((entry) => {
    const label = (entry.label || '').trim();
    if (!label) return;
    const value = (entry.value || '').trim();
    const categoryId = entry.categoryId && categories.some((c) => c.id === entry.categoryId)
      ? entry.categoryId
      : fallbackCategoryId;

    const norm = normalizeLabel(label);
    const occurrenceIndex = importOccurrenceCounts.get(norm) || 0;
    importOccurrenceCounts.set(norm, occurrenceIndex + 1);

    const existingCandidates = mappings.filter((m) => normalizeLabel(m.label) === norm);
    const existing = existingCandidates[occurrenceIndex] || null;

    if (existing) {
      existing.value = value;
      existing.categoryId = categoryId;
      updated += 1;
    } else {
      mappings.push({ id: makeId(), label, value, categoryId });
      added += 1;
    }
  });

  render();
  statusEl.textContent = `Imported: ${added} added, ${updated} updated. Click Save to keep.`;
});

saveBtn.addEventListener('click', async () => {
  const cleanMappings = mappings
    .map((m) => ({ id: m.id, label: m.label.trim(), value: m.value.trim(), categoryId: m.categoryId }))
    .filter((m) => m.label.length > 0);

  await chrome.storage.sync.set({ categories, labelValueMap: cleanMappings });
  statusEl.textContent = 'Saved!';
  setTimeout(() => { statusEl.textContent = ''; }, 1500);
});

load();
