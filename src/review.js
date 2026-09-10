const DEFAULT_CATEGORIES = [
  { id: 'personal-particulars', name: 'Personal Particulars' },
  { id: 'education', name: 'Education' },
  { id: 'work-experience', name: 'Work Experience' },
  { id: 'others', name: 'Others' },
];

const CUSTOM_CATEGORY = { id: 'custom', name: '(Custom)' };

const KEYWORD_MAP = [
  {
    categoryId: 'personal-particulars',
    keywords: [
      'name', 'first name', 'last name', 'surname', 'middle name', 'full name',
      'email', 'e-mail', 'phone', 'mobile', 'contact number', 'telephone',
      'address', 'street', 'city', 'state', 'postal code', 'zip', 'country',
      'date of birth', 'dob', 'birthday', 'gender', 'sex', 'nationality',
      'nric', 'passport', 'ic number', 'marital status', 'age',
    ],
  },
  {
    categoryId: 'education',
    keywords: [
      'university', 'college', 'school', 'degree', 'major', 'minor', 'gpa',
      'cgpa', 'graduation', 'faculty', 'course', 'qualification', 'diploma',
      'certificate', 'institution', 'field of study',
    ],
  },
  {
    categoryId: 'work-experience',
    keywords: [
      'company', 'employer', 'job title', 'position', 'designation', 'salary',
      'experience', 'employment', 'occupation', 'department', 'manager',
      'supervisor', 'role', 'industry', 'years of experience', 'work',
    ],
  },
];

function makeId() {
  return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function normalize(text) {
  if (!text) return '';
  return text
    .toLowerCase()
    .trim()
    .replace(/[:*]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const rowsContainer = document.getElementById('rows-container');
const saveSelectedBtn = document.getElementById('save-selected-btn');
const cancelBtn = document.getElementById('cancel-btn');
const statusEl = document.getElementById('status');

let categories = [];
let existingMappings = [];
let reviewRows = [];

// Pairs the Nth scraped occurrence of a label with the Nth existing saved
// entry for that label, instead of every occurrence matching the same one
// (which would silently clobber repeated Education/Work Experience entries).
function findExistingMapping(label, occurrenceIndex) {
  const norm = normalize(label);
  if (!norm) return null;
  const candidates = existingMappings.filter((m) => normalize(m.label) === norm);
  return candidates[occurrenceIndex] || null;
}

function guessCategoryId(label) {
  const norm = normalize(label);
  if (!norm) return null;

  let best = null;
  KEYWORD_MAP.forEach(({ categoryId, keywords }) => {
    if (!categories.some((c) => c.id === categoryId)) return;
    keywords.forEach((kw) => {
      if (norm.includes(kw) || kw.includes(norm)) {
        if (!best || kw.length > best.keywordLength) {
          best = { categoryId, keywordLength: kw.length };
        }
      }
    });
  });
  return best ? best.categoryId : null;
}

function ensureCustomCategory() {
  if (!categories.some((c) => c.id === CUSTOM_CATEGORY.id)) {
    categories.push({ ...CUSTOM_CATEGORY });
  }
  return CUSTOM_CATEGORY.id;
}

function buildReviewRow(item, labelOccurrenceCounts) {
  const norm = normalize(item.label);
  const occurrenceIndex = norm ? (labelOccurrenceCounts.get(norm) || 0) : 0;
  if (norm) labelOccurrenceCounts.set(norm, occurrenceIndex + 1);

  const existing = findExistingMapping(item.label, occurrenceIndex);
  const categoryId = existing ? existing.categoryId : (guessCategoryId(item.label) || ensureCustomCategory());

  return {
    tempId: makeId(),
    label: item.label,
    value: item.value,
    categoryId,
    checked: item.label.trim().length > 0,
    existingMappingId: existing ? existing.id : null,
  };
}

function render() {
  rowsContainer.innerHTML = '';
  const table = document.createElement('table');
  table.className = 'review-table';
  table.innerHTML = '<thead><tr><th></th><th>Label</th><th>Value</th><th>Category</th></tr></thead>';

  const tbody = document.createElement('tbody');

  reviewRows.forEach((row) => {
    const tr = document.createElement('tr');
    if (!row.checked) tr.classList.add('unchecked');

    const checkTd = document.createElement('td');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = row.checked;
    checkbox.addEventListener('change', () => {
      row.checked = checkbox.checked;
      tr.classList.toggle('unchecked', !row.checked);
    });
    checkTd.appendChild(checkbox);

    const labelTd = document.createElement('td');
    const labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.value = row.label;
    labelInput.addEventListener('input', () => { row.label = labelInput.value; });
    labelTd.appendChild(labelInput);
    if (row.existingMappingId) {
      const tag = document.createElement('div');
      tag.className = 'tag-existing';
      tag.textContent = 'updates existing';
      labelTd.appendChild(tag);
    }

    const valueTd = document.createElement('td');
    const valueInput = document.createElement('input');
    valueInput.type = 'text';
    valueInput.value = row.value;
    valueInput.addEventListener('input', () => { row.value = valueInput.value; });
    valueTd.appendChild(valueInput);

    const categoryTd = document.createElement('td');
    const select = document.createElement('select');
    select.className = 'category-select';
    categories.forEach((cat) => {
      const opt = document.createElement('option');
      opt.value = cat.id;
      opt.textContent = cat.name;
      if (cat.id === row.categoryId) opt.selected = true;
      select.appendChild(opt);
    });
    select.addEventListener('change', () => { row.categoryId = select.value; });
    categoryTd.appendChild(select);

    tr.append(checkTd, labelTd, valueTd, categoryTd);
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  rowsContainer.appendChild(table);
}

async function init() {
  const [{ pendingSave }, stored] = await Promise.all([
    chrome.storage.local.get('pendingSave'),
    chrome.storage.sync.get(['categories', 'labelValueMap']),
  ]);

  categories = stored.categories && stored.categories.length ? stored.categories.slice() : DEFAULT_CATEGORIES.slice();
  existingMappings = stored.labelValueMap || [];

  const scraped = (pendingSave && pendingSave.mappings) || [];
  const labelOccurrenceCounts = new Map();
  reviewRows = scraped.map((item) => buildReviewRow(item, labelOccurrenceCounts));

  if (reviewRows.length === 0) {
    rowsContainer.innerHTML = '<p class="hint">Nothing to review.</p>';
    saveSelectedBtn.disabled = true;
    return;
  }

  render();
}

saveSelectedBtn.addEventListener('click', async () => {
  const selected = reviewRows.filter((r) => r.checked && r.label.trim().length > 0);

  selected.forEach((row) => {
    const existing = row.existingMappingId
      ? existingMappings.find((m) => m.id === row.existingMappingId)
      : null;

    if (existing) {
      existing.label = row.label.trim();
      existing.value = row.value.trim();
      existing.categoryId = row.categoryId;
    } else {
      existingMappings.push({
        id: makeId(),
        label: row.label.trim(),
        value: row.value.trim(),
        categoryId: row.categoryId,
      });
    }
  });

  await chrome.storage.sync.set({ categories, labelValueMap: existingMappings });
  await chrome.storage.local.remove('pendingSave');
  statusEl.textContent = `Saved ${selected.length} field${selected.length === 1 ? '' : 's'}.`;
  setTimeout(() => window.close(), 700);
});

cancelBtn.addEventListener('click', async () => {
  await chrome.storage.local.remove('pendingSave');
  window.close();
});

init();
