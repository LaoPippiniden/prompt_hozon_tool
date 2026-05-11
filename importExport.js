/* ============================================
   importExport.js
   txt 形式でのインポート/エクスポート
   設計書 5.7.3 の形式に準拠
   ============================================ */

const ImportExport = (() => {

  // content フィールド内の改行は \n にエスケープして1行で保持する
  function escapeContent(text) {
    if (text == null) return '';
    return text
      .replace(/\\/g, '\\\\')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .replace(/\n/g, '\\n');
  }

  function unescapeContent(text) {
    if (text == null) return '';
    let result = '';
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '\\' && i + 1 < text.length) {
        const next = text[i + 1];
        if (next === 'n') { result += '\n'; i++; }
        else if (next === '\\') { result += '\\'; i++; }
        else { result += text[i]; }
      } else {
        result += text[i];
      }
    }
    return result;
  }

  // 文字列エクスポート ===============================

  function exportToText(data) {
    const lines = [];

    lines.push('[APP]');
    lines.push(`version=${data.version || '1.0'}`);
    lines.push('');

    lines.push('[SETTINGS]');
    lines.push(`confirmOnDelete=${data.settings.confirmOnDelete ? 'true' : 'false'}`);
    lines.push(`appendTrailingComma=${data.settings.appendTrailingComma ? 'true' : 'false'}`);
    lines.push('');

    ['main', 'character', 'state'].forEach(libId => {
      lines.push(`[LIBRARY:${libId}]`);
      lines.push('');

      data.libraries[libId].folders.forEach(f => {
        lines.push('[FOLDER]');
        lines.push(`id=${f.id}`);
        lines.push(`name=${f.name}`);
        lines.push(`parentId=${f.parentId || ''}`);
        lines.push('');
      });

      data.libraries[libId].items.forEach(i => {
        lines.push('[ITEM]');
        lines.push(`id=${i.id}`);
        lines.push(`folderId=${i.folderId || ''}`);
        lines.push(`name=${i.name}`);
        lines.push(`content=${escapeContent(i.content)}`);
        if (i.createdAt) lines.push(`createdAt=${i.createdAt}`);
        if (i.updatedAt) lines.push(`updatedAt=${i.updatedAt}`);
        lines.push('');
      });
    });

    return lines.join('\n');
  }

  function downloadAsFile(text, filename) {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // 文字列インポート ===============================

  // ファイル文字列を [SECTION] ごとのブロックリストに分解する
  function parseToBlocks(text) {
    const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const lines = normalized.split('\n');
    const blocks = [];
    let current = null;

    for (let raw of lines) {
      const line = raw.trimEnd();
      if (line.startsWith('[') && line.endsWith(']')) {
        if (current) blocks.push(current);
        current = { type: line.slice(1, -1), fields: {} };
      } else if (current && line.length > 0) {
        const eq = line.indexOf('=');
        if (eq > -1) {
          const key = line.slice(0, eq).trim();
          const value = line.slice(eq + 1);
          current.fields[key] = value;
        }
      }
    }
    if (current) blocks.push(current);
    return blocks;
  }

  function parseBool(v) {
    return String(v).toLowerCase() === 'true';
  }

  function importFromText(text) {
    const blocks = parseToBlocks(text);

    if (blocks.length === 0) {
      throw new Error('ファイルが空、または認識できる形式ではありません。');
    }

    const appBlock = blocks.find(b => b.type === 'APP');
    if (!appBlock) {
      throw new Error('[APP] セクションが見つかりません。');
    }
    if (!appBlock.fields.version) {
      throw new Error('version 情報が含まれていません。');
    }

    const data = Storage.getDefaultData();
    data.version = appBlock.fields.version;

    const settingsBlock = blocks.find(b => b.type === 'SETTINGS');
    if (settingsBlock) {
      if ('confirmOnDelete' in settingsBlock.fields) {
        data.settings.confirmOnDelete = parseBool(settingsBlock.fields.confirmOnDelete);
      }
      if ('appendTrailingComma' in settingsBlock.fields) {
        data.settings.appendTrailingComma = parseBool(settingsBlock.fields.appendTrailingComma);
      }
    }

    // 現在のライブラリ ID を追いながらブロックを順に処理する
    let currentLib = null;
    for (const block of blocks) {
      if (block.type.startsWith('LIBRARY:')) {
        const libId = block.type.slice('LIBRARY:'.length);
        if (!['main', 'character', 'state'].includes(libId)) {
          throw new Error(`未知のライブラリ: ${libId}`);
        }
        currentLib = libId;
      } else if (block.type === 'FOLDER') {
        if (!currentLib) throw new Error('LIBRARY セクションの前に FOLDER が出現しました。');
        const f = block.fields;
        if (!f.id || !f.name) {
          throw new Error('FOLDER に必要なフィールド(id, name)がありません。');
        }
        data.libraries[currentLib].folders.push({
          id: f.id,
          name: f.name,
          parentId: f.parentId || null
        });
      } else if (block.type === 'ITEM') {
        if (!currentLib) throw new Error('LIBRARY セクションの前に ITEM が出現しました。');
        const f = block.fields;
        if (!f.id || !f.name) {
          throw new Error('ITEM に必要なフィールド(id, name)がありません。');
        }
        data.libraries[currentLib].items.push({
          id: f.id,
          folderId: f.folderId || null,
          name: f.name,
          content: unescapeContent(f.content || ''),
          createdAt: f.createdAt || Storage.nowISO(),
          updatedAt: f.updatedAt || Storage.nowISO()
        });
      }
    }

    return data;
  }

  function readFileAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('ファイルの読み込みに失敗しました。'));
      reader.readAsText(file, 'UTF-8');
    });
  }

  return {
    exportToText,
    downloadAsFile,
    importFromText,
    readFileAsText
  };
})();
