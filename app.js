// --- Палитра цветов ---
const PALETTE = [
  '#F0F0F0', // цвет 1 — базовый
  '#FF6B35', // цвет 2
  '#333333', // цвет 3
  '#FFFFFF', // цвет 4
  '#007FFF', // цвет 5
];

// SVG-«галочка» лицевой петли
const STITCH_SVG = `<svg viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path d="M2 3 L10 17 L18 3" fill="none" stroke="currentColor"
        stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const SVG_MIN_CELL_PX = 7;
const SETTINGS_KEY = 'jacquard-settings';

// --- Генерация ---
function generatePattern(width, height, colors) {
  if (!Number.isInteger(width)  || width  < 3 || width  > 20) throw new Error('Петель должно быть 3–20');
  if (!Number.isInteger(height) || height < 3 || height > 20) throw new Error('Рядов должно быть 3–20');
  if (!Number.isInteger(colors) || colors < 2 || colors > 5)  throw new Error('Цветов должно быть 2–5');

  const rowTypes = [];
  const grid = [];
  const maxBase = Math.floor(height * 0.3);
  let baseCount = 0;

  for (let r = 0; r < height; r++) {
    const isEdge = (r === 0 || r === height - 1);
    let isBase = false;

    if (!isEdge && baseCount < maxBase) {
      isBase = Math.random() < 0.5;
      if (isBase) baseCount++;
    }

    rowTypes.push(isBase ? 'base' : 'jacquard');

    const row = [];
    for (let c = 0; c < width; c++) {
      row.push(isBase ? 0 : Math.floor(Math.random() * colors));
    }
    grid.push(row);
  }

  return { grid, rowTypes };
}

// --- Настройки ---
function readSettingsFromInputs() {
  return {
    width:  Number(document.getElementById('width').value),
    height: Number(document.getElementById('height').value),
    colors: Number(document.getElementById('colors').value),
  };
}

function writeSettingsToInputs(settings) {
  document.getElementById('width').value  = settings.width;
  document.getElementById('height').value = settings.height;
  document.getElementById('colors').value = settings.colors;
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { width: 10, height: 8, colors: 3 };
    const parsed = JSON.parse(raw);
    // Простая валидация на случай повреждённых данных
    if (
      Number.isInteger(parsed.width)  && parsed.width  >= 3 && parsed.width  <= 20 &&
      Number.isInteger(parsed.height) && parsed.height >= 3 && parsed.height <= 20 &&
      Number.isInteger(parsed.colors) && parsed.colors >= 2 && parsed.colors <= 5
    ) {
      return parsed;
    }
  } catch (e) {
    // ignore
  }
  return { width: 10, height: 8, colors: 3 };
}

function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {
    // ignore — например, приватный режим
  }
}

// --- Схема ---
function renderScheme(grid, rowTypes) {
  const container = document.getElementById('scheme');
  container.innerHTML = '';

  const table = document.createElement('table');
  table.className = 'scheme-table';

  const symbols = ['', '●', '×', '▲', '■'];

  grid.forEach((row, r) => {
    const tr = document.createElement('tr');
    if (rowTypes[r] === 'base') tr.classList.add('row-base');

    row.forEach((colorIndex) => {
      const td = document.createElement('td');
      td.textContent = symbols[colorIndex] ?? '';
      tr.appendChild(td);
    });

    table.appendChild(tr);
  });

  container.appendChild(table);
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

function isLight(hex) {
  if (!hex || hex[0] !== '#') return true;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 150;
}

function renderColorGrid(container, grid, cellPx) {
  if (!container) return;
  container.innerHTML = '';

  const useSvg = cellPx >= SVG_MIN_CELL_PX;

  const table = document.createElement('table');
  table.className = 'color-table';
  table.style.setProperty('--cell-size', cellPx + 'px');

  grid.forEach((row) => {
    const tr = document.createElement('tr');
    row.forEach((colorIndex) => {
      const td = document.createElement('td');
      const color = PALETTE[colorIndex] ?? '#ccc';

      if (useSvg) {
        // Фон не красим — только цвет галки
        td.style.color = color;
        td.innerHTML = STITCH_SVG;
      } else {
        // Мелкие клетки — заливка цветом (галки не читаются)
        td.style.background = color;
      }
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
  const minCell = 7;
  const maxRepeats = Math.max(1, Math.floor(available / (w * minCell)));
  const repeatsX = Math.min(6, Math.max(2, maxRepeats));
  const cellPx = Math.floor(available / (w * repeatsX));

  renderColorGrid(document.getElementById('example-1'), tile(grid, 'repeat',   repeatsX, 1), cellPx);
  renderColorGrid(document.getElementById('example-2'), tile(grid, 'mirror-h', repeatsX, 1), cellPx);
  renderColorGrid(document.getElementById('example-3'), tile(grid, 'mirror-hv', 2, 2),        cellPx);
}

// --- Инициализация ---
const settingsDialog = document.getElementById('settings-dialog');
const settingsForm   = document.getElementById('settings-form');
const settingsError  = document.getElementById('settings-error');
const mainError      = document.getElementById('error');

// Подставляем сохранённые настройки в поля при загрузке
writeSettingsToInputs(loadSettings());

// Открытие модалки
document.getElementById('open-settings').addEventListener('click', () => {
  writeSettingsToInputs(loadSettings());
  settingsError.hidden = true;
  settingsDialog.showModal();
});

// Сохранение настроек по «Готово»
settingsForm.addEventListener('submit', (e) => {
  e.preventDefault();

  const settings = readSettingsFromInputs();

  if (settings.width  < 3 || settings.width  > 20) {
    settingsError.textContent = 'Петель должно быть 3–20';
    settingsError.hidden = false;
    return;
  }
  if (settings.height < 3 || settings.height > 20) {
    settingsError.textContent = 'Рядов должно быть 3–20';
    settingsError.hidden = false;
    return;
  }
  if (settings.colors < 2 || settings.colors > 5) {
    settingsError.textContent = 'Цветов должно быть 2–5';
    settingsError.hidden = false;
    return;
  }

  saveSettings(settings);
  settingsDialog.close();
});

// Генерация по кнопке на главном экране
document.getElementById('generate').addEventListener('click', () => {
  mainError.hidden = true;

  const settings = loadSettings();

  try {
    const { grid, rowTypes } = generatePattern(settings.width, settings.height, settings.colors);
    renderScheme(grid, rowTypes);
    renderExamples(grid);
  } catch (err) {
    mainError.textContent = err.message;
    mainError.hidden = false;
  }
});
