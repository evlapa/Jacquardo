vkBridge.send('VKWebAppInit');

// --- Инициализация ---
const settingsDialog = document.getElementById('settings-dialog');
const settingsForm = document.getElementById('settings-form');
const settingsError = document.getElementById('settings-error');
const mainError = document.getElementById('error');
let currentGrid = null;
let currentRowScheme = 1;
let workedRowsScheme = 0;
let currentRowLazy = 1;
let workedRowsLazy = 0;
let activeTab = 'pattern';
let currentCircular = false;
let currentFavoriteKey = null;

// --- Два фиксированных цвета ---
const COLOR_BASE = '#F0F0F0'; // цвет 1 — базовый
const COLOR_JACQUARD = '#FF6B35'; // цвет 2 — жаккардовый

// SVG-«галочка» лицевой петли
const STITCH_SVG = `<svg viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path d="M2 3 L10 17 L18 3" fill="none" stroke="currentColor"
        stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
// Уголок «+» — чёрный залитый треугольник в правом верхнем углу
const CORNER_PLUS_SVG = `<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <polygon points="10,0 10,10 0,0" fill="#2b2b2b"/>
</svg>`;

// Уголок «-» — прозрачный (только контур)
const CORNER_MINUS_SVG = `<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <polygon points="10,0 10,10 0,0" fill="none" stroke="#2b2b2b" stroke-width="1.2"/>
</svg>`;

// Уголок «(+)» — чёрный + белая точка
const CORNER_PLUS_DOT_SVG = `<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <polygon points="10,0 10,10 0,0" fill="#2b2b2b"/>
  <circle cx="7" cy="3" r="1.4" fill="#fff"/>
</svg>`;

// Уголок «(-)» — прозрачный + чёрная точка
const CORNER_MINUS_DOT_SVG = `<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <polygon points="10,0 10,10 0,0" fill="none" stroke="#2b2b2b" stroke-width="1.2"/>
  <circle cx="7" cy="3" r="1.4" fill="#2b2b2b"/>
</svg>`;
const SVG_MIN_CELL_PX = 8;

// Уголок «накид + провязывание» — половина пустая, половина чёрная
const CORNER_HALF_SVG = `<svg viewBox="0 0 10 10" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <polygon points="10,0 10,10 0,0" fill="none" stroke="#2b2b2b" stroke-width="1.2"/>
  <polygon points="10,0 10,10 5,5" fill="#2b2b2b"/>
