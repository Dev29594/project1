'use strict';

/* =========================================================
   NOTES APP — SCRIPT.JS
   Vanilla JS, ES6. Handles storage, CRUD, search, filters,
   pin/favorite, autosave, shortcuts, dark mode.
   ========================================================= */

/* ---------- Constants ---------- */
const STORAGE_KEY = 'notesApp.notes';
const THEME_KEY = 'notesApp.theme';
const DRAFT_KEY = 'notesApp.draft';

/* ---------- DOM References ---------- */
const el = {
  titleInput: document.getElementById('noteTitleInput'),
  contentInput: document.getElementById('noteContentInput'),
  addBtn: document.getElementById('addNoteBtn'),
  updateBtn: document.getElementById('updateNoteBtn'),
  deleteBtn: document.getElementById('deleteNoteBtn'),
  cancelBtn: document.getElementById('cancelEditBtn'),
  clearAllBtn: document.getElementById('clearAllBtn'),
  searchInput: document.getElementById('searchInput'),
  notesGrid: document.getElementById('notesGrid'),
  emptyState: document.getElementById('emptyState'),
  notesCount: document.getElementById('notesCount'),
  charCounter: document.getElementById('charCounter'),
  editorTitle: document.getElementById('editorTitle'),
  autosavePill: document.getElementById('autosavePill'),
  filterTabs: document.querySelectorAll('.filter-tab'),
  themeToggle: document.getElementById('themeToggle'),
  themeIcon: document.getElementById('themeIcon'),
  modal: document.getElementById('confirmModal'),
  modalMessage: document.getElementById('modalMessage'),
  modalConfirmBtn: document.getElementById('modalConfirmBtn'),
  modalCancelBtn: document.getElementById('modalCancelBtn'),
  toast: document.getElementById('toast'),
};

/* ---------- App State ---------- */
let notes = [];              // full notes array (source of truth)
let editingId = null;        // id of note currently being edited (null = new note)
let activeFilter = 'all';    // 'all' | 'pinned' | 'favorites'
let searchQuery = '';
let pendingDeleteId = null;  // id awaiting confirmation in modal
let autosaveTimer = null;
let toastTimer = null;

/* =========================================================
   STORAGE HELPERS
   ========================================================= */
const loadNotes = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    notes = raw ? JSON.parse(raw) : [];
  } catch (err) {
    console.error('Failed to parse stored notes, resetting.', err);
    notes = [];
  }
};

const saveNotes = () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
};

/* =========================================================
   UTILITIES
   ========================================================= */
const generateId = () => `note_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

const formatDateTime = (isoString) => {
  const d = new Date(isoString);
  return d.toLocaleString(undefined, {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
};

const escapeHtml = (str = '') =>
  str.replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));

const showToast = (message) => {
  el.toast.textContent = message;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2200);
};

/* =========================================================
   VALIDATION
   ========================================================= */
const getTrimmedInputs = () => ({
  title: el.titleInput.value.trim(),
  content: el.contentInput.value.trim(),
});

const isNoteValid = ({ title, content }) => title.length > 0 && content.length > 0;

/* =========================================================
   CRUD OPERATIONS
   ========================================================= */

// CREATE — add a new note to storage
const addNote = () => {
  const { title, content } = getTrimmedInputs();

  if (!isNoteValid({ title, content })) {
    showToast('Please fill in both title and note content.');
    return;
  }

  const newNote = {
    id: generateId(),
    title,
    content,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    pinned: false,
    favorite: false,
  };

  notes.unshift(newNote);
  saveNotes();
  clearEditor();
  clearDraft();
  renderNotes();
  showToast('Note added.');
};

// UPDATE — save changes to the note currently being edited
const updateNote = () => {
  const { title, content } = getTrimmedInputs();

  if (!isNoteValid({ title, content })) {
    showToast('Please fill in both title and note content.');
    return;
  }
  if (!editingId) return;

  const note = notes.find((n) => n.id === editingId);
  if (!note) return;

  note.title = title;
  note.content = content;
  note.updatedAt = new Date().toISOString();

  saveNotes();
  exitEditMode();
  clearDraft();
  renderNotes();
  showToast('Note updated.');
};

// DELETE — remove a note by id
const deleteNote = (id) => {
  notes = notes.filter((n) => n.id !== id);
  saveNotes();
  if (editingId === id) exitEditMode();
  renderNotes();
  showToast('Note deleted.');
};

// DELETE ALL — clear every stored note
const clearAllNotes = () => {
  notes = [];
  saveNotes();
  exitEditMode();
  renderNotes();
  showToast('All notes cleared.');
};

const togglePin = (id) => {
  const note = notes.find((n) => n.id === id);
  if (!note) return;
  note.pinned = !note.pinned;
  saveNotes();
  renderNotes();
};

const toggleFavorite = (id) => {
  const note = notes.find((n) => n.id === id);
  if (!note) return;
  note.favorite = !note.favorite;
  saveNotes();
  renderNotes();
};

const copyNote = (id) => {
  const note = notes.find((n) => n.id === id);
  if (!note) return;
  navigator.clipboard
    .writeText(`${note.title}\n\n${note.content}`)
    .then(() => showToast('Note copied to clipboard.'))
    .catch(() => showToast('Could not copy note.'));
};

const downloadNote = (id) => {
  const note = notes.find((n) => n.id === id);
  if (!note) return;

  const fileContent = `${note.title}\n${'-'.repeat(note.title.length)}\n\n${note.content}\n\nCreated: ${formatDateTime(note.createdAt)}`;
  const blob = new Blob([fileContent], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = `${note.title.replace(/[^a-z0-9]/gi, '_').slice(0, 40) || 'note'}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

