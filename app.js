// generator.js

/**
 * Генерирует сетку жаккардового узора.
 * Ряды распределяются честной монеткой: каждый ряд независимо
 * становится базовым или жаккардовым с вероятностью 50/50.
 *
 * @param {number} width  — количество петель в горизонтальном раппорте (3–20)
 * @param {number} height — количество рядов в вертикальном раппорте (3–20)
 * @param {number} colors — количество цветов (2–5)
 * @returns {{ grid: number[][], rowTypes: string[] }}
 */
// --- Палитра цветов (5 цветов, подберите под свой вкус) ---
const PALETTE = [
  '#f5f0e6', // цвет 1 — базовый (светлый)
  '#3b6ea5', // цвет 2 — синий
  '#c0392b', // цвет 3 — красный
  '#27865a', // цвет 4 — зелёный
  '#d4a017', // цвет 5 — золотой
];

/**
 * Собирает большую сетку из раппортов.
 * @param {number[][]} grid — исходный раппорт
 * @param {'repeat'|'mirror-h'|'mirror-hv'} mode
 * @param {number} repeatsX — сколько раппортов по горизонтали
 * @param {number} repeatsY — сколько по вертикали
 * @returns {number[][]}
 */

function generatePattern(width, height, colors) {
  if (!Number.isInteger(width)  || width  < 3 || width  > 20) throw new Error('width: 3–20');
  if (!Number.isInteger(height) || height < 3 || height > 20) throw new Error('height: 3–20');
  if (!Number.isInteger(colors) || colors < 2 || colors > 5)  throw new Error('colors: 2–5');

  const rowTypes = [];
  const grid = [];

  for (let r = 0; r < height; r++) {
    const isBase = Math.random() < 0.5;          // чистая монетка
    rowTypes.push(isBase ? 'base' : 'jacquard');

    const row = [];
    for (let c = 0; c < width; c++) {
      row.push(isBase ? 0 : Math.floor(Math.random() * colors));
    }
    grid.push(row);
  }

  return { grid, rowTypes };
}

document.getElementById('pattern-form').addEventListener('submit', (e) => {
  e.preventDefault();

  const width  = Number(document.getElementById('width').value);
  const height = Number(document.getElementById('height').value);
  const colors = Number(document.getElementById('colors').value);

  const errorEl = document.getElementById('error');
  errorEl.hidden = true;

  try {
    const { grid, rowTypes } = generatePattern(width, height, colors);
    renderScheme(grid, rowTypes);
    renderExamples(grid);
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.hidden = false;
  }
});

function renderScheme(grid, rowTypes) {
  const container = document.getElementById('scheme');
  container.innerHTML = '';

  const table = document.createElement('table');
  table.className = 'scheme-table';

  // Символы для цветов: 0 — пусто, 1 — ●, 2 — ×, 3 — ▲, 4 — ■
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

// --- Палитра цветов (5 цветов, подберите под свой вкус) ---
const PALETTE = [
  '#f5f0e6', // цвет 1 — базовый (светлый)
  '#3b6ea5', // цвет 2 — синий
  '#c0392b', // цвет 3 — красный
  '#27865a', // цвет 4 — зелёный
  '#d4a017', // цвет 5 — золотой
];

/**
 * Собирает большую сетку из раппортов.
 * @param {number[][]} grid — исходный раппорт
 * @param {'repeat'|'mirror-h'|'mirror-hv'} mode
 * @param {number} repeatsX — сколько раппортов по горизонтали
 * @param {number} repeatsY — сколько по вертикали
 * @returns {number[][]}
 */
function tile(grid, mode, repeatsX, repeatsY) {
  const h = grid.length;
  const w = grid[0].length;
  const result = [];

  for (let ry = 0; ry < repeatsY; ry++) {
    for (let r = 0; r < h; r++) {
      const row = [];
      for (let rx = 0; rx < repeatsX; rx++) {
        // Определяем, нужно ли отражать этот раппорт
        const flipX = (mode === 'mirror-h' || mode === 'mirror-hv') && rx % 2 === 1;
        const flipY = (mode === 'mirror-hv') && ry % 2 === 1;

        // Берём строку с учётом вертикального отражения
        const sourceRow = flipY ? grid[h - 1 - r] : grid[r];

        for (let c = 0; c < w; c++) {
          // Берём столбец с учётом горизонтального отражения
          const sourceCol = flipX ? w - 1 - c : c;
          row.push(sourceRow[sourceCol]);
        }
      }
      result.push(row);
    }
  }

  return result;
}

/**
 * Рисует цветную сетку в контейнер.
 */
function renderColorGrid(container, grid) {
  container.innerHTML = '';
  const table = document.createElement('table');
  table.className = 'color-table';

  grid.forEach((row) => {
    const tr = document.createElement('tr');
    row.forEach((colorIndex) => {
      const td = document.createElement('td');
      td.style.background = PALETTE[colorIndex] ?? '#ccc';
      tr.appendChild(td);
    });
    table.appendChild(tr);
  });

  container.appendChild(table);
}

/**
 * Рисует все три примера.
 */
function renderExamples(grid) {
  // Пример 1: 6 раппортов по горизонтали, 1 по вертикали
  renderColorGrid(
    document.getElementById('example-1'),
    tile(grid, 'repeat', 6, 1)
  );

  // Пример 2: 6 раппортов по горизонтали, зеркальные чётные
  renderColorGrid(
    document.getElementById('example-2'),
    tile(grid, 'mirror-h', 6, 1)
  );

  // Пример 3: 2×2 с зеркальным отражением по обеим осям
  renderColorGrid(
    document.getElementById('example-3'),
    tile(grid, 'mirror-hv', 2, 2)
  );
}

