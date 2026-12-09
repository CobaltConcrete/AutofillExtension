# AutofillExtension

A Chrome extension (Manifest V3) that finds each form field's nearest label and fills it with a value you configure ahead of time.

## Load it

1. Go to `chrome://extensions`, enable **Developer mode**.
2. Click **Load unpacked** and select this project's root folder.

## Configure values

Click the extension icon → **Edit values...** to open the options page. Mappings are grouped into categories (Personal Particulars, Education, Work Experience, Others by default) — add rows of `Label text -> Value` within a category, rename category headers in place, or add your own categories with **+ Add category**. Move a row between categories by dragging it into another section, or by picking a category from its row's dropdown. Click **Save** when done.

### Import starting values from a file

**Import from file...** on the options page loads a JSON file shaped like:

```json
{
  "categories": [{ "id": "personal-particulars", "name": "Personal Particulars" }],
  "labelValueMap": [{ "id": "...", "label": "Email", "value": "you@example.com", "categoryId": "personal-particulars" }]
}
```

`default.json` at the repo root is a starting point pre-filled with the info in `data/profile_cache.md` (both
gitignored, since they hold personal contact info) — edit it to add your own values, then import it. Imported
rows merge into what's already loaded by label text (case-insensitive): a label that already exists gets its
value/category updated, a new one is added. Nothing is written to storage until you click **Save**.

## Use it

- Click the extension icon → **Fill this page** to fill matching fields on demand.
- Or check **Auto-fill on page load** in the popup to have it fill automatically as pages (and dynamically-added forms) load.

## Save values from a filled-in form

Filled a form out by hand and want to keep those values for next time? Click the extension icon → **Save this page**. It scans the page for filled-in fields, guesses a category for each based on keywords in its label (e.g. "university"/"degree" → Education, "company"/"job title" → Work Experience, "name"/"email"/"address" → Personal Particulars), and opens a review dialog:

- Every field starts checked; uncheck anything that looks wrong or is noise.
- Edit the label, value, or category inline before saving.
- A field it can't confidently categorize goes into a **(Custom)** category as a last resort.
- If a label already matches something you've saved before, that row is flagged "updates existing" and will overwrite the old value instead of creating a duplicate.

## AI mode (agent fill)

**AI fill (agent)** in the popup first runs the normal label fill (no AI tokens), then sends only the fields still empty to a local agent. That includes text, textareas, `<select>`s, radio groups, checkboxes, custom type-to-search dropdowns and file uploads. The agent answers from your knowledge base, and the extension fills in its answers, picks dropdown options and attaches files (resume, transcript).

Start the bridge before using it:

```
python bridge/agent_bridge.py
```

- By default the bridge runs your logged-in `claude` CLI, so it bills to your Claude account and needs no API key. It gives the agent read-only Read/Grep/Glob tools. To use another agent, set `AUTOFILL_AGENT_CMD` to any command that reads a prompt on stdin and prints `{"answers":[{"id","value"}]}`, for example `AUTOFILL_AGENT_CMD="codex exec -"`.
- Knowledge base: `AUTOFILL_KB_ROOT` (default `../Internships`). `data/profile_cache.md`, the experience inventory, `new_experience.md`, job preferences and the AI phrase blacklist are inlined into a cached system prompt. The agent searches the rest of the repo (company folders, interview prep) only when the inline files don't answer a field.
- The agent leaves a field blank when the knowledge base can't support an answer or the answer is your call (salary, legal declarations, consent boxes). The popup tells you how many fields are left for you.
- File uploads are limited to `.pdf/.docx/.doc/.txt` inside the KB root. The bridge listens only on 127.0.0.1 and refuses requests that don't come from an extension origin, so websites can't drive it.
- Known gap: custom dropdowns are filled by typing the answer and clicking the matching option. Pickers that don't filter as you type, such as some Workday widgets, may stay blank.

Nothing is written to storage until you click **Save selected**.

## Repeated sections (multiple work experiences / education entries)

Forms like "Work Experience 1, 2, 3..." repeat the same labels ("Job Title", "Company", "From", "To"...) multiple times with different values. For fields categorized as **Education** or **Work Experience**, saved values are matched by position instead of by a single shared value: the 1st "Job Title" found on a page is filled from the 1st saved "Job Title", the 2nd from the 2nd, and so on. Re-saving a page with the same repeated labels updates each existing entry in place rather than overwriting them all with the last one scraped.

This only works for fields the extension actually categorizes as Education/Work Experience. Generic sub-fields like a bare "Month" or "Year" dropdown won't be keyword-matched into those categories automatically — if a field like that isn't ordering correctly, open the review dialog (or the options page) and set its category to Work Experience/Education manually; ordering then applies to it going forward. It also assumes entries stay in the same order between the page you saved from and the page you're filling — reordering entries (e.g. oldest-first vs. newest-first) will misalign them.

## Label matching

For each field, in order: `<label for>`, a wrapping `<label>`, `aria-labelledby`, `aria-label`, `placeholder`, then a DOM-proximity fallback that looks for the nearest preceding text if none of those are present. Matching against your configured labels is case-insensitive and ignores trailing `:`/`*`.

## Test fixture

`test/fixture.html` is a standalone page (not part of the extension) with sample fields covering each label-resolution path, including a simulated framework-controlled input, for manually verifying the extension end to end.