/* =========================================================
   EDITOR MODE HELPERS
   ========================================================= */
const clearEditor = () => {
  el.titleInput.value = '';
  el.contentInput.value = '';
  updateCharCounter();
};

const enterEditMode = (id) => {
  const note = notes.find((n) => n.id === id);
  if (!note) return;

  editingId = id;
  el.titleInput.value = note.title;
  el.contentInput.value = note.content;
  updateCharCounter();

  el.editorTitle.textContent = 'Editing note';
  el.addBtn.hidden = true;
  el.updateBtn.hidden = false;
  el.deleteBtn.hidden = false;
  el.cancelBtn.hidden = false;

  el.titleInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.titleInput.focus();
};

const exitEditMode = () => {
  editingId = null;
  clearEditor();
  el.editorTitle.textContent = 'New note';
  el.addBtn.hidden = false;
  el.updateBtn.hidden = true;
  el.deleteBtn.hidden = true;
  el.cancelBtn.hidden = true;
};

/* =========================================================
   AUTOSAVE (draft persistence while typing, not a saved note)
   ========================================================= */
const saveDraft = () => {
  if (editingId) return; // don't draft while editing an existing note
  const { title, content } = getTrimmedInputs();
  if (!title && !content) {
    clearDraft();
    return;
  }
  localStorage.setItem(DRAFT_KEY, JSON.stringify({ title: el.titleInput.value, content: el.contentInput.value }));
  flashAutosavePill();
};

const clearDraft = () => localStorage.removeItem(DRAFT_KEY);

const restoreDraft = () => {
  const raw = localStorage.getItem(DRAFT_KEY);
  if (!raw) return;
  try {
    const draft = JSON.parse(raw);
    el.titleInput.value = draft.title || '';
    el.contentInput.value = draft.content || '';
    updateCharCounter();
  } catch { /* ignore malformed draft */ }
};

const flashAutosavePill = () => {
  el.autosavePill.textContent = 'Draft saved';
  el.autosavePill.classList.add('show');
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => el.autosavePill.classList.remove('show'), 1200);
};

/* =========================================================
   RENDERING
   ========================================================= */

// Build the HTML markup for a single note card
const buildNoteCard = (note) => `
  <article class="note-card ${note.pinned ? 'pinned' : ''}" data-id="${note.id}">
    <div class="note-card-head">
      <h3 class="note-title">${escapeHtml(note.title)}</h3>
      <button class="note-fav-btn ${note.favorite ? 'active' : ''}" data-action="favorite" title="Toggle favorite" aria-label="Toggle favorite">
        ${note.favorite ? '&#9733;' : '&#9734;'}
      </button>
    </div>

    <p class="note-content">${escapeHtml(note.content)}</p>

    <div class="note-meta">
      Created ${formatDateTime(note.createdAt)}
      ${note.updatedAt !== note.createdAt ? ' &middot; edited' : ''}
    </div>

    <div class="note-card-footer">
      <div class="note-actions">
        <button class="icon-action ${note.pinned ? 'pin-active' : ''}" data-action="pin" title="Pin note" aria-label="Pin note">&#128204;</button>
        <button class="icon-action" data-action="copy" title="Copy note" aria-label="Copy note">&#128203;</button>
        <button class="icon-action" data-action="download" title="Download as .txt" aria-label="Download note">&#8681;</button>
      </div>
      <div class="note-actions">
        <button class="icon-action" data-action="edit" title="Edit note" aria-label="Edit note">&#9998;</button>
        <button class="icon-action danger" data-action="delete" title="Delete note" aria-label="Delete note">&#128465;</button>
      </div>
    </div>
  </article>
`;

// Apply search + filter + sort to the notes array for display
const getVisibleNotes = () => {
  let result = [...notes];

  if (activeFilter === 'pinned') result = result.filter((n) => n.pinned);
  if (activeFilter === 'favorites') result = result.filter((n) => n.favorite);

  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    result = result.filter(
      (n) => n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)
    );
  }

  // Newest first, but pinned notes always float to top
  result.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return new Date(b.createdAt) - new Date(a.createdAt);
  });

  return result;
};

// Re-render the notes grid based on current state
const renderNotes = () => {
  const visible = getVisibleNotes();

  el.notesGrid.innerHTML = visible.map(buildNoteCard).join('');
  el.notesCount.textContent = `${notes.length} note${notes.length === 1 ? '' : 's'}`;

  const nothingToShow = visible.length === 0;
  el.emptyState.hidden = !nothingToShow;
  el.notesGrid.hidden = nothingToShow;

  if (nothingToShow) {
    const heading = el.emptyState.querySelector('h3');
    const body = el.emptyState.querySelector('p');
    if (notes.length === 0) {
      heading.textContent = 'No notes yet';
      body.innerHTML = 'Write something above and hit <strong>Add Note</strong> to get started.';
    } else {
      heading.textContent = 'No matching notes';
      body.innerHTML = 'Try a different search term or filter.';
    }
  }
};