</svg>`;

// --- Генерация (всегда 2 цвета) ---
function generatePattern(width, height, symmetricH = false, symmetricV = false) {
  if (!Number.isInteger(width) || width < 3 || width > 20) {
    throw new Error('Петель должно быть 3–20');
  }

  if (!Number.isInteger(height) || height < 3 || height > 20) {
    throw new Error('Рядов должно быть 3–20');
  }

  const grid = [];
  const randomWidth = symmetricH ? Math.floor((width + 1) / 2) : width;
  const randomHeight = symmetricV ? Math.floor((height + 1) / 2) : height;

  // Генерируем верхнюю (или единственную) часть
  for (let r = 0; r < randomHeight; r++) {
    const row = [];
    // Заполняем каждый ряд полностью случайным образом
    for (let i = 0; i < width; i++) {
      let c = Math.floor(Math.random() * 2);
      row.push(c);
    }
    // Если есть галка симметрии по горизонтали, то перезаполняем вторую половину 
    if (symmetricH) {
      if (width % 2 === 1) {
        for (let i = 0, k = 1; i < randomWidth; i++, k++) {
          row[row.length - k] = row[i]
        }
      } else {
        for (let i = 0, k = 1; i <= randomWidth; i++, k++) {
          row[row.length - k] = row[i]
        }
      }
    }
    grid.push(row);
  }

  // Достраиваем вертикальную симметрию
  if (symmetricV) {
    const centerOffset = (height % 2 === 1) ? 1 : 0;
    for (let r = 0; r < height - randomHeight; r++) {
      grid.push([...grid[randomHeight - 1 - centerOffset - r]]);
    }
  }

  return grid;
}

async function updateFavoriteProgress() {
  if (!currentFavoriteKey || !currentGrid) return;

  try {
    // Читаем текущее значение
    const resp = await vkBridge.send('VKWebAppStorageGet', { keys: [currentFavoriteKey] });
    const raw = resp.keys?.[0]?.value;
    if (!raw) return;

    const payload = JSON.parse(raw);
    // Обновляем только прогресс
    payload.crs = currentRowScheme;
    payload.wrs = workedRowsScheme;
    payload.crl = currentRowLazy;
    payload.wrl = workedRowsLazy;

    await vkBridge.send('VKWebAppStorageSet', {
      key: currentFavoriteKey,
      value: JSON.stringify(payload),
    });
  } catch (err) {
    console.error('Ошибка обновления прогресса:', err);
  }
}

// --- Сериализация сетки ---
function serializeGrid(grid) {
  return grid.map(row => row.join('')).join('|');
}

function deserializeGrid(str) {
  if (typeof str !== 'string' || str.length === 0) {
    throw new Error('Пустая строка схемы');
  }
  return str.split('|').map(rowStr =>
    rowStr.split('').map(ch => {
      const n = Number(ch);
      if (n !== 0 && n !== 1) throw new Error('Недопустимый символ: ' + ch);
      return n;
    })
  );
}

//-- Настройки ---
function readSettingsFromInputs() {
  const w = Number(document.getElementById('width').value);
  const h = Number(document.getElementById('height').value);
  return {
    width: Number.isInteger(w) && w >= 3 && w <= 20 ? w : 10,
    height: Number.isInteger(h) && h >= 3 && h <= 20 ? h : 8,
    symmetricH: document.getElementById('symmetric-h').checked,
    symmetricV: document.getElementById('symmetric-v').checked,
    circular: document.getElementById('knitting-circular').checked,
  };
}

function countCombinations(settings) {
  const { width, height, symmetricH, symmetricV } = settings;
  const freeW = symmetricH ? Math.floor((width + 1) / 2) : width;
  const freeH = symmetricV ? Math.floor((height + 1) / 2) : height;
  return freeW * freeH;  // возвращаем показатель степени
}

function formatCombinations(exp) {
  const num = Math.pow(2, exp);

  if (num < 1e6) {
    return num.toLocaleString('ru-RU');  // точное число
  }
  if (num < 1e9) {
    return '≈ ' + (num / 1e6).toFixed(1).replace('.', ',') + ' млн';
  }
  if (num < 1e12) {
    return '≈ ' + (num / 1e9).toFixed(1).replace('.', ',') + ' млрд';
  }
  return 'больше триллиона';
}

function updateCombinationsInfo() {
  const s = readSettingsFromInputs();
  const exp = countCombinations(s);
  const formatted = formatCombinations(exp);

  const el = document.getElementById('combinations-info');
  if (el) {
    el.textContent = `Возможных узоров: ${formatted}`;
  }
}

function writeSettingsToInputs(settings) {
  document.getElementById('width').value = settings.width;
  document.getElementById('height').value = settings.height;
  document.getElementById('symmetric-h').checked = !!settings.symmetricH;
  document.getElementById('symmetric-v').checked = !!settings.symmetricV;
  document.getElementById('knitting-rotary').checked = !settings.circular;
  document.getElementById('knitting-circular').checked = !!settings.circular;
}

function findRuns(row, symbol) {
  const runs = [];
  let start = -1;
  for (let i = 0; i <= row.length; i++) {
    const match = i < row.length && row[i].symbol === symbol;
    if (match && start === -1) start = i;
    else if (!match && start !== -1) {
      runs.push({ start, end: i, len: i - start });
      start = -1;
    }
  }
  return runs;
}

function placePlus(row, runs, isRightToLeft) {
  runs.forEach(run => {
    if (run.len < 3) return;
    if (isRightToLeft) {
      for (let k = run.end - 3; k >= run.start; k -= 3) row[k].plus = true;
    } else {
      for (let k = run.start + 2; k < run.end; k += 3) row[k].plus = true;
    }
  });
}

function placeMinus(rows, skipSlip) {
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    for (let c = 0; c < row.length; c++) {
      const cell = row[c];
      if (!cell.plus && !cell.plusSecond) continue;

      for (let j = i - 1; j >= 0; j--) {
        const above = rows[j][c];
        if (skipSlip && above.symbol === 'U') continue;
        if (above.symbol === '○' || above.symbol === '●') {
          if (cell.plus) above.minus = true;
          if (cell.plusSecond) above.minusSecond = true;
          break;
        }
      }
    }
  }
}

function getCornerSvg(cell) {
  if (cell.plus && cell.minus) return CORNER_HALF_SVG;          // накид + провязывание
  if (cell.plusSecond && cell.minusSecond) return CORNER_HALF_SVG; // то же, со 2-го раппорта
  if (cell.plusSecond) return CORNER_PLUS_DOT_SVG;              // (+)
  if (cell.plus) return CORNER_PLUS_SVG;                  // +
  if (cell.minusSecond) return CORNER_MINUS_DOT_SVG;            // (-)
  if (cell.minus) return CORNER_MINUS_SVG;                 // -
  return null;
}
// --- Схема ---
function buildScheme(grid, circular = false) {
  const SYMBOL_EMPTY = '○';
  const SYMBOL_DOT = '●';

  const height = grid.length;
  const rows = [];

  for (let r = 0; r < height; r++) {
    const reversedRow = [...grid[r]].reverse();
    rows.push(reversedRow.map(c => ({
      symbol: c === 0 ? SYMBOL_EMPTY : SYMBOL_DOT,
      plus: false, plusSecond: false, minus: false, minusSecond: false,
    })));
  }

  // Обычные + (серии ○ и ● отдельно)
  rows.forEach((row, i) => {
    const rowNumber = height - i;
    const isRightToLeft = circular ? true : (rowNumber % 2 === 1);

    const allEmpty = row.every(cell => cell.symbol === SYMBOL_EMPTY);
    const allDot = row.every(cell => cell.symbol === SYMBOL_DOT);

    if (allEmpty || allDot) {
      placePlusAllSame(row, isRightToLeft);
    } else {
      placePlus(row, findRuns(row, SYMBOL_EMPTY), isRightToLeft);
      placePlus(row, findRuns(row, SYMBOL_DOT), isRightToLeft);
    }
  });

  // (+) на стыке — только один на строку
  rows.forEach((row, i) => {
    const rowNumber = height - i;
    const isRightToLeft = circular ? true : (rowNumber % 2 === 1);
    const n = row.length;

    const allEmpty = row.every(cell => cell.symbol === SYMBOL_EMPTY);
    const allDot = row.every(cell => cell.symbol === SYMBOL_DOT);
    if (allEmpty || allDot) return;

    // На стыке — серия только одного символа (○ или ●).
    // Проверяем оба, но плюсSecond — один.
    let placed = false;
    for (const sym of [SYMBOL_EMPTY, SYMBOL_DOT]) {
      if (placed) break;
      let headRun = 0, tailRun = 0;
      if (isRightToLeft) {
        for (let j = n - 1; j >= 0 && row[j].symbol === sym; j--) headRun++;
        for (let j = 0; j < n && row[j].symbol === sym; j++) tailRun++;
      } else {
        for (let j = 0; j < n && row[j].symbol === sym; j++) headRun++;
        for (let j = n - 1; j >= 0 && row[j].symbol === sym; j--) tailRun++;
      }
      if (headRun > 0 && tailRun > 0 && headRun + tailRun >= 3) {
        const total = tailRun + headRun;
        for (let k = 3; k <= total; k += 3) {
          if (k > tailRun) {
            const headIndex = k - tailRun - 1;
            if (isRightToLeft) row[n - 1 - headIndex].plusSecond = true;
            else row[headIndex].plusSecond = true;
            placed = true;
            break;  // только один (+)
          }
        }
      }
    }
  });

  placeMinus(rows, false);
  return rows;
}

function renderScheme(grid) {
  const container = document.getElementById('scheme');
  container.innerHTML = '';

  const cellPx = 20;
  const cellEm = (cellPx / 16).toFixed(3);

  const table = document.createElement('table');
  table.className = 'scheme-table';
  table.style.setProperty('--scheme-cell-size', cellEm + 'em');

  const height = grid.length;
  const rows = buildScheme(grid, currentCircular);

  rows.forEach((row, i) => {
    const tr = document.createElement('tr');
    const rowNumber = height - i;
    const isRightToLeft = currentCircular ? true : (rowNumber % 2 === 1);
    const n = row.length;

    row.forEach((cell, c) => {
      const td = document.createElement('td');
      td.textContent = cell.symbol;

      // Зелёная граница у клетки, с которой начинается ряд
      const isStart = isRightToLeft ? (c === n - 1) : (c === 0);
      if (isStart) td.classList.add('row-start');

      const cornerSvg = getCornerSvg(cell);
      if (cornerSvg) {
        const corner = document.createElement('span');
        corner.className = 'cell-corner';
        corner.innerHTML = cornerSvg;
        td.appendChild(corner);
      }
      tr.appendChild(td);
    });

    if (rowNumber === currentRowScheme) tr.classList.add('active-row');
    const numTd = document.createElement('td');
    numTd.className = 'row-number';
    numTd.textContent = rowNumber;
    tr.appendChild(numTd);

    table.appendChild(tr);
  });

  container.appendChild(table);
}

function renderSchemeLazy(grid) {
  const container = document.getElementById('scheme-lazy');
  container.innerHTML = '';

  const cellPx = 20;
  const cellEm = (cellPx / 16).toFixed(3);

  const table = document.createElement('table');
  table.className = 'scheme-table';
  table.style.setProperty('--scheme-cell-size', cellEm + 'em');

  const rows = buildLazyScheme(grid, currentCircular);
  const height = grid.length;

  rows.forEach((row, i) => {
    const tr = document.createElement('tr');
    const pairNumber = height - Math.floor(i / 2);
    const isRightToLeft = currentCircular ? true : (pairNumber % 2 === 1);
    const n = row.length;

    row.forEach((cell, c) => {
      const td = document.createElement('td');
      td.textContent = cell.symbol;

      // Зелёная граница у клетки, с которой начинается ряд
      const isStart = isRightToLeft ? (c === n - 1) : (c === 0);
      if (isStart) td.classList.add('row-start');

      // U с подчеркиванием — повторное снятие с накидом
      if (cell.slipWithYarn) {
        td.classList.add('slip-yarn');
      }

      const cornerSvg = getCornerSvg(cell);
      if (cornerSvg) {
        const corner = document.createElement('span');
        corner.className = 'cell-corner';
        corner.innerHTML = cornerSvg;
        td.appendChild(corner);
      }
      tr.appendChild(td);
    });

    const sub = (i % 2 === 0) ? '2' : '1';
    const numTd = document.createElement('td');
    numTd.className = 'row-number';
    numTd.textContent = `${pairNumber}-${sub}`;

    const currentPair = Math.ceil(currentRowLazy / 2);
    const currentSub = (currentRowLazy % 2 === 1) ? '1' : '2';
    if (pairNumber === currentPair && sub === currentSub) {
      tr.classList.add('active-row');
    }

    tr.appendChild(numTd);

    table.appendChild(tr);
  });

  container.appendChild(table);
}

function buildLazyScheme(grid, circular = false) {
  const SYMBOL_EMPTY = '○';
  const SYMBOL_DOT = '●';
  const SYMBOL_SLIP = 'U';

  const height = grid.length;
  const rows = [];

  for (let r = 0; r < height; r++) {
    const reversedRow = [...grid[r]].reverse();
    rows.push(reversedRow.map(c => ({
      symbol: c === 0 ? SYMBOL_SLIP : SYMBOL_DOT,
      plus: false, plusSecond: false, minus: false, minusSecond: false,
      slipWithYarn: false,
    })));
    rows.push(reversedRow.map(c => ({
      symbol: c === 0 ? SYMBOL_EMPTY : SYMBOL_SLIP,
      plus: false, plusSecond: false, minus: false, minusSecond: false,
      slipWithYarn: false,
    })));
  }

  // Обычные + (серии U)
  rows.forEach((row, i) => {
    const pairNumber = height - Math.floor(i / 2);
    const isRightToLeft = circular ? true : (pairNumber % 2 === 1);

    // Если строка целиком из U — особая расстановка (через одну, начиная со второй)
    const allSlip = row.every(cell => cell.symbol === SYMBOL_SLIP);
    if (allSlip) {
      placePlusAllSame(row, isRightToLeft);
    } else {
      placePlus(row, findRuns(row, SYMBOL_SLIP), isRightToLeft);
    }
  });

  // (+) на стыке — только один на строку
  rows.forEach((row, i) => {
    const pairNumber = height - Math.floor(i / 2);
    const isRightToLeft = circular ? true : (pairNumber % 2 === 1);
    const n = row.length;

    if (row.every(cell => cell.symbol === SYMBOL_SLIP)) return;  // пропускаем

    let headRun = 0, tailRun = 0;
    if (isRightToLeft) {
      for (let j = n - 1; j >= 0 && row[j].symbol === SYMBOL_SLIP; j--) headRun++;
      for (let j = 0; j < n && row[j].symbol === SYMBOL_SLIP; j++) tailRun++;
    } else {
      for (let j = 0; j < n && row[j].symbol === SYMBOL_SLIP; j++) headRun++;
      for (let j = n - 1; j >= 0 && row[j].symbol === SYMBOL_SLIP; j--) tailRun++;
    }

    if (headRun > 0 && tailRun > 0 && headRun + tailRun >= 3) {
      const total = tailRun + headRun;
      let placed = false;
      for (let k = 3; k <= total; k += 3) {
        if (k > tailRun) {
          const headIndex = k - tailRun - 1;
          if (!placed) {
            if (isRightToLeft) row[n - 1 - headIndex].plusSecond = true;
            else row[headIndex].plusSecond = true;
            placed = true;
          } else {
            if (isRightToLeft) row[n - 1 - headIndex].plus = true;
            else row[headIndex].plus = true;
          }
        }
      }
    }
  });

  placeMinus(rows, true);
  // --- Расстановка slipWithYarn (повторное снятие с накидом) ---
  // Если в строке i есть plus (снята с накидом), а в строке выше (i-1) — U,
  // то эта U тоже снимается с накидом (помечаем slipWithYarn).
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const above = rows[i - 1];
    for (let c = 0; c < row.length; c++) {
      if (row[c].plus && above[c].symbol === 'U') {
        above[c].slipWithYarn = true;
      }
    }
  }
  return rows;
}

function placePlusAllSame(row, isRightToLeft) {
  const n = row.length;
  if (isRightToLeft) {
    // Вторая при чтении справа налево — индекс n-2, затем n-4, ...
    for (let k = n - 2; k >= 0; k -= 2) row[k].plus = true;
  } else {
    // Вторая при чтении слева направо — индекс 1, затем 3, ...
    for (let k = 1; k < n; k += 2) row[k].plus = true;
  }
}

function fitSchemeToViewport(containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;

  // Сбрасываем ограничения, чтобы измерить реальную высоту
  container.style.maxHeight = '';
  container.style.overflowY = '';

  const rect = container.getBoundingClientRect();
  const availableHeight = window.innerHeight - rect.top - 32;

  // Если таблица выше доступной области — включаем прокрутку
  if (container.scrollHeight > availableHeight) {
    container.style.maxHeight = availableHeight + 'px';
    container.style.overflowY = 'auto';
    // Прокручиваем вниз, чтобы был виден низ схемы
    container.scrollTop = container.scrollHeight;
    container.scrollLeft = container.scrollWidth;
  }

}

// --- Компоновка примеров ---
function tile(grid, mode, repeatsX, repeatsY) {
  const h = grid.length;
  const w = grid[0].length;
  const result = [];

  for (let ry = 0; ry < repeatsY; ry++) {
    for (let r = 0; r < h; r++) {
      const row = [];
      for (let rx = 0; rx < repeatsX; rx++) {
        const flipX = (mode === 'mirror-h' || mode === 'mirror-hv') && rx % 2 === 1;
        const flipY = (mode === 'mirror-hv') && ry % 2 === 1;
        const sourceRow = flipY ? grid[h - 1 - r] : grid[r];

        for (let c = 0; c < w; c++) {
          const sourceCol = flipX ? w - 1 - c : c;
          row.push(sourceRow[sourceCol]);
        }
      }
      result.push(row);
    }
  }

  return result;
}

function renderColorGrid(container, grid, cellPx) {
  if (!container) return;
  container.innerHTML = '';

  const table = document.createElement('table');
  table.className = 'color-table';
  table.style.setProperty('--cell-size', cellPx + 'px');

  // Отрисовка снизу вверх, чтобы верхние петли перекрывали нижние
  const rows = [...grid].reverse();

  rows.forEach((row) => {
    const tr = document.createElement('tr');

    [...row].reverse().forEach((colorIndex) => {
      const td = document.createElement('td');
      const color = colorIndex === 0 ? COLOR_BASE : COLOR_JACQUARD;

            const wrap = document.createElement('div');
      wrap.className = 'stitch-wrap';
      wrap.style.filter = `drop-shadow(0 2px 2px ${color}80)`;

      const shape = document.createElement('div');
      shape.className = 'stitch-shape';
      shape.style.background = color;
      
      wrap.appendChild(shape);
      td.appendChild(wrap);
      tr.appendChild(td);
    });

    table.appendChild(tr);
  });

  container.appendChild(table);
}


function renderExamples(grid) {
  const w = grid[0].length;
  const container = document.getElementById('example-1');
  if (!container) return;

  const available = container.clientWidth || (window.innerWidth - 48);

  // Фиксированный размер клетки
  const cellPx = Math.max(5, Math.min(8, Math.floor(available / w)));
  // Сколько столбцов влезет
  const maxCols = Math.max(w, Math.floor(available / cellPx));
  // Сколько целых раппортов нужно, чтобы покрыть maxCols (с запасом)
  const repeatsX = Math.ceil(maxCols / w);

  // Собираем с запасом и обрезаем по maxCols
  const tiled = tile(grid, 'repeat', repeatsX, 1);
  const clipped = tiled.map(row => row.slice(0, maxCols));

  renderColorGrid(document.getElementById('example-1'), clipped, cellPx);
}

function activateTab(name) {
  activeTab = name;
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === name);
  });
  document.querySelectorAll('.tab-panel').forEach(panel => {
    panel.classList.toggle('active', panel.id === 'tab-' + name);
  });

  // Кнопка «Условные обозначения»: скрыта на «Узоре» и если нет схемы
  const legendBtn = document.getElementById('open-legend');
  if (legendBtn) {
    const hide = (name === 'pattern') || !currentGrid;
    legendBtn.hidden = hide;
    legendBtn.style.display = hide ? 'none' : '';
  }

  updateRowCounter();

  if (name === 'scheme') fitSchemeToViewport('scheme');
  if (name === 'lazy') fitSchemeToViewport('scheme-lazy');
}

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => activateTab(btn.dataset.tab));
});

function generateAndRender() {
  mainError.hidden = true;
  const s = readSettingsFromInputs();
  currentCircular = s.circular;  // в generateAndRender

  try {
    const grid = generatePattern(s.width, s.height, s.symmetricH, s.symmetricV);
    currentGrid = grid;
    currentFavoriteKey = null;
    currentCircular = s.circular;
    currentRowScheme = 1;
    workedRowsScheme = 0;
    currentRowLazy = 1;
    workedRowsLazy = 0;
    updateRowCounter();
    activateTab('pattern');
    renderScheme(grid);
    renderSchemeLazy(grid);
    renderExamples(grid);
    // Подогнать схемы под экран (скролл только если не влезает)
    fitSchemeToViewport('scheme');
    fitSchemeToViewport('scheme-lazy');
    // Обновить состояние кнопки «Сохранить» (появился узор)
    const counter = document.getElementById('favorites-count');
    const count = counter ? parseInt(counter.textContent.replace(/[^\d]/g, ''), 10) || 0 : 0;
    updateSaveButtonState(count);
  } catch (err) {
    mainError.textContent = err.message;
    mainError.hidden = false;
  }
}

document.getElementById('generate').addEventListener('click', generateAndRender);

// Открытие модалки
document.getElementById('open-settings').addEventListener('click', () => {
  settingsError.hidden = true;
  settingsDialog.showModal();
  updateCombinationsInfo();   // ← показать актуальное число
});

// Сохранение настроек по «Готово»
settingsForm.addEventListener('submit', (e) => {
  e.preventDefault();

  const settings = readSettingsFromInputs();

  if (settings.width < 3 || settings.width > 20) {
    settingsError.textContent = 'Петель должно быть 3–20';
    settingsError.hidden = false;
    return;
  }
  if (settings.height < 3 || settings.height > 20) {
    settingsError.textContent = 'Рядов должно быть 3–20';
    settingsError.hidden = false;
    return;
  }

  settingsDialog.close();
  generateAndRender();
});

// --- Избранное (VK Storage) ---
const FAVORITES_KEY_PREFIX = 'pattern_';
const FAVORITES_LIMIT = 20;

// Сохранить текущий узор
async function saveCurrentPattern() {

  const favoritesError = document.getElementById('favorites-error');
  favoritesError.hidden = true;

  if (!currentGrid) {
    favoritesError.textContent = 'Сначала создайте узор';
    favoritesError.hidden = false;
    return;
  }

  try {
    // 1. Получаем список ключей
    const keysResp = await vkBridge.send('VKWebAppStorageGetKeys', {
      count: 1000,
      offset: 0,
    });
    const allKeys = (keysResp.keys || []).filter(k => k.startsWith(FAVORITES_KEY_PREFIX));

    // 2. Получаем значения, чтобы найти дубли и свободные слоты
    let existingItems = [];
    if (allKeys.length > 0) {
      const valuesResp = await vkBridge.send('VKWebAppStorageGet', { keys: allKeys });
      existingItems = (valuesResp.keys || [])
        .filter(item => item.value && item.value.length > 0)
        .map(item => {
          try { return { key: item.key, ...JSON.parse(item.value) }; }
          catch { return null; }
        })
        .filter(Boolean);
    }

    // 3. Проверка на дубль
    const currentSerialized = serializeGrid(currentGrid);
    const duplicate = existingItems.find(item => item.g === currentSerialized);
    if (duplicate) {
      favoritesError.textContent = 'Этот узор уже сохранён в избранном';
      favoritesError.hidden = false;
      return;
    }

    // 4. Проверка лимита
    if (existingItems.length >= FAVORITES_LIMIT) {
      favoritesError.textContent =
        `Достигнут лимит избранного (${FAVORITES_LIMIT}). Удалите одну схему, чтобы сохранить новую.`;
      favoritesError.hidden = false;
      return;
    }

    // 5. Сохраняем
    const ts = Date.now();
    const key = FAVORITES_KEY_PREFIX + ts;
    const settings = readSettingsFromInputs();
    const payload = {
      w: currentGrid[0].length,
      h: currentGrid.length,
      sh: settings.symmetricH,
      sv: settings.symmetricV,
      g: currentSerialized,
      ts,
      crs: currentRowScheme,
      wrs: workedRowsScheme,
      crl: currentRowLazy,
      wrl: workedRowsLazy,
      circ: currentCircular,
    };

    await vkBridge.send('VKWebAppStorageSet', {
      key,
      value: JSON.stringify(payload),
    });

    currentFavoriteKey = key;  // ← запоминаем
    await loadFavorites();
  } catch (err) {
    favoritesError.textContent = 'Ошибка сохранения: ' + err.message;
    favoritesError.hidden = false;
  }
}

// Загрузить список избранного
async function loadFavorites() {
  const list = document.getElementById('favorites-list');
  const favoritesError = document.getElementById('favorites-error');
  favoritesError.hidden = true;

  try {
    const keysResp = await vkBridge.send('VKWebAppStorageGetKeys', {
      count: 1000,
      offset: 0,
    });
    const allKeys = (keysResp.keys || []).filter(k => k.startsWith(FAVORITES_KEY_PREFIX));

    if (allKeys.length === 0) {
      list.innerHTML = '<p class="favorites-empty">Пока ничего не сохранено</p>';
      return;
    }

    const valuesResp = await vkBridge.send('VKWebAppStorageGet', {
      keys: allKeys,
    });

    const items = (valuesResp.keys || [])
      .filter(item => item.value && item.value.length > 0)
      .map(item => {
        try { return { key: item.key, ...JSON.parse(item.value) }; }
        catch { return null; }
      })
      .filter(Boolean)
      .sort((a, b) => b.ts - a.ts);

    if (items.length === 0) {
      list.innerHTML = '<p class="favorites-empty">Пока ничего не сохранено</p>';
      const counter = document.getElementById('favorites-count');
      if (counter) counter.textContent = '(0)';
      updateSaveButtonState(0);
      return;
    }

    list.innerHTML = '';
    items.forEach(item => list.appendChild(createFavoriteItem(item)));

    updateSaveButtonState(items.length);

    // Обновляем счётчик на кнопке
    const counter = document.getElementById('favorites-count');
    if (counter) counter.textContent = `(${items.length})`;

  } catch (err) {
    favoritesError.textContent = 'Ошибка загрузки: ' + err.message;
    favoritesError.hidden = false;
  }
}

function updateSaveButtonState(favoritesCount) {
  const btn = document.getElementById('save-pattern');
  const counter = document.getElementById('favorites-count');
  if (!btn) return;

  const limitReached = favoritesCount >= FAVORITES_LIMIT;
  const noGrid = !currentGrid;

  btn.disabled = limitReached || noGrid;

  if (counter) {
    counter.textContent = `(${favoritesCount})`;
    counter.classList.toggle('warning', favoritesCount >= 15 && favoritesCount < FAVORITES_LIMIT);
    counter.classList.toggle('danger', favoritesCount >= FAVORITES_LIMIT);
  }
}

// Создать DOM-элемент для одного сохранённого узора
function createFavoriteItem(item) {
  const el = document.createElement('div');
  el.className = 'favorite-item';

  // Мини-превью
  const preview = document.createElement('div');
  preview.className = 'favorite-preview';
  const grid = deserializeGrid(item.g);
  grid.forEach(row => {
    const rowEl = document.createElement('div');
    rowEl.className = 'favorite-preview-row';
    row.forEach(cell => {
      const cellEl = document.createElement('div');
      cellEl.className = 'favorite-preview-cell';
      cellEl.style.background = cell === 0 ? COLOR_BASE : COLOR_JACQUARD;
      rowEl.appendChild(cellEl);
    });
    preview.appendChild(rowEl);
  });
  el.appendChild(preview);

  // Мета
  const meta = document.createElement('div');
  meta.className = 'favorite-meta';
  const date = new Date(item.ts).toLocaleString('ru-RU', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  });
  meta.textContent = `${item.w}×${item.h} · ${date}`;
  el.appendChild(meta);

  // Кнопка удаления
  const del = document.createElement('button');
  del.type = 'button';
  del.className = 'favorite-delete';
  del.textContent = '✕';
  del.addEventListener('click', async (e) => {
    e.stopPropagation();  // чтобы не сработал клик по всему элементу
    await deleteFavorite(item.key);
  });
  el.appendChild(del);

  // Клик по элементу — загрузить схему
  el.addEventListener('click', () => loadFavorite(item));
  return el;
}

// Загрузить сохранённый узор в основное окно
function loadFavorite(item) {
  const grid = deserializeGrid(item.g);
  currentCircular = !!item.circ; // в loadFavorite (см. п. 5)
  currentFavoriteKey = item.key;
  writeSettingsToInputs({
    width: item.w,
    height: item.h,
    symmetricH: !!item.sh,
    symmetricV: !!item.sv,
  });
  currentGrid = grid;
  currentRowScheme = item.crs || 1;
  workedRowsScheme = item.wrs || 0;
  currentRowLazy = item.crl || 1;
  workedRowsLazy = item.wrl || 0;
  updateRowCounter();
  activateTab('pattern');
  renderScheme(grid);
  renderSchemeLazy(grid);
  renderExamples(grid);
  fitSchemeToViewport('scheme');
  fitSchemeToViewport('scheme-lazy');
  favoritesDialog.close();
}

// Удалить из избранного
async function deleteFavorite(key) {
  try {
    await vkBridge.send('VKWebAppStorageSet', { key, value: '' });
    await loadFavorites();
  } catch (err) {
    const favoritesError = document.getElementById('favorites-error');
    favoritesError.textContent = 'Ошибка удаления: ' + err.message;
    favoritesError.hidden = false;
  }
}

// Инициализация кнопки «Сохранить»
document.getElementById('save-pattern').addEventListener('click', saveCurrentPattern);

// Загрузка фаворитов
loadFavorites();

const favoritesDialog = document.getElementById('favorites-dialog');

document.getElementById('open-favorites').addEventListener('click', async () => {
  await loadFavorites();          // обновить список перед показом
  favoritesDialog.showModal();
});

document.getElementById('close-favorites').addEventListener('click', () => {
  favoritesDialog.close();
});

function showPersistentBanner() {
  if (typeof vkBridge === 'undefined') return;

  vkBridge.send('VKWebAppShowBannerAd', {
    banner_location: 'bottom',
    layout_type: 'resize'   // экран приложения станет меньше на высоту баннера
  })
    .then((data) => {
      if (data.result) {
        console.log('Баннер закреплён внизу, высота:', data.banner_height);
      }
    })
    .catch((error) => {
      console.log('Ошибка баннера:', error);
    });
}

// Вызываем один раз при загрузке приложения
showPersistentBanner();

document.querySelectorAll('#settings-dialog input').forEach(el => {
  el.addEventListener('input', updateCombinationsInfo);
  el.addEventListener('change', updateCombinationsInfo);
});

const legendDialog = document.getElementById('legend-dialog');

function openLegend() {
  const content = document.getElementById('legend-content');
  if (!content) return;

  if (!currentGrid) {
    content.innerHTML = '<span class="legend-item">Создайте узор, чтобы посмотреть обозначения к нему.</span>';
    legendDialog.showModal();
    return;
  }

  if (activeTab === 'scheme') {
    content.innerHTML = buildLegendScheme();
  } else if (activeTab === 'lazy') {
    content.innerHTML = buildLegendLazy();
  } else {
    content.innerHTML = '';
  }

  legendDialog.showModal();
}

function buildLegendScheme() {
  return `
  <span class="legend-item">
    <span class="legend-item"><span class="legend-cell legend-cell-green"></span>начало ряда</span></span>
    <span class="legend-item"><span class="legend-cell">○</span> цвет 1</span>
    <span class="legend-item"><span class="legend-cell">●</span> цвет 2</span>
    <span class="legend-item">
      <span class="legend-cell">○<span class="cell-corner">${CORNER_PLUS_SVG}</span></span>
      при провязывании петли предварительно сделать накид нитью другого цвета (необходимо, чтобы избежать длинных протяжек с изнанки).
    </span>
    <span class="legend-item">
      <span class="legend-cell">○<span class="cell-corner">${CORNER_MINUS_SVG}</span></span>
      провязать петлю вместе с накидом предыдущего ряда
    </span>
    <span class="legend-item">
      <span class="legend-cell">○<span class="cell-corner">${CORNER_HALF_SVG}</span></span>
      при провязывании петли и накида предыдущего ряда предварительно сделать накид нитью другого цвета
    </span>
    <span class="legend-item">
      <span class="legend-cell">○<span class="cell-corner">${CORNER_PLUS_DOT_SVG}</span></span>
      <span>при провязывании петли предварительно сделать накид нитью другого цвета: в лицевых рядах - <b>начиная со 2-го раппорта</b>, в изнаночных рядах - во всех раппортах, <b>кроме последнего</b></span>
    </span>
    <span class="legend-item">
      <span class="legend-cell">○<span class="cell-corner">${CORNER_MINUS_DOT_SVG}</span></span>
      <span>провязать петлю вместе с накидом предыдущего ряда: в лицевых рядах - <b>начиная со 2-го раппорта</b>, в изнаночных рядах - во всех раппортах, <b>кроме последнего</b></span>
    </span>
    <span class="legend-item">⚠️ При круговом вязании все ряды читать справа налево. При вязании поворотными рядами нечётные ряды читать справа налево, чётные — слева направо.</span>
  `;
}

function buildLegendLazy() {
  return `
  <span class="legend-item"><span class="legend-cell legend-cell-green"></span>начало ряда</span></span>
    <span class="legend-item"><span class="legend-cell">○</span> цвет 1</span>
    <span class="legend-item"><span class="legend-cell">●</span> цвет 2</span>
    <span class="legend-item"><span class="legend-cell">U</span> снять петлю изнаночной (в лицевом ряду нить за работой, в изнаночном — перед работой)</span>
     <span class="legend-item">
        <span class="legend-cell" style="font-weight: 900;">U</span>
      <span>снять петлю <b>+ ее накид(ы)</b> (из предыдущего ряда) изнаночной (в лицевом ряду нить за работой, в изнаночном — перед работой)</span>
    </span>
    <span class="legend-item">
      <span class="legend-cell">U<span class="cell-corner">${CORNER_PLUS_SVG}</span></span>
      выполнить накид и снять петлю изнаночной
    </span>
    <span class="legend-item">
      <span class="legend-cell">U<span class="cell-corner">${CORNER_PLUS_DOT_SVG}</span></span>
      <span>выполнить накид и снять петлю изнаночной: в лицевых рядах цвета 1 И изнаночных рядах цвета 2 - <b>начиная со 2-го раппорта</b>, в изнаночных рядах цвета 1 И лицевых рядах цвета 2 - во всех раппортах, <b>кроме последнего</b></span>
    </span>
    <span class="legend-item">
      <span class="legend-cell">○<span class="cell-corner">${CORNER_MINUS_SVG}</span></span>
      провязать петлю + накид(ы) предыдущего ряда цветом 1
    </span>
    <span class="legend-item">
      <span class="legend-cell">○<span class="cell-corner">${CORNER_MINUS_DOT_SVG}</span></span>
      <span>провязать петлю + накид(ы) предыдущего ряда цветом 1: в лицевых рядах - <b>начиная со 2-го раппорта</b>, в изнаночных рядах - во всех раппортах, <b>кроме последнего</b></span>
    </span>
    <span class="legend-item">
      <span class="legend-cell">●<span class="cell-corner">${CORNER_MINUS_SVG}</span></span>
      провязать петлю + накид(ы) предыдущего ряда цветом 2
    </span>
    <span class="legend-item">
      <span class="legend-cell">●<span class="cell-corner">${CORNER_MINUS_DOT_SVG}</span></span>
      <span>провязать петлю + накид(ы) предыдущего ряда цветом 2: в лицевых рядах - <b>начиная со 2-го раппорта</b>, в изнаночных рядах - во всех раппортах, <b>кроме последнего</b></span>
    </span>
    <span class="legend-item">⚠️ При круговом вязании все ряды читать справа налево. При вязании поворотными рядами нечётные ряды читать справа налево, чётные — слева направо.</span>
  `;
}

document.getElementById('open-legend').addEventListener('click', openLegend);

document.getElementById('close-legend').addEventListener('click', () => {
  legendDialog.close();
});

function updateRowCounter() {
  const counter = document.getElementById('row-counter');
  const text = document.getElementById('row-counter-text');
  if (!counter || !text) return;

  // Если схемы нет — счётчик скрыт
  if (!currentGrid) {
    counter.hidden = true;
    return;
  }

  if (activeTab === 'pattern') {
    counter.hidden = true;
    return;
  }

  counter.hidden = false;

  const forms = ['полный ряд', 'полных ряда', 'полных рядов'];

  if (activeTab === 'scheme') {
    const phrase = pluralize(workedRowsScheme, forms);
    text.textContent = `В работе: ряд ${currentRowScheme}. Провязано: ${workedRowsScheme} ${phrase}`;
  } else if (activeTab === 'lazy') {
    const pairNumber = Math.ceil(currentRowLazy / 2);
    const sub = (currentRowLazy % 2 === 1) ? '1' : '2';
    const phrase = pluralize(workedRowsLazy, forms);
    text.textContent = `В работе: ряд ${pairNumber}-${sub}. Провязано: ${workedRowsLazy} ${phrase}`;
  }
}

function pluralize(n, forms) {
  // forms = ['ряд', 'ряда', 'рядов']
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (last > 1 && last < 5) return forms[1];
  if (last === 1) return forms[0];
  return forms[2];
}

document.getElementById('row-advance').addEventListener('click', async () => {
  if (!currentGrid) return;

  // Автосохранение, если узор не сохранён
  if (!currentFavoriteKey) {
    const ok = await autoSaveCurrentPattern();
    if (!ok) return;  // лимит достигнут — не продвигаем
  }

  if (activeTab === 'scheme') {
    workedRowsScheme++;
    currentRowScheme++;
    if (currentRowScheme > currentGrid.length) currentRowScheme = 1;
    updateRowCounter();
    renderScheme(currentGrid);
    fitSchemeToViewport('scheme');
  } else if (activeTab === 'lazy') {
    if (currentRowLazy % 2 === 0) workedRowsLazy++;
    currentRowLazy++;
    if (currentRowLazy > currentGrid.length * 2) currentRowLazy = 1;
    updateRowCounter();
    renderSchemeLazy(currentGrid);
    fitSchemeToViewport('scheme-lazy');
  }

  await updateFavoriteProgress();
});

document.getElementById('row-decrement').addEventListener('click', async () => {
  if (!currentGrid) return;

  // Автосохранение, если узор не сохранён
  if (!currentFavoriteKey) {
    const ok = await autoSaveCurrentPattern();
    if (!ok) return;
  }

  if (activeTab === 'scheme') {
    // Уменьшаем
    if (workedRowsScheme > 0) workedRowsScheme--;
    currentRowScheme--;
    if (currentRowScheme < 1) currentRowScheme = currentGrid.length;  // «оборачиваем» на последний ряд
    updateRowCounter();
    renderScheme(currentGrid);
    fitSchemeToViewport('scheme');
  } else if (activeTab === 'lazy') {
    // Уменьшаем
    if (currentRowLazy % 2 === 1 && workedRowsLazy > 0) workedRowsLazy--;
    currentRowLazy--;
    if (currentRowLazy < 1) currentRowLazy = currentGrid.length * 2;
    updateRowCounter();
    renderSchemeLazy(currentGrid);
    fitSchemeToViewport('scheme-lazy');
  }

  await updateFavoriteProgress();
});

document.getElementById('row-reset').addEventListener('click', async () => {
  if (!currentGrid) return;

  if (!currentFavoriteKey) {
    const ok = await autoSaveCurrentPattern();
    if (!ok) return;
  }

  if (activeTab === 'scheme') {
    currentRowScheme = 1;
    workedRowsScheme = 0;
    updateRowCounter();
    renderScheme(currentGrid);
    fitSchemeToViewport('scheme');
  } else if (activeTab === 'lazy') {
    currentRowLazy = 1;
    workedRowsLazy = 0;
    updateRowCounter();
    renderSchemeLazy(currentGrid);
    fitSchemeToViewport('scheme-lazy');
  }

  await updateFavoriteProgress();
});

async function autoSaveCurrentPattern() {
  if (!currentGrid) return false;

  try {
    // Получаем список ключей
    const keysResp = await vkBridge.send('VKWebAppStorageGetKeys', { count: 1000, offset: 0 });
    const allKeys = (keysResp.keys || []).filter(k => k.startsWith(FAVORITES_KEY_PREFIX));

    // Получаем значения
    let existingItems = [];
    if (allKeys.length > 0) {
      const valuesResp = await vkBridge.send('VKWebAppStorageGet', { keys: allKeys });
      existingItems = (valuesResp.keys || [])
        .filter(item => item.value && item.value.length > 0)
        .map(item => { try { return { key: item.key, ...JSON.parse(item.value) }; } catch { return null; } })
        .filter(Boolean);
    }

    const currentSerialized = serializeGrid(currentGrid);
    const duplicate = existingItems.find(item => item.g === currentSerialized);
    if (duplicate) {
      // Уже есть — просто запоминаем ключ
      currentFavoriteKey = duplicate.key;
      return true;
    }

    if (existingItems.length >= FAVORITES_LIMIT) {
      // Лимит — не сохраняем, показываем предупреждение
      const err = document.getElementById('favorites-error');
      if (err) {
        err.textContent = `Достигнут лимит избранного (${FAVORITES_LIMIT}). Прогресс не сохранён.`;
        err.hidden = false;
      }
      return false;
    }

    // Сохраняем
    const ts = Date.now();
    const key = FAVORITES_KEY_PREFIX + ts;
    const settings = readSettingsFromInputs();
    const payload = {
      w: currentGrid[0].length,
      h: currentGrid.length,
      sh: settings.symmetricH,
      sv: settings.symmetricV,
      g: currentSerialized,
      ts,
      crs: currentRowScheme,
      wrs: workedRowsScheme,
      crl: currentRowLazy,
      wrl: workedRowsLazy,
      circ: currentCircular,
    };

    await vkBridge.send('VKWebAppStorageSet', { key, value: JSON.stringify(payload) });
    currentFavoriteKey = key;
    await loadFavorites();
    return true;
  } catch (err) {
    console.error('Ошибка автосохранения:', err);
    return false;
  }
}

activateTab('pattern');
