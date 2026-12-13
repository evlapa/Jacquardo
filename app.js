vkBridge.send('VKWebAppInit');

// --- Два фиксированных цвета ---
const COLOR_BASE     = '#F0F0F0'; // цвет 1 — базовый
const COLOR_JACQUARD = '#FF6B35'; // цвет 2 — жаккардовый

// SVG-«галочка» лицевой петли
const STITCH_SVG = `<svg viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <path d="M2 3 L10 17 L18 3" fill="none" stroke="currentColor"
        stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const SVG_MIN_CELL_PX = 8;
const SETTINGS_KEY = 'jacquard-settings';

// --- Генерация (всегда 2 цвета) ---
function generatePattern(width, height, symmetricH = false, symmetricV = false) {
  if (!Number.isInteger(width)  || width  < 3 || width  > 20) throw new Error('Петель должно быть 3–20');
  if (!Number.isInteger(height) || height < 3 || height > 20) throw new Error('Рядов должно быть 3–20');

  const grid = [];
  const randomWidth  = symmetricH ? Math.floor((width + 1) / 2) : width;
  const randomHeight = symmetricV ? Math.floor((height + 1) / 2) : height;

  // Генерируем верхнюю (или единственную) часть
  for (let r = 0; r < randomHeight; r++) {
    const row = [];
    // Заполняем каждый ряд полностью случайным образом
  for (let i = 0; i < width; i++) {
    let c = Math.floor(Math.random() * 2) ;
    row.push(c) ;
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

//-- Настройки ---
function readSettingsFromInputs() {
  return {
    width:      Number(document.getElementById('width').value),
    height:     Number(document.getElementById('height').value),
    symmetricH: document.getElementById('symmetric-h').checked,
    symmetricV: document.getElementById('symmetric-v').checked,
  };
}

function writeSettingsToInputs(settings) {
  document.getElementById('width').value  = settings.width;
  document.getElementById('height').value = settings.height;
  document.getElementById('symmetric-h').checked = !!settings.symmetricH;
  document.getElementById('symmetric-v').checked = !!settings.symmetricV;
}

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { width: 10, height: 8, symmetricH: false, symmetricV: false };
    const parsed = JSON.parse(raw);
    if (
      Number.isInteger(parsed.width)  && parsed.width  >= 3 && parsed.width  <= 20 &&
      Number.isInteger(parsed.height) && parsed.height >= 3 && parsed.height <= 20
    ) {
      return {
        width: parsed.width,
        height: parsed.height,
        symmetricH: !!parsed.symmetricH,
        symmetricV: !!parsed.symmetricV,
      };
    }
  } catch (e) {
    // ignore
  }
  return { width: 10, height: 8, symmetricH: false, symmetricV: false };
}

function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {
    // ignore
  }
}

// --- Схема ---
function renderScheme(grid) {
  const container = document.getElementById('scheme');
  container.innerHTML = '';

  const table = document.createElement('table');
  table.className = 'scheme-table';

  const symbols = ['', '●'];
  const height = grid.length;

  grid.forEach((row, r) => {
    const tr = document.createElement('tr');

    row.forEach((colorIndex) => {
      const td = document.createElement('td');
      td.textContent = symbols[colorIndex] ?? '';
      tr.appendChild(td);
    });

    // Номер ряда: снизу вверх, только нечётные
    const rowNumber = height - r;  // верхняя строка = height, нижняя = 1
    const numTd = document.createElement('td');
    numTd.className = 'row-number';
    numTd.textContent = (rowNumber % 2 === 1) ? rowNumber : '';
    tr.appendChild(numTd);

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
      const color = colorIndex === 0 ? COLOR_BASE : COLOR_JACQUARD;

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
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === name);
  });
  document.querySelectorAll('.tab-panel').forEach(panel => {
    panel.classList.toggle('active', panel.id === 'tab-' + name);
  });
}

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => activateTab(btn.dataset.tab));
});

function generateAndRender(settings) {
  mainError.hidden = true;
  const s = settings || loadSettings();

  try {
    const grid = generatePattern(s.width, s.height, s.symmetricH, s.symmetricV);

    // Сначала показываем таб «Узор», чтобы clientWidth был корректным
    activateTab('pattern');

    renderScheme(grid);
    renderExamples(grid);
  } catch (err) {
    mainError.textContent = err.message;
    mainError.hidden = false;
  }
}
document.getElementById('generate').addEventListener('click', generateAndRender);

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

  saveSettings(settings);
  settingsDialog.close();
  generateAndRender();  
});

// Генерация по кнопке на главном экране
document.getElementById('generate').addEventListener('click', () => {
  mainError.hidden = true;

  const settings = loadSettings();

  try {
    const grid = generatePattern(
      settings.width,
      settings.height,
      settings.symmetricH,
      settings.symmetricV
    );
    renderScheme(grid);
    renderExamples(grid);
  } catch (err) {
    mainError.textContent = err.message;
    mainError.hidden = false;
  }
});