const updateCharCounter = () => {
  const count = el.contentInput.value.length;
  el.charCounter.textContent = `${count} character${count === 1 ? '' : 's'}`;
};

/* =========================================================
   DELETE CONFIRMATION MODAL
   ========================================================= */
const openDeleteModal = (id, message) => {
  pendingDeleteId = id;
  el.modalMessage.textContent = message || "This action can't be undone.";
  el.modal.hidden = false;
  el.modalConfirmBtn.focus();
};

const closeDeleteModal = () => {
  pendingDeleteId = null;
  el.modal.hidden = true;
};

/* =========================================================
   EVENT LISTENERS
   ========================================================= */

// Editor buttons
el.addBtn.addEventListener('click', addNote);
el.updateBtn.addEventListener('click', updateNote);
el.cancelBtn.addEventListener('click', exitEditMode);

el.deleteBtn.addEventListener('click', () => {
  if (editingId) openDeleteModal(editingId, 'Delete this note? This action can\'t be undone.');
});

el.clearAllBtn.addEventListener('click', () => {
  if (notes.length === 0) {
    showToast('There are no notes to clear.');
    return;
  }
  openDeleteModal('__ALL__', `Delete all ${notes.length} notes? This action can't be undone.`);
});

// Autosave draft + live character counter while typing
el.contentInput.addEventListener('input', () => {
  updateCharCounter();
  saveDraft();
});
el.titleInput.addEventListener('input', saveDraft);

// Live search
el.searchInput.addEventListener('input', (e) => {
  searchQuery = e.target.value.trim();
  renderNotes();
});

// Filter tabs
el.filterTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    el.filterTabs.forEach((t) => {
      t.classList.remove('active');
      t.setAttribute('aria-selected', 'false');
    });
    tab.classList.add('active');
    tab.setAttribute('aria-selected', 'true');
    activeFilter = tab.dataset.filter;
    renderNotes();
  });
});

// Event delegation for all card actions (edit / delete / pin / favorite / copy / download)
el.notesGrid.addEventListener('click', (e) => {
  const actionBtn = e.target.closest('[data-action]');
  if (!actionBtn) return;

  const card = e.target.closest('.note-card');
  const id = card?.dataset.id;
  if (!id) return;

  const actions = {
    edit: () => enterEditMode(id),
    delete: () => openDeleteModal(id, 'Delete this note? This action can\'t be undone.'),
    pin: () => togglePin(id),
    favorite: () => toggleFavorite(id),
    copy: () => copyNote(id),
    download: () => downloadNote(id),
  };

  actions[actionBtn.dataset.action]?.();
});

// Modal buttons
el.modalCancelBtn.addEventListener('click', closeDeleteModal);
el.modalConfirmBtn.addEventListener('click', () => {
  if (pendingDeleteId === '__ALL__') {
    clearAllNotes();
  } else if (pendingDeleteId) {
    deleteNote(pendingDeleteId);
  }
  closeDeleteModal();
});
el.modal.addEventListener('click', (e) => {
  if (e.target === el.modal) closeDeleteModal();
});

// Dark mode toggle
el.themeToggle.addEventListener('click', () => {
  document.body.classList.toggle('dark');
  const isDark = document.body.classList.contains('dark');
  localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
  el.themeIcon.innerHTML = isDark ? '&#9728;' : '&#9789;';
});

const restoreTheme = () => {
  const saved = localStorage.getItem(THEME_KEY);
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = saved ? saved === 'dark' : prefersDark;
  document.body.classList.toggle('dark', isDark);
  el.themeIcon.innerHTML = isDark ? '&#9728;' : '&#9789;';
};

/* ---------- Keyboard Shortcuts ---------- */
document.addEventListener('keydown', (e) => {
  const ctrlOrCmd = e.ctrlKey || e.metaKey;

  // Ctrl+S -> save (add or update depending on mode)
  if (ctrlOrCmd && e.key.toLowerCase() === 's') {
    e.preventDefault();
    editingId ? updateNote() : addNote();
  }

  // Ctrl+F -> focus search
  if (ctrlOrCmd && e.key.toLowerCase() === 'f') {
    e.preventDefault();
    el.searchInput.focus();
  }

  // Ctrl+N -> start a new note
  if (ctrlOrCmd && e.key.toLowerCase() === 'n') {
    e.preventDefault();
    exitEditMode();
    el.titleInput.focus();
  }

  // Escape -> close modal / cancel edit
  if (e.key === 'Escape') {
    if (!el.modal.hidden) closeDeleteModal();
  }
});

/* =========================================================
   INIT
   ========================================================= */
const init = () => {
  restoreTheme();
  loadNotes();
  restoreDraft();
  updateCharCounter();
  renderNotes();
};

init();
