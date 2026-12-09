(() => {
  const FILLABLE_SELECTOR =
    'input:not([type=hidden]):not([type=button]):not([type=submit]):not([type=reset]):not([type=file]), textarea, select';

  const TEXT_TAGS = new Set([
    'LABEL', 'SPAN', 'DIV', 'P', 'TD', 'TH', 'DT', 'DD', 'LI', 'STRONG', 'B', 'SMALL', 'LEGEND'
  ]);

  // Categories whose repeated entries (Work Experience 1, 2, 3...) should be
  // filled in the order they were saved, rather than all sharing one value.
  const ORDINAL_CATEGORY_IDS = new Set(['education', 'work-experience']);

  function normalize(text) {
    if (!text) return '';
    return text
      .toLowerCase()
      .trim()
      .replace(/[:*]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function textOf(el) {
    if (!el) return '';
    return el.textContent || '';
  }

  function resolveViaLabelFor(field) {
    if (!field.id) return null;
    const escaped = window.CSS && CSS.escape ? CSS.escape(field.id) : field.id;
    const label = document.querySelector(`label[for="${escaped}"]`);
    return label ? textOf(label) : null;
  }

  function resolveViaWrappingLabel(field) {
    const label = field.closest('label');
    if (!label) return null;
    const clone = label.cloneNode(true);
    clone.querySelectorAll('input, select, textarea').forEach((n) => n.remove());
    return textOf(clone);
  }

  function resolveViaAriaLabelledBy(field) {
    const ids = field.getAttribute('aria-labelledby');
    if (!ids) return null;
    const text = ids
      .split(/\s+/)
      .map((id) => {
        const el = document.getElementById(id);
        return el ? textOf(el) : '';
      })
      .filter(Boolean)
      .join(' ');
    return text || null;
  }

  function resolveViaAriaLabel(field) {
    return field.getAttribute('aria-label') || null;
  }

  function resolveViaPlaceholder(field) {
    return field.getAttribute('placeholder') || null;
  }

  function isTextNodeWithContent(node) {
    return node.nodeType === Node.TEXT_NODE && node.textContent.trim().length > 0;
  }

  function findTextInElement(el, depth = 0) {
    if (!el || depth > 3) return '';
    for (const node of el.childNodes) {
      if (isTextNodeWithContent(node)) return node.textContent.trim();
    }
    for (const child of el.children) {
      if (child.matches(FILLABLE_SELECTOR)) continue;
      const found = findTextInElement(child, depth + 1);
      if (found) return found;
    }
    return '';
  }

  function resolveViaProximity(field) {
    const MAX_HOPS = 6;
    let node = field;
    let hops = 0;

    while (node && hops < MAX_HOPS) {
      let sibling = node.previousSibling;
      while (sibling) {
        if (isTextNodeWithContent(sibling)) {
          return sibling.textContent.trim();
        }
        if (sibling.nodeType === Node.ELEMENT_NODE && TEXT_TAGS.has(sibling.tagName)) {
          const text = findTextInElement(sibling);
          if (text) return text;
        }
        sibling = sibling.previousSibling;
        hops += 1;
        if (hops >= MAX_HOPS) break;
      }
      node = node.parentElement;
      hops += 1;
    }
    return '';
  }

  function resolveLabel(field) {
    const resolvers = [
      resolveViaLabelFor,
      resolveViaWrappingLabel,
      resolveViaAriaLabelledBy,
      resolveViaAriaLabel,
      resolveViaPlaceholder,
    ];
    for (const resolve of resolvers) {
      const text = resolve(field);
      if (text && normalize(text)) return text;
    }
    return resolveViaProximity(field);
  }

  function nativeSetValue(field, value) {
    const proto = field.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor && descriptor.set) {
      descriptor.set.call(field, value);
    } else {
      field.value = value;
    }
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function fillSelect(field, value) {
    const normValue = normalize(value);
    const option = Array.from(field.options).find(
      (opt) => normalize(opt.value) === normValue || normalize(opt.textContent) === normValue
    );
    if (!option) return false;
    field.value = option.value;
    field.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  function fillField(field, value) {
    if (field.disabled || field.readOnly) return false;
    if (field.tagName === 'SELECT') return fillSelect(field, value);
    nativeSetValue(field, value);
    return true;
  }

  function findMatchesForLabel(labelText, map) {
    const normLabel = normalize(labelText);
    if (!normLabel) return [];

    const exact = map.filter((entry) => normalize(entry.label) === normLabel);
    if (exact.length) return exact;

    return map.filter((entry) => {
      const normEntry = normalize(entry.label);
      return normEntry && (normLabel.includes(normEntry) || normEntry.includes(normLabel));
    });
  }

  async function runFillPass() {
    const { labelValueMap = [] } = await chrome.storage.sync.get('labelValueMap');
    if (!labelValueMap.length) return 0;

    const fields = document.querySelectorAll(FILLABLE_SELECTOR);
    // How many times each normalized label has been filled so far this pass,
    // so repeated Education/Work Experience entries get their values in order
    // instead of all receiving the first saved value.
    const occurrenceCounts = new Map();
    let filledCount = 0;

    fields.forEach((field) => {
      const labelText = resolveLabel(field);
      const normLabel = normalize(labelText);
      const matches = findMatchesForLabel(labelText, labelValueMap);
      if (matches.length === 0) return;

      let entry = matches[0];
      if (matches.length > 1 && ORDINAL_CATEGORY_IDS.has(matches[0].categoryId)) {
        const occurrence = occurrenceCounts.get(normLabel) || 0;
        occurrenceCounts.set(normLabel, occurrence + 1);
        entry = matches[Math.min(occurrence, matches.length - 1)];
      }

      if (fillField(field, entry.value)) filledCount += 1;
    });

    return filledCount;
  }

  function getCurrentValue(field) {
    if (field.tagName === 'SELECT') {
      const opt = field.options[field.selectedIndex];
      return opt ? (opt.textContent || opt.value || '').trim() : '';
    }
    return (field.value || '').trim();
  }

  function scrapePage() {
    const fields = document.querySelectorAll(FILLABLE_SELECTOR);
    const results = [];

    fields.forEach((field) => {
      if (field.type === 'checkbox' || field.type === 'radio') return;
      if (field.disabled || field.readOnly) return;

      const value = getCurrentValue(field);
      if (!value) return;

      const label = (resolveLabel(field) || '').trim();
      results.push({ label, value });
    });

    return results;
  }

  // ---- AI mode: deterministic fill first, then ask the agent (via bridge) only about what's left ----

  const AI_SELECTOR = 'input:not([type=hidden]):not([type=button]):not([type=submit]):not([type=reset]), textarea, select';

  function isVisible(el) {
    return el.type === 'file' || !!(el.offsetParent || el.getClientRects().length);
  }

  function isPlaceholderOption(opt) {
    return !opt || !opt.value || /^(-+|select|choose|please)/i.test(opt.textContent.trim());
  }

  function groupLabel(radios) {
    const first = radios[0];
    const legend = first.closest('fieldset')?.querySelector('legend');
    if (legend) return textOf(legend).trim();
    const group = first.closest('[role=radiogroup]');
    const aria = group && (resolveViaAriaLabelledBy(group) || resolveViaAriaLabel(group));
    if (aria) return aria;
    let box = first.parentElement;
    while (box && !radios.every((r) => box.contains(r))) box = box.parentElement;
    return resolveViaProximity(box || first);
  }

  // Returns [{id, label, kind, options?, ...}] for the agent plus a Map id -> elements to fill.
  function collectEmptyFields() {
    const fields = [];
    const targets = new Map();
    const seenRadioGroups = new Set();
    const add = (els, info) => {
      if (!info.label) return;
      const id = String(fields.length);
      fields.push({ id, ...info });
      targets.set(id, { kind: info.kind, els });
    };

    document.querySelectorAll(AI_SELECTOR).forEach((field) => {
      if (field.disabled || field.readOnly || !isVisible(field)) return;
      const base = { required: field.required || field.getAttribute('aria-required') === 'true' };

      if (field.type === 'radio') {
        const key = field.name || field;
        if (seenRadioGroups.has(key)) return;
        seenRadioGroups.add(key);
        const radios = field.name
          ? Array.from(document.querySelectorAll(`input[type=radio][name="${CSS.escape(field.name)}"]`))
          : [field];
        if (radios.some((r) => r.checked)) return;
        add(radios, { ...base, kind: 'radio', label: groupLabel(radios), options: radios.map((r) => resolveLabel(r).trim() || r.value) });
      } else if (field.type === 'checkbox') {
        if (field.checked) return;
        add([field], { ...base, kind: 'checkbox', label: resolveLabel(field).trim() });
      } else if (field.type === 'file') {
        if (field.files && field.files.length) return;
        add([field], { ...base, kind: 'file', label: resolveLabel(field).trim() || field.name || 'file upload', accept: field.accept || undefined });
      } else if (field.tagName === 'SELECT') {
        if (!isPlaceholderOption(field.options[field.selectedIndex])) return;
        const options = Array.from(field.options).filter((o) => !isPlaceholderOption(o)).map((o) => o.textContent.trim());
        add([field], { ...base, kind: 'select', label: resolveLabel(field).trim(), options: options.slice(0, 300) });
      } else {
        if (field.value.trim()) return;
        // ponytail: custom dropdowns are filled by typing then clicking the matching [role=option];
        // options aren't pre-read, so widgets that don't filter on typing (some Workday pickers) may miss.
        const combo = field.getAttribute('role') === 'combobox' || field.hasAttribute('aria-autocomplete');
        add([field], {
          ...base,
          kind: field.tagName === 'TEXTAREA' ? 'textarea' : combo ? 'dropdown (type to search)' : field.type || 'text',
          label: resolveLabel(field).trim(),
          maxlength: field.maxLength > 0 ? field.maxLength : undefined,
        });
      }
    });
    return { fields, targets };
  }

  function bridge(path, body) {
    return chrome.runtime.sendMessage({ type: 'BRIDGE', path, body }).then((res) => {
      if (!res || res.error) throw new Error((res && res.error) || 'no response from bridge');
      return res;
    });
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function attachFile(input, path) {
    const { name, data } = await bridge('/file', { path });
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const type = name.endsWith('.pdf') ? 'application/pdf' : name.endsWith('.txt') ? 'text/plain' : 'application/octet-stream';
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], name, { type }));
    input.files = dt.files;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  async function pickComboOption(field, value) {
    field.focus();
    nativeSetValue(field, value);
    await sleep(600);
    const want = normalize(value);
    const opts = Array.from(document.querySelectorAll('[role=option]')).filter(isVisible);
    const opt = opts.find((o) => normalize(o.textContent) === want) || opts.find((o) => normalize(o.textContent).includes(want));
    if (opt) opt.click();
    return Boolean(opt);
  }

  async function applyAnswer(target, value) {
    const { kind, els } = target;
    const want = normalize(String(value));
    if (kind === 'radio') {
      const labelOf = (r) => normalize(resolveLabel(r) || r.value);
      const radio = els.find((r) => labelOf(r) === want) || els.find((r) => labelOf(r).includes(want));
      if (radio) radio.click();
      return Boolean(radio);
    }
    if (kind === 'checkbox') {
      if ((want === 'true') !== els[0].checked) els[0].click();
      return want === 'true';
    }
    if (kind === 'file') {
      await attachFile(els[0], value);
      return true;
    }
    if (kind.startsWith('dropdown')) return pickComboOption(els[0], String(value));
    return fillField(els[0], String(value));
  }

  async function runAiFill() {
    const deterministic = await runFillPass();
    const { fields, targets } = collectEmptyFields();
    if (!fields.length) return { filledCount: deterministic, aiCount: 0, skipped: 0 };

    const page = { title: document.title, url: location.href, text: (document.body.innerText || '').slice(0, 4000) };
    const { answers = [] } = await bridge('/fill', { fields, page });
    let aiCount = 0;
    for (const { id, value } of answers) {
      const target = targets.get(String(id));
      if (!target || value === undefined || value === null || value === '') continue;
      try {
        if (await applyAnswer(target, value)) aiCount += 1;
      } catch (err) {
        console.warn('[Label Autofill] AI answer failed for field', id, err);
      }
    }
    return { filledCount: deterministic, aiCount, skipped: fields.length - aiCount };
  }

  let observer = null;
  let debounceTimer = null;

  function setupAutoFillObserver() {
    if (observer) return;
    observer = new MutationObserver(() => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        runFillPass();
      }, 500);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message && message.type === 'FILL_PAGE') {
      runFillPass().then((count) => sendResponse({ filledCount: count }));
      return true;
    }
    if (message && message.type === 'AI_FILL') {
      // Frames with nothing to fill stay silent so the frame holding the form answers the popup.
      if (!document.querySelector(AI_SELECTOR)) return false;
      runAiFill().then(sendResponse, (err) => sendResponse({ error: err.message }));
      return true;
    }
    if (message && message.type === 'SCRAPE_PAGE') {
      sendResponse({ mappings: scrapePage() });
      return false;
    }
    return false;
  });

  chrome.storage.sync.get('autoFillEnabled').then(({ autoFillEnabled }) => {
    if (autoFillEnabled) {
      runFillPass();
      setupAutoFillObserver();
    }
  });
})();
