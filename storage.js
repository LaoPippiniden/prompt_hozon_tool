/* ============================================
   storage.js
   ブラウザ内ストレージとデータ構造の管理
   ============================================ */

const Storage = (() => {
  const STORAGE_KEY = 'promptAtelier.v1';
  const CURRENT_VERSION = '1.0';

  // 既定の初期データ
  function getDefaultData() {
    return {
      version: CURRENT_VERSION,
      settings: {
        confirmOnDelete: true,
        appendTrailingComma: false
      },
      libraries: {
        main:      { folders: [], items: [] },
        character: { folders: [], items: [] },
        state:     { folders: [], items: [] }
      }
    };
  }

  // データの整合性検証 & 不足フィールド補完
  function validateAndMigrate(data) {
    if (!data || typeof data !== 'object') return getDefaultData();
    const def = getDefaultData();

    data.version  = data.version  || def.version;
    data.settings = { ...def.settings, ...(data.settings || {}) };
    data.libraries = data.libraries || {};

    ['main', 'character', 'state'].forEach(lib => {
      data.libraries[lib] = data.libraries[lib] || { folders: [], items: [] };
      data.libraries[lib].folders = Array.isArray(data.libraries[lib].folders) ? data.libraries[lib].folders : [];
      data.libraries[lib].items   = Array.isArray(data.libraries[lib].items)   ? data.libraries[lib].items   : [];
    });

    return data;
  }

  // データ読み込み
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return getDefaultData();
      const parsed = JSON.parse(raw);
      return validateAndMigrate(parsed);
    } catch (e) {
      console.error('Failed to load data:', e);
      return getDefaultData();
    }
  }

  // データ保存
  function save(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch (e) {
      console.error('Failed to save data:', e);
      return false;
    }
  }

  // ID生成
  function generateId(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  // 現在日時(ISO)
  function nowISO() {
    return new Date().toISOString();
  }

  // フォルダ操作 ===============================

  function findFolder(data, libraryId, folderId) {
    if (!folderId) return null;
    return data.libraries[libraryId].folders.find(f => f.id === folderId) || null;
  }

  function getChildFolders(data, libraryId, parentId) {
    return data.libraries[libraryId].folders
      .filter(f => (f.parentId || null) === (parentId || null));
  }

  function getItemsInFolder(data, libraryId, folderId) {
    return data.libraries[libraryId].items
      .filter(i => (i.folderId || null) === (folderId || null));
  }

  function createFolder(data, libraryId, name, parentId = null) {
    const folder = {
      id: generateId('f'),
      name: name.trim(),
      parentId: parentId || null
    };
    data.libraries[libraryId].folders.push(folder);
    return folder;
  }

  // 同名フォルダ重複チェック
  function isDuplicateFolderName(data, libraryId, name, parentId, excludeId = null) {
    return data.libraries[libraryId].folders.some(f =>
      f.id !== excludeId &&
      (f.parentId || null) === (parentId || null) &&
      f.name === name.trim()
    );
  }

  // フォルダ削除(再帰: 配下のフォルダ・アイテムをまとめて削除)
  function deleteFolder(data, libraryId, folderId) {
    const lib = data.libraries[libraryId];
    const toDeleteFolderIds = new Set();
    const queue = [folderId];

    while (queue.length) {
      const id = queue.shift();
      toDeleteFolderIds.add(id);
      lib.folders.filter(f => f.parentId === id).forEach(c => queue.push(c.id));
    }

    const deletedItemCount = lib.items.filter(i => toDeleteFolderIds.has(i.folderId)).length;
    const deletedFolderCount = toDeleteFolderIds.size;

    lib.folders = lib.folders.filter(f => !toDeleteFolderIds.has(f.id));
    lib.items   = lib.items.filter(i => !toDeleteFolderIds.has(i.folderId));

    return { deletedFolderCount, deletedItemCount };
  }

  // フォルダ配下件数(削除確認メッセージ用)
  function countFolderContents(data, libraryId, folderId) {
    const lib = data.libraries[libraryId];
    const allFolderIds = new Set();
    const queue = [folderId];

    while (queue.length) {
      const id = queue.shift();
      allFolderIds.add(id);
      lib.folders.filter(f => f.parentId === id).forEach(c => queue.push(c.id));
    }

    const itemCount = lib.items.filter(i => allFolderIds.has(i.folderId)).length;
    return { folderCount: allFolderIds.size, itemCount };
  }

  // アイテム操作 ===============================

  function findItem(data, libraryId, itemId) {
    if (!itemId) return null;
    return data.libraries[libraryId].items.find(i => i.id === itemId) || null;
  }

  function createItem(data, libraryId, name, content, folderId = null) {
    const now = nowISO();
    const item = {
      id: generateId('i'),
      name: name.trim(),
      content: content,
      folderId: folderId || null,
      createdAt: now,
      updatedAt: now
    };
    data.libraries[libraryId].items.push(item);
    return item;
  }

  function updateItem(data, libraryId, itemId, content) {
    const item = findItem(data, libraryId, itemId);
    if (!item) return null;
    item.content = content;
    item.updatedAt = nowISO();
    return item;
  }

  function deleteItem(data, libraryId, itemId) {
    const lib = data.libraries[libraryId];
    const before = lib.items.length;
    lib.items = lib.items.filter(i => i.id !== itemId);
    return before !== lib.items.length;
  }

  // 同名アイテム重複チェック
  function isDuplicateItemName(data, libraryId, name, folderId, excludeId = null) {
    return data.libraries[libraryId].items.some(i =>
      i.id !== excludeId &&
      (i.folderId || null) === (folderId || null) &&
      i.name === name.trim()
    );
  }

  // 全データ置換(インポート用)
  function replaceAll(newData) {
    const validated = validateAndMigrate(newData);
    save(validated);
    return validated;
  }

  return {
    CURRENT_VERSION,
    getDefaultData,
    validateAndMigrate,
    load,
    save,
    generateId,
    nowISO,
    // folders
    findFolder,
    getChildFolders,
    getItemsInFolder,
    createFolder,
    isDuplicateFolderName,
    deleteFolder,
    countFolderContents,
    // items
    findItem,
    createItem,
    updateItem,
    deleteItem,
    isDuplicateItemName,
    // bulk
    replaceAll
  };
})();
