/* ============================================
   app.js
   メインアプリケーションロジック
   ============================================ */

(() => {
  'use strict';

  // ============================================
  // State
  // ============================================
  let data = Storage.load();

  // 画面状態(永続化はしない、セッション内のみ)
  const ui = {
    selectedLibrary: 'main',
    selectedFolderId: null,
    selectedItemId: { main: null, character: null, state: null },
    expandedFolders: { main: new Set(), character: new Set(), state: new Set() },
    copyTargets: { main: true, character: true, state: true },
    // 編集中バッファ(読み込み済みコンテンツとの差分検知用)
    editorContent: { main: '', character: '', state: '' }
  };

  const LIB_LABELS = { main: 'メイン', character: 'キャラ', state: 'キャラの状態' };

  // ============================================
  // DOM References
  // ============================================
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  const elements = {
    libTabs: $$('.lib-tab'),
    treeContainer: $('#treeContainer'),
    treeInfo: $('#treeInfo'),
    editors: {
      main: $('.prompt-editor[data-lib="main"]'),
      character: $('.prompt-editor[data-lib="character"]'),
      state: $('.prompt-editor[data-lib="state"]')
    },
    counters: {
      main: $('.char-count[data-counter="main"]'),
      character: $('.char-count[data-counter="character"]'),
      state: $('.char-count[data-counter="state"]')
    },
    copyToggles: {
      main: $('#copy-main'),
      character: $('#copy-character'),
      state: $('#copy-state')
    },
    appendComma: $('#appendComma'),
    currentItemDisplay: $('#currentItemDisplay'),

    copyBtn: $('#copyBtn'),
    saveNewBtn: $('#saveNewBtn'),
    saveOverwriteBtn: $('#saveOverwriteBtn'),
    deleteBtn: $('#deleteBtn'),
    newFolderBtn: $('#newFolderBtn'),
    importBtn: $('#importBtn'),
    exportBtn: $('#exportBtn'),
    importFile: $('#importFile'),
    settingsBtn: $('#settingsBtn'),

    // modals
    confirmModal: $('#confirmModal'),
    confirmTitle: $('#confirmTitle'),
    confirmMessage: $('#confirmMessage'),
    confirmOk: $('#confirmOk'),
    confirmCancel: $('#confirmCancel'),

    promptModal: $('#promptModal'),
    promptTitle: $('#promptTitle'),
    promptMessage: $('#promptMessage'),
    promptInput: $('#promptInput'),
    promptFolderField: $('#promptFolderField'),
    promptFolderSelect: $('#promptFolderSelect'),
    promptOk: $('#promptOk'),
    promptCancel: $('#promptCancel'),

    settingsModal: $('#settingsModal'),
    settingConfirmOnDelete: $('#setting-confirmOnDelete'),
    settingsClose: $('#settingsClose'),

    toastContainer: $('#toastContainer')
  };

  // ============================================
  // Toast
  // ============================================
  function showToast(message, type = 'info', duration = 2400) {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    elements.toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.classList.add('out');
      setTimeout(() => toast.remove(), 220);
    }, duration);
  }

  // ============================================
  // Modal Helpers (Promise-based)
  // ============================================
  function showConfirm({ title = '確認', message, okLabel = 'はい', cancelLabel = 'キャンセル', danger = false }) {
    return new Promise((resolve) => {
      elements.confirmTitle.textContent = title;
      elements.confirmMessage.textContent = message;
      elements.confirmOk.textContent = okLabel;
      elements.confirmCancel.textContent = cancelLabel;
      elements.confirmOk.classList.toggle('danger', danger);
      elements.confirmOk.classList.toggle('primary', !danger);

      elements.confirmModal.hidden = false;

      const onOk = () => { cleanup(); resolve(true); };
      const onCancel = () => { cleanup(); resolve(false); };
      const onKey = (e) => {
        if (e.key === 'Escape') onCancel();
        else if (e.key === 'Enter') onOk();
      };
      const cleanup = () => {
        elements.confirmModal.hidden = true;
        elements.confirmOk.removeEventListener('click', onOk);
        elements.confirmCancel.removeEventListener('click', onCancel);
        document.removeEventListener('keydown', onKey);
      };

      elements.confirmOk.addEventListener('click', onOk);
      elements.confirmCancel.addEventListener('click', onCancel);
      document.addEventListener('keydown', onKey);
    });
  }

  function showPrompt({ title, message = '', placeholder = '', defaultValue = '', showFolderSelect = false, folderOptions = [] }) {
    return new Promise((resolve) => {
      elements.promptTitle.textContent = title;
      elements.promptMessage.textContent = message;
      elements.promptMessage.style.display = message ? 'block' : 'none';
      elements.promptInput.placeholder = placeholder;
      elements.promptInput.value = defaultValue;

      // フォルダ選択肢
      elements.promptFolderField.hidden = !showFolderSelect;
      if (showFolderSelect) {
        elements.promptFolderSelect.innerHTML = '';
        folderOptions.forEach(opt => {
          const o = document.createElement('option');
          o.value = opt.value;
          o.textContent = opt.label;
          if (opt.selected) o.selected = true;
          elements.promptFolderSelect.appendChild(o);
        });
      }

      elements.promptModal.hidden = false;
      setTimeout(() => elements.promptInput.focus(), 50);

      const onOk = () => {
        const name = elements.promptInput.value.trim();
        const folderId = showFolderSelect ? (elements.promptFolderSelect.value || null) : null;
        cleanup();
        resolve({ name, folderId });
      };
      const onCancel = () => { cleanup(); resolve(null); };
      const onKey = (e) => {
        if (e.key === 'Escape') onCancel();
        else if (e.key === 'Enter' && e.target === elements.promptInput) onOk();
      };
      const cleanup = () => {
        elements.promptModal.hidden = true;
        elements.promptOk.removeEventListener('click', onOk);
        elements.promptCancel.removeEventListener('click', onCancel);
        document.removeEventListener('keydown', onKey);
      };

      elements.promptOk.addEventListener('click', onOk);
      elements.promptCancel.addEventListener('click', onCancel);
      document.addEventListener('keydown', onKey);
    });
  }

  // ============================================
  // Persist & UI helpers
  // ============================================
  function persist() {
    if (!Storage.save(data)) {
      showToast('データの保存に失敗しました。ブラウザの容量を確認してください。', 'error', 3500);
    }
  }

  function updateCharCount(libId) {
    const len = elements.editors[libId].value.length;
    elements.counters[libId].textContent = `${len} 文字`;
    elements.counters[libId].classList.toggle('has-content', len > 0);
  }

  function updateCurrentItemDisplay() {
    const lib = ui.selectedLibrary;
    const itemId = ui.selectedItemId[lib];
    const item = Storage.findItem(data, lib, itemId);
    if (item) {
      elements.currentItemDisplay.textContent = `${LIB_LABELS[lib]} / ${item.name}`;
      elements.currentItemDisplay.classList.add('has-selection');
    } else {
      elements.currentItemDisplay.textContent = '未選択';
      elements.currentItemDisplay.classList.remove('has-selection');
    }

    // 上書き保存・削除ボタンの活性化
    elements.saveOverwriteBtn.disabled = !item;
  }

  // ============================================
  // Tree Rendering
  // ============================================
  function renderTree() {
    const lib = ui.selectedLibrary;
    const libData = data.libraries[lib];
    elements.treeContainer.innerHTML = '';

    const totalCount = libData.folders.length + libData.items.length;
    elements.treeInfo.textContent = `${libData.items.length} 件`;

    if (totalCount === 0) {
      const empty = document.createElement('div');
      empty.className = 'tree-empty';
      empty.textContent = '保存項目がありません';
      elements.treeContainer.appendChild(empty);
      return;
    }

    // ルートレベル(parentId が null/未設定)から再帰描画
    renderTreeLevel(elements.treeContainer, null, 0);
  }

  function renderTreeLevel(parentEl, parentFolderId, depth) {
    const lib = ui.selectedLibrary;
    const folders = Storage.getChildFolders(data, lib, parentFolderId)
      .sort((a, b) => a.name.localeCompare(b.name, 'ja'));
    const items = Storage.getItemsInFolder(data, lib, parentFolderId)
      .sort((a, b) => a.name.localeCompare(b.name, 'ja'));

    folders.forEach(folder => {
      const node = createFolderNode(folder, depth);
      parentEl.appendChild(node);
    });
    items.forEach(item => {
      const node = createItemNode(item, depth);
      parentEl.appendChild(node);
    });
  }

  function createFolderNode(folder, depth) {
    const lib = ui.selectedLibrary;
    const node = document.createElement('div');
    node.className = 'tree-node';

    const row = document.createElement('div');
    row.className = 'folder-row tree-row';
    if (ui.selectedFolderId === folder.id) row.classList.add('selected');
    row.style.paddingLeft = `${8 + depth * 14}px`;

    const hasChildren =
      Storage.getChildFolders(data, lib, folder.id).length > 0 ||
      Storage.getItemsInFolder(data, lib, folder.id).length > 0;
    const isExpanded = ui.expandedFolders[lib].has(folder.id);

    const toggle = document.createElement('span');
    toggle.className = `tree-toggle ${hasChildren ? '' : 'empty'} ${isExpanded ? 'expanded' : ''}`;
    toggle.innerHTML = '▶';
    row.appendChild(toggle);

    const icon = document.createElement('span');
    icon.className = 'tree-icon';
    icon.innerHTML = isExpanded
      ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-7l-2-2H5a2 2 0 0 0-2 2z"/></svg>'
      : '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>';
    row.appendChild(icon);

    const label = document.createElement('span');
    label.className = 'tree-label';
    label.textContent = folder.name;
    row.appendChild(label);

    // 削除アクション
    const actions = document.createElement('div');
    actions.className = 'tree-row-actions';
    const delBtn = document.createElement('button');
    delBtn.className = 'tree-action-btn';
    delBtn.title = 'フォルダを削除';
    delBtn.innerHTML = '✕';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteFolderWithConfirm(folder);
    });
    actions.appendChild(delBtn);
    row.appendChild(actions);

    // クリック: 選択
    row.addEventListener('click', (e) => {
      if (e.target.closest('.tree-row-actions')) return;
      if (e.target === toggle || toggle.contains(e.target)) {
        toggleFolder(folder.id);
      } else {
        selectFolder(folder.id);
        if (!isExpanded) toggleFolder(folder.id);
      }
    });

    node.appendChild(row);

    if (isExpanded) {
      const children = document.createElement('div');
      children.className = 'tree-children expanded';
      renderTreeLevel(children, folder.id, depth + 1);
      node.appendChild(children);
    }

    return node;
  }

  function createItemNode(item, depth) {
    const lib = ui.selectedLibrary;
    const row = document.createElement('div');
    row.className = 'item-row tree-row';
    if (ui.selectedItemId[lib] === item.id) row.classList.add('selected');
    row.style.paddingLeft = `${8 + depth * 14}px`;

    // toggle spacer
    const toggleSpacer = document.createElement('span');
    toggleSpacer.className = 'tree-toggle empty';
    row.appendChild(toggleSpacer);

    const icon = document.createElement('span');
    icon.className = 'tree-icon';
    icon.innerHTML = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';
    row.appendChild(icon);

    const label = document.createElement('span');
    label.className = 'tree-label';
    label.textContent = item.name;
    row.appendChild(label);

    // 削除アクション
    const actions = document.createElement('div');
    actions.className = 'tree-row-actions';
    const delBtn = document.createElement('button');
    delBtn.className = 'tree-action-btn';
    delBtn.title = '削除';
    delBtn.innerHTML = '✕';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteItemWithConfirm(item);
    });
    actions.appendChild(delBtn);
    row.appendChild(actions);

    row.addEventListener('click', (e) => {
      if (e.target.closest('.tree-row-actions')) return;
      loadItem(item);
    });

    return row;
  }

  function toggleFolder(folderId) {
    const lib = ui.selectedLibrary;
    if (ui.expandedFolders[lib].has(folderId)) {
      ui.expandedFolders[lib].delete(folderId);
    } else {
      ui.expandedFolders[lib].add(folderId);
    }
    renderTree();
  }

  function selectFolder(folderId) {
    ui.selectedFolderId = folderId;
    renderTree();
  }

  // ============================================
  // Load Item
  // ============================================
  function loadItem(item) {
    const lib = ui.selectedLibrary;
    ui.selectedItemId[lib] = item.id;
    ui.selectedFolderId = item.folderId;
    elements.editors[lib].value = item.content || '';
    ui.editorContent[lib] = item.content || '';
    updateCharCount(lib);
    updateCurrentItemDisplay();
    renderTree();
  }

  // ============================================
  // Library Switching
  // ============================================
  function switchLibrary(libId) {
    ui.selectedLibrary = libId;
    elements.libTabs.forEach(tab => {
      tab.classList.toggle('active', tab.dataset.lib === libId);
    });
    ui.selectedFolderId = null;
    renderTree();
    updateCurrentItemDisplay();
  }

  // ============================================
  // Folder Operations
  // ============================================
  async function createNewFolder() {
    const lib = ui.selectedLibrary;

    // 親フォルダの選択肢を組み立て(ルート + 既存フォルダ全て)
    const folderOptions = [{ value: '', label: '(ルート)', selected: !ui.selectedFolderId }];
    buildFolderOptionList(lib, null, 0, folderOptions);
    // 選択中フォルダを既定値に
    if (ui.selectedFolderId) {
      const sel = folderOptions.find(o => o.value === ui.selectedFolderId);
      if (sel) {
        folderOptions[0].selected = false;
        sel.selected = true;
      }
    }

    const result = await showPrompt({
      title: 'フォルダ作成',
      placeholder: 'フォルダ名',
      showFolderSelect: true,
      folderOptions: folderOptions
    });

    if (!result) return;
    const { name, folderId: parentId } = result;

    if (!name) {
      showToast('フォルダ名を入力してください。', 'error');
      return;
    }

    if (Storage.isDuplicateFolderName(data, lib, name, parentId)) {
      showToast('同じ階層に同名のフォルダが既に存在します。', 'error');
      return;
    }

    Storage.createFolder(data, lib, name, parentId);
    persist();

    // 親フォルダを展開しておく
    if (parentId) ui.expandedFolders[lib].add(parentId);
    renderTree();
    showToast(`フォルダ「${name}」を作成しました。`, 'success');
  }

  function buildFolderOptionList(lib, parentId, depth, list) {
    const folders = Storage.getChildFolders(data, lib, parentId)
      .sort((a, b) => a.name.localeCompare(b.name, 'ja'));
    folders.forEach(f => {
      const indent = '　'.repeat(depth);
      list.push({ value: f.id, label: `${indent}${depth > 0 ? '└ ' : ''}${f.name}` });
      buildFolderOptionList(lib, f.id, depth + 1, list);
    });
  }

  async function deleteFolderWithConfirm(folder) {
    const lib = ui.selectedLibrary;
    const counts = Storage.countFolderContents(data, lib, folder.id);
    const subFolders = counts.folderCount - 1; // 自身を除外

    let message = `フォルダ「${folder.name}」を削除します。`;
    if (subFolders > 0 || counts.itemCount > 0) {
      message += `\n配下のサブフォルダ ${subFolders} 件、保存項目 ${counts.itemCount} 件もまとめて削除されます。`;
    }
    message += '\nよろしいですか？';

    if (data.settings.confirmOnDelete) {
      const ok = await showConfirm({
        title: 'フォルダ削除',
        message,
        okLabel: '削除',
        danger: true
      });
      if (!ok) return;
    }

    Storage.deleteFolder(data, lib, folder.id);
    // 選択状態クリア
    if (ui.selectedFolderId === folder.id) ui.selectedFolderId = null;
    // 削除された項目に選択中が含まれているかチェック
    if (ui.selectedItemId[lib] && !Storage.findItem(data, lib, ui.selectedItemId[lib])) {
      ui.selectedItemId[lib] = null;
    }
    persist();
    renderTree();
    updateCurrentItemDisplay();
    showToast(`フォルダ「${folder.name}」を削除しました。`, 'success');
  }

  // ============================================
  // Save / Update / Delete Item
  // ============================================
  async function saveNew() {
    const lib = ui.selectedLibrary;
    const content = elements.editors[lib].value;

    const folderOptions = [{ value: '', label: '(ルート)', selected: !ui.selectedFolderId }];
    buildFolderOptionList(lib, null, 0, folderOptions);
    if (ui.selectedFolderId) {
      const sel = folderOptions.find(o => o.value === ui.selectedFolderId);
      if (sel) {
        folderOptions[0].selected = false;
        sel.selected = true;
      }
    }

    const result = await showPrompt({
      title: `新規保存 [${LIB_LABELS[lib]}]`,
      placeholder: '保存名',
      showFolderSelect: true,
      folderOptions
    });
    if (!result) return;
    const { name, folderId } = result;

    if (!name) {
      showToast('保存名を入力してください。', 'error');
      return;
    }

    if (Storage.isDuplicateItemName(data, lib, name, folderId)) {
      const ok = await showConfirm({
        title: '同名項目があります',
        message: `同じフォルダに「${name}」という名前の項目が既に存在します。\n別名で保存しますか？ (キャンセルすると保存を中止します)`,
        okLabel: 'キャンセルする',
        danger: false
      });
      // この確認は警告のみ・保存はキャンセル(設計書 5.2.3:警告を表示)
      showToast('保存を中止しました。別の名前で再試行してください。', 'info');
      return;
    }

    const item = Storage.createItem(data, lib, name, content, folderId);
    ui.selectedItemId[lib] = item.id;
    if (folderId) ui.expandedFolders[lib].add(folderId);
    persist();
    renderTree();
    updateCurrentItemDisplay();
    showToast(`「${name}」を保存しました。`, 'success');
  }

  async function saveOverwrite() {
    const lib = ui.selectedLibrary;
    const itemId = ui.selectedItemId[lib];
    const item = Storage.findItem(data, lib, itemId);

    if (!item) {
      showToast('上書き対象が選択されていません。', 'error');
      return;
    }

    const ok = await showConfirm({
      title: '上書き保存',
      message: `「${item.name}」を上書き保存します。よろしいですか？`,
      okLabel: '上書きする'
    });
    if (!ok) return;

    Storage.updateItem(data, lib, itemId, elements.editors[lib].value);
    persist();
    renderTree();
    showToast(`「${item.name}」を上書きしました。`, 'success');
  }

  async function deleteItemWithConfirm(item) {
    const lib = ui.selectedLibrary;

    if (data.settings.confirmOnDelete) {
      const ok = await showConfirm({
        title: '削除',
        message: `「${item.name}」を削除します。よろしいですか？`,
        okLabel: '削除',
        danger: true
      });
      if (!ok) return;
    }

    Storage.deleteItem(data, lib, item.id);
    if (ui.selectedItemId[lib] === item.id) {
      ui.selectedItemId[lib] = null;
    }
    persist();
    renderTree();
    updateCurrentItemDisplay();
    showToast(`「${item.name}」を削除しました。`, 'success');
  }

  // 右ペインの削除ボタン: 選択中アイテムまたはフォルダを削除
  async function handleDeleteButton() {
    const lib = ui.selectedLibrary;
    const itemId = ui.selectedItemId[lib];
    const item = Storage.findItem(data, lib, itemId);

    if (item) {
      await deleteItemWithConfirm(item);
      return;
    }

    const folderId = ui.selectedFolderId;
    const folder = Storage.findFolder(data, lib, folderId);
    if (folder) {
      await deleteFolderWithConfirm(folder);
      return;
    }

    showToast('削除対象を選択してください。', 'error');
  }

  // ============================================
  // Copy
  // ============================================
  async function executeCopy() {
    const enabled = {
      main: ui.copyTargets.main,
      character: ui.copyTargets.character,
      state: ui.copyTargets.state
    };

    if (!enabled.main && !enabled.character && !enabled.state) {
      showToast('コピー対象が選択されていません。', 'error');
      return;
    }

    const order = ['main', 'character', 'state'];
    const parts = [];
    order.forEach(lib => {
      if (!enabled[lib]) return;
      const text = elements.editors[lib].value.trim();
      if (text.length > 0) parts.push(text);
    });

    if (parts.length === 0) {
      showToast('コピー対象の領域がすべて空欄です。', 'error');
      return;
    }

    let result = parts.join('\n\n');
    if (data.settings.appendTrailingComma) {
      result += ',';
    }

    try {
      await navigator.clipboard.writeText(result);
      flashCopyButton();
      showToast(`${parts.length} 領域をコピーしました (${result.length} 文字)`, 'success');
    } catch (err) {
      // フォールバック: textarea 経由
      try {
        const ta = document.createElement('textarea');
        ta.value = result;
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        flashCopyButton();
        showToast(`コピーしました (${result.length} 文字)`, 'success');
      } catch (e) {
        showToast('クリップボードへのコピーに失敗しました。', 'error');
        console.error(e);
      }
    }
  }

  function flashCopyButton() {
    elements.copyBtn.classList.add('copied');
    const label = elements.copyBtn.querySelector('span');
    const original = label.textContent;
    label.textContent = 'コピーしました';
    setTimeout(() => {
      elements.copyBtn.classList.remove('copied');
      label.textContent = original;
    }, 1200);
  }

  // ============================================
  // Import / Export
  // ============================================
  function handleExport() {
    try {
      const text = ImportExport.exportToText(data);
      const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      ImportExport.downloadAsFile(text, `prompt-atelier-${ts}.txt`);
      showToast('エクスポートしました。', 'success');
    } catch (e) {
      console.error(e);
      showToast('エクスポートに失敗しました。', 'error');
    }
  }

  async function handleImport(file) {
    if (!file) return;

    const ok = await showConfirm({
      title: 'インポート確認',
      message: `現在のデータをすべて削除し、選択ファイルの内容で置き換えます。\nよろしいですか？\n\nファイル: ${file.name}`,
      okLabel: 'インポート実行',
      danger: true
    });
    if (!ok) return;

    try {
      const text = await ImportExport.readFileAsText(file);
      const imported = ImportExport.importFromText(text);
      data = Storage.replaceAll(imported);

      // UI 状態リセット
      ui.selectedFolderId = null;
      ui.selectedItemId = { main: null, character: null, state: null };
      ui.expandedFolders = { main: new Set(), character: new Set(), state: new Set() };

      // 設定とエディタ内容のリフレッシュ
      ['main', 'character', 'state'].forEach(lib => {
        elements.editors[lib].value = '';
        updateCharCount(lib);
      });
      elements.appendComma.checked = data.settings.appendTrailingComma;
      elements.settingConfirmOnDelete.checked = data.settings.confirmOnDelete;

      renderTree();
      updateCurrentItemDisplay();
      showToast('インポートが完了しました。', 'success', 3000);
    } catch (e) {
      console.error(e);
      showToast(`インポートに失敗: ${e.message}`, 'error', 4000);
    }
  }

  // ============================================
  // Settings Modal
  // ============================================
  function openSettings() {
    elements.settingConfirmOnDelete.checked = data.settings.confirmOnDelete;
    elements.settingsModal.hidden = false;
  }

  function closeSettings() {
    elements.settingsModal.hidden = true;
  }

  // ============================================
  // Event Bindings
  // ============================================
  function bindEvents() {
    // ライブラリタブ
    elements.libTabs.forEach(tab => {
      tab.addEventListener('click', () => switchLibrary(tab.dataset.lib));
    });

    // エディタ
    ['main', 'character', 'state'].forEach(lib => {
      elements.editors[lib].addEventListener('input', () => {
        updateCharCount(lib);
        ui.editorContent[lib] = elements.editors[lib].value;
      });
    });

    // コピー対象トグル
    ['main', 'character', 'state'].forEach(lib => {
      elements.copyToggles[lib].addEventListener('change', (e) => {
        ui.copyTargets[lib] = e.target.checked;
      });
    });

    // 末尾カンマ
    elements.appendComma.addEventListener('change', (e) => {
      data.settings.appendTrailingComma = e.target.checked;
      persist();
    });

    // ボタン
    elements.copyBtn.addEventListener('click', executeCopy);
    elements.saveNewBtn.addEventListener('click', saveNew);
    elements.saveOverwriteBtn.addEventListener('click', saveOverwrite);
    elements.deleteBtn.addEventListener('click', handleDeleteButton);
    elements.newFolderBtn.addEventListener('click', createNewFolder);

    elements.exportBtn.addEventListener('click', handleExport);
    elements.importBtn.addEventListener('click', () => elements.importFile.click());
    elements.importFile.addEventListener('change', (e) => {
      const file = e.target.files[0];
      handleImport(file);
      e.target.value = ''; // 同じファイル再選択可
    });

    // 設定
    elements.settingsBtn.addEventListener('click', openSettings);
    elements.settingsClose.addEventListener('click', closeSettings);
    elements.settingConfirmOnDelete.addEventListener('change', (e) => {
      data.settings.confirmOnDelete = e.target.checked;
      persist();
    });

    // モーダル背景クリックで閉じる
    [elements.confirmModal, elements.promptModal, elements.settingsModal].forEach(m => {
      m.addEventListener('click', (e) => {
        if (e.target === m && m === elements.settingsModal) closeSettings();
      });
    });

    // キーボードショートカット
    document.addEventListener('keydown', (e) => {
      // Ctrl/Cmd + Enter でコピー
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        executeCopy();
      }
      // Ctrl/Cmd + S で上書き保存(対象あれば)、なければ新規
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        const lib = ui.selectedLibrary;
        if (Storage.findItem(data, lib, ui.selectedItemId[lib])) {
          saveOverwrite();
        } else {
          saveNew();
        }
      }
    });
  }

  // ============================================
  // Initial Render
  // ============================================
  function init() {
    // 設定をUIに反映
    elements.appendComma.checked = data.settings.appendTrailingComma;
    elements.settingConfirmOnDelete.checked = data.settings.confirmOnDelete;

    // 文字数カウンタ初期化
    ['main', 'character', 'state'].forEach(lib => updateCharCount(lib));

    bindEvents();
    renderTree();
    updateCurrentItemDisplay();
  }

  // DOM 構築後に起動
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
